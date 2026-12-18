import { View, Text, ScrollView, Canvas, Button } from '@tarojs/components'
import Taro, { useShareAppMessage, useShareTimeline } from '@tarojs/taro'
import { useState, useCallback, useRef, useEffect, useMemo } from 'react'
import { findLocalRecipesByIngredients, getLocalRecipe } from '../../data/recipes'
import {
  fetchDishStepsStreaming,
  fetchQuickRecommendations,
  type QuickRecommendResponse,
} from '../../services/api'
import { getDateShort } from '../../utils/dateLabel'
import DishCard, { type DisplayDish } from './DishCard'
import RecommendationLoading from './RecommendationLoading'
import { LOADING_MESSAGES, makePrefetchKey, makeQuickPayload } from './recommendationConfig'
import PantryEditor, { usePantry } from './PantryEditor'
import ShoppingList, { ShoppingButton, useShoppingList } from '../../components/ShoppingList'
import { drawShareCard } from './shareCard'
import { useCatalog, lookupAvailable, isMuted } from '../../services/kitchen'
import { allowed, useTaste } from '../../utils/taste'
import cover from '../../assets/meal-cover.png'
import './ingredient.scss'

export { COMMON_INGREDIENTS } from './recommendationConfig'

function distinctDishes(dishes: QuickRecommendResponse['dishes'], existing: string[] = []): DisplayDish[] {
  const names = new Set(existing)
  const additions: DisplayDish[] = []
  for (const dish of dishes) {
    const name = dish?.name?.trim()
    if (!name || names.has(name)) continue
    names.add(name)
    const item: DisplayDish = { ...dish, name }
    item.detailStatus = item.steps?.length && item.ingredients?.length ? 'complete' : 'idle'
    additions.push(item)
  }
  return additions
}

export default function Ingredient() {
  const { taste } = useTaste()
  const pantry = usePantry()
  const list = useShoppingList()
  const { selected, preference, allowExtra, remember } = pantry
  const [requested, setRequested] = useState(false)
  const [anchor, setAnchor] = useState('')
  const [moreState, setMoreState] = useState<'idle' | 'end' | 'error'>('idle')
  const [loading, setLoading] = useState(false)
  const [loadingMessageIndex, setLoadingMessageIndex] = useState(0)
  const [dishes, setDishes] = useState<DisplayDish[]>([])
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [fallback, setFallback] = useState<'network' | 'empty' | null>(null)
  const hasResults = dishes.length > 0 || !!fallback
  const catalog = useCatalog()
  const visibleRows=useMemo(() => {
    const entries=new Map(catalog.items.map(item=>[item.id,item]))
    return dishes.map(dish=>{
      const local=getLocalRecipe(dish.name)
      if(isMuted(dish.name,catalog))return null
      const remote=dish.recipe_id ?? dish.id
      const entry=remote?entries.get(remote):undefined
      if(remote && lookupAvailable() && (!entry || entry.name!==dish.name))return null
      let current=dish
      if(entry && dish.revision!=null && entry.revision!==dish.revision){
        if(!local || local.id!==remote)return null
        current={...dish,...local,recipe_id:local.id,known_ingredients:local.ingredients,detailStatus:'complete'}
      }else if(!remote && dish.source==='builtin' && local?.id){
        current={...dish,...local, recipe_id:local.id,known_ingredients:local.ingredients,detailStatus:'complete'}
      }
      const materials=[...(current.ingredients || []),...(current.known_ingredients || []),...(local?.ingredients || []),...(entry?.main || [])]
      return allowed(taste,current.name,materials) ? current : null
    })
  },[dishes,taste,catalog])
  const visibleDishes = useMemo(() => visibleRows.filter((d):d is DisplayDish=>!!d), [visibleRows])
  const hidden = dishes.length - visibleDishes.length
  const shareImage = useRef({ key: '', path: '' })
  const prefetchRef = useRef<{
    key: string
    promise: Promise<QuickRecommendResponse | null>
  } | null>(null)
  const prefetchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const recommendationRequestRef = useRef(0)
  const resultGenerationRef = useRef(0)
  const detailRequestCounterRef = useRef(0)
  const activeDetailRequestsRef = useRef(new Map<string, number>())
  const loadMoreInFlightRef = useRef(false)
  const loadMoreRequestRef = useRef(0)
  const currentCriteriaKey = makePrefetchKey(selected, preference, allowExtra)
  const currentCriteriaKeyRef = useRef(currentCriteriaKey)
  currentCriteriaKeyRef.current = currentCriteriaKey

  useEffect(() => {
    if (!loading) {
      setLoadingMessageIndex(0)
      return
    }
    const timer = setInterval(() => {
      setLoadingMessageIndex(index => (index + 1) % LOADING_MESSAGES.length)
    }, 3000)
    return () => clearInterval(timer)
  }, [loading])

  useEffect(() => {
    recommendationRequestRef.current += 1
    loadMoreRequestRef.current += 1
    loadMoreInFlightRef.current = false
    resultGenerationRef.current += 1
    activeDetailRequestsRef.current.clear()
    setLoading(false)
    setLoadingMore(false)
    setExpandedIndex(null)
    setDishes([])
    setFallback(null)
    setMoreState('idle')
    setAnchor('')
  }, [currentCriteriaKey])

  useEffect(() => {
    if (prefetchTimerRef.current) {
      clearTimeout(prefetchTimerRef.current)
      prefetchTimerRef.current = null
    }
    prefetchRef.current = null
    if (selected.length === 0) return

    const key = makePrefetchKey(selected, preference, allowExtra)
    prefetchTimerRef.current = setTimeout(() => {
      const promise = fetchQuickRecommendations(
        makeQuickPayload(selected, preference, allowExtra),
      ).catch(() => null)
      prefetchRef.current = { key, promise }
      prefetchTimerRef.current = null
    }, 1000)

    return () => {
      if (prefetchTimerRef.current) {
        clearTimeout(prefetchTimerRef.current)
        prefetchTimerRef.current = null
      }
    }
  }, [selected, preference, allowExtra, catalog])

  useEffect(() => {
    if (hasResults) setAnchor('pantry-results')
  }, [hasResults])

  useEffect(()=>{
    if(!anchor)return
    const clear=setTimeout(()=>setAnchor(''),200)
    return ()=>clearTimeout(clear)
  },[anchor])

  // Step deltas update frequently. Only redraw when the visible card data changes.
  useEffect(() => {
    const key = JSON.stringify([selected, visibleDishes.slice(0, 4).map(dish => [dish.name, dish.cook_time])])
    if (key === shareImage.current.key) return
    // A delayed canvas callback can only write to its own card.
    const image = { key, path: '' }
    shareImage.current = image
    if (!visibleDishes.length) return
    const query = Taro.createSelectorQuery()
    query.select('#shareCanvas').fields({ node: true, size: true }).exec((res) => {
      if (image !== shareImage.current || !res[0]?.node) return
      const canvas = res[0].node
      const ctx = canvas.getContext('2d') as CanvasRenderingContext2D
      const dpr = Taro.getSystemInfoSync().pixelRatio || 2
      const W = 500, H = 400
      canvas.width = W * dpr
      canvas.height = H * dpr
      ctx.scale(dpr, dpr)

      drawShareCard(ctx, {
        dishes: visibleDishes,
        ingredients: selected,
        dateLabel: getDateShort(),
        width: W,
        height: H,
      })

      // 导出图片
      Taro.canvasToTempFilePath({
        canvas,
        width: W * dpr,
        height: H * dpr,
        destWidth: W * dpr,
        destHeight: H * dpr,
        success: (r) => { image.path = r.tempFilePath },
        fail: () => { image.path = '' },
      })
    })
  }, [visibleDishes, selected])

  const shareDetails = () => {
    const names = visibleDishes.slice(0, 3).map(dish => dish.name).join('、')
    const title = names ? `这几道菜你想吃哪道？${names}` : '冰箱里有啥？一起看看能做什么'
    return {
      title: Array.from(title).slice(0, 48).join(''),
      imageUrl: shareImage.current.path || cover,
    }
  }
  useShareAppMessage(() => ({ ...shareDetails(), path: '/pages/ingredient/ingredient' }))
  useShareTimeline(shareDetails)

  const handleRecommend = useCallback(async () => {
    if (selected.length === 0) {
      Taro.showToast({ title: '请先选择食材', icon: 'none' })
      return
    }
    loadMoreRequestRef.current += 1
    loadMoreInFlightRef.current = false
    setLoadingMore(false)
    const requestId = recommendationRequestRef.current + 1
    recommendationRequestRef.current = requestId
    const criteriaKey = makePrefetchKey(selected, preference, allowExtra)
    const localDishes = () => findLocalRecipesByIngredients(selected, 3, allowExtra, r=>allowed(taste,r.name,r.ingredients))
      .map(dish => ({ ...dish, detailStatus: 'complete' as const }))
    resultGenerationRef.current += 1
    activeDetailRequestsRef.current.clear()
    setLoading(true)
    setDishes([])
    setExpandedIndex(null)
    setFallback(null)
    setMoreState('idle')
    setAnchor('')

    try {
      if (prefetchTimerRef.current) {
        clearTimeout(prefetchTimerRef.current)
        prefetchTimerRef.current = null
      }
      const matchingPrefetch = prefetchRef.current?.key === criteriaKey
        ? prefetchRef.current.promise
        : null
      prefetchRef.current = null

      const prefetched = matchingPrefetch ? await matchingPrefetch : null
      const response = prefetched ?? await fetchQuickRecommendations(
        makeQuickPayload(selected, preference, allowExtra),
      )
      if (
        requestId !== recommendationRequestRef.current
        || criteriaKey !== currentCriteriaKeyRef.current
      ) return
      const results = distinctDishes(response.dishes)
      if (results.length) {
        setDishes(results)
        return
      }
      setFallback('empty')
      setDishes(localDishes())
    } catch {
      if (
        requestId !== recommendationRequestRef.current
        || criteriaKey !== currentCriteriaKeyRef.current
      ) return
      setFallback('network')
      setDishes(localDishes())
    } finally {
      if (requestId === recommendationRequestRef.current) {
        setLoading(false)
      }
    }
  }, [selected, preference, allowExtra,taste])

  // Apply a pasted draft and the criteria reset before dispatching the request.
  useEffect(() => {
    if (!requested) return
    setRequested(false)
    if (selected.length) remember(selected)
    void handleRecommend()
  }, [requested, handleRecommend, selected, remember])

  const handleLoadMore = useCallback(async () => {
    if (loadMoreInFlightRef.current || fallback || moreState === 'end') return
    loadMoreInFlightRef.current = true
    const requestId = loadMoreRequestRef.current + 1
    loadMoreRequestRef.current = requestId
    const criteriaKey = currentCriteriaKeyRef.current
    const listGeneration = resultGenerationRef.current
    setLoadingMore(true)
    setMoreState('idle')
    try {
      const response = await fetchQuickRecommendations(
        makeQuickPayload(
          selected,
          preference,
          allowExtra,
          dishes.map(dish => dish.name),
        ),
      )
      if (
        requestId !== loadMoreRequestRef.current
        || criteriaKey !== currentCriteriaKeyRef.current
        || listGeneration !== resultGenerationRef.current
      ) return
      const additions = distinctDishes(response.dishes, dishes.map(dish => dish.name))
      if (!additions.length || dishes.length + additions.length > 50) setMoreState('end')
      setDishes(prev => [...prev, ...additions])
    } catch {
      if (requestId === loadMoreRequestRef.current && criteriaKey===currentCriteriaKeyRef.current && listGeneration===resultGenerationRef.current) setMoreState('error')
    } finally {
      if (requestId === loadMoreRequestRef.current) {
        loadMoreInFlightRef.current = false
        setLoadingMore(false)
      }
    }
  }, [selected, preference, allowExtra, dishes, fallback, moreState])

  const toggleExpand = useCallback(async (index: number, retry = false) => {
    if (!retry && expandedIndex === index) {
      setExpandedIndex(null)
      return
    }

    const dish = dishes[index]
    if (!dish) return
    setExpandedIndex(index)
    if (dish.detailStatus === 'complete') return

    const listGeneration = resultGenerationRef.current
    const detailKey = `${listGeneration}:${dish.name}:${index}`
    if (activeDetailRequestsRef.current.has(detailKey)) return
    const requestId = detailRequestCounterRef.current + 1
    detailRequestCounterRef.current = requestId
    activeDetailRequestsRef.current.set(detailKey, requestId)
    setDishes(prev => prev.map((item, dishIndex) => (
      dishIndex === index
        ? { ...item, detailStatus: 'streaming' as const }
        : item
    )))

    const ownsRequest = () => (
      listGeneration === resultGenerationRef.current
      && activeDetailRequestsRef.current.get(detailKey) === requestId
    )
    try {
      const fullDish = await fetchDishStepsStreaming(
        dish.name,
        selected,
        streamedSteps => {
          if (!ownsRequest()) return
          setDishes(prev => prev.map((item, dishIndex) => (
            dishIndex === index && item.name === dish.name
              ? {
                  ...item,
                  steps: streamedSteps,
                  detailStatus: 'streaming' as const,
                }
              : item
          )))
        },
        3000,
        3000,
        {
          preferences: preference === '不限' ? null : preference,
          allowExtra,
        },
      )
      if (!ownsRequest()) return
      if(fullDish.name.trim()!==dish.name.trim())throw new Error('菜名与做法不符')
      setDishes(prev => prev.map((item, dishIndex) => (
        dishIndex === index && item.name === dish.name
          ? { ...item, ...fullDish, detailStatus: 'complete' as const }
          : item
      )))
    } catch {
      if (!ownsRequest()) return
      setDishes(prev => prev.map((item, dishIndex) => (
        dishIndex === index && item.name === dish.name
          ? { ...item, steps: undefined, detailStatus: 'error' as const }
          : item
      )))
      Taro.showToast({ title: '做法加载失败，请重试', icon: 'none' })
    } finally {
      if (activeDetailRequestsRef.current.get(detailKey) === requestId) {
        activeDetailRequestsRef.current.delete(detailKey)
      }
    }
  }, [dishes, expandedIndex, selected, preference, allowExtra])

  return (
    <View className='ingredient paper-texture'>
      {/* 隐藏的分享卡片画布 */}
      <Canvas type='2d' id='shareCanvas' style={{ position: 'fixed', left: '-9999px', width: '500px', height: '400px' }} />
      <ScrollView scrollY className='ingredient-scroll' scrollIntoView={anchor}>
        <PantryEditor pantry={pantry} />
        {hasResults && (
          <View className='results' id='pantry-results'>
            <View className='section-head'>
              <Text className='results-title'>{visibleDishes.length ? '为你推荐' : hidden ? '暂无可用推荐' : '本地暂无匹配'}</Text>
              <Button className='pantry-link' onClick={() => setAnchor('pantry-form')}>改选食材</Button>
            </View>
            <Text className='results-summary'>{selected.join('、')} · {preference === '不限' ? '口味不限' : preference}</Text>
            {fallback && (
              <View className='local-notice'>
                <View className='local-notice__body'>
                  <Text>{fallback === 'network' ? '暂时连不上，已查本地菜谱' : '线上没找到，已查本地菜谱'}</Text>
                  <Text className='local-notice__hint'>
                    {visibleDishes.length ? '按主料匹配，未筛口味，调味料请另备' : '换几样主料，或重试在线推荐'}
                  </Text>
                </View>
                <Button className='pantry-link' onClick={handleRecommend}>重试</Button>
              </View>
            )}
            {hidden>0&&<Text className='club-note'>按可用状态和口味设置隐藏了 {hidden} 道菜。未列出的配料仍需确认。</Text>}
            {visibleRows.map((dish, index) => !dish ? null : (
              <DishCard
                key={`${resultGenerationRef.current}:${dish.name}:${index}:${dish.revision ?? 0}`}
                dish={dish}
                expanded={expandedIndex === index}
                onToggle={() => toggleExpand(index)}
                onRetry={() => toggleExpand(index, true)}
                onAdd={list.add}
              />
            ))}
            {!fallback && (
              <Button className='load-more-btn' disabled={loadingMore || moreState === 'end'} onClick={handleLoadMore}>
                <Text className='load-more-btn-text'>
                  {loadingMore ? '加载中...' : moreState === 'end' ? '暂时没有更多了' : moreState === 'error' ? '加载失败，点此重试' : '加载更多 ▼'}
                </Text>
              </Button>
            )}
          </View>
        )}
      </ScrollView>
      <View className='pantry-dock'>
        <ShoppingButton list={list} />
        {loading ? (
          <RecommendationLoading message={LOADING_MESSAGES[loadingMessageIndex]} />
        ) : (
          <Button
            className={`recommend-btn ${!selected.length && !pantry.draft.trim() ? 'disabled' : ''}`}
            onClick={() => { if (pantry.addDraft()) setRequested(true) }}
          >
            <Text className='recommend-btn-text'>{hasResults ? '重新推荐' : '开做！'}</Text>
          </Button>
        )}
      </View>
      <ShoppingList list={list} />
    </View>
  )
}
