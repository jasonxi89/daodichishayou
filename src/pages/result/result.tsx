import { Button, ScrollView, Text, View } from '@tarojs/components'
import Taro, { useLoad, useShareAppMessage } from '@tarojs/taro'
import { useMemo, useRef, useState } from 'react'
import type { DrawResult } from '../../utils/drawContract'
import { HOME_PAGE, LAST_RESULT_KEY, REDRAW_EVENT } from '../../utils/drawContract'
import { getWeeklyDrawCount, incrementWeeklyDrawCount } from '../../utils/drawStats'
import { classifyProtein, getFoodEmoji } from '../../utils/foodMeta'
import { toZhNumber } from '../../utils/zhNumber'
import { getDateLine } from '../../utils/dateLabel'
import { confirmMeal } from '../../utils/mealHistory'
import { readLocal, uniqueNames } from '../../utils/localData'
import { type MenuState, readSharedFoods, shareMenu, swapDish } from '../../utils/menu'
import { CHEF_ERROR } from '../../utils/toastCopy'
import { useTaste, type Preference, ordered, allowed } from '../../utils/taste'
import { copyFood, goToPlace, orderFood, takeawayAvailable } from '../../utils/dining'
import { isMuted, useCatalog } from '../../services/kitchen'
import { defaultCategories } from '../../data/defaultFoods'
import { getLocalRecipe } from '../../data/recipes'
import Sheet from '../../components/Sheet'
import './result.scss'

const LUCKY_THRESHOLD = 5

const PROTEIN_CLASS = {
  'animal-protein': 'meat',
  vegetarian: 'vegetarian',
  unknown: 'unknown',
} as const

const isStringList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string' && !!item.trim())

function readDraw(): DrawResult | null {
  const stored = readLocal(LAST_RESULT_KEY) as Partial<DrawResult> | undefined
  if (!stored || typeof stored !== 'object') return null
  if (!isStringList(stored.foods) || !stored.foods.length || stored.foods.length > 10) return null
  if (!isStringList(stored.pool) || typeof stored.category !== 'string') return null
  if (!Number.isFinite(stored.ts) || !Number.isInteger(stored.drawIndex)) return null
  return stored as DrawResult
}

export default function Result() {
  const [draw, setDraw] = useState<DrawResult | null>(null)
  const [menu, setMenu] = useState<MenuState>({ foods: [], seen: [] })
  const [confirmed, setConfirmed] = useState<string[]>([])
  const [weeklyCount, setWeeklyCount] = useState(0)
  const catalog = useCatalog()
  const [selected, setSelected] = useState('')
  const { taste, toggle } = useTaste(!!draw || !!selected)
  const [reason, setReason] = useState('')
  const loadedRef = useRef(false)

  useLoad((params) => {
    if (loadedRef.current) return
    loadedRef.current = true

    if (params?.menu !== undefined) {
      const shared = readSharedFoods(params.menu)
      if (shared) {
        setMenu({ foods: shared, seen: shared })
      } else {
        Taro.showToast({ title: '这张菜单打不开了', icon: 'none' })
        Taro.reLaunch({ url: HOME_PAGE })
      }
      return
    }

    const stored = readDraw()
    if (!stored) {
      Taro.showToast({ title: CHEF_ERROR, icon: 'none' })
      Taro.navigateBack({ fail: () => Taro.reLaunch({ url: HOME_PAGE }) })
      return
    }
    setDraw(stored)
    setMenu({ foods: stored.foods, seen: stored.foods })
    try {
      setWeeklyCount(incrementWeeklyDrawCount())
    } catch {
      setWeeklyCount(getWeeklyDrawCount())
    }
  })

  const pool = useMemo(
    () =>
      uniqueNames(draw?.pool).filter(
        (n) =>
          !isMuted(n,catalog) &&
          (draw?.intent !== 'cook' ||
            getLocalRecipe(n) ||
            catalog.items.some(
              (r) => ['premium', 'reviewed'].includes(r.tier) && (r.name === n || r.aliases.includes(n))
            )) &&
          allowed(
            taste,
            n,
            getLocalRecipe(n)?.ingredients ??
              catalog.items.find((r) => r.name === n || r.aliases.includes(n))?.main
          )
      ),
    [draw, taste, catalog]
  )
  const { foods, seen, undo } = menu
  const hasSpare = pool.some((name) => !foods.includes(name))
  const remaining = pool.filter((name) => !seen.includes(name)).length
  const saved = confirmed.length === foods.length && foods.every((name, i) => confirmed[i] === name)

  const custom = draw ? readLocal('customFoodList') : undefined
  const localOnly =
    !!draw &&
    (draw.privateMenu ??
      (!defaultCategories.includes(draw.category) ||
        custom === undefined ||
        (!!custom &&
          typeof custom === 'object' &&
          Object.prototype.hasOwnProperty.call(custom, draw.category))))
  const refreshDish = (index: number) => {
    const roll = Math.random()
    const candidates = taste.likes.length || taste.less.length ? ordered(pool, taste) : pool
    setReason(foods[index])
    setMenu((current) => swapDish(current, index, candidates, candidates === pool ? roll : 0))
  }

  const confirm = () => {
    if (draw && !saved && confirmMeal(draw, foods)) {
      setConfirmed(foods)
      Taro.showToast({ title: '已存到「最近吃过」', icon: 'none' })
    }
  }

  const handleRedraw = () => {
    if (hasSpare) Taro.eventCenter.trigger(REDRAW_EVENT, foods)
    Taro.navigateBack({ fail: () => Taro.reLaunch({ url: HOME_PAGE }) })
  }

  const share = useMemo(() => shareMenu(foods), [foods])
  useShareAppMessage(() => share)
  if (!foods.length) return null

  const hint = !hasSpare
    ? '这个分类的菜都在这里了'
    : remaining
      ? `还有 ${remaining} 道没试过`
      : '都试过啦，再换就从头选'

  return (
    <View className='result paper-texture'>
      <View className='result__divider' />
      <Text className='result__eyebrow'>
        {draw ? `${draw.category} · ${foods.length} 道菜` : '朋友分享的菜单'}
      </Text>

      <View className={`scroll-card ${foods.length === 1 ? 'scroll-card--single' : ''}`}>
        <View className='scroll-card__gold' />
        <View className='scroll-card__badge'>
          <Text className='scroll-card__badge-text'>{draw && saved ? '就吃这个！' : '天意如此！'}</Text>
        </View>
        <Text className='scroll-card__date'>{draw ? getDateLine(new Date(draw.ts)) : '一起吃饭吧'}</Text>
        <ScrollView scrollY className='dish-list'>
          {foods.map((food, index) => (
            <View className='dish-row' key={`${draw?.drawIndex}-${index}-${food}`}>
              <Text className='dish-row__index'>{toZhNumber(index + 1)}</Text>
              <Text className={`dish-chip dish-chip--${PROTEIN_CLASS[classifyProtein(food)]}`} aria-hidden>
                {getFoodEmoji(food)}
              </Text>
              <Text
                className='dish-row__name'
                aria-label={`${food}的偏好和外食操作`}
                onClick={() => setSelected(food)}
              >
                {food}
              </Text>
              <View className='dish-row__actions'>
                <Button
                  className='dish-row__recipe'
                  aria-label={draw?.intent === 'out' ? `复制${food}` : `查看${food}的菜谱`}
                  onClick={() =>
                    draw?.intent === 'out'
                      ? copyFood(food)
                      : Taro.navigateTo({
                          url: `/pages/recipe/recipe?name=${encodeURIComponent(food)}${localOnly ? '&private=1' : ''}`,
                        })
                  }
                >
                  {draw?.intent === 'out' ? '复制' : draw?.intent === 'cook' ? '做法' : '菜谱'}
                </Button>
                {draw && (
                  <Button
                    className='dish-row__refresh'
                    aria-label={`换掉${food}`}
                    disabled={!hasSpare}
                    onClick={() => refreshDish(index)}
                  >
                    换一换
                  </Button>
                )}
              </View>
            </View>
          ))}
        </ScrollView>

        <View className='scroll-card__footer'>
          <Text className='scroll-card__note'>{draw ? hint : '点菜谱看做法'}</Text>
          {undo ? (
            <Button
              className='scroll-card__undo'
              onClick={() => {
                setMenu(undo)
                setReason('')
              }}
            >
              撤销换菜
            </Button>
          ) : (
            <View className='seal'>
              <Text className='seal__text'>大厨认证</Text>
            </View>
          )}
        </View>
      </View>

      <View className='result-more'>
        <Button className='club-text' onClick={() => setSelected(foods[0])}>
          收藏或记偏好
        </Button>
        <Button className='club-text' onClick={() => goToPlace(foods[0])}>
          常吃的店
        </Button>
        {takeawayAvailable && (
          <Button className='club-text' onClick={() => orderFood(foods[0])}>
            点外卖
          </Button>
        )}
      </View>
      {reason && (
        <View className='result-reason'>
          <Text className='club-caption'>换掉「{reason}」的原因（可选）</Text>
          <View className='club-choice'>
            {(
              [
                ['recent', '刚吃过'],
                ['today', '今天不想吃'],
                ['less', '以后少推'],
              ] as [Preference, string][]
            ).map(([k, label]) => (
              <Button
                key={k}
                className={`club-chip ${taste[k].includes(reason) ? 'chosen' : ''}`}
                onClick={() => toggle(k, reason)}
              >
                {label}
              </Button>
            ))}
          </View>
        </View>
      )}
      {!!selected && (
        <Sheet title='口味与外食' onClose={() => setSelected('')}>
          <View className='club-choice'>
            {foods.map((n) => (
              <Button
                className={`club-chip ${selected === n ? 'chosen' : ''}`}
                key={n}
                onClick={() => setSelected(n)}
              >
                {n}
              </Button>
            ))}
          </View>
          <View className='club-choice'>
            {(
              [
                ['likes', '收藏'],
                ['less', '少推荐'],
                ['avoid', '以后不吃'],
              ] as [Preference, string][]
            ).map(([k, label]) => (
              <Button
                key={k}
                className={`club-chip ${taste[k].includes(selected) ? 'chosen' : ''}`}
                onClick={() => toggle(k, selected)}
              >
                {taste[k].includes(selected) ? '取消' : ''}
                {label}
              </Button>
            ))}
          </View>
          <View className='club-line'>
            <Button className='club-text' onClick={() => copyFood(selected)}>
              复制菜名
            </Button>
            <Button className='club-text' onClick={() => goToPlace(selected)}>
              记一家店
            </Button>
            {takeawayAvailable && (
              <Button className='club-text' onClick={() => orderFood(selected)}>
                点外卖
              </Button>
            )}
          </View>
        </Sheet>
      )}
      <View className='result__tools'>
        {!!draw && weeklyCount > 0 && (
          <Text className='result__easter-egg'>
            {`本周第 ${weeklyCount} 次听天由命${weeklyCount >= LUCKY_THRESHOLD ? ' · 已解锁「干饭锦鲤」' : ''}`}
          </Text>
        )}
        {share.path === HOME_PAGE ? (
          <Button
            className='result__share'
            onClick={() =>
              Taro.setClipboardData({
                data: foods.join('、'),
                fail: () => Taro.showToast({ title: '复制失败，请重试', icon: 'none' }),
              })
            }
          >
            复制完整菜单
          </Button>
        ) : (
          <Button className='result__share' openType='share' aria-label='分享这份菜单'>
            分享菜单
          </Button>
        )}
      </View>

      {draw ? (
        <View className='result__bottom'>
          <Text className='result__hint' aria-live='polite'>
            {saved
              ? '已存到「最近吃过」'
              : confirmed.length
                ? '重新确认会更新这餐记录'
                : '确认后记入本机的「最近吃过」'}
          </Text>
          <View className='result__actions'>
            <Button className='result__secondary' onClick={handleRedraw}>
              {hasSpare ? '再抽' : '换分类'}
            </Button>
            <Button className='result__primary' disabled={saved} onClick={confirm}>
              {saved ? '已记下' : confirmed.length ? '更新这餐' : '就它了！'}
            </Button>
          </View>
        </View>
      ) : (
        <View className='result__actions'>
          <Button className='result__primary' onClick={() => Taro.switchTab({ url: HOME_PAGE })}>
            我也抽一签
          </Button>
        </View>
      )}
    </View>
  )
}
