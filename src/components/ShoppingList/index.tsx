import { Button, Text, View } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { useEffect, useState } from 'react'
import { writeLocal } from '../../utils/localData'
import { addShoppingGroup, readShoppingList, SHOPPING_KEY, shoppingText, type ShoppingGroup } from '../../utils/shopping'
import Sheet from '../Sheet'
import './index.scss'

const LIST_CHANGED = 'ddcsy:shopping'

export function useShoppingList() {
  const [groups, setGroups] = useState(readShoppingList)
  const [visible, setVisible] = useState(false)

  // A recipe can be opened over either tab. Keep their badges in sync.
  useEffect(() => {
    Taro.eventCenter.on(LIST_CHANGED, setGroups)
    return () => { Taro.eventCenter.off(LIST_CHANGED, setGroups) }
  }, [])

  const save = (next: ShoppingGroup[]) => {
    if (!writeLocal(SHOPPING_KEY, next)) return false
    setGroups(next)
    Taro.eventCenter.trigger(LIST_CHANGED, next)
    return true
  }
  const add = (name: string, ingredients: string[], replace = false) => {
    const next = addShoppingGroup(groups, name, ingredients, replace)
    if (next === groups || save(next)) setVisible(true)
  }
  const remaining = groups.reduce((sum, group) => sum + group.items.filter(item => !item.checked).length, 0)

  return { groups, remaining, visible, setVisible, add, save }
}

type Shopping = ReturnType<typeof useShoppingList>

export function ShoppingButton({ list }: { list: Shopping }) {
  return (
    <Button className='shopping-button' aria-label={`买菜清单，${list.remaining} 项待买`} onClick={() => list.setVisible(true)}>
      <Text>买菜清单</Text>
      {list.remaining > 0 && <Text className='shopping-button__count'>{list.remaining}</Text>}
    </Button>
  )
}

export default function ShoppingList({ list }: { list: Shopping }) {
  if (!list.visible) return null
  const { groups, remaining, save } = list
  const toggleItem = (group: ShoppingGroup, index: number) => {
    save(groups.map(current => current !== group ? current : {
      ...group,
      items: group.items.map((item, i) => i === index ? { ...item, checked: !item.checked } : item),
    }))
  }
  const remove = (group: ShoppingGroup) => {
    Taro.showModal({
      title: '移出买菜清单？',
      content: group.name,
      confirmText: '移除',
      success: ({ confirm }) => { if (confirm) save(groups.filter(item => item !== group)) },
    })
  }
  const copy = () => Taro.setClipboardData({
    data: shoppingText(groups),
    fail: () => Taro.showToast({ title: '复制失败，请重试', icon: 'none' }),
  })
  return (
    <Sheet
      title='买菜清单'
      onClose={() => list.setVisible(false)}
      footer={groups.length > 0 && (
        <Button className='shopping-copy' onClick={copy} disabled={!remaining}>
          {remaining ? `复制待买清单（${remaining} 项）` : '买齐了'}
        </Button>
      )}
    >
      <Text className='shopping-hint'>
        {groups.length ? '点一下勾掉已有的食材，清单保存在本机' : '看菜谱时点「加入买菜清单」，把要买的食材放到一起。'}
      </Text>
      {groups.map(group => (
        <View key={group.name} className='shopping-group'>
          <View className='shopping-group__title'>
            <Text className='shopping-group__name'>{group.name}</Text>
            <Button className='shopping-remove' aria-label={`移除${group.name}`} onClick={() => remove(group)}>移除</Button>
          </View>
          {group.items.map((item, index) => (
            <Button
              key={item.text}
              className={`shopping-item ${item.checked ? 'is-checked' : ''}`}
              aria-label={`${group.name}，${item.text}`}
              aria-pressed={item.checked}
              onClick={() => toggleItem(group, index)}
            >
              <Text className='shopping-item__check'>{item.checked ? '✓' : ''}</Text>
              <Text className='shopping-item__text'>{item.text}</Text>
            </Button>
          ))}
        </View>
      ))}
    </Sheet>
  )
}
