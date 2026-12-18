import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import Taro from '@tarojs/taro'
import Places from '../../pages/places/places'
import Together from '../../pages/together/together'
import Plan from '../../pages/plan/plan'
import Taste from '../../pages/taste/taste'
import RecipePage from '../../pages/recipe/recipe'
import PhotoPicker from '../../pages/ingredient/PhotoPicker'
import { places } from '../../utils/dining'
import { readMeals } from '../../utils/mealHistory'
import { familyPlan, FAMILY_PLAN, readRemainder, readPlan } from '../../utils/planner'
import { readTaste } from '../../utils/taste'
import { refreshCatalog } from '../../services/kitchen'

const cache = new Map<string, unknown>()
const request = Taro.request as jest.Mock
const router = Taro.useRouter as jest.Mock
const toast = Taro.showToast as jest.Mock
const media = Taro.chooseMedia as jest.Mock
const mockDialog = Taro.showModal as jest.Mock
const chooseLocation = Taro.chooseLocation as jest.Mock
const getLocation = Taro.getLocation as jest.Mock
const storage = Taro.setStorageSync as jest.Mock
const clipboard = Taro.setClipboardData as jest.Mock
const page = (params: object) => router.mockReturnValue({ params })
const button = (name: string) => screen.getByRole('button', { name })
const click = (name: string) => fireEvent.click(button(name))
const fill = (placeholder: string, value: string) =>
  fireEvent.change(screen.getByPlaceholderText(placeholder), { target: { value } })
const reply = (data: object, statusCode = 200) => request.mockResolvedValueOnce({ statusCode, data })
const catalog = async (photos = false, ai = false) => {
  reply({ items: [], muted: [], photos, ai })
  await refreshCatalog(true)
  request.mockClear()
}

beforeEach(() => {
  jest.clearAllMocks()
  cache.clear()
  page({})
  const get = Taro.getStorageSync as jest.Mock
  get.mockImplementation((k) => cache.get(k))
  storage.mockImplementation((k, v) => cache.set(k, v))
  mockDialog.mockImplementation(({ success }) => success?.({ confirm: true }))
  request.mockReset().mockResolvedValue({ statusCode: 503, data: { detail: '服务暂不可用' } })
})

describe('常吃的店', () => {
  test('name alone persists locally, with no location, backend or food entry', () => {
    const first = render(<Places />)
    click('＋ 记一家')
    click('保存店铺')
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: '请先填写店名' }))
    fill('店名', '  楼下的面馆  ')
    click('保存店铺')
    expect(places()).toEqual([
      { id: expect.any(String), name: '楼下的面馆', dish: '', price: null, walk: null },
    ])
    first.unmount()
    render(<Places />)
    expect(screen.getByText('楼下的面馆')).toBeInTheDocument()
    expect(screen.queryByText('选起点看距离')).not.toBeInTheDocument()
    click('≤ 20')
    expect(button('待确认')).toBeDisabled()
    click('恢复候选，保留口味偏好')
    click('从 1 个选项中抽')
    expect(screen.queryByText('复制菜名')).not.toBeInTheDocument()
    click('就这家')
    expect(readMeals()).toHaveLength(0)
    click('‹ 回到常吃清单')
    expect(button('上次吃过')).toBeDisabled()
    click('编辑')
    click('删除')
    expect(places()).toHaveLength(0)
    expect(request).not.toHaveBeenCalled()
    expect(chooseLocation).not.toHaveBeenCalled()
    expect(getLocation).not.toHaveBeenCalled()
    expect(clipboard).not.toHaveBeenCalled()
  })
  test('prefill the drawn dish, accept decimals and stay usable after location denial', () => {
    page({ food: encodeURIComponent('汤面') })
    chooseLocation.mockImplementationOnce(({ fail }) => fail())
    render(<Places />)
    click('＋ 记一家')
    expect(screen.getByPlaceholderText('常点的菜')).toHaveValue('汤面')
    click('＋ 从微信地图标记位置（可选）')
    fill('店名', '面馆')
    fill('人均价格（元）', '19.')
    fill('人均价格（元）', '19.5')
    fill('单程步行（分钟）', '6')
    click('保存店铺')
    expect(places()[0]).toMatchObject({ price: 19.5, walk: 6 })
    click('≤ 5')
    expect(button('太远')).toBeDisabled()
    click('≤ 10')
    click('从 1 个选项中抽')
    click('复制菜名')
    expect(clipboard.mock.calls[0][0].data).toBe('汤面')
    click('就这家')
    expect(readMeals()[0].foods).toEqual(['汤面'])
    expect(JSON.stringify(readMeals())).not.toContain('面馆')
    expect(getLocation).not.toHaveBeenCalled()
    expect(request).not.toHaveBeenCalled()
  })
  test('map coordinates are optional, sortable and removable without dropping the store', () => {
    chooseLocation.mockImplementationOnce(({ success }) =>
      success({ name: '小馆', address: '门口', latitude: 30, longitude: 120 })
    )
    chooseLocation.mockImplementationOnce(({ success }) => success({ latitude: 30.001, longitude: 120 }))
    render(<Places />)
    click('＋ 记一家')
    click('＋ 从微信地图标记位置（可选）')
    click('保存店铺')
    expect(getLocation).not.toHaveBeenCalled()
    click('选起点看距离')
    expect(screen.getByText(/直线 111 米/)).toBeInTheDocument()
    expect(places()[0]).toMatchObject({ lat: 30, lng: 120 })
    click('编辑')
    click('去掉位置')
    click('保存店铺')
    expect(places()[0].name).toBe('小馆')
    expect(places()[0]).not.toHaveProperty('address')
    expect(places()[0]).not.toHaveProperty('lat')
    expect(places()[0]).not.toHaveProperty('lng')
    expect(request).not.toHaveBeenCalled()
  })
  test('storage errors keep draft fields and never show a false success', () => {
    render(<Places />)
    click('＋ 记一家')
    fill('店名', '我的店')
    storage.mockImplementationOnce(() => {
      throw Error('full')
    })
    click('保存店铺')
    expect(screen.getByPlaceholderText('店名')).toHaveValue('我的店')
    expect(places()).toHaveLength(0)
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: expect.stringMatching(/本机空间/) }))
  })
})

describe('一起定和家庭点菜单', () => {
  test('empty filtered pool does not resurrect the default list, then two local votes exclude both dishes', () => {
    cache.set('invitationFoods', [])
    render(<Together />)
    expect(button('同屏轮流选')).toBeDisabled()
    fill('自填菜名，用顿号隔开', '米饭、面条')
    click('换成这些')
    click('不吃米饭')
    click('同屏轮流选')
    expect(screen.queryByText('米饭')).not.toBeInTheDocument()
    click('换我来选')
    expect(button('不吃米饭')).toHaveAttribute('aria-pressed', 'false')
    click('不吃面条')
    click('看看共同选择')
    expect(screen.getByText('这组没有共同选择')).toBeInTheDocument()
    expect(request).not.toHaveBeenCalled()
  })
  test('family orders aggregate totals before confirmation and prefill a five-person shopping plan', () => {
    page({ kind: 'family' })
    cache.set('invitationFoods', ['青椒炒蛋', '拍黄瓜'])
    const first = render(<Together />)
    click('同屏点菜')
    click('青椒炒蛋')
    click('＋')
    click('＋')
    click('＋')
    click('＋')
    click('记下，请下一位点')
    expect(screen.getByText(/5 人想吃/)).toBeInTheDocument()
    click('采用点单')
    click('确认菜单')
    fill('输入昵称，顿号分隔，仅本机', '小李')
    click('抽一位掌勺')
    expect(screen.getByText('今天由小李掌勺')).toBeInTheDocument()
    click('备料清单')
    expect(familyPlan()).toEqual({ names: ['青椒炒蛋'], people: 5 })
    first.unmount()
    page({ from: 'family' })
    render(<Plan />)
    expect(button('5人')).toHaveAttribute('aria-pressed', 'true')
    click('增加一人')
    click('加入买菜清单')
    expect(screen.getByText('6人桌 · 青椒炒蛋')).toBeInTheDocument()
    expect(request).not.toHaveBeenCalled()
  })
  test('sharing exposes only invitation code and retains owner authorization for revocation', async () => {
    const code = 'abcd_1234_efgh_5678_90'
    const result = {
      kind: 'duo',
      owner: 'not-shared',
      code,
      foods: ['面条', '米饭'],
      expires_at: new Date(Date.now() + 3600000).toISOString(),
      closed: false,
    }
    cache.set('invitationFoods', result.foods)
    reply(result)
    // The create response already includes the first room state.
    render(<Together />)
    click('不吃面条')
    click('生成微信邀请')
    await screen.findByText('把邀请发给朋友')
    const callbacks = (Taro.useShareAppMessage as jest.Mock).mock.calls
    const path = callbacks[callbacks.length - 1][0]().path
    expect(path).toBe('/pages/together/together?kind=duo&code=' + code)
    const sent = request.mock.calls[0][0].data
    expect(sent.foods.slice().sort()).toEqual([...result.foods].sort())
    expect(sent).toEqual({
      kind: 'duo',
      foods: sent.foods,
      votes: sent.foods.map((food: string) => (food === '面条' ? -1 : 0)),
    })
    reply({ revoked: true })
    click('撤销邀请')
    await screen.findByText('同屏轮流选')
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'DELETE',
        header: expect.objectContaining({ 'X-Meal-Key': 'not-shared' }),
      })
    )
  })
  test('failed guest read can retry without revealing individual votes', async () => {
    page({ code: 'abcdefgh_abcdefgh_abcdefgh' })
    reply({ detail: '连接失败' }, 503)
    render(<Together />)
    await screen.findByText('重试')
    reply({ kind: 'duo', foods: ['面条'], closed: true, result: ['面条'] })
    click('重试')
    await screen.findByText('看面条的做法 ›')
  })
})

test('table respects the locked main, saves a leftover and generates a shopping list', () => {
  render(<Plan />)
  for (const n of ['番茄', '鸡蛋', '青椒', '黄瓜', '一定用青椒', '帮我配菜']) click(n)
  click('保留青椒炒蛋')
  click('换未保留的菜')
  expect(button('保留青椒炒蛋')).toHaveTextContent('已保留')
  click('记下明天还想用的食材')
  click('黄瓜')
  click('存到明天')
  expect(readRemainder().names).toEqual(['黄瓜'])
  click('重新选')
  click('清空')
  click('一荤一素')
  click('帮我配菜')
  click('排三天晚饭')
  expect(readPlan()).toHaveLength(3)
  click('三天合并采购')
  expect(button('关闭买菜清单')).toBeInTheDocument()
  expect(request).not.toHaveBeenCalled()
})

test('unknown family dishes require consent, and do not receive invented quantities', () => {
  cache.set(FAMILY_PLAN, { names: ['我家私房小炒'], people: 2 })
  page({ from: 'family' })
  render(<Plan />)
  expect(button('加入买菜清单')).toBeDisabled()
  click('看做法')
  expect(Taro.navigateTo).toHaveBeenCalledWith(
    expect.objectContaining({ url: expect.stringContaining('private=1') })
  )
  expect(request).not.toHaveBeenCalled()
})

test('preferences are reversible and less frequent conflicts with favorites', () => {
  render(<Taste />)
  fill('输入一道菜或一种食材', '蒸蛋')
  click('＋ 收藏')
  expect(readTaste().likes).toContain('蒸蛋')
  fill('输入一道菜或一种食材', '蒸蛋')
  click('少推荐')
  expect(readTaste().likes).toEqual([])
  expect(readTaste().less).toContain('蒸蛋')
  click('取消以后少推荐中的蒸蛋')
  expect(readTaste().less).toEqual([])
  expect(request).not.toHaveBeenCalled()
})

test('old API fuzzy matches and malformed data cannot masquerade as the requested recipe', async () => {
  page({ name: '荷叶鸡' })
  reply({ items: [{ name: '荷叶鸡蘸酱', ingredients_text: '白糖 酱油', steps_json: '["搅拌均匀"]' }] })
  render(<RecipePage />)
  await screen.findByText('暂无菜谱')
  expect(screen.queryByText('搅拌均匀')).not.toBeInTheDocument()
})

test('no private lookup until opt-in, related items keep their own titles, AI is explicit and marked', async () => {
  await catalog(false, true)
  page({ name: '家人的秘方', private: '1' })
  render(<RecipePage />)
  await screen.findByText('暂无菜谱')
  expect(request).not.toHaveBeenCalled()
  reply({ match: 'related', recipe: null, related: [{ id: 9, name: '家人的秘方蘸酱' }] })
  click('同意将此菜名发送给菜谱服务查询')
  await screen.findByText('家人的秘方蘸酱 ›')
  expect(request).toHaveBeenCalledTimes(1)
  reply({
    id: 0,
    tier: 'temporary',
    name: '家人的秘方',
    source: 'llm',
    ingredients: [{ name: '白菜', amount: '1颗' }],
    steps: ['洗干净', '炒熟'],
    servings: 2,
  })
  click('请 AI 提供试做建议')
  await screen.findByText('AI 生成 · 未试做')
  expect(request.mock.calls[1][0].data).toEqual({ name: '家人的秘方' })
  reply({ ok: true })
  click('用量不准')
  await screen.findByText(/已收到/)
  expect(request.mock.calls[2][0].data).toEqual({ kind: 'wrong_amount', recipe_id: 0, name: '家人的秘方' })
})

test('photos default off and a rejection prevents compression or upload', async () => {
  await catalog()
  const first = render(<PhotoPicker onAdd={jest.fn()} />)
  expect(screen.queryByText('拍照选食材')).not.toBeInTheDocument()
  first.unmount()
  await catalog(true)
  media.mockResolvedValueOnce({ tempFiles: [{ tempFilePath: 'local' }] })
  mockDialog.mockResolvedValueOnce({ confirm: false })
  render(<PhotoPicker onAdd={jest.fn()} />)
  click('拍照选食材')
  await waitFor(() => expect(mockDialog).toHaveBeenCalled())
  expect(Taro.compressImage).not.toHaveBeenCalled()
  expect(request).not.toHaveBeenCalled()
})

test('one permitted photo returns only the ingredients the user keeps', async () => {
  await catalog(true)
  media.mockResolvedValueOnce({ tempFiles: [{ tempFilePath: 'local' }] })
  mockDialog.mockResolvedValueOnce({ confirm: true })
  const image = {
    width: 2200,
    height: 1100,
    onload: () => undefined,
    set src(value: string) {
      if (value) this.onload()
    },
  }
  const canvas = { createImage: () => image, getContext: () => ({ fillRect: jest.fn(), drawImage: jest.fn() }) }
  ;(Taro.createSelectorQuery as jest.Mock).mockReturnValueOnce({
    select: () => ({ fields: () => ({ exec: (cb) => cb([{ node: canvas }]) }) }),
  })
  ;(Taro.canvasToTempFilePath as jest.Mock).mockResolvedValueOnce({ tempFilePath: 'output.jpg' })
  ;(Taro.getFileSystemManager as jest.Mock).mockReturnValueOnce({
    getFileInfo: ({ success }) => success({ size: 24999 }),
    readFile: ({ success }) => success({ data: '/9j/dGVzdP/Z' }),
  })
  reply({ ingredients: ['番茄', '鸡蛋', '番茄'] })
  const add = jest.fn().mockReturnValue(true)
  render(<PhotoPicker onAdd={add} />)
  click('拍照选食材')
  await screen.findByText('请核对食材')
  expect(media).toHaveBeenCalledWith(expect.objectContaining({ count: 1 }))
  expect(request.mock.calls[0][0].data).toEqual({ jpeg: '/9j/dGVzdP/Z' })
  expect(Taro.canvasToTempFilePath).toHaveBeenCalledWith(
    expect.objectContaining({ fileType: 'jpg', width: 1024, height: 512 })
  )
  expect(add).not.toHaveBeenCalled()
  click('鸡蛋')
  click('加入选中的 1 种')
  expect(add).toHaveBeenCalledWith(['番茄'])
})

test('duplicate stores do not duplicate a dish, but another dish at the same store is allowed', () => {
  render(<Places />)
  click('＋ 记一家')
  fill('店名', '面馆')
  fill('常点的菜', '牛肉面')
  click('保存店铺')
  click('＋ 记一家')
  fill('店名', '面馆')
  fill('常点的菜', '牛肉面')
  click('保存店铺')
  expect(places()).toHaveLength(1)
  fill('常点的菜', '凉面')
  click('保存店铺')
  expect(places()).toHaveLength(2)
  click('从 2 个选项中抽')
  expect(button('换一家')).toBeDisabled()
  expect(request).not.toHaveBeenCalled()
})
