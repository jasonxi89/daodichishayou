import Taro from '@tarojs/taro'
import { readLocal, writeLocal } from './localData'

export interface Place {
  id: string
  name: string
  dish: string
  price: number | null
  walk: number | null
  address?: string
  lat?: number
  lng?: number
}
export const PLACE_KEY = 'myPlaces:v1'
export const LAST_PLACE = 'lastPlace:v1'
export function places() {
  const data = readLocal(PLACE_KEY)
  return Array.isArray(data)
    ? data.filter(
        (p): p is Place =>
          p && typeof p.name === 'string' && typeof p.dish === 'string' && typeof p.id === 'string'
      )
    : []
}
export function savePlaces(items: Place[]) {
  return writeLocal(PLACE_KEY, items)
}
export function distance(a: number, b: number, x: number, y: number) {
  const rad = Math.PI / 180
  const z =
    Math.sin(((x - a) * rad) / 2) ** 2 +
    Math.cos(a * rad) * Math.cos(x * rad) * Math.sin(((y - b) * rad) / 2) ** 2
  return Math.round(12742000 * Math.asin(Math.sqrt(Math.min(1, z))))
}

export function inRange(p: Place, budget: number, minutes: number) {
  if ((budget && p.price == null) || (minutes && p.walk == null)) return '待确认'
  if (budget && Number(p.price) > budget) return '超预算'
  if (minutes && Number(p.walk) > minutes) return '太远'
  return ''
}

export function copyFood(name: string) {
  return Taro.setClipboardData({
    data: name,
    fail: () => Taro.showToast({ title: '复制失败，请重试', icon: 'none' }),
  })
}
export function goToPlace(food: string) {
  return Taro.navigateTo({ url: `/pages/places/places?food=${encodeURIComponent(food)}` })
}

declare const TAKEAWAY_APP_ID: string
declare const TAKEAWAY_PATH: string
export const takeawayAvailable =
  typeof TAKEAWAY_APP_ID !== 'undefined' && /^wx[0-9a-f]{16}$/i.test(TAKEAWAY_APP_ID) && !!TAKEAWAY_PATH
export function orderFood(name: string) {
  if (!takeawayAvailable) return copyFood(name)
  Taro.navigateToMiniProgram({
    appId: TAKEAWAY_APP_ID,
    path: TAKEAWAY_PATH.replace('{food}', encodeURIComponent(name)),
    fail: () => Taro.showToast({ title: '打开失败，可复制菜名', icon: 'none' }),
  })
}
