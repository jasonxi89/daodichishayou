import { Button, Text, View } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { getDateShort, getMealName } from '../../utils/dateLabel'
import { HISTORY_LIMIT, type Meal, saveMeals } from '../../utils/mealHistory'
import Sheet from '../Sheet'
import './index.scss'

interface Props {
  meals: Meal[]
  onClose: () => void
}

export default function MealHistory({ meals, onClose }: Props) {
  const remove = (meal: Meal) => {
    Taro.showModal({
      title: '删除这餐记录？',
      content: meal.foods.join('、'),
      confirmText: '删除',
      success: ({ confirm }) => {
        if (confirm) saveMeals(meals.filter(item => item.id !== meal.id))
      },
    })
  }

  return (
    <Sheet title='最近吃过' onClose={onClose}>
      <Text className='meals-hint'>
        {meals.length
          ? `本机保留最近 ${HISTORY_LIMIT} 餐，点菜名看做法`
          : '抽好菜单后点「就它了！」，就能在这里找到这餐。'}
      </Text>
      {meals.map(meal => {
        const date = new Date(meal.ts)
        return (
          <View className='meal' key={meal.id}>
            <View className='meal__heading'>
              <Text className='meal__date'>{getDateShort(date)} · {getMealName(date.getHours())}</Text>
              <Button className='meal__remove' aria-label={`删除${meal.foods.join('、')}的记录`} onClick={() => remove(meal)}>删除</Button>
            </View>
            <View className='meal__foods'>
              {meal.foods.map(food => (
                <Button
                  key={food}
                  className='meal__food'
                  aria-label={`查看${food}的菜谱`}
                  onClick={() => Taro.navigateTo({ url: `/pages/recipe/recipe?name=${encodeURIComponent(food)}` })}
                >
                  {food} ›
                </Button>
              ))}
            </View>
          </View>
        )
      })}
    </Sheet>
  )
}
