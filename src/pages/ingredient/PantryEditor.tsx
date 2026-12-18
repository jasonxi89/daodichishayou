import { View, Text, ScrollView, Input, Button, Image } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { useCallback, useState } from 'react'
import { readLocal, splitNames, uniqueNames, writeLocal } from '../../utils/localData'
import { CATEGORIES, COMMON_INGREDIENTS, PREFERENCES } from './recommendationConfig'
import PhotoPicker from './PhotoPicker'
import { pantryFromIngredients } from '../../utils/planner'
import basket from '../../assets/market-basket.png'

const PREVIOUS_KEY = 'previousIngredients:v1'
const MAX_INGREDIENTS = 20

function validate(names: string[]): string {
  if (names.length > MAX_INGREDIENTS) return '最多选 20 种食材'
  if (names.some(name => Array.from(name).length > 64)) return '单个食材名不能超过 64 字'
  return ''
}

export function usePantry() {
  const [draft, setDraft] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [previous, setPrevious] = useState(() => {
    const last = uniqueNames(readLocal(PREVIOUS_KEY))
    return validate(last) ? [] : last
  })
  const [preference, setPreference] = useState('不限')
  const [allowExtra, setAllowExtra] = useState(false)

  function select(names: string[]) {
    const error = validate(names)
    if (error) {
      Taro.showToast({ title: error, icon: 'none' })
      return false
    }
    setSelected(names)
    return true
  }

  function toggle(name: string) {
    select(selected.includes(name) ? selected.filter(item => item !== name) : [...selected, name])
  }

  function addDraft() {
    const next = uniqueNames([...selected, ...splitNames(draft)])
    if (next.length !== selected.length && !select(next)) return false
    setDraft('')
    return true
  }

  const remember = useCallback((names: string[]) => {
    if (writeLocal(PREVIOUS_KEY, names, names.length > 0)) setPrevious(names)
  }, [])

  return {
    draft, setDraft, selected, select, toggle, addDraft, previous, remember,
    preference, setPreference, allowExtra, setAllowExtra,
  }
}

export default function PantryEditor({ pantry }: { pantry: ReturnType<typeof usePantry> }) {
  const [category, setCategory] = useState('蔬菜')
  const { selected, previous, preference, allowExtra } = pantry
  return (
    <View className='pantry' id='pantry-form'>
      <View className='pantry-heading'>
        <View>
          <Text className='pantry-title'>冰箱里有啥？</Text>
          <Text className='pantry-tip'>点选或输入食材，用逗号隔开</Text>
        </View>
        <Image className='pantry-art' src={basket} mode='aspectFit' aria-hidden />
      </View>

      <View className='input-row'>
        <Input
          className='ingredient-input'
          aria-label='输入食材'
          placeholder='输入食材名，如：鸡蛋'
          maxlength={1500}
          value={pantry.draft}
          onInput={e => pantry.setDraft(e.detail.value)}
          onConfirm={pantry.addDraft}
        />
        <Button className='input-add-btn' onClick={pantry.addDraft}>添加</Button>
      </View>

      <View className='club-line'>
        <Button className='club-text' onClick={()=>{
          const all = uniqueNames([...selected, ...splitNames(pantry.draft)])
          const error = validate(all)
          if (error) {
            Taro.showToast({ title: error, icon: 'none' })
            return
          }
          if (pantryFromIngredients(all)) Taro.navigateTo({ url: '/pages/plan/plan?from=pantry' })
        }}
        >指定必用食材 · 配一桌 ›</Button>
        <PhotoPicker onAdd={ns=>pantry.select(uniqueNames([...selected,...ns]))} />
      </View>
      {selected.length > 0 ? (
        <View className='selection'>
          <View className='selection__head'>
            <Text className='selection__text'>已选食材</Text>
            <Text className='selection__count'>{selected.length} / {MAX_INGREDIENTS}</Text>
            <Button className='pantry-link' onClick={() => { pantry.select([]); pantry.setDraft('') }}>清空</Button>
          </View>
          <View className='selected-tags'>
            {selected.map(name => (
              <Button key={name} className='selected-tag' aria-label={`移除${name}`} onClick={() => pantry.toggle(name)}>
                <Text className='selected-tag-text'>{name}</Text>
                <Text className='selected-tag-x'>✕</Text>
              </Button>
            ))}
          </View>
        </View>
      ) : previous.length > 0 && (
        <View className='previous-set'>
          <Button className='previous-set__use' onClick={() => pantry.select(previous)}>
            沿用上次 · {previous.join('、')}
          </Button>
          <Button className='pantry-link' aria-label='删除上次的食材记录' onClick={() => pantry.remember([])}>删除</Button>
        </View>
      )}

      <View className='section'>
        <View className='section-head'>
          <Text className='section-title'>常用食材</Text>
          <Button className='pantry-link' openType='feedback'>反馈</Button>
        </View>
        <ScrollView scrollX className='category-scroll'>
          <View className='category-tabs'>
            {CATEGORIES.map(cat => (
              <Button
                key={cat}
                className={`category-tab ${category === cat ? 'active' : ''}`}
                aria-pressed={category === cat}
                onClick={() => setCategory(cat)}
              >
                {cat}
              </Button>
            ))}
          </View>
        </ScrollView>
        <View className='ingredient-grid'>
          {COMMON_INGREDIENTS[category].map(name => (
            <Button
              key={name}
              className={`ingredient-chip ${selected.includes(name) ? 'selected' : ''}`}
              aria-pressed={selected.includes(name)}
              onClick={() => pantry.toggle(name)}
            >
              <Text className='ingredient-chip-text'>{name}</Text>
            </Button>
          ))}
        </View>
      </View>

      <View className='section'>
        <View className='section-head'><Text className='section-title'>口味偏好</Text></View>
        <View className='pref-tags'>
          {PREFERENCES.map(item => (
            <Button
              key={item}
              className={`pref-tag ${preference === item ? 'active' : ''}`}
              aria-pressed={preference === item}
              onClick={() => pantry.setPreference(item)}
            >
              {item}
            </Button>
          ))}
        </View>
      </View>

      <Button
        className='toggle-row'
        aria-pressed={allowExtra}
        aria-label='允许额外买菜'
        onClick={() => pantry.setAllowExtra(prev => !prev)}
      >
        <View className='toggle-label'>
          <Text className='toggle-title'>允许额外买菜</Text>
          <Text className='toggle-subtitle'>{allowExtra ? '可补买 1 到 2 种主料，调料另备' : '只用现有主料，调料另备'}</Text>
        </View>
        <View className={`toggle-switch ${allowExtra ? 'active' : ''}`}>
          <View className='toggle-knob' />
        </View>
      </Button>
    </View>
  )
}
