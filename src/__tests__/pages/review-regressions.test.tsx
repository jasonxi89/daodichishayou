import { fireEvent, render, screen, waitFor, act, within } from '@testing-library/react'
import Taro from '@tarojs/taro'
import { preparePhoto } from '../../services/photo'
import Result from '../../pages/result/result'
import { hasIngredient , getLocalRecipe } from '../../data/recipes'
import { places, PLACE_KEY, inRange } from '../../utils/dining'
import Plan from '../../pages/plan/plan'
import Together from '../../pages/together/together'
import RecipePage from '../../pages/recipe/recipe'
import Ingredient from '../../pages/ingredient/ingredient'
import { readMeals } from '../../utils/mealHistory'
import { readPlan, shoppingIngredients, WEEK_PLAN } from '../../utils/planner'
import { refreshCatalog } from '../../services/kitchen'
import { readShoppingList, addShoppingGroup } from '../../utils/shopping'

const cache = new Map<string, unknown>()
const request = Taro.request as jest.Mock
const page = (params: object) => (Taro.useRouter as jest.Mock).mockReturnValue({ params })
const button = (name: string) => screen.getByRole('button', { name })
const click = (name: string) => fireEvent.click(button(name))
const fill = (placeholder: string, value: string) =>
  fireEvent.change(screen.getByPlaceholderText(placeholder), { target: { value } })
const reply = (data: object, statusCode = 200) => request.mockResolvedValueOnce({ statusCode, data })
const newCatalog = { items: [], muted: [], photos: false, ai: true }
const food = '番茄炒蛋'
const starter = getLocalRecipe(food)!
const card = { ...starter, id: 2, ingredients: starter.ingredients.map((i) => ({ name: i })) }
const lookup = { recipe: card, match: 'exact', related: [] }
beforeEach(() => {
  jest.clearAllMocks()
  cache.clear()
  page({})
  ;(Taro.getStorageSync as jest.Mock).mockImplementation((k) => cache.get(k))
  ;(Taro.setStorageSync as jest.Mock).mockImplementation((k, v) => cache.set(k, v))
  ;(Taro.showModal as jest.Mock).mockImplementation(({ success }) => success?.({ confirm: true }))
  request.mockReset().mockResolvedValue({ statusCode: 503, data: { detail: '服务暂不可用' } })
  const bus = new Map<string, Set<(data: unknown) => void>>()
  ;(Taro.eventCenter.on as jest.Mock).mockImplementation((k, fn) => {
    if (!bus.has(k)) bus.set(k, new Set())
    bus.get(k)?.add(fn)
  })
  ;(Taro.eventCenter.off as jest.Mock).mockImplementation((k, fn) => {
    bus.get(k)?.delete(fn)
  })
  ;(Taro.eventCenter.trigger as jest.Mock).mockImplementation((k, v) => {
    bus.get(k)?.forEach((fn) => fn(v))
  })
})
test('saved 4p plan reopens with correct amounts', () => {
  const r = render(<Plan />)
  click('4人')
  click('帮我配菜')
  click('排三天晚饭')
  const planned = readPlan()
  r.unmount()
  render(<Plan />)
  click('三天合并采购')
  const expected = shoppingIngredients(
    planned.flatMap((d) => d.names).map((n) => getLocalRecipe(n)!),
    4
  )
  const actual = readShoppingList()[0]
  expect(actual.items.map((i) => i.text)).toEqual([...new Set(expected)])
})
test('a disabled recipe must not silently remove a whole day on reopen', async () => {
  cache.set(WEEK_PLAN, [
    { date: '1月1日', people: 2, names: ['番茄炒蛋', '拍黄瓜'] },
    { date: '1月2日', people: 2, names: ['红烧肉', '蒜蓉菠菜'] },
    { date: '1月3日', people: 2, names: ['青椒肉丝', '醋溜白菜'] },
  ])
  reply({ ...newCatalog, muted: ['番茄炒蛋'] })
  await refreshCatalog(true)
  render(<Plan />)
  expect(button('三天合并采购')).toBeDisabled()
})
test('the same meal should not be recorded multiple times by changing people', () => {
  render(<Plan />)
  click('帮我配菜')
  click('就吃这桌')
  click('2人')
  expect(button('已记下')).toBeDisabled()
  expect(readMeals().length).toBe(1)
})
test('recipe progress after refresh', async () => {
  reply({ ...newCatalog })
  await refreshCatalog(true)
  page({ name: food })
  reply(lookup)
  render(<RecipePage />)
  await screen.findByText('做好一步，点一下打勾')
  fireEvent.click(screen.getByText(starter.steps[0]))
  expect(screen.queryByText(/已完成 1/)).not.toBeNull()
  reply({ ...newCatalog })
  await act(async () => {
    await refreshCatalog(true)
  })
  expect(screen.queryByText('加载中...')).toBeNull()
  expect(request.mock.calls.filter((c) => c[0].url.includes('/resolve'))).toHaveLength(1)
  expect(screen.queryByText(/已完成 1/)).not.toBeNull()
})
test('local fallback should return at least one usable dish instead of hiding all', async () => {
  reply({ ...newCatalog })
  await refreshCatalog(true)
  cache.set('taste:v1', { avoid: ['鸡蛋'] })
  render(<Ingredient />)
  const pantry = ['番茄', '鸡蛋', '青椒', '黄瓜']
  fill('输入食材名，如：鸡蛋', pantry.join('、'))
  click('开做！')
  await screen.findByText('暂时连不上，已查本地菜谱')
  expect(screen.getByText('拍黄瓜')).toBeInTheDocument()
  expect(screen.queryByText('番茄炒蛋')).toBeNull()
})
test('multiple open invitations keep owner', async () => {
  page({ kind: 'family' })
  const invite = (id: number) => ({
    kind: 'family',
    owner: 'private-placeholder-group' + id,
    code: 'abc_abc_abc_abc_abc_abc' + id,
    expires_at: new Date(Date.now() + 86400000).toISOString(),
    foods: ['拍黄瓜'],
    orders: [],
    closed: false,
  })
  const oldest = invite(1)
  for (let i = 1; i <= 2; i++) {
    const room = invite(i)
    reply(room)
    const view = render(<Together />)
    click('生成微信邀请')
    await screen.findByText('把邀请发给家人')
    view.unmount()
  }
  page({ kind: 'family', code: oldest.code })
  reply(oldest)
  render(<Together />)
  await waitFor(() => expect(screen.queryByText('正在读取邀请…')).toBeNull())
  expect(screen.queryByText('撤销邀请')).not.toBeNull()
})
test('same day regenerated plan does not accumulate stale purchases', async () => {
  reply({ ...newCatalog })
  await refreshCatalog(true)
  render(<Plan />)
  click('帮我配菜')
  click('排三天晚饭')
  click('三天合并采购')
  click('关闭买菜清单')
  click('重新选')
  click('3道')
  click('帮我配菜')
  click('排三天晚饭')
  click('三天合并采购')
  const next = readShoppingList()[0]
  const expected = shoppingIngredients(
    readPlan()
      .flatMap((d) => d.names)
      .map((n) => getLocalRecipe(n)!),
    2
  )
  const stale = next.items.filter((i) => !expected.includes(i.text))
  expect(stale).toEqual([])
})
test('local fallback updates after publication', async () => {
  reply({ ...newCatalog })
  await refreshCatalog(true)
  render(<Ingredient />)
  fill('输入食材名，如：鸡蛋', '番茄、鸡蛋')
  click('开做！')
  await screen.findByText('暂时连不上，已查本地菜谱')
  fireEvent.click(screen.getByText('番茄炒蛋'))
  const updated = {
    ...card,
    ingredients: [
      { name: '番茄', amount: '9个' },
      { name: '鸡蛋', amount: '3个' },
    ],
    revision: 2,
    steps: ['番茄切块后炒熟', '鸡蛋炒熟后一起混合。'],
    tier: 'reviewed',
  }
  reply({
    ...newCatalog,
    items: [
      {
        id: updated.id,
        builtin_key: updated.name,
        name: updated.name,
        main: updated.main,
        tier: updated.tier,
        aliases: [],
        revision: 2,
        card: updated,
      },
    ],
  })
  await act(async () => {
    await refreshCatalog(true)
  })
  expect(
    within(screen.getByText('番茄炒蛋').closest('.dish-card') as HTMLElement).queryByText('番茄 2个')
  ).toBeNull()
})
test('temporary recipe stays on screen but never shares an unavailable link', async () => {
  reply({ ...newCatalog })
  await refreshCatalog(true)
  const name = '摇摇鸡蛋青椒'
  const missing = { recipe: null, match: 'missing', related: [] }
  page({ name })
  reply(missing)
  const r = render(<RecipePage />)
  await screen.findByText('请 AI 提供试做建议')
  reply({ ...card, name, id: 0, tier: 'temporary', source: 'llm' })
  click('请 AI 提供试做建议')
  await screen.findByText('AI 生成 · 未试做')
  reply({ ...newCatalog, photos: true })
  await act(async () => {
    await refreshCatalog(true)
  })
  expect(screen.getByText('AI 生成 · 未试做')).toBeInTheDocument()
  expect(screen.queryByText('分享菜谱给朋友')).toBeNull()
  const c = (Taro.useShareAppMessage as jest.Mock).mock.calls
  expect(c[c.length - 1][0]().path).toBe('/pages/index/index')
  r.unmount()
})

test('4-person shopping uses plan servings and canonical labelling of common units', () => {
  const dishes = [3, 5, 1].map((n, i) => ({
    ...starter,
    servings: 3,
    ingredients: [` 鸡蛋 ${n}个 `, i ? '猪肉 150克' : '猪肉 300g', i ? '水 60ml' : '水 30毫升'],
  }))
  expect(shoppingIngredients(dishes, 1)).toEqual(['鸡蛋 3个', '猪肉 200克', '水 50毫升'])
  expect(shoppingIngredients(dishes, 0)).toEqual([])
  expect(
    addShoppingGroup([{ name: '菜', items: [{ text: '油', checked: true }] }], '菜', ['油'])[0].items[0].checked
  ).toBe(false)
})

test('ingredient aliases tolerate full width separators and do not read prototype members', () => {
  expect(hasIngredient(new Set(['鸡翅']), '鸡腿／鸡翅')).toBe(true)
  expect(hasIngredient(new Set(['嫩豆腐']), '豆腐')).toBe(true)
  expect(hasIngredient(new Set(['番茄']), '西红柿')).toBe(true)
  expect(hasIngredient(new Set(['鸡蛋']), 'constructor')).toBe(false)
  expect(getLocalRecipe('自制豆腐')?.name).toBe('家常煎豆腐')
})

test('missing storage never makes an old custom result publicly searchable', () => {
  const data = {
    category: '私房',
    foods: ['秘密菜单'],
    pool: ['秘密菜单'],
    drawIndex: 1,
    ts: Date.now(),
    servings: 1,
  }
  ;(Taro.getStorageSync as jest.Mock).mockImplementation((k) => {
    if (k === 'customFoodList') throw Error('storage error')
    return k === 'lastDrawResult' ? data : undefined
  })
  render(<Result />)
  const calls = (Taro.useLoad as jest.Mock).mock.calls
  act(() => calls[calls.length - 1][0]({}))
  click('查看秘密菜单的菜谱')
  expect(Taro.navigateTo).toHaveBeenCalledWith(
    expect.objectContaining({ url: expect.stringContaining('private=1') })
  )
})

test('a malformed price or point cannot poison the local sort and known exclusions win', () => {
  cache.set(PLACE_KEY, [{ name: '楼下', dish: '', id: '1', price: Infinity, walk: 11, lat: NaN, lng: 22 }])
  const [p] = places()
  expect(p).not.toHaveProperty('lat')
  expect(p.price).toBeNull()
  expect(inRange(p, 20, 5)).toBe('太远')
})

test('a slow successful poll is not superseded by the next tick and pause prevents requests', async () => {
  jest.useFakeTimers()
  try {
    const code = 'abcdefghijklmnopqrstuvwxyz1234'
    page({ code })
    request.mockImplementation(
      () =>
        new Promise((resolve) =>
          setTimeout(
            () => resolve({ statusCode: 200, data: { kind: 'duo', foods: ['面条'], closed: false } }),
            11000
          )
        )
    )
    const view = render(<Together />)
    await act(async () => {
      await jest.advanceTimersByTimeAsync(11500)
    })
    expect(screen.getByText('面条')).toBeInTheDocument()
    expect(request).toHaveBeenCalledTimes(1)
    const hooks = (Taro.onAppHide as jest.Mock).mock.calls
    act(() => hooks[hooks.length - 1][0]())
    await act(async () => {
      await jest.advanceTimersByTimeAsync(32000)
    })
    expect(request).toHaveBeenCalledTimes(1)
    view.unmount()
  } finally {
    jest.useRealTimers()
  }
})

test('same-screen guests and the person confirming the order have separate selections', () => {
  page({ kind: 'family' })
  cache.set('invitationFoods', ['黄瓜', '菠菜'])
  render(<Together />)
  click('同屏点菜')
  click('菠菜')
  click('记下，请下一位点')
  click('采用点单')
  expect(button('记下，请下一位点')).toBeDisabled()
  expect(button('确认菜单')).toBeEnabled()
})

test('oversize photos retry at lower resolution without reading the original bytes', async () => {
  const image = {
    width: 640,
    height: 840,
    onload: () => undefined,
    set src(v: string) {
      if (v) this.onload()
    },
  }
  const canvas = { createImage: () => image, getContext: () => ({ fillRect: jest.fn(), drawImage: jest.fn() }) }
  ;(Taro.createSelectorQuery as jest.Mock).mockReturnValueOnce({
    select: () => ({ fields: () => ({ exec: (cb) => cb([{ node: canvas }]) }) }),
  })
  ;(Taro.canvasToTempFilePath as jest.Mock).mockResolvedValue({ tempFilePath: 'converted.jpg' })
  const readFile = jest.fn()
  ;(Taro.getFileSystemManager as jest.Mock).mockReturnValueOnce({
    getFileInfo: ({ success }) => success({ size: 900000 }),
    readFile,
  })
  await expect(preparePhoto('screen.png')).rejects.toThrow('过大')
  expect(Taro.canvasToTempFilePath).toHaveBeenCalledTimes(2)
  expect(readFile).not.toHaveBeenCalled()
})
