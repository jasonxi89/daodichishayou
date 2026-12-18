import { Button, Text, View } from '@tarojs/components'
import { useState } from 'react'
import { call, lookupAvailable, message, useCatalog } from '../../services/kitchen'
import { useTaste } from '../../utils/taste'
import './index.scss'

const signals = [
  ['success', '做成功了'],
  ['wrong_steps', '步骤有误'],
  ['wrong_material', '食材不对'],
  ['wrong_amount', '用量不准'],
  ['unsafe', '有安全疑问'],
]

export default function RecipeFeedback({
  name,
  id,
  revision,
}: {
  name: string
  id?: number
  revision?: number
}) {
  const catalog = useCatalog()
  const item =
    !id && id !== 0 ? catalog.items.find((r) => r.name === name && r.builtin_key === name) : undefined
  const recipeId = id ?? item?.id ?? 0
  const version = revision ?? item?.revision
  const [sent, setSent] = useState('')
  const [busy, setBusy] = useState(false)
  const { taste, toggle } = useTaste()
  const favorite = taste.likes.includes(name)
  const feedback = async (kind: string) => {
    if (busy || sent) return
    setBusy(true)
    try {
      const r = await call<{ ok: boolean }>('library/feedback', {
        kind,
        name,
        recipe_id: recipeId,
        ...(recipeId && version != null ? { revision: version } : {}),
      })
      if (r?.ok) setSent(kind)
      else throw new Error('反馈暂未送达')
    } catch (err) {
      message(err)
    } finally {
      setBusy(false)
    }
  }
  return (
    <View className='recipe-vote'>
      <View className='recipe-vote__head'>
        <Text>这份做法怎么样？</Text>
        <Button aria-pressed={favorite} onClick={() => toggle('likes', name)}>
          {favorite ? '已收藏' : '收藏这道菜'}
        </Button>
      </View>
      {!lookupAvailable() ? (
        <Text className='vote-caption'>当前菜谱服务暂不支持反馈</Text>
      ) : sent ? (
        <Text className='vote-caption'>
          已收到「{signals.find((s) => s[0] === sent)?.[1]}」，谢谢你的反馈。
        </Text>
      ) : (
        <>
          <View className='vote-actions'>
            {signals.map(([kind, label]) => (
              <Button key={kind} disabled={busy} onClick={() => feedback(kind)}>
                {label}
              </Button>
            ))}
          </View>
          <Text className='vote-caption'>反馈只提交菜名、编号、版本和问题类型。</Text>
        </>
      )}
    </View>
  )
}
