import Taro from '@tarojs/taro'
import { foodForMeal } from '../../data/defaultFoods'
import recipes, {
  cookingRecipes,
  getLocalRecipe,
  findLocalRecipesByIngredients,
  type Recipe,
} from '../../data/recipes'
import { refreshCatalog, credit } from '../../services/kitchen'
import { sharedChoices, rollTogether, gatherOrders } from '../../utils/chooseTogether'
import { distance, inRange, places, orderFood, takeawayAvailable } from '../../utils/dining'
import {
  tableOptions,
  threeDays,
  shoppingIngredients,
  additions,
  readPlan,
  WEEK_PLAN,
  familyPlan,
  FAMILY_PLAN,
  readRemainder,
  saveRemainder,
  type Conditions,
} from '../../utils/planner'
import { allowed, ordered, readTaste, weight } from '../../utils/taste'

const cache = new Map<string, unknown>()
const request = Taro.request as jest.Mock
const empty = { items: [], muted: [], photos: false, ai: false }
const apply = async (menu: unknown) => {
  request.mockResolvedValueOnce({ statusCode: 200, data: menu })
  await refreshCatalog(true)
}
beforeEach(async () => {
  jest.clearAllMocks()
  cache.clear()
  const get = Taro.getStorageSync as jest.Mock
  const set = Taro.setStorageSync as jest.Mock
  get.mockImplementation((key) => cache.get(key))
  set.mockImplementation((key, value) => cache.set(key, value))
  await apply(empty)
})

const defaults = (): Conditions => ({
  count: 2,
  pantry: [],
  must: [],
  extra: false,
  locks: [],
  taste: readTaste(),
})

test('all 109 default names have usable namesake recipes offline', () => {
  const names = new Set(['早饭', '午饭', '晚饭', '点心', '夜宵'].flatMap(foodForMeal))
  expect(names.size).toBe(109)
  expect(Object.keys(recipes)).toHaveLength(150)
  for (const name of names) {
    const recipe = getLocalRecipe(name)!
    expect(recipe.name).toBe(name)
    expect(recipe.steps.length).toBeGreaterThanOrEqual(2)
    expect(recipe.main.length).toBeGreaterThan(0)
    expect(credit(recipe)).toMatch(/未试做/)
    expect(recipe.servings).toBeGreaterThan(0)
    expect(recipe.minutes).toBeGreaterThan(0)
  }
  expect(getLocalRecipe('__proto__')).toBeNull()
  expect(getLocalRecipe('烤肉')!.name).toBe('烤肉')
})

test('published edits replace the shopping plan, never duplicate an alias or revive a retired builtin', async () => {
  const card = {
    id: 81,
    name: '番茄炒蛋',
    role: '主菜',
    servings: 4,
    minutes: 22,
    tier: 'reviewed',
    source: 'editor',
    ingredients: [
      { name: '番茄', amount: '4个' },
      { name: '鸡蛋', amount: '8个' },
    ],
    main: ['番茄', '鸡蛋'],
    steps: ['切块', '炒熟'],
  }
  const item = { ...card, revision: 4, aliases: ['西红柿炒蛋'], builtin_key: '番茄炒蛋', card }
  await apply({ ...empty, muted: ['蒸蛋'], items: [item] })
  expect(getLocalRecipe('蒸蛋')).toBeNull()
  expect(getLocalRecipe('西红柿炒蛋')).toBe(getLocalRecipe('番茄炒蛋'))
  expect(cookingRecipes().filter((r) => r.name === '番茄炒蛋')).toHaveLength(1)
  expect(findLocalRecipesByIngredients(['番茄', '鸡蛋'])[0]).toMatchObject({ minutes: 22, servings: 4 })
  const matched = tableOptions({ ...defaults(), locks: ['番茄炒蛋', '拍黄瓜'] })
  expect(matched[0].minutes).toBe(22 + recipes.拍黄瓜.minutes!)
  expect(shoppingIngredients([getLocalRecipe('番茄炒蛋')!], 2)).toEqual(['番茄 2个', '鸡蛋 4个'])
  await apply({ ...empty, items: [{ ...item, card: { ...card, tier: 'temporary' } }] })
  expect(getLocalRecipe('番茄炒蛋')).toMatchObject({source:'builtin'})
  await apply({ items: [], muted: 123 })
  expect(getLocalRecipe('番茄炒蛋')).toMatchObject({source:'builtin'})
})

test('respect today, long-term avoid and weight changes, reset only transient choices tomorrow', () => {
  const day = new Date()
  cache.set('taste:v1', {
    day: day.toDateString(),
    today: ['菜A'],
    recent: ['菜B'],
    less: ['菜C'],
    likes: ['菜D'],
    avoid: ['虾'],
  })
  const taste = readTaste()
  expect(allowed(taste, '菜A')).toBe(false)
  expect(allowed(taste, '菜B')).toBe(false)
  expect(allowed(taste, '炒饭', ['虾仁 100克'])).toBe(false)
  expect(allowed(taste, '菜B', [], new Date(day.getTime() + 86400000))).toBe(true)
  expect(weight(taste, '菜C')).toBeLessThan(weight(taste, '菜A'))
  expect(ordered(['菜A', '菜C', '菜D'], taste, () => 0.5)).toEqual(['菜D', '菜A', '菜C'])
  cache.set('taste:v1', { ...taste, day: 'old' })
  expect(readTaste()).toMatchObject({ today: [], recent: [], avoid: ['虾'] })
})

test('a no always wins, both yes precede a single yes and ties are random without replacement', () => {
  const winners = sharedChoices(['A', 'B', 'C', 'D', 'E'], [-1, 1, 0, 1, 1], [1, 0, 0, -1, 1])
  expect(winners.map((r) => r.name)).toEqual(['E', 'B', 'C'])
  expect(rollTogether(winners, [])).toBe('E')
  expect(rollTogether(winners, ['E'])).toBe('B')
  expect(rollTogether(sharedChoices(['A', 'B'], [], []), [], 0.9)).toBe('B')
  expect(rollTogether(sharedChoices(['A', 'B'], [-1, 1], [1, -1]), [])).toBeUndefined()
  expect(
    gatherOrders([
      { foods: ['A', 'B'], people: 2 },
      { foods: ['B'], people: 1 },
    ])
  ).toEqual([
    { name: 'A', people: 2 },
    { name: 'B', people: 3 },
  ])
})

test('unknown price and walk stay unknown with filters, external takeaway falls back to copying the dish', () => {
  const p = { id: '1', name: '面馆', dish: '牛肉面', price: null, walk: null }
  expect(places()).toEqual([])
  expect(inRange(p, 0, 0)).toBe('')
  expect(inRange(p, 20, 0)).toBe('待确认')
  expect(inRange({ ...p, price: 21 }, 20, 0)).toBe('超预算')
  expect(inRange({ ...p, walk: 6 }, 0, 5)).toBe('太远')
  expect(distance(0, 0, 0, 0.001)).toBe(111)
  expect(takeawayAvailable).toBe(false)
  orderFood(p.dish)
  expect(Taro.setClipboardData).toHaveBeenCalledWith(expect.objectContaining({ data: p.dish }))
  expect(Taro.navigateToMiniProgram).not.toHaveBeenCalled()
})

test('one extra ingredient counts once across the whole table and the locks stay put', () => {
  const locked = {
    ...defaults(),
    count: 3,
    pantry: ['鸡蛋', '黄瓜'],
    must: ['鸡蛋', '黄瓜'],
    locks: ['番茄炒蛋', '拍黄瓜', '番茄蛋花汤'],
  }
  expect(tableOptions(locked)).toEqual([])
  const found = tableOptions({ ...locked, extra: true })
  expect(found).toHaveLength(1)
  expect(found[0]).toMatchObject({ names: locked.locks, missing: ['番茄'] })
  expect(tableOptions({ ...locked, extra: true, maxTime: 1 })).toEqual([])
  expect(tableOptions({ ...locked, extra: true, pantry: ['黄瓜'] })).toEqual([])
  expect(tableOptions({ ...locked, extra: true, taste: { ...readTaste(), avoid: ['番茄'] } })).toEqual([])
  expect(tableOptions({ ...defaults(), pantry: ['茴香'], must: ['茴香'], extra: true })).toEqual([])
  expect(additions(['鸡蛋'], readTaste()).find((v) => v.name === '青椒')?.foods).toContain('青椒炒蛋')
})

test('one meat and one vegetable, changing sides and planning future days respect the table', () => {
  const pair = { ...defaults(), paired: true, locks: ['番茄炒蛋', '拍黄瓜'] }
  expect(tableOptions(pair)).toHaveLength(1)
  expect(tableOptions({ ...pair, locks: ['番茄炒蛋', '煎蛋'] })).toHaveLength(0)
  const options = tableOptions({ ...defaults(), paired: true })
  const days = threeDays(options[0], options, 3)
  expect(days).toHaveLength(3)
  expect(new Set(days.flatMap((d) => d.names)).size).toBe(6)
  cache.set(WEEK_PLAN, days)
  expect(readPlan()).toEqual(days)
  cache.set(FAMILY_PLAN, { names: ['番茄炒蛋', '拍黄瓜'], people: 5 })
  expect(familyPlan()).toMatchObject({ people: 5 })
})

test('shopping only combines known amounts of the same unit, and rounds whole eggs after merging', () => {
  const a: Recipe = {
    name: 'A',
    summary: '',
    steps: [],
    servings: 2,
    ingredients: ['鸡蛋 1个', '盐 2克', '水 半碗'],
  }
  const b: Recipe = { ...a, name: 'B', ingredients: ['鸡蛋 1个', '盐 1勺', '盐 1克', '葱 适量'] }
  const c: Recipe = { ...a, name: 'C', servings: undefined, ingredients: ['米 30克'] }
  expect(shoppingIngredients([a, b, c], 1)).toEqual([
    '鸡蛋 1个',
    '盐 1.5克',
    '盐 0.5勺',
    'A · 水 半碗',
    'B · 葱 适量',
    'C · 米 30克',
  ])
})

test('a leftover note is local, rolls over a month end and expires after tomorrow', () => {
  const start = new Date(2026, 11, 31, 23, 58)
  saveRemainder(['白菜', '白菜'], start)
  expect(readRemainder(start)).toEqual({ names: ['白菜'], today: false })
  expect(readRemainder(new Date(2027, 0, 1, 23, 59))).toEqual({ names: ['白菜'], today: true })
  expect(readRemainder(new Date(2027, 0, 2, 0, 0)).names).toEqual([])
  expect(request).toHaveBeenCalledTimes(1) // only catalog setup
})
