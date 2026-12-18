import { Button, Text, View } from '@tarojs/components'
import type { QuickDish, RecommendedDish } from '../../services/api'
import { classifyProtein, getFoodEmoji } from '../../utils/foodMeta'
import { extraShoppingItems } from '../../utils/shopping'
import { credit } from '../../services/kitchen'
import RecipeFeedback from '../../components/RecipeFeedback'
import CookingSteps from '../../components/CookingSteps'

export type DisplayDish = QuickDish & Partial<Pick<
  RecommendedDish,
  'ingredients' | 'steps' | 'extra_ingredients'
>> & {
  source?: string
  id?: number
  tier?: string
  detailStatus?: 'idle' | 'streaming' | 'complete' | 'error'
}

const EXTRA_MARKER = String.fromCodePoint(0x1f6d2)
const PROTEIN_CLASS = {
  'animal-protein': 'meat',
  vegetarian: 'vegetarian',
  unknown: 'unknown',
} as const

interface DishCardProps {
  dish: DisplayDish
  expanded: boolean
  onToggle: () => void
  onRetry: () => void
  onAdd: (name: string, ingredients: string[]) => void
}

export default function DishCard({ dish, expanded, onToggle, onRetry, onAdd }: DishCardProps) {
  const ingredients = dish.ingredients ?? []
  const steps = dish.steps ?? []
  const extras = extraShoppingItems(ingredients, dish.extra_ingredients)
  const ready = dish.detailStatus === 'complete'
  return (
    <View className='dish-card'>
      <Button className='dish-toggle' aria-expanded={expanded} onClick={onToggle}>
        <View className='dish-header'>
          <Text className={`dish-emoji dish-emoji--${PROTEIN_CLASS[classifyProtein(dish.name)]}`} aria-hidden>
            {getFoodEmoji(dish.name)}
          </Text>
          <View className='dish-info'>
            <Text className='dish-name'>{dish.name}</Text>
            <Text className='dish-summary'>{dish.summary}</Text>
          </View>
          <View className='dish-meta'>
            {dish.difficulty && <Text className='dish-badge'>{dish.difficulty}</Text>}
            {dish.cook_time && <Text className='dish-time'>{dish.cook_time}</Text>}
          </View>
        </View>
        {extras.length > 0 && <Text className='extra-summary'>还需备齐 · {extras.join('、')}</Text>}
        <Text className='dish-expand-hint'>{expanded ? '收起详情 ▲' : '查看详情 ▼'}</Text>
      </Button>
      {/* Keep the step checkmarks when comparing two recipes. */}
      {(expanded || ready) && (
        <View className='dish-detail' style={{display:expanded?'block':'none'}}>
          {dish.detailStatus === 'error' && (
            <Button className='load-more-btn' onClick={onRetry}>做法没加载好，点此重试</Button>
          )}
          {ingredients.length > 0 && (
            <View className='dish-ingredients'>
              <Text className='dish-detail-label'>食材清单</Text>
              <View className='dish-ingredient-tags'>
                {ingredients.map((item, index) => {
                  const extra = extras.includes(item)
                  return (
                    <Text key={index} className={`dish-ingredient-tag ${extra ? 'extra' : ''}`}>
                      {extra ? `${EXTRA_MARKER} ${item}` : item}
                    </Text>
                  )
                })}
              </View>
              {extras.length > 0 && <Text className='extra-hint'>{EXTRA_MARKER} = 需额外购买</Text>}
              {expanded && ready && (
                <Button className='shopping-add' onClick={() => onAdd(dish.name, extras.length ? extras : ingredients)}>
                  {extras.length ? '把缺的加入买菜清单' : '加入买菜清单'}
                </Button>
              )}
            </View>
          )}
          {steps.length > 0 && (
            <View className='dish-steps'>
              <Text className='dish-detail-label'>做法步骤</Text>
              <CookingSteps steps={steps} />
            </View>
          )}
          {ready && <Text className='club-caption'>{dish.source ? credit(dish) : '智能推荐 · 可能由 AI 生成，请核对食材与熟度'}</Text>}
          {ready && <RecipeFeedback name={dish.name} id={dish.recipe_id ?? dish.id} revision={dish.revision} />}
          {dish.detailStatus === 'streaming' && <Text className='dish-summary'>做法加载中...</Text>}
        </View>
      )}
    </View>
  )
}
