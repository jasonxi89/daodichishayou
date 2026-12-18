import Taro from '@tarojs/taro'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import Index from '../../pages/index/index'
import { foodForMeal } from '../../data/defaultFoods'
import { LAST_RESULT_KEY } from '../../utils/drawContract'
import { HISTORY_CHANGED } from '../../utils/mealHistory'
import { generateFoodsByCategory } from '../../services/api'

jest.mock('../../services/api', () => ({
  fetchTrending: jest.fn().mockResolvedValue({ items: [] }),
  fetchCategories: jest.fn().mockResolvedValue([]),
  fetchCategoryNotes: jest.fn().mockResolvedValue({}),
  fetchDigest: jest.fn().mockResolvedValue(null),
  generateFoodsByCategory: jest.fn(),
  bulkGenerateFoodsByCategory: jest.fn().mockResolvedValue({ results: {} }),
}))

const store = new Map()
const events = Taro.eventCenter as unknown as { on: jest.Mock, trigger: jest.Mock }

async function mount() {
  ;(Taro.useLoad as jest.Mock).mockImplementationOnce(cb => cb({}))
  await act(async () => { render(<Index />) })
}

beforeEach(() => {
  jest.useFakeTimers()
  jest.setSystemTime(new Date(2026, 11, 17, 12))
  jest.clearAllMocks()
  store.clear()
  ;(Taro.getStorageSync as jest.Mock).mockImplementation(key => store.get(key))
  ;(Taro.setStorageSync as jest.Mock).mockImplementation((key, data) => store.set(key, data))
  events.trigger.mockImplementation((name, data) => {
    events.on.mock.calls.find(([event]) => event === name)?.[1](data)
  })
})
afterEach(() => { jest.useRealTimers() })

it('updates both the title and default candidates when the local meal changes', async () => {
  await mount()
  expect(screen.getByText('午饭吃啥')).toBeInTheDocument()
  expect(screen.getByLabelText('预览本次候选菜单')).toHaveTextContent('红烧肉')
  jest.setSystemTime(new Date(2026, 11, 18, 8))
  act(() => { jest.advanceTimersByTime(60000) })
  expect(screen.getByText('早饭吃啥')).toBeInTheDocument()
  expect(screen.getByLabelText('预览本次候选菜单')).toHaveTextContent('鸡蛋灌饼')
  for (const meal of ['早饭', '点心', '午饭', '晚饭', '夜宵']) {
    expect(new Set(foodForMeal(meal)).size).toBe(30)
  }
  expect(foodForMeal('午饭')).not.toContain('奶茶')
})

it('excludes both recent and manually skipped foods from the draw and the swap pool', async () => {
  store.set('mealHistory:v1', [{ id: '1', ts: 1, category: '店里', foods: ['红烧肉'] }])
  await mount()
  fireEvent.click(screen.getByLabelText('避开近 3 餐'))
  expect(store.get('avoidRecentMeals')).toBe(true)
  fireEvent.click(screen.getByLabelText('候选菜单，29 道可选'))
  const sheet = within(screen.getByRole('dialog'))
  expect(sheet.queryByLabelText('红烧肉')).toBeNull()
  fireEvent.click(sheet.getByLabelText('番茄炒蛋'))
  expect(sheet.getByLabelText('番茄炒蛋')).toHaveAttribute('aria-pressed', 'false')
  fireEvent.click(sheet.getByText('完成 · 28 道可选'))
  fireEvent.click(screen.getByLabelText('为我定夺'))
  await act(async () => { fireEvent.click(screen.getByText('立即揭晓')) })
  const payload = store.get(LAST_RESULT_KEY)
  expect(payload.pool).toHaveLength(28)
  expect(payload.pool).not.toContain('红烧肉')
  expect(payload.pool).not.toContain('番茄炒蛋')
})

it('never sends an empty personal category to generation and can paste, deduplicate and use it', async () => {
  store.set('customFoodList', { 公司楼下: [] })
  await mount()
  fireEvent.click(screen.getByLabelText('展开更多分类'))
  fireEvent.click(screen.getByText('公司楼下'))
  expect(generateFoodsByCategory).not.toHaveBeenCalled()
  fireEvent.change(screen.getByPlaceholderText(/菜名用/), { target: { value: '鱼粉、面馆 , 鱼粉' } })
  fireEvent.click(screen.getByText('+'))
  expect(store.get('customFoodList')).toEqual({ 公司楼下: ['鱼粉', '面馆'] })
  fireEvent.click(screen.getByLabelText('选用公司楼下'))
  fireEvent.click(screen.getByLabelText('增加道数'))
  expect(screen.getByLabelText('增加道数')).toBeDisabled()
  fireEvent.click(screen.getByLabelText('为我定夺'))
  await act(async () => { fireEvent.click(screen.getByText('立即揭晓')) })
  expect(store.get(LAST_RESULT_KEY)).toMatchObject({ category: '公司楼下', servings: 2, pool: ['鱼粉', '面馆'] })
})

it('offers a way out of an exhausted personal menu and refreshes it when a meal is deleted', async () => {
  store.set('customFoodList', { 午餐: ['红烧肉'] })
  store.set('avoidRecentMeals', true)
  store.set('mealHistory:v1', [{ id: 'a', category: '家常下饭', foods: ['红烧肉'], ts: 100 }])
  await mount()
  fireEvent.click(screen.getByLabelText('展开更多分类'))
  fireEvent.click(screen.getByText('午餐'))
  expect(screen.getByRole('button', { name: '取消避开' })).toBeEnabled()
  fireEvent.click(screen.getByLabelText('最近吃过'))
  fireEvent.click(screen.getByLabelText('删除红烧肉的记录'))
  expect(events.trigger).toHaveBeenCalledWith(HISTORY_CHANGED, [])
  expect(store.get('mealHistory:v1')).toEqual([])
  fireEvent.click(screen.getByLabelText('关闭最近吃过'))
  expect(screen.getByLabelText('为我定夺')).toBeEnabled()
  expect(screen.getByLabelText('候选菜单，1 道可选')).toBeEnabled()
})

it('re-enables skipped names on a category change and prevents skipping the final choice', async () => {
  store.set('customFoodList', { 周末: ['套餐甲', '套餐乙'] })
  await mount()
  fireEvent.click(screen.getByLabelText('展开更多分类'))
  fireEvent.click(screen.getByText('周末'))
  fireEvent.click(screen.getByLabelText('候选菜单，2 道可选'))
  fireEvent.click(screen.getByLabelText('套餐甲'))
  expect(screen.getByLabelText('套餐乙')).toBeDisabled()
  fireEvent.click(screen.getByLabelText('关闭候选菜单'))
  fireEvent.click(screen.getByLabelText(/随便，/))
  fireEvent.click(screen.getByText('周末'))
  expect(screen.getByLabelText('候选菜单，2 道可选')).toBeEnabled()
})
