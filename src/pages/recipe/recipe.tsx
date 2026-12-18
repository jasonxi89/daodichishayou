import { View, Text, Button } from '@tarojs/components'
import Taro, { useRouter, useShareAppMessage } from '@tarojs/taro'
import { useState, useEffect } from 'react'
import { getLocalRecipe, fetchRecipeFromAPI, type Recipe } from '../../data/recipes'
import RecipeFeedback from '../../components/RecipeFeedback'
import CookingSteps from '../../components/CookingSteps'
import ShoppingList, { ShoppingButton, useShoppingList } from '../../components/ShoppingList'
import {
  call,
  credit,
  fromCard,
  lookupAvailable,
  message,
  useCatalog,
  type Card,
  type Lookup,
} from '../../services/kitchen'
import { copyFood, goToPlace } from '../../utils/dining'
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
  const id = Number(router.params.id || 0)
  const privateMenu = router.params.private === '1'
  const [consent, setConsent] = useState(false)
  const [generating, pending] = useState(false)
  const [related, suggest] = useState<Lookup['related']>([])
  const name = decodeParam(router.params.name || '')
  const difficulty = decodeParam(router.params.difficulty || '')
  const cookTime = decodeParam(router.params.cook_time || '')
  const [recipe, setRecipe] = useState<Recipe | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    async function load() {
      setLoading(true)
      let r: Recipe | null = getLocalRecipe(name)
      let links: Lookup['related'] = []
      if (!privateMenu || consent) {
        try {
          if (id) {
            r = fromCard(await call<Card>('library/item/' + id))
          } else if (lookupAvailable()) {
            const data = await call<Lookup>('library/resolve?name=' + encodeURIComponent(name))
            r = data.recipe ? fromCard(data.recipe) : null
            links = data.related || []
          } else if (!r) {
            const item = await fetchRecipeFromAPI(name)
            if (
              item &&
              item.name === name &&
              !item.steps.includes('暂无步骤信息') &&
              !item.ingredients.includes('暂无食材信息')
            )
              r = item
          }
        } catch {
          // Keep only an available local recipe on connection failure.
          if (id) r = null
        }
      }
      if (!active) return
      suggest(links)
      setRecipe(r)
      setLoading(false)
    }
    if (name) void load()
    else setLoading(false)
    return () => {
      active = false
    }
  }, [name, id, privateMenu, consent, attempt, catalog])

  const tryAssistant = async () => {
    pending(true)
    try {
      const temp = await call<Card>('library/suggest', { name }, undefined, undefined, 130000)
      setRecipe(fromCard(temp))
    } catch (err) {
      message(err)
    } finally {
      pending(false)
    }
  }

  useShareAppMessage(() => ({
    title: recipe ? `跟我一起做${recipe.name}` : '到底吃啥哟 - 美食菜谱',
    path: `/pages/recipe/recipe?name=${encodeURIComponent(recipe?.name || name)}${recipe?.id ? '&id=' + recipe.id : ''}`,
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

  if (!recipe) {
    return (
      <View className='recipe-page paper-texture'>
        <View className='recipe-top-bar' />
        <View className='recipe-header'>
          <Text className='recipe-title'>暂无菜谱</Text>
          <Text className='recipe-summary'>「{name}」的菜谱暂未收录</Text>
        </View>
        {privateMenu && !consent ? (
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
            {catalog.ai && (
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
          {recipe.servings && recipe.source === 'builtin' && !recipe.summary.includes('人份') ? ` · 约 ${recipe.servings} 人份` : ''}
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
        <CookingSteps steps={recipe.steps} />
      </View>

      <RecipeFeedback key={recipe.name} name={recipe.name} id={recipe.id} />
      <View className='recipe-footer'>
        <Button className='share-recipe-btn' openType='share'>
          <Text className='share-recipe-btn-text'>分享菜谱给朋友</Text>
        </Button>
      </View>
    </View>
  )
}
