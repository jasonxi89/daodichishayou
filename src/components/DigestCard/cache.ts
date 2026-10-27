import Taro from '@tarojs/taro'
import type { FoodDigest } from '../../services/api'

// Ignore the old whole-day cache, which could contain an unverified digest.
export const DIGEST_STORAGE_KEY = 'digestCache:v2'
export const DIGEST_CACHE_TTL = 15 * 60 * 1000

export interface DigestCacheEntry {
  digest: FoodDigest
  fetchedAt: number
}

export function businessDateKey(now = Date.now()): string {
  return new Date(now + 8 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

function utcTimestamp(value: string): number {
  // SQLite timestamps may omit Z; they still represent UTC. Trim sub-ms
  // precision for JavaScript engines used by WeChat on older iOS devices.
  const iso = value.replace(/(\.\d{3})\d+/, '$1')
  return Date.parse(/[zZ]$|[+-]\d{2}:\d{2}$/.test(iso) ? iso : `${iso}Z`)
}

export function digestExpiry(value: unknown, now = Date.now()): number {
  if (!value || typeof value !== 'object') return 0
  const digest = value as Partial<FoodDigest>
  if (typeof digest.summary !== 'string' || !digest.summary.trim()
    || typeof digest.digest_date !== 'string'
    || digest.digest_date.slice(0, 10) !== businessDateKey(now)
    || typeof digest.valid_until !== 'string') return 0
  const expiresAt = utcTimestamp(digest.valid_until)
  const midnight = Date.parse(`${businessDateKey(now)}T00:00:00+08:00`) + 24 * 60 * 60 * 1000
  return Number.isFinite(expiresAt) && expiresAt > now ? Math.min(expiresAt, midnight) : 0
}

export function cacheExpiry(entry: DigestCacheEntry | null, now = Date.now()): number {
  if (!entry || !Number.isFinite(entry.fetchedAt) || entry.fetchedAt > now) return 0
  const expiry = Math.min(digestExpiry(entry.digest, now), entry.fetchedAt + DIGEST_CACHE_TTL)
  return expiry > now ? expiry : 0
}

export function readDigestCache(): DigestCacheEntry | null {
  try {
    const entry = Taro.getStorageSync(DIGEST_STORAGE_KEY)
    return cacheExpiry(entry) ? entry : null
  } catch {
    return null
  }
}
