import { readLocal, uniqueNames } from './localData'

export const SHOPPING_KEY = 'shoppingList:v1'

export interface ShoppingItem {
  text: string
  checked: boolean
}

export interface ShoppingGroup {
  name: string
  items: ShoppingItem[]
}

export function readShoppingList(): ShoppingGroup[] {
  const stored = readLocal(SHOPPING_KEY)
  if (!Array.isArray(stored)) return []
  return stored.filter(group => group && typeof group.name === 'string' && group.name.trim()
    && Array.isArray(group.items) && group.items.length
    && group.items.every((item: ShoppingItem) =>
      item && typeof item.text === 'string' && item.text.trim() && typeof item.checked === 'boolean'))
}

// Preserve recipe amounts. "半碗" and "200 克" cannot safely be summed.
export function addShoppingGroup(groups: ShoppingGroup[], name: string, ingredients: string[], replace = false): ShoppingGroup[] {
  const previous = groups.find(group => group.name === name)
  const input = uniqueNames(ingredients).filter(text => text !== '暂无食材信息')
  if (!input.length) return groups
  const items = (replace ? [] : previous?.items ?? []).map(item =>
    item.checked && input.includes(item.text) ? { ...item, checked: false } : item)
  const additions = input.filter(text => !items.some(item => item.text === text))
    .map(text => ({ text, checked: false }))
  if (!additions.length && items.every((v,i)=>previous?.items[i]===v)) return groups
  return [{ name, items: [...items, ...additions] }, ...groups.filter(group => group !== previous)]
}

export function shoppingText(groups: ShoppingGroup[]): string {
  return groups.map(group => {
    const items = group.items.filter(item => !item.checked)
    return items.length ? [`【${group.name}】`, ...items.map(item => item.text)].join('\n') : ''
  }).filter(Boolean).join('\n\n')
}

export function extraShoppingItems(ingredients: string[], extras?: string[] | null): string[] {
  return uniqueNames(extras).map(extra => {
    const label = ingredients.find(item => {
      if (item === extra) return true
      if (!item.startsWith(extra)) return false
      // Match “番茄2个” and “番茄（适量）”, but not “番茄酱”.
      return /^[\s:：(（\d半一二三四五六七八九十适少]/.test(item.slice(extra.length))
    })
    return label ?? extra
  })
}
