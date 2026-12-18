import { View, Text, Button, Image, ScrollView } from '@tarojs/components'
import Taro, { useLoad } from '@tarojs/taro'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { defaultFoodList, defaultCategories, AI_CATEGORIES, foodForMeal } from '../../data/defaultFoods'
import { CUSTOM_CATEGORY_NOTE } from '../../data/categoryMeta'
import { fetchCategories, fetchCategoryNotes, generateFoodsByCategory, bulkGenerateFoodsByCategory } from '../../services/api'
import useDrawCeremony from '../../hooks/useDrawCeremony'
import useFreshTrending from '../../hooks/useFreshTrending'
import DrawCeremony from '../../components/DrawCeremony'
import DigestCard from '../../components/DigestCard'
import MenuGrid from '../../components/MenuGrid'
import CountStepper from '../../components/CountStepper'
import CustomMenuPopup from '../../components/CustomMenuPopup'
import { commitDrawResult, getDrawCount } from '../../utils/drawStats'
import { REDRAW_EVENT, RESULT_PAGE } from '../../utils/drawContract'
import { getDateLine, getMealName } from '../../utils/dateLabel'
import { availableFoods, AVOID_RECENT_KEY, HISTORY_CHANGED, readMeals, RECENT_COUNT } from '../../utils/mealHistory'
import { readLocal, uniqueNames, writeLocal } from '../../utils/localData'
import MealHistory from '../../components/MealHistory'
import MealChoices from '../../components/MealChoices'
import noodleBowl from '../../assets/noodle-bowl.png'
import { getFoodEmoji } from '../../utils/foodMeta'
import { CHEF_ERROR, getCategoryGenerationError } from '../../utils/toastCopy'
import { allowed, useTaste } from '../../utils/taste'
import { isMuted, useCatalog } from '../../services/kitchen'
import { getLocalRecipe } from '../../data/recipes'
import './index.scss'

const AI_CACHE_TTL_MS = 24 * 60 * 60 * 1000 // 1 day


type NavState = 'idle' | 'navigating' | 'failed'

type Intent = 'any' | 'out' | 'cook'
const intents: [Intent, string][] = [['any','都可以'], ['cook','在家做'], ['out','出去吃']]
const shortcuts = [
  ['一起定','together/together'], ['常吃的店','places/places'], ['配一桌','plan/plan'], ['家庭点菜','together/together?kind=family'],
]
const openTaste = () => Taro.navigateTo({ url: '/pages/taste/taste' })

interface DrawContext {
  privateMenu?:boolean
  intent?: Intent
  category: string
  servings: number
  pool: string[]
}

export default function Index() {
  const [activeCategory, _setActiveCategory] = useState('随便')
  const [showChoices, setShowChoices] = useState(false)
  const [skipped, setSkipped] = useState<string[]>([])
  const activeCategoryRef = useRef(activeCategory)
  const setActiveCategory = useCallback((cat: string) => {
    if (cat !== activeCategoryRef.current) setSkipped([])
    activeCategoryRef.current = cat
    _setActiveCategory(cat)
  }, [])
  const [intent, setIntent] = useState<Intent>('any')
  const [favoritesOnly, setFavoritesOnly] = useState(false)
  const { taste } = useTaste()
  const catalog = useCatalog()
  const [count, setCount] = useState(1)
  const [drawCount, setDrawCount] = useState(() => getDrawCount())

  // 后端热门数据
  const { trendingFoods, trendingByCategory, refreshTrending } = useFreshTrending()
  const [backendCategories, setBackendCategories] = useState<string[]>([])
  const [backendCategoryNotes, setBackendCategoryNotes] = useState<Record<string, string>>({})

  // AI 分类缓存
  const [aiCategoryCache, setAiCategoryCache] = useState<Record<string, { foods: string[], expiresAt: number }>>({})
  const [loadingCategories, setLoadingCategories] = useState<string[]>([])
  const loading = loadingCategories.includes(activeCategory)
  const [meals, setMeals] = useState(readMeals)
  const [showMeals, setShowMeals] = useState(false)
  const [avoidRecent, setAvoidRecent] = useState(() => readLocal(AVOID_RECENT_KEY) === true)

  // 自定义菜单状态
  const [customFoodList, setCustomFoodList] = useState<Record<string, string[]>>({})
  const [showCustomMenu, setShowCustomMenu] = useState(false)
  const [now, setNow] = useState(() => new Date())
  const mealName = getMealName(now.getHours())

  useEffect(() => {
    const refresh = () => setNow(new Date())
    const timer = setInterval(refresh, 60000)
    const favorites = () => { setFavoritesOnly(true); setSkipped([]) }
    Taro.eventCenter.on('ddcsy:favorite-draw', favorites)
    Taro.onAppShow(refresh)
    Taro.eventCenter.on(HISTORY_CHANGED, setMeals)
    return () => {
      clearInterval(timer)
      Taro.eventCenter.off('ddcsy:favorite-draw', favorites)
      Taro.offAppShow(refresh)
      Taro.eventCenter.off(HISTORY_CHANGED, setMeals)
    }
  }, [])
  const navStyle = useMemo(() => {
    try {
      const menu = Taro.getMenuButtonBoundingClientRect()
      const system = Taro.getSystemInfoSync()
      const sideInset = Math.max(80, system.windowWidth - menu.left + 4)
      return {
        minHeight: `${menu.bottom + 8}px`,
        paddingTop: `${Math.max(0, menu.top - 8)}px`,
        paddingLeft: `${sideInset}px`,
        paddingRight: `${sideInset}px`,
      }
    } catch {
      return { minHeight: '48px', paddingLeft: '24px', paddingRight: '24px' }
    }
  }, [])

  // 合并默认 + 热门 + 后端分类 + AI缓存 + 自定义
  // 自定义菜单由用户维护，不能被后台返回的同名分类覆盖。
  const mergedFoodList = useMemo(() => {
    const merged = { ...defaultFoodList }
    for (const [cat, foods] of Object.entries(trendingByCategory)) {
      if (!merged[cat] && foods.length >= 5) {
        merged[cat] = foods
      }
    }
    // AI缓存优先级最高：覆盖 trendingByCategory 的粗略分组
    for (const [cat, entry] of Object.entries(aiCategoryCache)) {
      if (entry.foods.length > 0) {
        merged[cat] = entry.foods
      }
    }
    Object.assign(merged, customFoodList)
    merged['随便'] = foodForMeal(mealName)
    // Only observed data can populate this category, even with stale AI caches.
    merged['热门推荐'] = trendingFoods
    return merged
  }, [customFoodList, trendingFoods, trendingByCategory, aiCategoryCache, mealName])
  const allCategories = useMemo(() => {
    const base = [...defaultCategories]
    for (const cat of backendCategories) {
      if (!base.includes(cat)) base.push(cat)
    }
    // 自定义分类放最后
    for (const cat of Object.keys(customFoodList)) {
      if (!base.includes(cat)) base.push(cat)
    }
    return base
  }, [customFoodList, backendCategories])

  // 自定义分类固定文案，优先级高于后端小注（用户自己的地盘）
  const categoryNotes = useMemo(() => {
    const merged: Record<string, string> = { ...backendCategoryNotes }
    for (const cat of Object.keys(customFoodList)) {
      merged[cat] = CUSTOM_CATEGORY_NOTE
    }
    // Only observed data can populate this category, even with stale AI caches.
    merged['热门推荐'] = trendingFoods.length > 0 ? '近两日热选' : '热榜待更新'
    return merged
  }, [backendCategoryNotes, customFoodList, trendingFoods.length])

  const activePool = favoritesOnly ? taste.likes : mergedFoodList[activeCategory]
  const categoryName = favoritesOnly ? '我的收藏' : activeCategory
  const eligible = useMemo(() => {
    const online = new Map(catalog.items.flatMap(item => [item.name, ...item.aliases].map(n => [n,item] as const)))
    return uniqueNames(activePool).filter(name => {
      const dish = online.get(name)
      const local = getLocalRecipe(name)
      if (isMuted(name,catalog)) return false
      if (intent === 'cook' && !local && !['reviewed','premium'].includes(dish?.tier||'')) return false
      return allowed(taste, name, [...(dish?.main || []), ...(local?.ingredients || [])], now)
    })
  }, [activePool, catalog, intent, taste, now])
  const choices = useMemo(() => availableFoods(eligible, meals, avoidRecent),
    [eligible, meals, avoidRecent])
  const pool = useMemo(() => {
    const excluded = new Set(skipped)
    return choices.filter(name => !excluded.has(name))
  }, [choices, skipped])
  const maxCount = Math.min(10, Math.max(1, pool.length))
  const servings = Math.min(count, maxCount)
  const emptyCustom = !favoritesOnly && customFoodList[activeCategory]?.length === 0
  const filteredOut = !choices.length && eligible.length > 0
  const excludedAll = !pool.length && !!choices.length
  const poolLabel = filteredOut ? '最近都吃过' : loading && !favoritesOnly ? '备菜中' : `${pool.length} 道可选`

  const toggleAvoid = () => {
    if (writeLocal(AVOID_RECENT_KEY, !avoidRecent)) setAvoidRecent(!avoidRecent)
  }

  // Freeze category, servings and pool when the draw is accepted so the
  // handoff payload can never mix start-time foods with finish-time state.
  const drawContextRef = useRef<DrawContext | null>(null)

  const getPool = useCallback(() => {
    drawContextRef.current = { category: categoryName, intent, servings, pool: [...pool],
      privateMenu: favoritesOnly || Object.prototype.hasOwnProperty.call(customFoodList,categoryName) }
    return pool
  }, [categoryName, intent, servings, pool, favoritesOnly, customFoodList])

  const resetCeremonyRef = useRef<(() => void) | null>(null)

  // idle -> navigating -> idle on success, or -> failed so the committed draw
  // stays reopenable instead of being overwritten by a fresh draw.
  const [navState, setNavState] = useState<NavState>('idle')
  const navStateRef = useRef<NavState>('idle')

  const commitNavState = useCallback((next: NavState) => {
    navStateRef.current = next
    setNavState(next)
  }, [])

  const openResultPage = useCallback(() => {
    if (navStateRef.current === 'navigating') return
    commitNavState('navigating')
    Taro.navigateTo({
      url: RESULT_PAGE,
      success: () => commitNavState('idle'),
      fail: () => {
        commitNavState('failed')
        Taro.showToast({ title: CHEF_ERROR, icon: 'none' })
      },
    })
  }, [commitNavState])

  const handleDrawDone = useCallback((foods: string[]) => {
    const context = drawContextRef.current ?? {
      category: activeCategoryRef.current,
      servings,
      pool: [],
    }
    drawContextRef.current = null
    resetCeremonyRef.current?.()

    let nextIndex: number
    try {
      nextIndex = commitDrawResult({
        foods,
        category: context.category,
        intent: context.intent,
        privateMenu: context.privateMenu,
        servings: context.servings,
        pool: context.pool,
      })
    } catch {
      Taro.showToast({ title: CHEF_ERROR, icon: 'none' })
      return
    }
    setDrawCount(nextIndex)

    openResultPage()
  }, [openResultPage, servings])

  const { phase, mainResult, startDraw, skip, reset } = useDrawCeremony({
    count: servings,
    isBlocked: (loading && !favoritesOnly) || navState !== 'idle',
    getPool,
    onDone: handleDrawDone,
  })

  resetCeremonyRef.current = reset

  const ceremonyActive = phase !== 'idle'

  // Subscribe once; dispatch through a ref so a redraw event that lands between
  // commit and effect flush still uses the latest startDraw.
  const startDrawRef = useRef(startDraw)
  startDrawRef.current = startDraw

  useEffect(() => {
    const handleRedraw = (previous?: string[]) => startDrawRef.current(previous)
    Taro.eventCenter.on(REDRAW_EVENT, handleRedraw)
    return () => {
      Taro.eventCenter.off(REDRAW_EVENT, handleRedraw)
    }
  }, [])

  useLoad(() => {
    const stored = readLocal('customFoodList')
    if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
      const restored: Record<string, string[]> = {}
      for (const [category, foods] of Object.entries(stored)) {
        if (category.trim() && !(category in restored) && !defaultCategories.includes(category) && Array.isArray(foods)) {
          restored[category] = uniqueNames(foods)
        }
      }
      setCustomFoodList(restored)
    }
    const validAiCache: typeof aiCategoryCache = {}
    const cachedAi = readLocal('aiCategoryCache')
    if (cachedAi && typeof cachedAi === 'object') {
      const cacheTime = Date.now()
      for (const [k, v] of Object.entries(cachedAi)) {
        const foods = uniqueNames(v?.foods)
        if (foods.length && v.expiresAt > cacheTime && !(k in validAiCache)) {
          validAiCache[k] = { foods, expiresAt: v.expiresAt }
        }
      }
      setAiCategoryCache(validAiCache)
    }
    // Bulk fetch uncached AI categories (静默后台刷新，不阻塞用户)
    const uncached = AI_CATEGORIES.filter(cat => !validAiCache[cat] || validAiCache[cat].expiresAt <= Date.now())
    if (uncached.length > 0) {
      bulkGenerateFoodsByCategory(uncached)
        .then(res => {
          setAiCategoryCache(prev => {
            const next = { ...prev }
            for (const [cat, list] of Object.entries(res.results ?? {})) {
              const foods = uniqueNames(list)
              if (uncached.includes(cat) && foods.length) next[cat] = { foods, expiresAt: Date.now() + AI_CACHE_TTL_MS }
            }
            writeLocal('aiCategoryCache', next, true)
            return next
          })
        })
        .catch(() => {})
    }
    // 获取真实热榜和分类；其他分类继续使用已有默认菜单
    void refreshTrending()
    fetchCategories().then(cats => {
      setBackendCategories(uniqueNames(cats).filter(cat => !(cat in Object.prototype)))
    }).catch(() => {})
    fetchCategoryNotes().then(notes => {
      setBackendCategoryNotes(notes)
    }).catch(() => {})
  })

  // 点击分类标签：切换分类 + 按需触发 AI 生成
  // 对于没有默认/自定义食物列表的分类，用 AI 生成精准的分类食物
  const handleCategoryClick = useCallback((cat: string) => {
    if (cat === '热门推荐' && !mergedFoodList[cat]?.length) {
      Taro.showToast({ title: '热榜待更新，先选其他分类吧', icon: 'none' })
      return
    }
    setActiveCategory(cat)
    if (cat in customFoodList) {
      if (!customFoodList[cat].length) setShowCustomMenu(true)
      return
    }
    if (!mergedFoodList[cat]?.length && !loadingCategories.includes(cat)) {
      setLoadingCategories(prev => [...prev, cat])
      generateFoodsByCategory(cat)
        .then(res => {
          const foods = uniqueNames(res.foods)
          if (!foods.length) throw new Error('empty category')
          const entry = { foods, expiresAt: Date.now() + AI_CACHE_TTL_MS }
          setAiCategoryCache(prev => {
            const next = { ...prev, [cat]: entry }
            writeLocal('aiCategoryCache', next, true)
            return next
          })
        })
        .catch(() => {
          if (activeCategoryRef.current === cat) Taro.showToast({ title: getCategoryGenerationError(cat), icon: 'none' })
        })
        .finally(() => {
          setLoadingCategories(prev => prev.filter(name => name !== cat))
        })
    }
  }, [mergedFoodList, customFoodList, loadingCategories, setActiveCategory])

  // ===== 自定义菜单操作 =====
  const saveCustomList = useCallback((newList: Record<string, string[]>) => {
    if (!writeLocal('customFoodList', newList)) return false
    setCustomFoodList(newList)
    return true
  }, [])

  const handleCategoryDeleted = useCallback((name: string) => {
    if (activeCategoryRef.current === name) {
      setActiveCategory('随便')
    }
  }, [setActiveCategory])

  function primaryAction() {
    if (navState === 'navigating') return { label: '正在打开结果', disabled: true }
    if (navState === 'failed') return { label: '重新打开结果', run: openResultPage }
    if (favoritesOnly && !eligible.length) return { label: '添加收藏', run: openTaste }
    if (!favoritesOnly && loading) return { label: '正在备菜', disabled: true }
    if (excludedAll) return { label: '恢复候选', run: () => setSkipped([]) }
    if (filteredOut) return { label: '取消避开', run: toggleAvoid }
    if (emptyCustom) return { label: '添加菜名', run: () => setShowCustomMenu(true) }
    if (!eligible.length && activePool?.length) {
      if (intent === 'cook') return { label: '换个条件', run: () => setIntent('any') }
      return { label: '调整偏好', run: openTaste }
    }
    if (!pool.length && activeCategory === '热门推荐') return { label: '换成随便', run: () => setActiveCategory('随便') }
    if (!pool.length) return { label: '重新备菜', run: () => handleCategoryClick(activeCategory) }
    return { label: '为我定夺', run: () => startDraw() }
  }

  const action = primaryAction()

  if (ceremonyActive) {
    return (
      <View className='index paper-texture index--single-screen'>
        <DrawCeremony
          phase={phase}
          mainResult={mainResult}
          emoji={getFoodEmoji(mainResult)}
          category={drawContextRef.current?.category ?? activeCategory}
          servings={drawContextRef.current?.servings ?? servings}
          drawIndex={drawCount + 1}
          topInset={navStyle.minHeight}
          onSkip={skip}
        />
      </View>
    )
  }

  return (
    <View className='index paper-texture index--single-screen'>
      <View className='custom-navigation' style={navStyle}>
        <Button className='nav-meals' aria-label='最近吃过' onClick={() => setShowMeals(true)}>
          <View className='nav-meals__clock' />
          <Text>最近吃过</Text>
        </Button>
        <Text className='custom-navigation__title'>到底吃啥哟</Text>
      </View>

      <ScrollView scrollY className='home-scroll'>
        <View className='content' role='main'>
          <View className='hero'>
            <View className='hero__copy'>
              <Text className='hero__date'>{getDateLine(now)}</Text>
              <View className='hero__heading'>
                <Text className='hero__title'>{mealName}吃啥</Text>
                <Text className='hero__mark'>？</Text>
              </View>
              <Text className='hero__subtitle'>
                {drawCount ? `第 ${drawCount} 次帮你定夺` : '选个口味，或直接抽一签'}
              </Text>
            </View>
            <Image className='hero__art' src={noodleBowl} mode='aspectFit' aria-hidden />
          </View>
          <View className='home-shortcuts'>
            {shortcuts.map(([label,path]) => (
              <Button key={label} className='home-shortcut' onClick={()=>{
                if (path.startsWith('together')) {
                  // An absent category may fall back to today's suggestions. Never revive a vetoed pool.
                  const source = activePool?.length ? pool.slice(0,30) : null
                  if (!writeLocal('invitationFoods', source)) return
                }
                Taro.navigateTo({ url: '/pages/'+path })
              }}
              >{label}</Button>
            ))}
          </View>
          <DigestCard
            fallback={pool.length > 0 ? (
              <Button className='sample-menu' aria-label='预览本次候选菜单' onClick={() => setShowChoices(true)}>
                <Text className='sample-menu__title'>候选</Text>
                <Text className='sample-menu__names'>{pool.slice(0, 4).join('、')}</Text>
                <Text className='sample-menu__link'>筛选 ›</Text>
              </Button>
            ) : null}
          />
          <MenuGrid
            categories={allCategories}
            active={favoritesOnly ? '' : activeCategory}
            loadingCategory={loading ? activeCategory : null}
            notes={categoryNotes}
            onTaste={openTaste}
            onSelect={cat => { if (favoritesOnly) setSkipped([]); setFavoritesOnly(false); handleCategoryClick(cat) }}
            onCustomize={() => {setFavoritesOnly(false); setShowCustomMenu(true)}}
          />
        </View>
      </ScrollView>

      <View className='draw-dock'>
        <View className='intent'>
          {intents.map(([id, label]) => (
            <Button key={id} className={`intent-item ${id===intent?'intent-item--on':''}`}
              aria-pressed={intent===id} onClick={()=>setIntent(id)}
            >{label}</Button>
          ))}
        </View>
        <View className='draw-dock__info'>
          <Button
            className='draw-dock__pool'
            disabled={!choices.length}
            onClick={() => setShowChoices(true)}
            aria-label={`候选菜单，${poolLabel}`}
          >
            <Text className='draw-dock__category'>{categoryName} ·</Text>
            <Text className='draw-dock__amount'>{poolLabel}{choices.length ? ' ›' : ''}</Text>
          </Button>
          <Button
            className={`avoid-recent ${avoidRecent ? 'is-on' : ''}`}
            aria-pressed={avoidRecent}
            aria-label={`避开近 ${RECENT_COUNT} 餐`}
            onClick={toggleAvoid}
          >
            <View className='avoid-recent__box'>{avoidRecent ? '✓' : ''}</View>
            <Text>避开近 {RECENT_COUNT} 餐</Text>
          </Button>
        </View>
        <View className='draw-controls'>
          <CountStepper value={servings} max={maxCount} onChange={setCount} />
          <Button
            className='decree-btn'
            aria-label={action.label}
            disabled={action.disabled}
            onClick={action.run}
          >
            <View className='decree-btn__line' />
            <Text className='decree-btn__label'>{action.label}</Text>
            <View className='decree-btn__line' />
          </Button>
        </View>
      </View>

      {showChoices && (
        <MealChoices choices={choices} skipped={skipped} onChange={setSkipped} onClose={() => setShowChoices(false)} />
      )}
      {showMeals && <MealHistory meals={meals} onClose={() => setShowMeals(false)} />}

      {/* 自定义菜单弹窗 */}
      {showCustomMenu && (
        <CustomMenuPopup
          customFoodList={customFoodList}
          onSave={saveCustomList}
          onClose={() => setShowCustomMenu(false)}
          reserved={backendCategories}
          onChoose={name => {
            setActiveCategory(name)
            setShowCustomMenu(false)
          }}
          onCategoryAdded={setActiveCategory}
          onCategoryDeleted={handleCategoryDeleted}
        />
      )}

    </View>
  )
}
