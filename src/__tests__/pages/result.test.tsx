import React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import * as taroMock from '@tarojs/taro'
import { incrementWeeklyDrawCount } from '../../utils/drawStats'

jest.mock('../../data/recipes', () => ({
  __esModule: true,
  getLocalRecipe: jest.fn().mockReturnValue(null),
  fetchRecipeFromAPI: jest.fn().mockResolvedValue(null),
  default: {},
}))

// The ISO week key belongs to drawStats and is tested there; the page only
// renders whatever count it is handed.
jest.mock('../../utils/drawStats', () => ({
  __esModule: true,
  incrementWeeklyDrawCount: jest.fn(() => 1),
}))

const mockIncrementWeekly = incrementWeeklyDrawCount as jest.Mock

const mockGetStorageSync = taroMock.getStorageSync as jest.Mock
const mockNavigateBack = taroMock.navigateBack as jest.Mock
const mockNavigateTo = taroMock.navigateTo as jest.Mock
const mockReLaunch = taroMock.reLaunch as jest.Mock
const mockShowToast = taroMock.showToast as jest.Mock
const mockUseLoad = taroMock.useLoad as jest.Mock
const mockEventCenter = taroMock.eventCenter as unknown as { trigger: jest.Mock }

const DRAW = {
  foods: ['红烧肉', '清炒西兰花', '番茄蛋汤'],
  category: '家常下饭',
  servings: 3,
  pool: ['红烧肉', '清炒西兰花', '番茄蛋汤', '糖醋排骨', '蒜蓉生菜'],
  drawIndex: 128,
  ts: 1700000000000,
}

function loadResultPage() {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  return require('../../pages/result/result').default as React.ComponentType
}

function mountResult(draw: unknown = DRAW) {
  mockGetStorageSync.mockImplementation((key: string) => {
    if (key === 'lastDrawResult') return draw
    if (key === 'drawCountWeekly') return undefined
    return {}
  })
  // Taro invokes useLoad once per page instance; emulate that, not per render.
  mockUseLoad.mockImplementationOnce((cb: () => void) => cb())
  const ResultPage = loadResultPage()
  return render(<ResultPage />)
}

describe('Result page', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  // Spies must not survive a failing assertion and poison later tests.
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('renders one row per dish with Chinese ordinals', () => {
    mountResult()

    expect(screen.getByText('红烧肉')).toBeInTheDocument()
    expect(screen.getByText('清炒西兰花')).toBeInTheDocument()
    expect(screen.getByText('番茄蛋汤')).toBeInTheDocument()
    expect(screen.getByText('壹')).toBeInTheDocument()
    expect(screen.getByText('贰')).toBeInTheDocument()
    expect(screen.getByText('叁')).toBeInTheDocument()
  })

  it('marks meat, vegetarian and unknown dishes with distinct chips', () => {
    const { container } = mountResult({ ...DRAW, foods: ['红烧肉', '清炒西兰花', '蘑菇炖兔'] })

    expect(container.querySelectorAll('.dish-chip--meat')).toHaveLength(1)
    expect(container.querySelectorAll('.dish-chip--vegetarian')).toHaveLength(1)
    expect(container.querySelectorAll('.dish-chip--unknown')).toHaveLength(1)
  })

  it('returns home with a toast when the handoff is missing', () => {
    mountResult(null)

    expect(mockShowToast).toHaveBeenCalledWith(
      expect.objectContaining({ title: '厨房走神了，再试一次' }),
    )
    expect(mockNavigateBack).toHaveBeenCalled()
  })

  it('relaunches home when there is no page to go back to', () => {
    // Scoped to this test: clearAllMocks keeps implementations, resetting is explicit.
    mockNavigateBack.mockImplementationOnce((opts?: { fail?: () => void }) => opts?.fail?.())

    mountResult(null)

    expect(mockReLaunch).toHaveBeenCalledWith(
      expect.objectContaining({ url: '/pages/index/index' }),
    )
  })

  const MALFORMED: [string, unknown][] = [
    ['pool is not an array', { ...DRAW, pool: {} }],
    ['pool holds non-strings', { ...DRAW, pool: [1, 2, 3] }],
    ['foods hold non-strings', { ...DRAW, foods: [1, 2, 3] }],
    ['foods are empty', { ...DRAW, foods: [] }],
    ['ts is not finite', { ...DRAW, ts: NaN }],
    ['drawIndex is fractional', { ...DRAW, drawIndex: 1.5 }],
  ]

  it.each(MALFORMED)('rejects a stored draw where %s', (_label, payload) => {
    mountResult(payload)

    expect(mockShowToast).toHaveBeenCalledWith(
      expect.objectContaining({ title: '厨房走神了，再试一次' }),
    )
    expect(mockNavigateBack).toHaveBeenCalled()
    // A rejected payload is not a draw, so it must never be counted.
    expect(mockIncrementWeekly).not.toHaveBeenCalled()
  })

  it('counts exactly one weekly draw on entry', () => {
    mountResult()

    expect(mockIncrementWeekly).toHaveBeenCalledTimes(1)
  })

  it('counts the draw once even if the host replays the load callback', () => {
    let loadCallback: (() => void) | undefined
    mockGetStorageSync.mockImplementation((key: string) => {
      if (key === 'lastDrawResult') return DRAW
      return {}
    })
    mockUseLoad.mockImplementationOnce((cb: () => void) => {
      loadCallback = cb
      cb()
    })
    const ResultPage = loadResultPage()
    render(<ResultPage />)

    act(() => { loadCallback?.() })

    expect(mockIncrementWeekly).toHaveBeenCalledTimes(1)
  })

  it('swaps one slot with a pool dish and leaves the rest untouched', () => {
    // Deterministic pick: first candidate not already on the menu.
    const random = jest.spyOn(Math, 'random').mockReturnValue(0)
    const { container } = mountResult()

    fireEvent.click(screen.getByRole('button', { name: '换掉清炒西兰花' }))

    const names = Array.from(container.querySelectorAll('.dish-row__name')).map(n => n.textContent)
    expect(names).toEqual(['红烧肉', '糖醋排骨', '番茄蛋汤'])
    expect(new Set(names).size).toBe(names.length)
    names.forEach(name => expect(DRAW.pool).toContain(name))
    expect(container.querySelectorAll('.dish-row')).toHaveLength(3)

    random.mockRestore()
  })

  it('remounts only the swapped row so its fade-in animation restarts', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0)
    const { container } = mountResult()
    const rowsBefore = Array.from(container.querySelectorAll('.dish-row'))

    fireEvent.click(screen.getByRole('button', { name: '换掉清炒西兰花' }))

    const rowsAfter = Array.from(container.querySelectorAll('.dish-row'))
    expect(rowsAfter[1]).not.toBe(rowsBefore[1])
    expect(rowsAfter[0]).toBe(rowsBefore[0])
    expect(rowsAfter[2]).toBe(rowsBefore[2])
  })

  it('keeps the menu intact when the pool is exhausted', () => {
    const { container } = mountResult({ ...DRAW, pool: DRAW.foods })

    fireEvent.click(screen.getByRole('button', { name: '换掉清炒西兰花' }))

    const names = Array.from(container.querySelectorAll('.dish-row__name')).map(n => n.textContent)
    expect(names).toEqual(DRAW.foods)
  })

  it('disables every swap button when no replacement exists', () => {
    mountResult({ ...DRAW, pool: DRAW.foods })

    DRAW.foods.forEach(food => {
      expect(screen.getByRole('button', { name: `换掉${food}` })).toBeDisabled()
    })
  })

  it('still swaps in a real dish when the pool has duplicate entries', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0)
    const { container } = mountResult({
      ...DRAW,
      pool: ['红烧肉', '红烧肉', '清炒西兰花', '番茄蛋汤', '糖醋排骨'],
    })

    fireEvent.click(screen.getByRole('button', { name: '换掉清炒西兰花' }))

    const names = Array.from(container.querySelectorAll('.dish-row__name')).map(n => n.textContent)
    // Dedup must not degrade into a no-op: the only spare dish has to land.
    expect(names).toEqual(['红烧肉', '糖醋排骨', '番茄蛋汤'])
    expect(screen.queryByText('清炒西兰花')).not.toBeInTheDocument()
    expect(container.querySelectorAll('.dish-row')).toHaveLength(3)
  })

  it('opens the recipe page for the tapped dish', () => {
    mountResult()

    fireEvent.click(screen.getByRole('button', { name: '查看红烧肉的菜谱' }))

    expect(mockNavigateTo).toHaveBeenCalledWith(
      expect.objectContaining({ url: `/pages/recipe/recipe?name=${encodeURIComponent('红烧肉')}` }),
    )
  })

  it('renders a recipe entry for every dish and keeps it enabled with an exhausted pool', () => {
    mountResult({ ...DRAW, pool: DRAW.foods })

    DRAW.foods.forEach(food => {
      // Swap dies with the pool; the recipe entry must not.
      expect(screen.getByRole('button', { name: `查看${food}的菜谱` })).not.toBeDisabled()
    })
  })

  it('asks the home page to redraw and goes back', () => {
    mountResult()

    fireEvent.click(screen.getByRole('button', { name: '再抽' }))

    expect(mockEventCenter.trigger).toHaveBeenCalledWith('ddcsy:redraw', DRAW.foods)
    expect(mockNavigateBack).toHaveBeenCalled()
  })

  it('hides the lucky-carp tail below the weekly threshold', () => {
    mockGetStorageSync.mockImplementation((key: string) => {
      if (key === 'lastDrawResult') return DRAW
      if (key === 'drawCountWeekly') return undefined
      return {}
    })
    mountResult()

    expect(screen.getByText(/本周第 1 次听天由命/)).toBeInTheDocument()
    expect(screen.queryByText(/干饭锦鲤/)).not.toBeInTheDocument()
  })

  it('unlocks the lucky-carp tail at the weekly threshold', () => {
    // Presentation only: the ISO week key is the util's job, tested there.
    mockIncrementWeekly.mockReturnValueOnce(5)
    mountResult()

    expect(screen.getByText(/本周第 5 次听天由命 · 已解锁「干饭锦鲤」/)).toBeInTheDocument()
  })

  it('renders every dish inside a vertically scrollable dish-list', () => {
    const many = ['红烧肉', '清炒西兰花', '番茄蛋汤', '糖醋排骨', '蒜蓉生菜']
    const { container } = mountResult({ ...DRAW, foods: many, servings: many.length })

    expect(container.querySelectorAll('.dish-row')).toHaveLength(5)
    // jsdom cannot prove scrolling; assert the ScrollView opted into vertical scroll.
    const list = container.querySelector('.dish-list')
    expect(list).toBeInTheDocument()
    expect(list).toHaveAttribute('scroll-y')
  })
})

describe('deciding and sharing a meal', () => {
  beforeEach(() => jest.clearAllMocks())
  afterEach(() => jest.restoreAllMocks())

  it('saves only the accepted dishes, including swaps, without opening share', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0)
    mountResult()
    const save = taroMock.setStorageSync as jest.Mock
    fireEvent.click(screen.getByRole('button', { name: '换掉清炒西兰花' }))
    expect(save).not.toHaveBeenCalledWith('mealHistory:v1', expect.anything())
    const confirm = screen.getByRole('button', { name: '就它了！' })
    fireEvent.click(confirm)
    expect(save).toHaveBeenCalledWith('mealHistory:v1', [
      expect.objectContaining({ foods: ['红烧肉', '糖醋排骨', '番茄蛋汤'] }),
    ])
    expect(screen.getByRole('button', { name: '已记下' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '分享这份菜单' })).toBeEnabled()
    fireEvent.click(screen.getByText('撤销换菜'))
    expect(screen.getByText('清炒西兰花')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '更新这餐' })).toBeEnabled()
  })

  it('tries unseen dishes before returning to previously rejected ones', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0)
    mountResult()
    fireEvent.click(screen.getByRole('button', { name: '换掉清炒西兰花' }))
    fireEvent.click(screen.getByRole('button', { name: '换掉糖醋排骨' }))
    expect(screen.getByText('蒜蓉生菜')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '换掉蒜蓉生菜' }))
    expect(screen.getByText('清炒西兰花')).toBeInTheDocument()
  })

  it('does not claim a meal was saved if the local write fails', () => {
    mountResult()
    ;(taroMock.setStorageSync as jest.Mock).mockImplementationOnce(() => { throw new Error('full') })
    fireEvent.click(screen.getByText('就它了！'))
    expect(screen.getByText('就它了！')).toBeEnabled()
    expect(mockShowToast).toHaveBeenCalledWith(expect.objectContaining({ title: expect.stringContaining('没能保存') }))
  })

  it('offers a complete text copy when a menu is too long for the share link', () => {
    const foods = ['番茄'.repeat(70), '番茄蛋汤']
    mountResult({ ...DRAW, foods })
    fireEvent.click(screen.getByText('复制完整菜单'))
    expect(taroMock.setClipboardData).toHaveBeenCalledWith(expect.objectContaining({ data: foods.join('、') }))
  })

  it('opens a shared menu without accessing the recipient’s own draw', () => {
    mockUseLoad.mockImplementationOnce(cb => cb({ menu: encodeURIComponent('["番茄炒蛋","100% 果汁"]') }))
    const ResultPage = loadResultPage()
    render(<ResultPage />)
    expect(screen.getByText('100% 果汁')).toBeInTheDocument()
    expect(mockGetStorageSync).not.toHaveBeenCalled()
    expect(mockIncrementWeekly).not.toHaveBeenCalled()
    expect(screen.queryByText('换一换')).not.toBeInTheDocument()
    fireEvent.click(screen.getByText('我也抽一签'))
    expect(taroMock.switchTab).toHaveBeenCalledWith({ url: '/pages/index/index' })
  })
})
