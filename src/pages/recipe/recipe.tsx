import { View, Text, Button } from '@tarojs/components'
import Taro, { useRouter, useShareAppMessage } from '@tarojs/taro'
import { useState, useEffect, useRef } from 'react'
import { getLocalRecipe, fetchRecipeFromAPI, type Recipe } from '../../data/recipes'
import RecipeFeedback from '../../components/RecipeFeedback'
import CookingSteps from '../../components/CookingSteps'
import ShoppingList, { ShoppingButton, useShoppingList } from '../../components/ShoppingList'
import {
  call,
  isMuted,
  KitchenError,
  credit,
  fromCard,
  lookupAvailable,
  message,
  useCatalog,
  type Card,
  type Lookup,
} from '../../services/kitchen'
import { copyFood, goToPlace } from '../../utils/dining'
import cover from '../../assets/meal-cover.png'
import './recipe.scss'

function decodeParam(value = '') {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

export default function RecipePage() {
  const router = useRouter()
  const list = useShoppingList()
  const [attempt, setAttempt] = useState(0)
  const catalog = useCatalog()
  const rawId = Number(router.params.id)
  const id = Number.isSafeInteger(rawId) && rawId > 0 ? rawId : 0
  const privateMenu = router.params.private === '1'
  const [consent, setConsent] = useState(false)
  const [generating, pending] = useState(false)
  const [related, suggest] = useState<Lookup['related']>([])
  const name = decodeParam(router.params.name || '')
  const difficulty = decodeParam(router.params.difficulty || '')
  const cookTime = decodeParam(router.params.cook_time || '')
  const [recipe, setRecipe] = useState<Recipe | null>(null)
  const [loading, setLoading] = useState(true)

  const task = useRef(0)
  const generatingRef = useRef(false)
  const available = lookupAvailable()
  const entry = catalog.items.find((x) => (id ? x.id === id : x.name === name || x.aliases.includes(name)))
  const withdrawn = isMuted(name, catalog)
  const [disabled, setDisabled] = useState(false)
  const edition = `${entry?.id}-${entry?.tier}-${entry?.revision}`
  useEffect(() => {
    const activeTask = task
    const tick = ++activeTask.current
    generatingRef.current = false
    pending(false)
    async function load() {
      let blocked = withdrawn
      let r: Recipe | null = blocked ? null : getLocalRecipe(name)
      let links: Lookup['related'] = []
      if (!blocked && (!privateMenu || consent)) {
        try {
          if (id && (available || !name)) {
            const card = await call<Card>('library/item/' + id)
            if (card.id !== id) throw Error('菜谱编号不符')
            r = fromCard(card)
          } else if (available) {
            const data = await call<Lookup>('library/resolve?name=' + encodeURIComponent(name))
            if (data.disabled) {
              r = null
              blocked = true
            } else if (data.recipe) r = fromCard(data.recipe)
            links = data.related || []
          } else if (!r && name) {
            const item = await fetchRecipeFromAPI(name)
            if (
              item &&
              item.name === name &&
              !item.steps.includes('暂无步骤信息') &&
              !item.ingredients.includes('暂无食材信息')
            )
              r = item
          }
        } catch (err) {
          if (id && err instanceof KitchenError && err.status === 404) {
            r = null
            blocked = true
          } else if (id && r?.id !== id && available) r = null
        }
      }
      if (task.current !== tick) return
      setDisabled(blocked)
      suggest(links)
      setRecipe(r)
      setLoading(false)
    }
    if (name || id) void load()
    else setLoading(false)
    return () => {
      activeTask.current++
    }
  }, [name, id, privateMenu, consent, attempt, available, edition, withdrawn])

  const tryAssistant = async () => {
    if (generatingRef.current || !name || withdrawn || disabled) return
    const tick = ++task.current
    generatingRef.current = true
    pending(true)
    try {
      const temp = await call<Card>('library/suggest', { name }, undefined, undefined, 130000)
      if (task.current === tick) setRecipe(fromCard(temp))
    } catch (err) {
      if (task.current === tick) message(err)
    } finally {
      if (task.current === tick) {
        pending(false)
        generatingRef.current = false
      }
    }
  }
  const canShare = !!recipe && !withdrawn && !disabled && recipe.tier !== 'temporary'
  useShareAppMessage(() => ({
    imageUrl: cover,
    title: canShare ? `跟我一起做${recipe!.name}` : '到底吃啥哟',
    path: canShare
      ? `/pages/recipe/recipe?name=${encodeURIComponent(recipe!.name)}${available && !recipe!.legacy && recipe!.id ? '&id=' + recipe!.id : ''}`
      : '/pages/index/index',
  }))
  if (loading) {
    return (
      <View className='recipe-page paper-texture'>
        <View className='recipe-top-bar' />
        <View className='recipe-header'>
          <Text className='recipe-title'>加载中...</Text>
        </View>
      </View>
    )
  }

  if (!recipe || withdrawn) {
    return (
      <View className='recipe-page paper-texture'>
        <View className='recipe-top-bar' />
        <View className='recipe-header'>
          <Text className='recipe-title'>暂无菜谱</Text>
          <Text className='recipe-summary'>
            {withdrawn || disabled ? '这份做法已停用' : `「${name}」的菜谱暂未收录`}
          </Text>
        </View>
        {privateMenu && !consent && !withdrawn ? (
          <Button className='club-alt' onClick={() => setConsent(true)}>
            同意将此菜名发送给菜谱服务查询
          </Button>
        ) : (
          <View>
            {related.length > 0 && <Text className='club-note'>下面是相关做法，和你找的菜可能不同。</Text>}
            {related.map((item) => (
              <Button
                key={item.id}
                className='club-text'
                onClick={() =>
                  Taro.navigateTo({
                    url: `/pages/recipe/recipe?name=${encodeURIComponent(item.name)}&id=${item.id}`,
                  })
                }
              >
                {item.name} ›
              </Button>
            ))}
            {catalog.ai && !!name && !withdrawn && !disabled && (
              <View className='club-actions'>
                <Button disabled={generating} className='club-cta' onClick={tryAssistant}>
                  {generating ? '正在生成并复核' : '请 AI 提供试做建议'}
                </Button>
              </View>
            )}
          </View>
        )}
        <View className='recipe-tools'>
          <Button className='shopping-add' onClick={() => setAttempt((value) => value + 1)}>
            再试一次
          </Button>
          <Button
            className='shopping-button'
            onClick={() => Taro.switchTab({ url: '/pages/ingredient/ingredient' })}
          >
            按食材找菜
          </Button>
        </View>
        <View className='club-line'>
          <Button className='club-text' onClick={() => copyFood(name)}>
            复制菜名
          </Button>
          <Button className='club-text' onClick={() => goToPlace(name)}>
            去常吃的店
          </Button>
        </View>
      </View>
    )
  }

  return (
    <View className='recipe-page paper-texture'>
      <View className='recipe-top-bar' />

      <View className='recipe-header-card'>
        <Text className='recipe-title'>{recipe.name}</Text>
        <Text className='recipe-summary'>{recipe.summary}</Text>
        <Text className='club-note'>
          {credit(recipe)}
          {recipe.servings && recipe.source === 'builtin' && !recipe.summary.includes('人份')
            ? ` · 约 ${recipe.servings} 人份`
            : ''}
        </Text>
        {((recipe.source === 'llm' && recipe.tier !== 'premium') || recipe.tier === 'temporary') && (
          <Text className='club-caption'>
            AI 建议尚未试做。请核对用料、过敏原和熟度，存在疑问时先不要照做。
          </Text>
        )}
        {(difficulty || cookTime) && (
          <View className='recipe-meta'>
            {difficulty && <Text className='meta-tag'>{difficulty}</Text>}
            {cookTime && <Text className='meta-tag'>{cookTime}</Text>}
          </View>
        )}
      </View>

      <View className='recipe-section'>
        <Text className='section-title'>食材准备</Text>
        <View className='ingredient-list'>
          {recipe.ingredients.map((item, i) => (
            <Text key={i} className='ingredient-tag'>
              {item}
            </Text>
          ))}
        </View>
        <View className='recipe-tools'>
          {recipe.ingredients.length > 0 && recipe.ingredients[0] !== '暂无食材信息' && (
            <Button className='shopping-add' onClick={() => list.add(recipe.name, recipe.ingredients)}>
              加入买菜清单
            </Button>
          )}
          <ShoppingButton list={list} />
        </View>
      </View>

      <ShoppingList list={list} />
      <View className='recipe-section'>
        <Text className='section-title'>做法步骤</Text>
        <CookingSteps key={JSON.stringify([recipe.name, recipe.id, recipe.steps])} steps={recipe.steps} />
      </View>

      <RecipeFeedback
        key={`${recipe.id}-${recipe.name}-${recipe.revision}`}
        name={recipe.name}
        id={recipe.id}
        revision={recipe.revision}
      />
      {canShare && (
        <View className='recipe-footer'>
          <Button className='share-recipe-btn' openType='share'>
            <Text className='share-recipe-btn-text'>分享菜谱给朋友</Text>
          </Button>
        </View>
      )}
    </View>
  )
}
