import { act, render, screen, fireEvent, waitFor } from '@testing-library/react'
import * as taroMock from '@tarojs/taro'

// ─── Mock API service ─────────────────────────────────────────────────────────
jest.mock('../../services/api', () => ({
  __esModule: true,
  fetchDigest: jest.fn(),
}))

import { fetchDigest } from '../../services/api'
import DigestCard from '../../components/DigestCard'
import { DIGEST_CACHE_TTL } from '../../components/DigestCard/cache'

const mockFetchDigest = fetchDigest as jest.Mock
const mockGetStorageSync = taroMock.getStorageSync as jest.Mock
const mockSetStorageSync = taroMock.setStorageSync as jest.Mock

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-10-26T23:00:00Z') })
})

afterEach(() => {
  jest.clearAllTimers()
  jest.useRealTimers()
})

const sampleDigest = {
  id: 1,
  digest_date: '2026-10-27T00:00:00',
  summary: '近48小时采集的美食热度中，火锅（95）排在前列',
  top_foods: ['火锅', '麻辣烫', '小龙虾'],
  recommendation: '来一顿热气腾腾的火锅吧',
  updated_at: '2026-10-26T23:00:00Z',
  valid_until: '2026-10-27T16:00:00',
}

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

describe('DigestCard – 加载骨架', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockGetStorageSync.mockReturnValue({})
  })

  it('renders a quote-shaped skeleton while the digest request is pending', () => {
    mockFetchDigest.mockReturnValueOnce(new Promise(() => {}))

    const { container } = render(<DigestCard />)

    expect(container.querySelector('.digest-card--loading')).toBeInTheDocument()
    expect(container.querySelectorAll('.digest-skeleton__bar')).toHaveLength(2)
    expect(screen.queryByText('《今日风向》')).not.toBeInTheDocument()
  })

  it('replaces the skeleton with digest content after the request resolves', async () => {
    const request = deferred<typeof sampleDigest | null>()
    mockFetchDigest.mockReturnValueOnce(request.promise)

    const { container } = render(<DigestCard />)
    expect(container.querySelector('.digest-card--loading')).toBeInTheDocument()

    await act(async () => {
      request.resolve(sampleDigest)
      await request.promise
    })

    expect(container.querySelector('.digest-card--loading')).not.toBeInTheDocument()
    expect(screen.getByText('《今日风向》')).toBeInTheDocument()
    expect(screen.getByText(sampleDigest.summary)).toBeInTheDocument()
  })

  it('removes the skeleton and the entire card when the request rejects', async () => {
    const request = deferred<typeof sampleDigest | null>()
    mockFetchDigest.mockReturnValueOnce(request.promise)

    const { container } = render(<DigestCard />)
    expect(container.querySelector('.digest-card--loading')).toBeInTheDocument()

    await act(async () => {
      request.reject(new Error('Network error'))
      await request.promise.catch(() => undefined)
    })

    expect(container.querySelector('.digest-card--loading')).not.toBeInTheDocument()
    expect(container).toBeEmptyDOMElement()
  })

  it('removes the skeleton and the entire card when the request returns null', async () => {
    const request = deferred<typeof sampleDigest | null>()
    mockFetchDigest.mockReturnValueOnce(request.promise)

    const { container } = render(<DigestCard />)
    expect(container.querySelector('.digest-card--loading')).toBeInTheDocument()

    await act(async () => {
      request.resolve(null)
      await request.promise
    })

    expect(container.querySelector('.digest-card--loading')).not.toBeInTheDocument()
    expect(container).toBeEmptyDOMElement()
  })

  it('never shows the skeleton on the first render when today cache is available', () => {
    mockGetStorageSync.mockReturnValue({ fetchedAt: Date.now(), digest: sampleDigest })

    const { container } = render(<DigestCard />)

    expect(container.querySelector('.digest-card--loading')).not.toBeInTheDocument()
    expect(screen.getByText('《今日风向》')).toBeInTheDocument()
    expect(mockFetchDigest).not.toHaveBeenCalled()
  })
})

describe('DigestCard – 有数据时渲染', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockGetStorageSync.mockReturnValue({})
  })

  it('renders 今日风向 title and summary when API returns a digest', async () => {
    mockFetchDigest.mockResolvedValueOnce(sampleDigest)

    render(<DigestCard />)

    await waitFor(() => {
      expect(screen.getByText('《今日风向》')).toBeInTheDocument()
    })
    expect(screen.getByText(sampleDigest.summary)).toBeInTheDocument()
    expect(screen.getByText('《今日风向》').closest('.digest-card')).toHaveClass('digest-card--quote')
  })

  it('caches the digest to storage keyed by today after a successful fetch', async () => {
    mockFetchDigest.mockResolvedValueOnce(sampleDigest)

    render(<DigestCard />)

    await waitFor(() => {
      expect(mockSetStorageSync).toHaveBeenCalledWith(
        'digestCache:v2',
        expect.objectContaining({ fetchedAt: Date.now(), digest: sampleDigest })
      )
    })
  })

  it('uses an unexpired short-lived cache without calling the API again', async () => {
    mockGetStorageSync.mockReturnValue({ fetchedAt: Date.now(), digest: sampleDigest })

    render(<DigestCard />)

    await waitFor(() => {
      expect(screen.getByText('《今日风向》')).toBeInTheDocument()
    })
    expect(mockFetchDigest).not.toHaveBeenCalled()
  })

  it('ignores stale cache from a previous day and re-fetches', async () => {
    mockGetStorageSync.mockReturnValue({ fetchedAt: Date.now(), digest: { ...sampleDigest, digest_date: '2020-01-01T00:00:00' } })
    mockFetchDigest.mockResolvedValueOnce(sampleDigest)

    render(<DigestCard />)

    await waitFor(() => {
      expect(mockFetchDigest).toHaveBeenCalled()
    })
  })

  it('toggles expanded class on the summary when card is clicked', async () => {
    mockFetchDigest.mockResolvedValueOnce(sampleDigest)

    render(<DigestCard />)

    const summary = await screen.findByText(sampleDigest.summary)
    expect(summary.className).not.toContain('expanded')

    fireEvent.click(screen.getByText('《今日风向》'))
    expect(summary.className).toContain('expanded')
  })
})

describe('DigestCard – 无数据/失败时整个不渲染', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockGetStorageSync.mockReturnValue({})
  })

  it('renders nothing when API returns null (当日无 digest)', async () => {
    mockFetchDigest.mockResolvedValueOnce(null)

    const { container } = render(<DigestCard />)

    await waitFor(() => {
      expect(mockFetchDigest).toHaveBeenCalled()
      expect(container).toBeEmptyDOMElement()
    })
    expect(screen.queryByText('《今日风向》')).not.toBeInTheDocument()
  })

  it('renders nothing and does not crash when API request fails', async () => {
    mockFetchDigest.mockRejectedValueOnce(new Error('Network error'))

    const { container } = render(<DigestCard />)

    await waitFor(() => {
      expect(mockFetchDigest).toHaveBeenCalled()
      expect(container).toBeEmptyDOMElement()
    })
  })

  it('does not cache anything when the fetch fails', async () => {
    mockFetchDigest.mockRejectedValueOnce(new Error('Network error'))

    const { container } = render(<DigestCard />)

    await waitFor(() => {
      expect(mockFetchDigest).toHaveBeenCalled()
      expect(container).toBeEmptyDOMElement()
    })
    expect(mockSetStorageSync).not.toHaveBeenCalled()
  })

  it('handles non-object storage values gracefully', () => {
    mockGetStorageSync.mockReturnValue('not-an-object')
    mockFetchDigest.mockReturnValueOnce(new Promise(() => {}))

    expect(() => render(<DigestCard />)).not.toThrow()
  })
})

describe('DigestCard – 快报过期与请求生命周期', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockGetStorageSync.mockReturnValue({})
    mockFetchDigest.mockResolvedValue(null)
  })

  it.each([
    { ...sampleDigest, digest_date: '2026-10-26T00:00:00' },
    { ...sampleDigest, valid_until: undefined },
    { ...sampleDigest, valid_until: '2026-10-26T22:59:59Z' },
  ])('does not display or cache an old/unverified API digest', async (digest) => {
    mockFetchDigest.mockResolvedValueOnce(digest)
    const { container } = render(<DigestCard />)
    await act(async () => { await Promise.resolve() })
    expect(container).toBeEmptyDOMElement()
    expect(mockSetStorageSync).not.toHaveBeenCalled()
  })

  it('expires a mounted cache after 15 minutes and hides it while refreshing', async () => {
    mockGetStorageSync.mockReturnValue({ fetchedAt: Date.now(), digest: sampleDigest })
    const pending = deferred<typeof sampleDigest | null>()
    mockFetchDigest.mockReturnValueOnce(pending.promise)
    render(<DigestCard />)
    expect(screen.getByText(sampleDigest.summary)).toBeInTheDocument()
    await act(async () => { await jest.advanceTimersByTimeAsync(DIGEST_CACHE_TTL) })
    expect(screen.queryByText(sampleDigest.summary)).not.toBeInTheDocument()
    expect(mockFetchDigest).toHaveBeenCalledTimes(1)
    await act(async () => { pending.resolve({ ...sampleDigest, summary: '新一轮有效快报' }) })
    expect(screen.getByText('新一轮有效快报')).toBeInTheDocument()
  })

  it('hides yesterday content at China midnight even while the page stays mounted', async () => {
    jest.setSystemTime(new Date('2026-10-27T15:59:59Z'))
    mockGetStorageSync.mockReturnValue({ fetchedAt: Date.now(), digest: sampleDigest })
    mockFetchDigest.mockResolvedValueOnce(sampleDigest)
    const { container } = render(<DigestCard />)
    expect(screen.getByText(sampleDigest.summary)).toBeInTheDocument()
    await act(async () => { await jest.advanceTimersByTimeAsync(1000) })
    expect(container).toBeEmptyDOMElement()
    expect(mockFetchDigest).toHaveBeenCalledTimes(1)
    expect(mockSetStorageSync).not.toHaveBeenCalled()
  })

  it('does not cache a request that completes after unmount', async () => {
    const pending = deferred<typeof sampleDigest | null>()
    mockFetchDigest.mockReturnValueOnce(pending.promise)
    const { unmount } = render(<DigestCard />)
    unmount()
    await act(async () => { pending.resolve(sampleDigest) })
    expect(mockSetStorageSync).not.toHaveBeenCalled()
    await act(async () => { await jest.advanceTimersByTimeAsync(DIGEST_CACHE_TTL * 2) })
    expect(mockFetchDigest).toHaveBeenCalledTimes(1)
  })

  it('does not extend validity when a digest expires during cache storage', async () => {
    const instant = Date.now()
    mockFetchDigest.mockResolvedValueOnce({ ...sampleDigest, valid_until: new Date(instant + 1).toISOString() })
    mockSetStorageSync.mockImplementationOnce(() => { jest.setSystemTime(instant + 2) })
    const { container } = render(<DigestCard />)
    await act(async () => { await Promise.resolve() })
    await act(async () => { await jest.advanceTimersByTimeAsync(1) })
    expect(container).toBeEmptyDOMElement()
    expect(mockFetchDigest).toHaveBeenCalledTimes(2)
  })

  it('keeps a valid fetched digest visible when storage is unavailable', async () => {
    mockGetStorageSync.mockImplementationOnce(() => { throw new Error('storage unavailable') })
    mockSetStorageSync.mockImplementationOnce(() => { throw new Error('storage full') })
    mockFetchDigest.mockResolvedValueOnce(sampleDigest)
    render(<DigestCard />)
    await act(async () => { await Promise.resolve() })
    expect(screen.getByText(sampleDigest.summary)).toBeInTheDocument()
  })

  it('hides a previous-day digest on foreground even when sleep did not advance timers', async () => {
    mockGetStorageSync.mockReturnValue({ fetchedAt: Date.now(), digest: sampleDigest })
    const { container } = render(<DigestCard />)
    jest.setSystemTime(new Date('2026-10-27T16:00:01Z'))
    await act(async () => {
      (taroMock.onAppShow as jest.Mock).mock.calls[0][0]()
      await Promise.resolve()
    })
    expect(container).toBeEmptyDOMElement()
    expect(mockFetchDigest).toHaveBeenCalledTimes(1)
  })

  it('does not fork a pending request on repeated foreground events and unsubscribes', async () => {
    const pending = deferred<typeof sampleDigest | null>()
    mockFetchDigest.mockReturnValueOnce(pending.promise)
    const { unmount } = render(<DigestCard />)
    const listener = (taroMock.onAppShow as jest.Mock).mock.calls[0][0]
    await act(async () => { listener(); listener() })
    expect(mockFetchDigest).toHaveBeenCalledTimes(1)
    await act(async () => { pending.resolve(sampleDigest) })
    await act(async () => { listener(); listener() })
    expect(mockFetchDigest).toHaveBeenCalledTimes(1)
    unmount()
    expect(taroMock.offAppShow).toHaveBeenCalledWith(listener)
    await act(async () => { listener() })
    expect(mockFetchDigest).toHaveBeenCalledTimes(1)
  })

  it('retries an empty digest on foreground once its previous request has finished', async () => {
    render(<DigestCard />)
    await act(async () => { await Promise.resolve() })
    mockFetchDigest.mockResolvedValueOnce(sampleDigest)
    await act(async () => {
      (taroMock.onAppShow as jest.Mock).mock.calls[0][0]()
      await Promise.resolve()
    })
    expect(screen.getByText(sampleDigest.summary)).toBeInTheDocument()
    expect(mockFetchDigest).toHaveBeenCalledTimes(2)
  })
})
