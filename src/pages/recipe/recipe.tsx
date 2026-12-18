import { View, Text, Button } from '@tarojs/components'
import Taro, { useRouter, useShareAppMessage } from '@tarojs/taro'
import { useState, useEffect } from 'react'
import { getLocalRecipe, fetchRecipeFromAPI, type Recipe } from '../../data/recipes'
import CookingSteps from '../../components/CookingSteps'
import ShoppingList, { ShoppingButton, useShoppingList } from '../../components/ShoppingList'
import './recipe.scss'

function decodeParam(value = '') {
  try { return decodeURIComponent(value) } catch { return value }
}

export default function RecipePage() {
  const router = useRouter()
  const list = useShoppingList()
  const [attempt, setAttempt] = useState(0)
  const name = decodeParam(router.params.name || '')
  const difficulty = decodeParam(router.params.difficulty || '')
  const cookTime = decodeParam(router.params.cook_time || '')
  const [recipe, setRecipe] = useState<Recipe | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    async function load() {
      setLoading(true)
      let r = getLocalRecipe(name)
      if (!r) {
        r = await fetchRecipeFromAPI(name)
      }
      if (!active) return
      setRecipe(r)
      setLoading(false)
    }
    if (name) load()
    else setLoading(false)
    return () => { active = false }
  }, [name, attempt])

  useShareAppMessage(() => ({
    title: recipe ? `跟我一起做${recipe.name}` : '到底吃啥哟 - 美食菜谱',
    path: `/pages/recipe/recipe?name=${encodeURIComponent(name)}`,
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
        <View className='recipe-tools'>
          <Button className='shopping-add' onClick={() => setAttempt(value => value + 1)}>再试一次</Button>
          <Button className='shopping-button' onClick={() => Taro.switchTab({ url: '/pages/ingredient/ingredient' })}>按食材找菜</Button>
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
            <Text key={i} className='ingredient-tag'>{item}</Text>
          ))}
        </View>
        <View className='recipe-tools'>
          {recipe.ingredients.length > 0 && recipe.ingredients[0] !== '暂无食材信息' && (
            <Button className='shopping-add' onClick={() => list.add(recipe.name, recipe.ingredients)}>加入买菜清单</Button>
          )}
          <ShoppingButton list={list} />
        </View>
      </View>

      <ShoppingList list={list} />
      <View className='recipe-section'>
        <Text className='section-title'>做法步骤</Text>
        <CookingSteps steps={recipe.steps} />
      </View>

      <View className='recipe-footer'>
        <Button className='share-recipe-btn' openType='share'>
          <Text className='share-recipe-btn-text'>分享菜谱给朋友</Text>
        </Button>
      </View>
    </View>
  )
}
