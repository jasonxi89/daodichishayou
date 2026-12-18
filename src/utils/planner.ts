import { cookingRecipes, hasIngredient, type LocalRecipe, type Recipe } from '../data/recipes'
import { classifyProtein } from './foodMeta'
import { allowed, weight, type Taste } from './taste'
import { readLocal, uniqueNames, writeLocal } from './localData'

export interface Conditions {
  count: number
  pantry: string[]
  must: string[]
  extra: boolean
  locks: string[]
  taste: Taste
  avoid?: string[]
  maxTime?: number
  paired?: boolean
}
export interface Table {
  names: string[]
  missing: string[]
  minutes: number
  key: string
}

function slotFits(dish: LocalRecipe, kind: string) {
  if (kind === '主菜') return dish.main.some((n) => classifyProtein(n) === 'animal-protein')
  if (kind !== '配菜') return true
  return (
    dish.main.every((n) => classifyProtein(n) === 'vegetarian') &&
    !dish.ingredients.some((item) => classifyProtein(item) === 'animal-protein')
  )
}

export function tableOptions(c: Conditions): Table[] {
  const have = new Set(c.pantry)
  const avoid = new Set(c.avoid)
  const dishes = cookingRecipes().filter(
    (r) => r.servings && r.minutes && !avoid.has(r.name) && allowed(c.taste, r.name, r.ingredients)
  )
  const missing = new Map(
    dishes.map((r) => [r.name, have.size ? r.main.filter((n) => !hasIngredient(have, n)) : []])
  )
  const kinds = c.count === 1 ? ['全部'] : ['主菜', '配菜', '汤'].slice(0, c.count)
  const slots = kinds.map((kind, index) =>
    dishes.filter(
      (d) =>
        (!c.locks[index] || d.name === c.locks[index]) &&
        (kind === '全部' ? !!have.size || d.role !== '单品' : d.role === kind) &&
        (!c.paired || c.count === 1 || slotFits(d, kind)) &&
        (missing.get(d.name)?.length ?? 0) <= Number(c.extra)
    )
  )
  const results: (Table & { score: number })[] = []
  function build(index: number, table: LocalRecipe[]) {
    if (index < slots.length) {
      for (const dish of slots[index]) build(index + 1, [...table, dish])
      return
    }
    const names = table.map((d) => d.name)
    const need = uniqueNames(names.flatMap((n) => missing.get(n) ?? []))
    if (need.length > Number(c.extra)) return
    const all = table.flatMap((d) => d.main)
    const used = (n: string) => all.some((item) => hasIngredient(new Set([n]), item))
    if (have.size && !c.pantry.some(used)) return
    if (!c.must.every(used)) return
    const minutes = table.reduce((v, r) => v + (r.minutes ?? 0), 0)
    if (c.maxTime && minutes > c.maxTime) return
    const repeat = all.length - new Set(all).size
    const score =
      need.length * 1000 +
      repeat * 100 -
      10 * c.pantry.filter(used).length -
      names.reduce((v, name) => v + weight(c.taste, name) * 4, 0) +
      minutes / 15
    results.push({ names, missing: need, minutes, key: JSON.stringify(names), score })
  }
  build(0, [])
  return results.sort((a, b) => a.score - b.score)
}

export function shoppingIngredients(dishes: Recipe[], people: number): string[] {
  if (!Number.isFinite(people) || people <= 0) return []
  const quantities = new Map<string, { name: string; total: number; unit: string }>()
  const separate: string[] = []
  for (const dish of dishes) {
    for (const item of dish.ingredients) {
      const parts =
        /^(.+?)\s+(\d+(?:\.\d+)?)\s*(克|g|千克|毫升|ml|个|根|片|勺|小勺|张|碗|包|袋|瓣|斤|两|只|杯|块|份|条|把|颗)$/.exec(
          item.trim()
        )
      if (!parts || !dish.servings || dish.servings < 0 || !Number.isFinite(dish.servings)) {
        separate.push(`${dish.name} · ${item}`)
        continue
      }
      const [, name, value, rawUnit] = parts
      const unit = rawUnit === 'g' ? '克' : rawUnit === 'ml' ? '毫升' : rawUnit
      const key = JSON.stringify([name, unit])
      const row = quantities.get(key) ?? { name, unit, total: 0 }
      row.total += (Number(value) * people) / dish.servings
      quantities.set(key, row)
    }
  }
  return [...quantities.values()]
    .map(({ name, total, unit }) => {
      const amount = ['个', '根', '张', '袋', '包', '只', '颗', '条'].includes(unit)
        ? Math.ceil(total - Number.EPSILON * Math.max(1, total) * dishes.length)
        : Number(total.toFixed(2))
      return `${name} ${amount}${unit}`
    })
    .concat(separate)
}

export const PLAN_INPUT = 'plan:input'
export const FAMILY_PLAN = 'plan:family'
export const WEEK_PLAN = 'plan:three'
export function additions(pantry: string[], taste: Taste) {
  if (!pantry.length) return []
  const have = new Set(pantry)
  const ideas = new Map<string, string[]>()
  for (const d of cookingRecipes()) {
    if (!allowed(taste, d.name, d.ingredients)) continue
    const need = d.main.filter((n) => !hasIngredient(have, n))
    if (need.length === 1 && d.main.length > 1) ideas.set(need[0], [...(ideas.get(need[0]) ?? []), d.name])
  }
  return Array.from(ideas, ([name, foods]) => ({ name, foods })).sort((a, b) => b.foods.length - a.foods.length)
}
export function threeDays(first: Table, all: Table[], people: number) {
  const days = [first]
  while (days.length < 3) {
    const used = new Set(days.flatMap((d) => d.names))
    const remaining = all.filter((t) => !used.has(t.names[0]))
    const next = remaining.find((t) => t.names.every((n) => !used.has(n))) ?? remaining[0]
    if (!next) break
    days.push(next)
  }
  const start = new Date()
  return days.map((t, i) => {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)
    return { date: `${date.getMonth() + 1}月${date.getDate()}日`, names: t.names, people }
  })
}
export function readPlan() {
  const data = readLocal(WEEK_PLAN)
  return Array.isArray(data)
    ? data
        .slice(0, 3)
        .filter(
          (v): v is ReturnType<typeof threeDays>[number] =>
            typeof v?.date === 'string' &&
            Number.isInteger(v.people) &&
            v.people > 0 &&
            v.people <= 240 &&
            Array.isArray(v.names) &&
            v.names.length > 0 &&
            v.names.every((n: string) => typeof n === 'string' && !!n.trim())
        )
    : []
}
export function pantryFromIngredients(selected: string[]) {
  return writeLocal(PLAN_INPUT, selected)
}

export function familyPlan() {
  const value = readLocal(FAMILY_PLAN) as { names?: string[]; people?: number } | null
  const n = value?.people
  return {
    names: uniqueNames(value?.names ?? value),
    people: n && Number.isInteger(n) && n <= 240 && n > 0 ? n : 2,
  }
}

const REMAINDER = 'plan:tomorrow'
function localDay(now: Date, offset: number) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset).getTime()
}

// This is a one-day note, not an estimate of how long food can safely be kept.
export function saveRemainder(names: string[], now = new Date()) {
  return writeLocal(REMAINDER, { names: uniqueNames(names), day: localDay(now, 1) })
}
export function readRemainder(now = new Date()) {
  const data = readLocal(REMAINDER) as { day?: number; names?: string[] } | null
  const today = data?.day === localDay(now, 0)
  const names = today || data?.day === localDay(now, 1) ? uniqueNames(data?.names) : []
  return { names, today }
}
