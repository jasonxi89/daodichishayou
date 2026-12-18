import Taro from '@tarojs/taro'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { fetchTrending, type FoodTrendItem } from '../services/api'
import { utcTimestamp } from '../utils/utcTime'

const MAX_AGE = 48 * 60 * 60 * 1000
const REFRESH_INTERVAL = 15 * 60 * 1000
const REQUEST_TIMEOUT = 8000

function freshRows(rows: FoodTrendItem[], now: number): FoodTrendItem[] {
  return rows.filter(row => {
    if (!row || row.source === 'manual' || typeof row.food_name !== 'string' || !row.food_name.trim()
      || typeof row.updated_at !== 'string') return false
    const observed = utcTimestamp(row.updated_at)
    return Number.isFinite(observed) && observed <= now + 5 * 60 * 1000 && observed > now - MAX_AGE
  })
}

/** Keep mounted/hidden pages from turning an old in-memory response into a hot list. */
export default function useFreshTrending() {
  const [rows, setRows] = useState<FoodTrendItem[]>([])
  const state = useRef({
    rows: [] as FoodTrendItem[],
    alive: true,
    generation: 0,
    pending: null as { id: number, startedAt: number } | null,
    lastAttempt: null as number | null,
    timer: null as ReturnType<typeof setTimeout> | null,
  })
  const refreshRef = useRef<() => Promise<void>>(async () => {})

  const prune = useCallback((now: number) => {
    const current = state.current
    const next = freshRows(current.rows, now)
    if (next.length === current.rows.length) return false
    current.rows = next
    setRows(next)
    return true
  }, [])

  const schedule = useCallback(() => {
    const current = state.current
    if (current.timer !== null) clearTimeout(current.timer)
    if (!current.alive) return
    const now = Date.now()
    const expiry = Math.min(...current.rows.map(row => utcTimestamp(row.updated_at) + MAX_AGE))
    const next = Math.min((current.lastAttempt ?? now) + REFRESH_INTERVAL, expiry)
    current.timer = setTimeout(() => { void refreshRef.current() }, Math.max(1, next - now))
  }, [])

  const refreshTrending = useCallback(async () => {
    const current = state.current
    if (!current.alive) return
    const now = Date.now()
    const removed = prune(now)
    const pendingAge = current.pending ? now - current.pending.startedAt : -1
    if (current.pending && pendingAge >= 0 && pendingAge < REQUEST_TIMEOUT) {
      schedule()
      return
    }
    const age = current.lastAttempt === null ? -1 : now - current.lastAttempt
    if (!current.pending && !removed && current.rows.length && age >= 0 && age < REFRESH_INTERVAL) {
      schedule()
      return
    }

    const id = ++current.generation
    current.pending = { id, startedAt: now }
    current.lastAttempt = now
    // Expiry still runs while a refresh is pending or the network is failing.
    schedule()
    try {
      const response = await fetchTrending(200)
      if (!current.alive || current.generation !== id) return
      const next = freshRows(Array.isArray(response?.items) ? response.items : [], Date.now())
      current.rows = next
      setRows(next)
    } catch {
      // Keep only still-valid observations; never substitute AI or expired data.
    } finally {
      if (current.alive && current.generation === id) {
        current.pending = null
        prune(Date.now())
        schedule()
      }
    }
  }, [prune, schedule])
  refreshRef.current = refreshTrending

  useEffect(() => {
    const current = state.current
    const resumingEffect = !current.alive
    current.alive = true
    const onShow = () => { void refreshTrending() }
    Taro.onAppShow(onShow)
    if (resumingEffect) void refreshTrending()
    return () => {
      current.alive = false
      current.generation += 1
      current.pending = null
      if (current.timer !== null) clearTimeout(current.timer)
      Taro.offAppShow(onShow)
    }
  }, [refreshTrending])

  const trendingFoods = useMemo(() => rows.map(row => row.food_name), [rows])
  const trendingByCategory = useMemo(() => {
    const groups: Record<string, string[]> = {}
    for (const row of rows) {
      if (typeof row.category !== 'string' || !row.category) continue
      const foods = groups[row.category] ?? (groups[row.category] = [])
      if (!foods.includes(row.food_name)) foods.push(row.food_name)
    }
    return groups
  }, [rows])

  return { trendingFoods, trendingByCategory, refreshTrending }
}
