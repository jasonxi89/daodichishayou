import { Button, Text, View } from '@tarojs/components'
import { useMemo, useState } from 'react'
import { MENU_PRIMARY, getCategoryDisplay } from '../../data/categoryMeta'
import './index.scss'

export interface MenuGridProps {
  categories: string[]
  active: string
  loadingCategory: string | null
  notes?: Record<string, string>
  onSelect: (category: string) => void
  onTaste?: () => void
  onCustomize: () => void
}

export default function MenuGrid({
  categories,
  active,
  loadingCategory,
  notes,
  onSelect,
  onTaste,
  onCustomize,
}: MenuGridProps) {
  const [expanded, setExpanded] = useState(false)
  const available = useMemo(() => new Set(categories), [categories])
  const primary = MENU_PRIMARY.filter(category => available.has(category))
  const remaining = categories.filter(category => !MENU_PRIMARY.includes(category))
  const collapsed = remaining.includes(active) ? [...primary.slice(0, -1), active] : primary
  const visible = expanded ? [...primary, ...remaining] : collapsed

  return (
    <View className='menu-grid-section'>
      <View className='menu-grid-header'>
        <View className='menu-grid-heading'>
          <Text className='menu-grid-title'>挑个口味</Text>
        </View>
        {onTaste && <Button className='menu-feedback' aria-label='口味和收藏' onClick={onTaste}>口味收藏</Button>}
        <Button className='menu-feedback' openType='feedback'>反馈</Button>
        <Button
          className='menu-customize'
          aria-label='自定义菜单'
          onClick={onCustomize}
        >
          ＋ 自定义
        </Button>
      </View>
      <View className={`menu-grid ${expanded ? 'menu-grid--expanded' : ''}`}>
        {visible.map(category => {
          const display = getCategoryDisplay(category, notes)
          const isLoading = loadingCategory === category
          return (
            <Button
              key={category}
              className={[
                'menu-cell',
                active === category ? 'menu-cell--active' : '',
                isLoading ? 'menu-cell--loading' : '',
                category === '热门推荐' ? 'menu-cell--hot' : '',
              ].filter(Boolean).join(' ')}
              aria-label={`${display.label}，${display.note}`}
              aria-pressed={active === category}
              aria-busy={isLoading}
              onClick={() => onSelect(category)}
            >
              <Text className='menu-cell__name'>{display.label}</Text>
              <Text className='menu-cell__note'>
                {isLoading ? '正在备菜' : display.note}
              </Text>
            </Button>
          )
        })}
        {remaining.length > 0 && (
          <Button
            className={`menu-cell menu-more ${expanded ? 'menu-more--expanded' : ''}`}
            aria-label={expanded ? '收起更多分类' : '展开更多分类'}
            aria-expanded={expanded}
            onClick={() => setExpanded(value => !value)}
          >
            <Text className='menu-cell__name'>{expanded ? '收起' : '更多'}</Text>
            <Text className='menu-cell__note menu-more__arrow'>⌄</Text>
          </Button>
        )}
      </View>
    </View>
  )
}
