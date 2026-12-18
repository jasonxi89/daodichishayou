import { act, renderHook } from '@testing-library/react'
import * as taroMock from '@tarojs/taro'
import { fetchTrending, type FoodTrendItem } from '../../services/api'
import useFreshTrending from '../../hooks/useFreshTrending'

jest.mock('../../services/api', () => ({ fetchTrending: jest.fn() }))

const mockFetch = fetchTrending as jest.Mock
const onAppShow = taroMock.onAppShow as jest.Mock
const NOW = Date.parse('2026-10-26T23:00:00Z')
const MAX_AGE = 48 * 60 * 60 * 1000
const REFRESH = 15 * 60 * 1000

function row(name: string, observed = NOW): FoodTrendItem {
  return { id: 1, food_name: name, source: 'toutiao', heat_score: 90, post_count: 10,
    category: '测试分类', image_url: null, updated_at: new Date(observed).toISOString() }
}

function response(...items: FoodTrendItem[]) {
  return { total: items.length, items }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

beforeEach(() => {
  jest.useFakeTimers({ now: NOW })
  jest.clearAllMocks()
  mockFetch.mockReset().mockResolvedValue(response())
})

afterEach(() => {
  jest.clearAllTimers()
  jest.useRealTimers()
})

it('filters invalid observations and expires both food names and category groups at the exact boundary', async () => {
  const fresh = row('新鲜', NOW - MAX_AGE + 1000)
  fresh.updated_at = fresh.updated_at.slice(0, -1) // SQLite UTC without Z
  mockFetch.mockResolvedValueOnce(response(fresh, row('旧记录', NOW - MAX_AGE), row('未来', NOW + 5 * 60 * 1000 + 1),
    { ...row('坏时间'), updated_at: 'invalid' }, { ...row('种子'), source: 'manual' }))
  mockFetch.mockRejectedValueOnce(new Error('offline'))
  const { result } = renderHook(() => useFreshTrending())
  await act(async () => { await result.current.refreshTrending() })
  expect(result.current.trendingFoods).toEqual(['新鲜'])
  expect(result.current.trendingByCategory).toEqual({ 测试分类: ['新鲜'] })
  await act(async () => { await jest.advanceTimersByTimeAsync(1000) })
  expect(result.current.trendingFoods).toEqual([])
  expect(result.current.trendingByCategory).toEqual({})
  expect(mockFetch).toHaveBeenCalledTimes(2)
})

it('rechecks wall time on foreground without waiting for suspended timers', async () => {
  mockFetch.mockResolvedValueOnce(response(row('旧热榜')))
  mockFetch.mockRejectedValueOnce(new Error('offline'))
  const { result } = renderHook(() => useFreshTrending())
  await act(async () => { await result.current.refreshTrending() })
  jest.setSystemTime(NOW + MAX_AGE + 1)
  await act(async () => { onAppShow.mock.calls[0][0](); await Promise.resolve() })
  expect(result.current.trendingFoods).toEqual([])
  expect(mockFetch).toHaveBeenCalledTimes(2)
})

it('reschedules a still-fresh foreground cache without creating duplicate refresh loops', async () => {
  mockFetch.mockResolvedValue(response(row('热榜')))
  const { result } = renderHook(() => useFreshTrending())
  await act(async () => { await result.current.refreshTrending() })
  await act(async () => { await jest.advanceTimersByTimeAsync(60000) })
  await act(async () => { onAppShow.mock.calls[0][0](); onAppShow.mock.calls[0][0]() })
  expect(mockFetch).toHaveBeenCalledTimes(1)
  await act(async () => { await jest.advanceTimersByTimeAsync(REFRESH - 60000) })
  expect(mockFetch).toHaveBeenCalledTimes(2)
})

it('prunes an observation while a periodic refresh is still pending', async () => {
  const pending = deferred<ReturnType<typeof response>>()
  mockFetch.mockResolvedValueOnce(response(row('即将过期', NOW - MAX_AGE + REFRESH + 1000)))
  mockFetch.mockReturnValueOnce(pending.promise)
  const { result } = renderHook(() => useFreshTrending())
  await act(async () => { await result.current.refreshTrending() })
  await act(async () => { await jest.advanceTimersByTimeAsync(REFRESH) })
  expect(mockFetch).toHaveBeenCalledTimes(2)
  expect(result.current.trendingFoods).toEqual(['即将过期'])
  await act(async () => { await jest.advanceTimersByTimeAsync(1000) })
  expect(result.current.trendingFoods).toEqual([])
  expect(mockFetch).toHaveBeenCalledTimes(2)
  await act(async () => { pending.reject(new Error('offline')) })
  expect(result.current.trendingFoods).toEqual([])
})

it('ignores a pre-suspend request that completes after the newer foreground request', async () => {
  const old = deferred<ReturnType<typeof response>>()
  mockFetch.mockReturnValueOnce(old.promise)
  const { result } = renderHook(() => useFreshTrending())
  await act(async () => { void result.current.refreshTrending() })
  jest.setSystemTime(NOW + 24 * 60 * 60 * 1000)
  mockFetch.mockResolvedValueOnce(response(row('新热榜', Date.now())))
  await act(async () => { onAppShow.mock.calls[0][0](); await Promise.resolve() })
  expect(result.current.trendingFoods).toEqual(['新热榜'])
  await act(async () => { old.resolve(response(row('旧响应'))) })
  expect(result.current.trendingFoods).toEqual(['新热榜'])
})

it('unsubscribes and ignores pending responses and queued foreground callbacks after unmount', async () => {
  const pending = deferred<ReturnType<typeof response>>()
  mockFetch.mockReturnValueOnce(pending.promise)
  const { result, unmount } = renderHook(() => useFreshTrending())
  await act(async () => { void result.current.refreshTrending() })
  const listener = onAppShow.mock.calls[0][0]
  unmount()
  expect(taroMock.offAppShow).toHaveBeenCalledWith(listener)
  await act(async () => { pending.resolve(response(row('晚到'))); listener() })
  await act(async () => { await jest.advanceTimersByTimeAsync(REFRESH * 2) })
  expect(mockFetch).toHaveBeenCalledTimes(1)
})
