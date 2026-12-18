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
export type Lookup = {
  disabled?: boolean
  match: string
  recipe: Card | null
  related: { id: number; name: string }[]
}

const MENU_EVENT = 'ddcsy:library'
const CACHE_KEY = 'library:catalog'
let info: MenuInfo = { items: [], muted: [], ai: false, photos: false }
const suppressed = new Set<string>()
const published = new Map<string, LocalRecipe>()
let ready = false
let updated = 0
let pending = false
let signature = ''
export const normalizedName = (name: string) => name.normalize('NFKC').toLowerCase().replace(/\s+/g, '')
export function isMuted(name: string, menu: MenuInfo = info) {
  return menu.muted.some((value) => normalizedName(value) === normalizedName(name))
}
export class KitchenError extends Error {
  constructor(
    public readonly status: number,
    title: string
  ) {
    super(title)
    this.name = 'KitchenError'
  }
}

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
    if (result.statusCode < 200 || result.statusCode >= 300) {
      const detail = result.data?.detail
      const fallback =
        result.statusCode === 404
          ? '当前服务暂未提供此功能'
          : result.statusCode === 410
            ? '邀请已失效'
            : '服务暂不可用，请稍后重试'
      throw new KitchenError(
        result.statusCode,
        typeof detail === 'string' && /[一-鿿]/.test(detail) ? detail : fallback
      )
    }
    return result.data as T
  } catch (err) {
    if (err instanceof KitchenError || (err instanceof Error && /[一-鿿]/.test(err.message))) throw err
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
  const current = JSON.stringify(value)
  if (ready && signature === current) return
  signature = current
  const entries: DishInfo[] = []
  info = { ...value, items: entries }
  suppressed.clear()
  published.clear()
  value.muted.forEach((n) => suppressed.add(normalizedName(n)))
  for (const item of value.items) {
    if (isMuted(item.name, value) || !Number.isSafeInteger(item.id) || item.id <= 0) continue
    if (item.tier === 'standard') {
      entries.push(item)
      continue
    }
    if (!['reviewed', 'premium'].includes(item.tier)) continue
    const c = item.card
    if (
      !validCard(c) ||
      c.id !== item.id ||
      c.name !== item.name ||
      c.tier !== item.tier ||
      !strings(c.main) ||
      !c.main.length ||
      (c.revision != null && c.revision !== item.revision)
    )
      continue
    const recipe = { ...fromCard(c), main: c.main, revision: item.revision }
    entries.push(item)
    if (item.builtin_key) suppressed.add(normalizedName(item.builtin_key))
    for (const n of [item.name, ...item.aliases]) {
      if (isMuted(n, value)) continue
      suppressed.add(normalizedName(n))
      published.set(normalizedName(n), recipe)
    }
  }
  ready = true
  Taro.eventCenter.trigger(MENU_EVENT, info)
}

export async function refreshCatalog(force = false) {
  if (pending || (!force && Date.now() - updated < 60000)) return
  if (!ready && !signature) {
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
  } catch (error) {
    if (error instanceof KitchenError && error.status === 404 && ready) {
      // A rollback to the previous API removes capabilities, not local withdrawal records.
      ready = false
      updated = Date.now()
      info = { ...info, ai: false, photos: false }
      Taro.eventCenter.trigger(MENU_EVENT, info)
    }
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
  return suppressed.has(normalizedName(name))
}

export function reviewedRecipe(name: string) {
  return published.get(normalizedName(name))
}

export function publishedRecipes() {
  // An approved alias must not create a second entry in the draw.
  return Array.from(new Set(published.values()))
}

export function validCard(c: Card | null | undefined): c is Card {
  return (
    !!c &&
    typeof c.name === 'string' &&
    !!c.name.trim() &&
    strings(c.steps) &&
    c.steps.length > 0 &&
    Array.isArray(c.ingredients) &&
    c.ingredients.length > 0 &&
    c.ingredients.every(
      (i) =>
        !!i &&
        typeof i.name === 'string' &&
        !!i.name.trim() &&
        (i.amount == null || typeof i.amount === 'string')
    )
  )
}
export function fromCard(card: Card): Recipe {
  if (!validCard(card)) throw new Error('菜谱数据不完整，请稍后重试')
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
