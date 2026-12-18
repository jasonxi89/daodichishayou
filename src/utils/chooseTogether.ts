import { uniqueNames } from './localData'

export type Vote = -1 | 0 | 1
export function sharedChoices(names: string[], left: Vote[], right: Vote[]) {
  return names
    .map((name, i) => ({ name, l: left[i] ?? 0, r: right[i] ?? 0 }))
    .filter((x) => x.l >= 0 && x.r >= 0)
    .map((x) => ({ name: x.name, votes: x.l + x.r }))
    .sort((a, b) => b.votes - a.votes)
}
export function rollTogether(choices: ReturnType<typeof sharedChoices>, seen: string[], roll = Math.random()) {
  const left = choices.filter((x) => !seen.includes(x.name))
  const best = left.filter((x) => x.votes === left[0]?.votes)
  return best[Math.floor(best.length * roll)]?.name
}

export interface MealOrder {
  people: number
  foods: string[]
}
export interface Room {
  kind: 'duo' | 'family'
  foods: string[]
  result: string[] | null
  revision?: number
  order_token?: string
  orders?: MealOrder[]
  people?: number
  closed: boolean
  expires_at: string
}
export function gatherOrders(orders: MealOrder[]) {
  const names = uniqueNames(orders.flatMap((o) => o.foods))
  return names.map((name) => ({
    name,
    people: orders.reduce((a, o) => a + (o.foods.includes(name) ? o.people : 0), 0),
  }))
}
