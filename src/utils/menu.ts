import cover from '../assets/meal-cover.png'
import { HOME_PAGE, RESULT_PAGE } from './drawContract'

export interface MenuState {
  foods: string[]
  seen: string[]
  undo?: { foods: string[], seen: string[] }
}

export function swapDish(menu: MenuState, index: number, pool: string[], roll: number): MenuState {
  const { foods, seen } = menu
  const spare = pool.filter(name => !foods.includes(name))
  if (!foods[index] || !spare.length) return menu
  const fresh = spare.filter(name => !seen.includes(name))
  const options = fresh.length ? fresh : spare
  const picked = options[Math.floor(roll * options.length)]
  return {
    foods: foods.map((item, i) => i === index ? picked : item),
    seen: [...(fresh.length ? seen : foods), picked],
    undo: { foods, seen },
  }
}

// The recipient only gets the names on the card, never the full pool or meal history.
export function shareMenu(foods: string[]) {
  const encoded = encodeURIComponent(JSON.stringify(foods))
  const path = `${RESULT_PAGE}?menu=${encoded}`
  const names = foods.join('、')
  const canShare = foods.length > 0 && path.length <= 1000 && foods.every(name => name.length <= 300)
  return {
    title: names ? `这顿吃${names.length > 40 ? Array.from(names).slice(0, 38).join('') + '…' : names}` : '来抽一签，看看这顿吃啥',
    imageUrl: cover,
    path: canShare ? path : HOME_PAGE,
  }
}

export function readSharedFoods(source: string): string[] | null {
  try {
    // Some hosts already decode page parameters. Keep literal % in a dish name.
    const value = JSON.parse(source.startsWith('[') ? source : decodeURIComponent(source))
    if (!Array.isArray(value) || !value.length || value.length > 10) return null
    if (!value.every(name => typeof name === 'string' && name.trim() && name.length <= 300)) return null
    return value
  } catch {
    return null
  }
}
