import Taro from '@tarojs/taro'
import { useState, useEffect } from 'react'
import { readLocal, uniqueNames, writeLocal } from './localData'

const KEY = 'taste:v1'
const EVENT = 'ddcsy:taste'
export type Taste = {
  likes: string[]
  less: string[]
  avoid: string[]
  today: string[]
  recent: string[]
  day: string
}
export type Preference = Exclude<keyof Taste, 'day'>
export const flip = (names: string[], name: string) =>
  names.includes(name) ? names.filter((k) => k !== name) : [...names, name]

export function readTaste(): Taste {
  const raw = readLocal(KEY) as Partial<Taste> | null
  const day = new Date().toDateString()
  return {
    likes: uniqueNames(raw?.likes),
    less: uniqueNames(raw?.less),
    avoid: uniqueNames(raw?.avoid),
    today: raw?.day === day ? uniqueNames(raw.today) : [],
    recent: raw?.day === day ? uniqueNames(raw.recent) : [],
    day,
  }
}

export function useTaste(active = true) {
  const [taste, setTaste] = useState<Taste>(() =>
    active
      ? readTaste()
      : {
          likes: [],
          less: [],
          avoid: [],
          today: [],
          recent: [],
          day: '',
        }
  )
  useEffect(() => {
    if (!active) return
    const refresh = () => setTaste(readTaste())
    refresh()
    Taro.onAppShow(refresh)
    Taro.eventCenter.on(EVENT, setTaste)
    return () => {
      Taro.offAppShow(refresh)
      Taro.eventCenter.off(EVENT, setTaste)
    }
  }, [active])
  function toggle(key: Preference, name: string) {
    const next = readTaste()
    next[key] = flip(next[key], name)
    if (key === 'likes' || key === 'less') {
      const other = key === 'likes' ? 'less' : 'likes'
      next[other] = next[other].filter((n) => n !== name)
    }
    if (writeLocal(KEY, next)) {
      setTaste(next)
      Taro.eventCenter.trigger(EVENT, next)
    }
  }
  return { taste, toggle }
}

export function allowed(taste: Taste, name: string, materials: string[] = [], now = new Date()) {
  const sameDay = taste.day === now.toDateString()
  if (sameDay && (taste.today.includes(name) || taste.recent.includes(name))) return false
  return !taste.avoid.some((n) => [name, ...materials].some((x) => x.toLowerCase().includes(n.toLowerCase())))
}

export function weight(taste: Taste, name: string) {
  return taste.less.includes(name) ? 0.25 : taste.likes.includes(name) ? 2 : 1
}

export function ordered(names: string[], taste: Taste, roll = Math.random) {
  return names
    .map((name) => ({ name, score: -Math.log(1 - roll()) / weight(taste, name) }))
    .sort((a, b) => a.score - b.score)
    .map((row) => row.name)
}
