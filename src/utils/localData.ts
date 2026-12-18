import Taro from '@tarojs/taro'

// Storage can be disabled, full, or still contain a previous version's data.
export function readLocal(key: string): unknown {
  try {
    return Taro.getStorageSync(key)
  } catch {
    return undefined
  }
}

export function writeLocal(key: string, value: unknown, silent = false): boolean {
  try {
    Taro.setStorageSync(key, value)
    return true
  } catch {
    if (!silent) Taro.showToast({ title: '没能保存，请检查本机空间', icon: 'none' })
    return false
  }
}

export function uniqueNames(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return [...new Set(value.filter((item): item is string => typeof item === 'string')
    .map(item => item.trim()).filter(Boolean))]
}

export function splitNames(text: string): string[] {
  return uniqueNames(text.split(/[，,、;；\n\r\t]+/))
}
