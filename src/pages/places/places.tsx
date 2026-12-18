import { Button, Input, Text, View, Image } from '@tarojs/components'
import Taro, { useRouter } from '@tarojs/taro'
import { useState } from 'react'
import {
  places,
  savePlaces,
  inRange,
  distance,
  type Place,
  LAST_PLACE,
  copyFood,
  orderFood,
  takeawayAvailable,
} from '../../utils/dining'
import { getLocalRecipe } from '../../data/recipes'
import { rememberMeal } from '../../utils/mealHistory'
import { readLocal, writeLocal } from '../../utils/localData'
import { allowed, flip, useTaste, ordered } from '../../utils/taste'
import bowl from '../../assets/noodle-bowl.png'

function Filter({
  label,
  value,
  options,
  set,
}: {
  label: string
  value: number
  options: number[]
  set: (n: number) => void
}) {
  return (
    <View className='club-line'>
      <Text className='club-caption'>{label}</Text>
      <View className='club-segment club-grow'>
        {options.map((n) => (
          <Button
            key={n}
            className={`club-chip ${n === value ? 'chosen' : ''}`}
            aria-pressed={n === value}
            onClick={() => set(n)}
          >
            {n ? `≤ ${n}` : '不限'}
          </Button>
        ))}
      </View>
    </View>
  )
}
type Entry = Omit<Place, 'price' | 'walk'> & { price: string; walk: string }
function form(place: Place): Entry {
  return { ...place, price: String(place.price ?? ''), walk: String(place.walk ?? '') }
}
export default function Places() {
  const query = useRouter().params.food
  const [food] = useState(() => {
    try {
      return decodeURIComponent(query || '')
    } catch {
      return ''
    }
  })
  const [items, update] = useState(places)
  const [budget, setBudget] = useState(0)
  const [walk, setWalk] = useState(0)
  const [skipped, skip] = useState<string[]>([])
  const [last, saveLast] = useState(() => readLocal(LAST_PLACE))
  const [avoid, setAvoid] = useState(!!last)
  const [editing, edit] = useState<Entry | null>(null)
  const [chosen, choose] = useState<Place | null>(null)
  const [origin, setOrigin] = useState<{ latitude: number; longitude: number } | null>(null)
  const [saved, mark] = useState(false)
  const { taste } = useTaste()

  function save(draft: Entry) {
    const next = {
      ...draft,
      name: draft.name.trim(),
      dish: draft.dish.trim(),
      price: draft.price.trim() ? Number(draft.price) : null,
      walk: draft.walk.trim() ? Number(draft.walk) : null,
      id: draft.id || String(Date.now()),
    }
    if (
      !next.name ||
      [draft.price, draft.walk].some((n) => n && !/^\d+(?:\.\d{1,2})?$/.test(n)) ||
      [next.price, next.walk].some((n) => n !== null && (!Number.isFinite(n) || n < 0))
    ) {
      Taro.showToast({ title: next.name ? '请检查价格和步行时间' : '请先填写店名', icon: 'none' })
      return
    }
    if (items.some((p) => p.id !== next.id && p.name === next.name && p.dish === next.dish)) {
      Taro.showToast({ title: '已记过，可在清单里编辑', icon: 'none' })
      return
    }
    const list = [next, ...items.filter((v) => v.id !== next.id)]
    if (savePlaces(list)) {
      update(list)
      edit(null)
      skip(skipped.filter((n) => n !== next.name))
    }
  }
  function remove(p: Entry) {
    Taro.showModal({
      title: '删除这家店？',
      content: p.name,
      success: ({ confirm }) => {
        if (!confirm) return
        const list = items.filter((v) => v.id !== p.id)
        if (savePlaces(list)) {
          update(list)
          if (p.id === last && writeLocal(LAST_PLACE, '')) {
            saveLast('')
            setAvoid(false)
          }
          edit(null)
        }
      },
    })
  }
  const gap = (p: Place) =>
    origin && p.lat != null && p.lng != null ? distance(origin.latitude, origin.longitude, p.lat, p.lng) : null
  const previous = items.find((p) => p.id === last)
  const reason = (p: Place) =>
    p.dish && !allowed(taste, p.dish, getLocalRecipe(p.dish)?.ingredients)
      ? '已避开'
      : inRange(p, budget, walk) ||
        (avoid && p.name === previous?.name ? '上次吃过' : skipped.includes(p.name) ? '这次跳过' : '')
  const all = [...items].sort((a, b) => (gap(a) ?? Infinity) - (gap(b) ?? Infinity))
  const available = all.filter((p) => !reason(p))
  const draw = () => {
    const name = ordered(
      available.map((v) => v.dish),
      taste
    )[0]
    const matches = available.filter((v) => v.dish === name)
    const next = matches[Math.floor(Math.random() * matches.length)]
    if (next) {
      choose(next)
      skip([...skipped, next.name])
      mark(false)
    }
  }
  const summary = (p: Place) =>
    [
      p.price == null ? '价格待确认' : `人均 ¥${p.price}`,
      p.walk == null ? '步行时间待确认' : `单程 ${p.walk} 分钟`,
      gap(p) != null ? `直线 ${gap(p)} 米` : '',
    ]
      .filter(Boolean)
      .join(' · ')

  if (editing)
    return (
      <View className='companion paper-texture'>
        <Text className='club-eyebrow'>常吃的店 · 只存本机</Text>
        <Text className='club-title'>{editing.id ? '编辑店铺' : '记一家店'}</Text>
        <Text className='club-note'>
          只填店名就能保存，不用定位。清除微信小程序数据或换手机后，清单不会自动恢复。
        </Text>
        {(
          [
            ['name', '店名'],
            ['dish', '常点的菜'],
            ['price', '人均价格（元）'],
            ['walk', '单程步行（分钟）'],
          ] as const
        ).map(([k, label]) => (
          <View key={k}>
            <Text className='club-caption'>
              {label}
              {k === 'name' ? ' · 必填' : ' · 选填'}
            </Text>
            <Input
              className='club-input club-input--block'
              maxlength={k === 'name' || k === 'dish' ? 40 : 6}
              type={k === 'name' || k === 'dish' ? 'text' : 'digit'}
              value={String(editing[k] ?? '')}
              placeholder={label}
              onInput={(e) => edit({ ...editing, [k]: e.detail.value })}
            />
          </View>
        ))}
        <Button
          className='club-text'
          onClick={() =>
            Taro.chooseLocation({
              success: (p) =>
                edit({
                  ...editing,
                  name: editing.name || p.name?.slice(0, 40) || '',
                  address: p.address,
                  lat: p.latitude,
                  lng: p.longitude,
                }),
              fail: () => Taro.showToast({ title: '可直接填写店名', icon: 'none' }),
            })
          }
        >
          {editing.address || '＋ 从微信地图标记位置（可选）'}
        </Button>
        {editing.lat != null && (
          <Button
            className='club-text club-danger'
            onClick={() => {
              const next = { ...editing }
              delete next.address
              delete next.lat
              delete next.lng
              edit(next)
            }}
          >
            去掉位置
          </Button>
        )}
        <View className='club-actions'>
          <Button className='club-alt' onClick={() => edit(null)}>
            取消
          </Button>
          <Button className='club-cta' onClick={() => save(editing)}>
            保存店铺
          </Button>
        </View>
        {editing.id && (
          <Button className='club-text club-danger' onClick={() => remove(editing)}>
            删除
          </Button>
        )}
      </View>
    )
  if (chosen)
    return (
      <View className='companion paper-texture'>
        <Button
          className='club-text'
          onClick={() => {
            choose(null)
            skip([])
          }}
        >
          ‹ 回到常吃清单
        </Button>
        <View className='club-card club-card--focus'>
          <Image className='club-hero__art' src={bowl} mode='aspectFit' />
          <Text className='club-eyebrow'>{chosen.dish ? chosen.name : '今天去这家'}</Text>
          <Text className='club-title'>{chosen.dish || chosen.name}</Text>
          <Text className='club-caption'>{summary(chosen)}</Text>
          <View className='club-choice'>
            {chosen.dish && (
              <Button className='club-text' onClick={() => copyFood(chosen.dish)}>
                复制菜名
              </Button>
            )}
            {chosen.dish && takeawayAvailable && (
              <Button className='club-text' onClick={() => orderFood(chosen.dish)}>
                点外卖
              </Button>
            )}
            {chosen.lat != null && chosen.lng != null && (
              <Button
                className='club-text'
                onClick={() =>
                  Taro.openLocation({
                    name: chosen.name,
                    address: chosen.address,
                    latitude: chosen.lat!,
                    longitude: chosen.lng!,
                  })
                }
              >
                打开地图
              </Button>
            )}
          </View>
        </View>
        <View className='club-actions'>
          <Button className='club-alt' onClick={draw} disabled={!available.length}>
            换一家
          </Button>
          <Button
            className='club-cta'
            disabled={saved}
            onClick={() => {
              if (!writeLocal(LAST_PLACE, chosen.id)) return
              saveLast(chosen.id)
              if (chosen.dish) rememberMeal('出去吃', [chosen.dish])
              mark(true)
              setAvoid(true)
            }}
          >
            {saved ? '已记下' : '就这家'}
          </Button>
        </View>
      </View>
    )
  return (
    <View className='companion paper-texture'>
      <View className='club-hero'>
        <View className='club-grow'>
          <Text className='club-eyebrow'>常吃的店</Text>
          <Text className='club-title'>去哪儿吃？</Text>
        </View>
        <Image className='club-hero__art' src={bowl} mode='aspectFit' />
      </View>
      {food && (
        <View className='club-card'>
          <Text className='club-name'>刚抽到 · {food}</Text>
          <Button className='club-text' onClick={() => copyFood(food)}>
            复制菜名
          </Button>
        </View>
      )}
      <Filter label='人均（元）' value={budget} options={[20, 25, 40, 0]} set={setBudget} />
      <Filter label='步行（分）' value={walk} options={[3, 5, 10, 0]} set={setWalk} />
      <View className='club-choice'>
        {!!previous && (
          <Button className={`club-chip ${avoid ? 'chosen' : ''}`} onClick={() => setAvoid(!avoid)}>
            避开上次
          </Button>
        )}
        {items.some((p) => p.lat != null && p.lng != null) && (
          <Button
            className='club-text'
            onClick={() =>
              origin
                ? setOrigin(null)
                : Taro.getLocation({
                    type: 'gcj02',
                    success: (loc) => setOrigin(loc),
                    fail: () => Taro.showToast({ title: '定位不可用，可按步行时间选', icon: 'none' }),
                  })
            }
          >
            {origin ? '取消距离排序' : '按距离排序'}
          </Button>
        )}
      </View>
      <Text className='club-caption'>只显示你记下的店。步行时间由你填写，地图上显示的是直线距离。</Text>
      <View className='club-line'>
        <Text className='club-heading'>常吃清单 · {available.length} 个可选</Text>
        <Button
          className='club-text'
          onClick={() => edit(form({ id: '', name: '', dish: food, price: null, walk: null }))}
        >
          ＋ 记一家
        </Button>
      </View>
      {!items.length && <Text className='club-note'>记下公司楼下的面馆，下顿就能抽。只需店名，不用定位。</Text>}
      {all.map((p) => (
        <View className='club-ticket' key={p.id}>
          <View className='club-grow'>
            <Text className='club-name'>{p.name}</Text>
            <Text className='club-caption'>{p.dish || '到店再点'}</Text>
            <Text className='club-caption'>{summary(p)}</Text>
          </View>
          <Button className='club-text' onClick={() => edit(form(p))}>
            编辑
          </Button>
          <Button
            className={`club-chip ${reason(p) ? '' : 'chosen'}`}
            disabled={!!reason(p) && !skipped.includes(p.name)}
            onClick={() => skip(flip(skipped, p.name))}
          >
            {skipped.includes(p.name) ? '加回' : reason(p) || '可抽'}
          </Button>
        </View>
      ))}
      <View className='club-actions'>
        {available.length ? (
          <Button className='club-cta' onClick={draw}>
            从 {available.length} 个选项中抽
          </Button>
        ) : items.length ? (
          <Button
            className='club-alt'
            onClick={() => {
              skip([])
              setAvoid(false)
              setBudget(0)
              setWalk(0)
            }}
          >
            恢复候选，保留口味偏好
          </Button>
        ) : null}
      </View>
    </View>
  )
}
