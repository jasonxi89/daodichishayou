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
  if (!Array.isArray(data)) return []
  const clean = (n: number | null) => (n != null && Number.isFinite(n) && n >= 0 ? n : null)
  return data
    .filter(
      (v): v is Place =>
        v &&
        typeof v.name === 'string' &&
        v.name.trim() &&
        typeof v.dish === 'string' &&
        typeof v.id === 'string' &&
        !!v.id
    )
    .map((p) => {
      const item = { ...p, price: clean(p.price), walk: clean(p.walk) }
      if (
        !Number.isFinite(p.lat) ||
        !Number.isFinite(p.lng) ||
        Math.abs(p.lat!) > 90 ||
        Math.abs(p.lng!) > 180
      ) {
        delete item.lat
        delete item.lng
        delete item.address
      }
      return item
    })
}

function mapError(reason: unknown) {
  const msg = String((reason as { errMsg?: string })?.errMsg || '')
  if (/cancel/i.test(msg)) return
  if (/deny|denied|permission|auth/i.test(msg)) {
    void Taro.showModal({
      title: '微信地图未获授权',
      content: '可以直接填写店名。也可以在微信设置中允许选择位置。',
      confirmText: '打开设置',
    })
      ?.then((r) => {
        if (r.confirm) return Taro.openSetting({})
      })
      .catch(() => undefined)
  } else Taro.showToast({ title: '地图暂不可用，可直接填写店名', icon: 'none' })
}

export function pickPoint(
  success: (p: { name: string; address: string; latitude: number; longitude: number }) => void
) {
  let handled = false
  const fail = (e: unknown) => {
    if (!handled) mapError(e)
    handled = true
  }
  Taro.chooseLocation({ success, fail })?.catch(fail)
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
  if (budget && Number(p.price) > budget) return '超预算'
  if (minutes && Number(p.walk) > minutes) return '太远'
  if ((budget && p.price == null) || (minutes && p.walk == null)) return '待确认'
  return ''
}

export function copyFood(name: string) {
  return Taro.setClipboardData({
    data: name,
    fail: () => Taro.showToast({ title: '复制失败，请重试', icon: 'none' }),
  })?.catch(() => undefined)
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
  })?.catch(() => undefined)
}
