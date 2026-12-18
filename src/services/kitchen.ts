import Taro from '@tarojs/taro'
import { useEffect, useState } from 'react'
import type { Recipe, LocalRecipe } from '../data/recipes'
import { readLocal, writeLocal } from '../utils/localData'

export type DishInfo = {
  id: number
  name: string
  revision: number
  main: string[]
  tier: string
  aliases: string[]
  builtin_key?: string | null
  card?: Card
}
export interface MenuInfo {
  items: DishInfo[]
  muted: string[]
  ai: boolean
  photos: boolean
}
export type Card = Omit<Recipe, 'ingredients' | 'summary'> & {
  ingredients: { name: string; amount?: string }[]
}
export type Lookup = { match: string; recipe: Card | null; related: { id: number; name: string }[] }

const MENU_EVENT = 'ddcsy:library'
const CACHE_KEY = 'library:catalog'
let info: MenuInfo = { items: [], muted: [], ai: false, photos: false }
const suppressed = new Set<string>()
const published = new Map<string, LocalRecipe>()
let ready = false
let updated = 0
let pending = false

export async function call<T>(
  path: string,
  body?: object,
  key?: string,
  method?: 'DELETE',
  timeout = 12000
): Promise<T> {
  try {
    const result = await Taro.request({
      url: API_BASE + '/api/' + path,
      method: method ?? (body ? 'POST' : 'GET'),
      timeout,
      data: body,
      header: { 'Content-Type': 'application/json', ...(key ? { 'X-Meal-Key': key } : {}) },
    })
    if (result.statusCode !== 200) {
      const detail = result.data?.detail
      throw new Error(typeof detail === 'string' ? detail : '服务暂不可用，请稍后重试')
    }
    return result.data as T
  } catch (err) {
    if (err instanceof Error) throw err
    throw new Error('暂时连不上服务，请稍后重试')
  }
}

export function message(err: unknown) {
  Taro.showToast({ title: err instanceof Error ? err.message : '暂时无法完成', icon: 'none' })
}

function strings(items: unknown): items is string[] {
  return Array.isArray(items) && items.every((n) => typeof n === 'string' && !!n.trim())
}

function accept(raw: unknown): raw is MenuInfo {
  const data = raw as MenuInfo
  return (
    strings(data?.muted) &&
    Array.isArray(data.items) &&
    data.items.every((r) => r && typeof r.name === 'string' && strings(r.aliases) && strings(r.main))
  )
}

function apply(value: MenuInfo) {
  info = value
  suppressed.clear()
  published.clear()
  value.muted.forEach((n) => suppressed.add(n))
  for (const item of info.items) {
    if (!['reviewed', 'premium'].includes(item.tier)) continue
    if (item.builtin_key) suppressed.add(item.builtin_key)
    const keys = [item.name, ...item.aliases]
    keys.forEach((n) => suppressed.add(n))
    const c = item.card
    if (
      !c ||
      c.id !== item.id ||
      item.name !== c.name ||
      c.tier !== item.tier ||
      !strings(c.main) ||
      !strings(c.steps) ||
      !c.steps.length ||
      !Array.isArray(c.ingredients) ||
      !c.ingredients.length ||
      !c.ingredients.every(
        (i) =>
          i && typeof i.name === 'string' && i.name.trim() && (i.amount == null || typeof i.amount === 'string')
      )
    )
      continue
    const recipe = { ...fromCard(c), main: c.main }
    keys.forEach((n) => published.set(n, recipe))
  }
  ready = true
  Taro.eventCenter.trigger(MENU_EVENT, info)
}

export async function refreshCatalog(force = false) {
  if (pending || (!force && Date.now() - updated < 60000)) return
  if (!ready) {
    const copy = readLocal(CACHE_KEY)
    if (accept(copy)) apply(copy)
  }
  pending = true
  try {
    const data = await call<MenuInfo>('library/menu')
    if (accept(data)) {
      updated = Date.now()
      writeLocal(CACHE_KEY, data, true)
      apply(data)
    }
  } catch {
    /* Legacy installations still use the local pack. */
  } finally {
    pending = false
  }
}

export function useCatalog() {
  const [catalog, update] = useState(info)
  useEffect(() => {
    Taro.eventCenter.on(MENU_EVENT, update)
    update(info)
    return () => {
      Taro.eventCenter.off(MENU_EVENT, update)
    }
  }, [])
  return catalog
}

export function lookupAvailable() {
  return ready
}

export function overridesLocal(name: string) {
  return suppressed.has(name)
}

export function reviewedRecipe(name: string) {
  return published.get(name)
}

export function publishedRecipes() {
  // An approved alias must not create a second entry in the draw.
  return Array.from(new Set(published.values()))
}

export function fromCard(card: Card): Recipe {
  return {
    ...card,
    ingredients: card.ingredients.map((i) => [i.name, i.amount].filter(Boolean).join(' ')),
    summary: [
      card.role,
      card.servings ? `${card.servings} 人份` : '',
      card.minutes ? `约 ${card.minutes} 分钟` : '',
    ]
      .filter(Boolean)
      .join(' · '),
  }
}
export function credit(recipe: Pick<Recipe, 'tier' | 'source'>) {
  if (recipe.tier === 'premium') return '精品 · 管理员已试做' + (recipe.source === 'llm' ? ' · AI 辅助' : '')
  if (recipe.tier === 'reviewed') return '已审核' + (recipe.source === 'llm' ? ' · AI 辅助' : '')
  if (recipe.source === 'builtin') return '内置参考 · 未试做'
  if (recipe.source === 'llm' || recipe.tier === 'temporary') return 'AI 生成 · 未试做'
  return recipe.source === 'scraped' ? '采集参考 · 未复核' : '来源未核实'
}
