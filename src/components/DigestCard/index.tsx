import { Button, Text, View } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { type ReactElement, useEffect, useState } from 'react'
import { fetchDigest, type FoodDigest } from '../../services/api'
import { cacheExpiry, digestExpiry, DIGEST_CACHE_TTL, DIGEST_STORAGE_KEY, readDigestCache, type DigestCacheEntry } from './cache'
import './index.scss'

export default function DigestCard({ fallback = null }: { fallback?: ReactElement | null }) {
  const [initialCache] = useState(readDigestCache)
  const [digest, setDigest] = useState<FoodDigest | null>(initialCache?.digest ?? null)
  const [isLoading, setIsLoading] = useState(() => digest === null)
  const [isExpanded, setIsExpanded] = useState(false)

  useEffect(() => {
    let disposed = false
    let inFlight = false
    let cached: DigestCacheEntry | null = initialCache
    let timer: ReturnType<typeof setTimeout> | undefined

    function schedule() {
      if (disposed) return
      const now = Date.now()
      // If content expires between validation and scheduling, clear it on the
      // next tick instead of accidentally retaining it for another full TTL.
      const next = cached ? (cacheExpiry(cached, now) || now) : now + DIGEST_CACHE_TTL
      timer = setTimeout(() => { void refresh() }, Math.max(1, next - now))
    }

    async function refresh() {
      if (disposed || inFlight) return
      if (cacheExpiry(cached)) {
        schedule()
        return
      }
      // Expired content disappears even if the next request is slow/fails.
      cached = null
      inFlight = true
      setDigest(null)
      setIsLoading(true)
      try {
        const data = await fetchDigest()
        if (disposed) return
        if (data && digestExpiry(data)) {
          cached = { digest: data, fetchedAt: Date.now() }
          setDigest(data)
          try {
            Taro.setStorageSync(DIGEST_STORAGE_KEY, cached)
          } catch {
            // A storage failure must not hide a valid in-memory digest.
          }
        }
      } catch {
        // Keep the existing silent fallback when no fresh digest is available.
      } finally {
        inFlight = false
        if (!disposed) {
          setIsLoading(false)
          schedule()
        }
      }
    }

    const onShow = () => {
      if (inFlight) return
      if (timer !== undefined) clearTimeout(timer)
      void refresh()
    }
    Taro.onAppShow(onShow)
    void refresh()
    return () => {
      disposed = true
      if (timer !== undefined) clearTimeout(timer)
      Taro.offAppShow(onShow)
    }
  }, [initialCache])

  if (isLoading) {
    return (
      <View
        className='digest-card digest-card--quote digest-card--loading'
        aria-busy='true'
        aria-label='今日风向加载中'
      >
        <View className='digest-skeleton' aria-hidden='true'>
          <View className='digest-skeleton__bar digest-skeleton__bar--title' />
          <View className='digest-skeleton__bar digest-skeleton__bar--summary' />
        </View>
      </View>
    )
  }

  if (!digest) return fallback

  return (
    <Button
      className='digest-card digest-card--quote'
      aria-label={`今日风向：${digest.summary}`}
      aria-expanded={isExpanded}
      onClick={() => setIsExpanded(prev => !prev)}
    >
      <Text className='digest-title'>《今日风向》</Text>
      <Text className={`digest-summary ${isExpanded ? 'expanded' : ''}`}>
        {digest.summary}
      </Text>
    </Button>
  )
}
