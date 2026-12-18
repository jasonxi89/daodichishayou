import { Button, Input, Text, View } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { useState } from 'react'
import { useTaste, type Preference } from '../../utils/taste'
import { useCatalog } from '../../services/kitchen'

const groups: [Preference, string][] = [
  ['likes', '收藏和拿手菜'],
  ['avoid', '不吃的食材或菜名'],
  ['less', '以后少推荐'],
  ['recent', '刚吃过'],
  ['today', '今天不想吃'],
]
export default function Taste() {
  const { taste, toggle } = useTaste()
  const [newName, setName] = useState('')
  const [find, search] = useState('')
  const [query, setQuery] = useState('')
  const catalog = useCatalog()
  function add(key: Preference) {
    const name = newName.trim()
    if (!name) return
    if (!taste[key].includes(name)) toggle(key, name)
    setName('')
  }
  const live = catalog.items.filter((item) => item.tier === 'premium')
  return (
    <View className='companion paper-texture'>
      <Text className='club-eyebrow'>偏好只存本机</Text>
      <Text className='club-title'>我的口味</Text>
      <Text className='club-caption'>
        收藏的菜更常抽到。「少推荐」仍有机会出现。刚吃过和今天不想吃的菜明天恢复。
      </Text>
      <View className='club-card'>
        <Input
          className='club-input'
          placeholder='输入一道菜或一种食材'
          maxlength={40}
          value={newName}
          onInput={(e) => setName(e.detail.value)}
        />
        <View className='club-line'>
          <Button className='club-text' onClick={() => add('likes')}>
            ＋ 收藏
          </Button>
          <Button className='club-text' onClick={() => add('less')}>
            少推荐
          </Button>
          <Button className='club-text club-danger' onClick={() => add('avoid')}>
            不吃这个
          </Button>
        </View>
      </View>
      {groups.map(([k, title]) => (
        <View key={k}>
          <Text className='club-heading'>
            {title} · {taste[k].length}
          </Text>
          {k === 'avoid' && (
            <Text className='club-caption'>
              按菜名和已知用料中的文字排除，不包含未标明的配料。过敏请自行核实。
            </Text>
          )}
          <View className='club-choice'>
            {taste[k].map((n) => (
              <Button
                key={n}
                className='club-chip'
                aria-label={`取消${title}中的${n}`}
                onClick={() => toggle(k, n)}
              >
                {n} ×
              </Button>
            ))}
          </View>
        </View>
      ))}
      <View className='club-actions'>
        <Button
          className='club-cta'
          disabled={!taste.likes.length}
          onClick={() => {
            Taro.eventCenter.trigger('ddcsy:favorite-draw')
            Taro.navigateBack()
          }}
        >
          从收藏里抽
        </Button>
      </View>
      <Text className='club-heading ruled'>找菜谱</Text>
      <View className='club-line'>
        <Input
          className='club-input'
          value={find}
          placeholder='想做什么菜？'
          maxlength={45}
          onInput={(e) => search(e.detail.value)}
          onConfirm={() => setQuery(find.trim())}
        />
        <Button className='club-chip' onClick={() => setQuery(find.trim())}>
          查找
        </Button>
      </View>
      <Text className='club-caption'>点击下方菜名时向服务查询，店铺和偏好不会一起发送。</Text>
      <View className='club-choice'>
        {query && (
          <Button
            className='club-chip chosen'
            onClick={() => Taro.navigateTo({ url: `/pages/recipe/recipe?name=${encodeURIComponent(query)}` })}
          >
            查看{query}
          </Button>
        )}
        {live
          .filter((v) => !query || v.name.includes(query))
          .slice(0, 12)
          .map((v) => (
            <Button
              key={v.id}
              className='club-chip'
              onClick={() =>
                Taro.navigateTo({ url: `/pages/recipe/recipe?name=${encodeURIComponent(v.name)}&id=${v.id}` })
              }
            >
              精品 · {v.name}
            </Button>
          ))}
      </View>
    </View>
  )
}
