import Taro from '@tarojs/taro'
import type { DrawResult } from './drawContract'
import { readLocal, uniqueNames, writeLocal } from './localData'

const HISTORY_KEY = 'mealHistory:v1'
export const HISTORY_CHANGED = 'ddcsy:meals'
export const AVOID_RECENT_KEY = 'avoidRecentMeals'
export const RECENT_COUNT = 3
export const HISTORY_LIMIT = 30

export interface Meal {
  id: string
  ts: number
  category: string
  foods: string[]
}

export function readMeals(): Meal[] {
  const data = readLocal(HISTORY_KEY)
  if (!Array.isArray(data)) return []
  return data.filter((meal): meal is Meal => (
    meal && typeof meal.id === 'string' && typeof meal.category === 'string'
    && Number.isSafeInteger(meal.ts) && meal.ts > 0
    && Array.isArray(meal.foods) && meal.foods.length > 0 && meal.foods.length <= 30
    && uniqueNames(meal.foods).length === meal.foods.length
  )).slice(0, HISTORY_LIMIT)
}

export function saveMeals(meals: Meal[]): boolean {
  const next = meals.slice(0, HISTORY_LIMIT)
  if (!writeLocal(HISTORY_KEY, next)) return false
  Taro.eventCenter.trigger(HISTORY_CHANGED, next)
  return true
}

// Swapping and confirming again edits this draw instead of logging a second meal.
export function confirmMeal(draw: DrawResult, foods: string[]): boolean {
  const id = `${draw.drawIndex}:${draw.ts}`
  const meal = { id, ts: Date.now(), category: draw.category, foods }
  return saveMeals([meal, ...readMeals().filter(item => item.id !== id)])
}

export function availableFoods(pool: string[], meals: Meal[], avoidRecent: boolean): string[] {
  const choices = uniqueNames(pool)
  if (!avoidRecent) return choices
  const recent = new Set(meals.slice(0, RECENT_COUNT).flatMap(meal => meal.foods))
  return choices.filter(food => !recent.has(food))
}

export function rememberMeal(category: string, foods: string[], key?: string) {
  const ts = Date.now()
  const id = key ?? `${category}:${ts}`
  const names = uniqueNames(foods)
  if (!names.length || names.length > 30) return false
  return saveMeals([{ id, ts, category, foods: names }, ...readMeals().filter(item => item.id !== id)])
}
