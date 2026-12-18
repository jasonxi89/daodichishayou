import Taro from '@tarojs/taro'
import {
  availableFoods, confirmMeal, HISTORY_CHANGED, HISTORY_LIMIT, type Meal, readMeals, saveMeals,
} from '../../utils/mealHistory'
import { readSharedFoods, shareMenu, swapDish } from '../../utils/menu'
import { HOME_PAGE, RESULT_PAGE } from '../../utils/drawContract'
import { splitNames } from '../../utils/localData'

const draw = { foods: ['红烧肉'], pool: ['红烧肉', '番茄炒蛋'], category: '家常', servings: 1, ts: 1, drawIndex: 1 }
const meals: Meal[] = ['面', '饭', '鱼', '虾'].map((name, i) => ({
  id: String(i), ts: 100 - i, category: '私藏', foods: [name],
}))

describe('personal menus and selection', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    ;(Taro.getStorageSync as jest.Mock).mockReturnValue([])
  })

  it('keeps only valid meals, even after an upgrade or a failed read', () => {
    ;(Taro.getStorageSync as jest.Mock)
      .mockReturnValueOnce([null, {}, { ...meals[0], foods: [''] }, { ...meals[1], foods: [1] }, meals[3]])
      .mockImplementationOnce(() => { throw new Error('unavailable') })
    expect(readMeals()).toEqual([meals[3]])
    expect(readMeals()).toEqual([])
  })

  it('edits an existing decision without changing earlier meals or counting it twice', () => {
    const stored = [ { ...meals[0], id: '1:1' }, meals[1] ]
    ;(Taro.getStorageSync as jest.Mock).mockReturnValue(stored)
    expect(confirmMeal(draw, ['番茄炒蛋'])).toBe(true)
    const expected = [expect.objectContaining({ id: '1:1', foods: ['番茄炒蛋'] }), meals[1]]
    expect(Taro.setStorageSync).toHaveBeenCalledWith('mealHistory:v1', expected)
    expect(Taro.eventCenter.trigger).toHaveBeenCalledWith(HISTORY_CHANGED, expected)
  })

  it('keeps only the newest records and only informs tabs after a successful save', () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ ...meals[0], id: String(i) }))
    saveMeals(many)
    expect(Taro.setStorageSync).toHaveBeenCalledWith('mealHistory:v1', many.slice(0, HISTORY_LIMIT))
    ;(Taro.setStorageSync as jest.Mock).mockImplementationOnce(() => { throw new Error('failed') })
    expect(saveMeals([])).toBe(false)
    expect(Taro.eventCenter.trigger).toHaveBeenCalledTimes(1)
  })

  it('excludes only the three latest confirmed meals and never relaxes the filter silently', () => {
    const pool = ['面', '饭', '鱼', '虾', '虾 ', '饭']
    expect(availableFoods(pool, meals, false)).toEqual(['面', '饭', '鱼', '虾'])
    expect(availableFoods(pool, meals, true)).toEqual(['虾'])
    expect(availableFoods(['面', '鱼'], meals, true)).toEqual([])
  })

  it('normalizes a pasted list without breaking spaces inside names', () => {
    expect(splitNames(' 小馆 A ，鱼、鱼; 牛肉面\n饭, ；\t虾')).toEqual(['小馆 A', '鱼', '牛肉面', '饭', '虾'])
  })

  it('does not mutate a menu or swap a slot that does not exist', () => {
    const menu = { foods: ['面'], seen: ['面'] }
    expect(swapDish(menu, 2, ['面', '饭'], .7)).toBe(menu)
    expect(swapDish(menu, 0, ['面'], .7)).toBe(menu)
    const next = swapDish(menu, 0, ['面', '饭'], .7)
    expect(next.foods).toEqual(['饭'])
    expect(next.undo).toEqual(menu)
  })

  it('round trips a shared menu and handles a pre-decoded query with special characters', () => {
    const foods = ['100% 鲜榨', '饭 & 汤', '辣?#/面']
    const { path } = shareMenu(foods)
    expect(path).toContain(RESULT_PAGE)
    const query = path.split('?menu=')[1]
    expect(readSharedFoods(query)).toEqual(foods)
    expect(readSharedFoods(decodeURIComponent(query))).toEqual(foods)
    expect(readSharedFoods('bad%')).toBeNull()
    expect(readSharedFoods('["",12]')).toBeNull()
    expect(readSharedFoods(JSON.stringify(Array(11).fill('菜')))).toBeNull()
    expect(shareMenu(['番茄'.repeat(70)]).path).toBe(HOME_PAGE)
  })
})
