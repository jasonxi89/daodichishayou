import { fireEvent, render, screen, within } from '@testing-library/react'
import Taro from '@tarojs/taro'
import Ingredient from '../../pages/ingredient/ingredient'
import Recipe from '../../pages/recipe/recipe'
import recipes, { findLocalRecipesByIngredients } from '../../data/recipes'
import { addShoppingGroup, extraShoppingItems, SHOPPING_KEY, shoppingText } from '../../utils/shopping'

const store = new Map()
const request = Taro.request as jest.Mock

beforeEach(() => {
  jest.clearAllMocks()
  store.clear()
  ;(Taro.getStorageSync as jest.Mock).mockImplementation(key => store.get(key))
  ;(Taro.setStorageSync as jest.Mock).mockImplementation((key, value) => store.set(key, value))
  ;(Taro.useRouter as jest.Mock).mockReturnValue({ params: { name: '番茄炒蛋' } })
  request.mockRejectedValue(new Error('offline'))
})

describe('local matching', () => {
  it('keeps main ingredient labels consistent with every local recipe', () => {
    for (const recipe of Object.values(recipes)) {
      expect(recipe.main.length).toBeGreaterThan(0)
      recipe.main.forEach(name => {
        expect(recipe.ingredients.some(item => item.startsWith(`${name} `))).toBe(true)
      })
      expect(findLocalRecipesByIngredients(recipe.main, 100).map(r => r.name)).toContain(recipe.name)
    }
  })

  it('does not match tomato sauce, shellfish names or unrelated ingredients by substring', () => {
    expect(findLocalRecipesByIngredients(['番茄']).map(r => r.name)).toEqual(['凉拌番茄'])
    expect(findLocalRecipesByIngredients(['虾'], 20, true)).toEqual([])
    expect(findLocalRecipesByIngredients(['冰淇淋'])).toEqual([])
    expect(findLocalRecipesByIngredients(['西红柿', '鸡蛋'])[0].name).toEqual('番茄炒蛋')
  })

  it('keeps all available dishes ahead of dishes requiring one or two more items', () => {
    const matches = findLocalRecipesByIngredients(['番茄'], 20, true)
    expect(matches[0].extra_ingredients).toEqual([])
    expect(matches.find(r => r.name === '番茄炒蛋')?.extra_ingredients).toEqual(['鸡蛋'])
    expect(matches.every(r => r.extra_ingredients.length <= 2)).toBe(true)
    expect(matches.some(r => r.name === '披萨')).toBe(false)
  })
})

describe('pantry to grocery list', () => {
  it('uses a pasted draft immediately, without requiring a separate add action, then offers it for reuse', async () => {
    const first = render(<Ingredient />)
    fireEvent.change(screen.getByLabelText('输入食材'), { target: { value: '番茄、鸡蛋，鸡蛋' } })
    fireEvent.click(screen.getByText('开做！'))
    expect(await screen.findByText('番茄炒蛋')).toBeInTheDocument()
    expect(request).toHaveBeenCalledTimes(1)
    expect(request).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ ingredients: ['番茄', '鸡蛋'], allow_extra: false }),
    }))
    first.unmount()
    render(<Ingredient />)
    expect(screen.queryByText('已选食材')).toBeNull()
    fireEvent.click(screen.getByText('沿用上次 · 番茄、鸡蛋'))
    expect(screen.getByLabelText('移除鸡蛋')).toBeEnabled()
    fireEvent.click(screen.getByText('清空'))
    fireEvent.click(screen.getByLabelText('删除上次的食材记录'))
    expect(screen.queryByText(/沿用上次/)).toBeNull()
    expect(store.get('previousIngredients:v1')).toEqual([])
  })

  it.each([Array.from({ length: 21 }, (_, i) => `菜${i}`).join('，'), '菜'.repeat(65)])('keeps an invalid draft visible and avoids an invalid request', text => {
    render(<Ingredient />)
    fireEvent.change(screen.getByLabelText('输入食材'), { target: { value: text } })
    fireEvent.click(screen.getByText('开做！'))
    expect(Taro.showToast).toHaveBeenCalledTimes(1)
    expect(request).not.toHaveBeenCalled()
    expect(screen.getByLabelText('输入食材')).toHaveValue(text)
  })

  it('lets a user retry from an empty local match without inventing a menu', async () => {
    render(<Ingredient />)
    fireEvent.change(screen.getByLabelText('输入食材'), { target: { value: '芦笋' } })
    fireEvent.click(screen.getByText('开做！'))
    expect(await screen.findByText('本地暂无匹配')).toBeInTheDocument()
    expect(screen.queryByText('红烧肉')).toBeNull()
    request.mockResolvedValueOnce({ statusCode: 200, data: { dishes: [{ name: '清炒芦笋' }] } })
    fireEvent.click(screen.getByText('重试'))
    expect(await screen.findByText('清炒芦笋')).toBeInTheDocument()
  })

  it('adds only missing items with the recipe amounts, marks steps and keeps the card open', async () => {
    render(<Ingredient />)
    fireEvent.click(screen.getByText('番茄'))
    fireEvent.click(screen.getByText('允许额外买菜'))
    fireEvent.click(screen.getByText('开做！'))
    fireEvent.click(await screen.findByText('番茄炒蛋'))
    fireEvent.click(screen.getByText(/番茄切块，鸡蛋打散/))
    expect(screen.getByText('已完成 1 / 5 步')).toBeVisible()
    fireEvent.click(screen.getByText('番茄炒蛋'))
    expect(screen.getByText('已完成 1 / 5 步')).not.toBeVisible()
    fireEvent.click(screen.getByText('番茄炒蛋'))
    expect(screen.getByText('已完成 1 / 5 步')).toBeVisible()
    fireEvent.click(screen.getByText('把缺的加入买菜清单'))
    const sheet = within(screen.getByRole('dialog'))
    expect(sheet.getByText('鸡蛋 3个')).toBeInTheDocument()
    expect(sheet.queryByText('番茄 2个')).toBeNull()
    expect(sheet.queryByText('盐 适量')).toBeNull()
    fireEvent.click(sheet.getByText('鸡蛋 3个'))
    expect(sheet.getByText('买齐了')).toBeDisabled()
  })

  it('persists the list between recipe and pantry, copies unchecked items only, and removes a group', () => {
    const page = render(<Recipe />)
    fireEvent.click(screen.getByText('加入买菜清单'))
    fireEvent.click(within(screen.getByRole('dialog')).getByText('番茄 2个'))
    page.unmount()

    render(<Ingredient />)
    fireEvent.click(screen.getByLabelText('买菜清单，5 项待买'))
    const sheet = within(screen.getByRole('dialog'))
    expect(sheet.getByRole('button', { name: '番茄炒蛋，番茄 2个' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(sheet.getByText('复制待买清单（5 项）'))
    const copied = (Taro.setClipboardData as jest.Mock).mock.calls[0][0].data
    expect(copied).toContain('鸡蛋 3个')
    expect(copied).not.toContain('番茄 2个')
    fireEvent.click(sheet.getByText('移除'))
    expect(store.get(SHOPPING_KEY)).toEqual([])
  })

  it('does not duplicate a dish or merge incompatible units across recipes', () => {
    const a = addShoppingGroup([], '菜一', ['面粉 半碗', '面粉 半碗'])
    const b = addShoppingGroup(a, '菜二', ['面粉 200 克'])
    expect(addShoppingGroup(b, '菜一', ['面粉 半碗'])).toBe(b)
    expect(shoppingText(b)).toBe('【菜二】\n面粉 200 克\n\n【菜一】\n面粉 半碗')
    expect(extraShoppingItems(['番茄酱 1勺', '番茄 2个'], ['番茄', '鸡蛋'])).toEqual(['番茄 2个', '鸡蛋'])
  })

  it('keeps one card per dish across initial and subsequent batches', async () => {
    const quick = (names: string[]) => ({ statusCode: 200, data: { dishes: names.map(name => ({ name })) } })
    request.mockResolvedValueOnce(quick(['清炒', '清炒 '])).mockResolvedValueOnce(quick(['清炒', '凉拌', '凉拌']))
      .mockResolvedValueOnce(quick(['凉拌']))
    render(<Ingredient />)
    fireEvent.click(screen.getByText('番茄'))
    fireEvent.click(screen.getByText('开做！'))
    expect(await screen.findByText('清炒')).toBeInTheDocument()
    fireEvent.click(screen.getByText('加载更多 ▼'))
    expect(await screen.findByText('凉拌')).toBeInTheDocument()
    fireEvent.click(screen.getByText('加载更多 ▼'))
    expect(await screen.findByText('暂时没有更多了')).toBeInTheDocument()
    expect(screen.getAllByText('清炒')).toHaveLength(1)
  })
})

it('omits dishes hidden by preferences from both the list and share title', async () => {
  store.set('taste:v1', { avoid: ['虾'] })
  request.mockResolvedValueOnce({ statusCode: 200, data: { dishes: [
    { name: '虾仁炒蛋', summary: '虾和蛋' },
    { name: '青椒炒蛋', summary: '青椒和蛋' },
  ] } })
  render(<Ingredient />)
  fireEvent.change(screen.getByLabelText('输入食材'), { target: { value: '鸡蛋' } })
  fireEvent.click(screen.getByText('开做！'))
  await screen.findByText('青椒炒蛋')
  expect(screen.queryByText('虾仁炒蛋')).toBeNull()
  const callbacks = (Taro.useShareAppMessage as jest.Mock).mock.calls
  const data = callbacks[callbacks.length - 1][0]()
  expect(data.title).toContain('青椒炒蛋')
  expect(data.title).not.toContain('虾')
})
