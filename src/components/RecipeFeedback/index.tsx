import { Button, Text, View } from '@tarojs/components'
import { useState } from 'react'
import { call, message } from '../../services/kitchen'
import { useTaste } from '../../utils/taste'
import './index.scss'

const signals = [
  ['success', '做成功了'],
  ['wrong_steps', '步骤有误'],
  ['wrong_material', '食材不对'],
  ['wrong_amount', '用量不准'],
  ['unsafe', '有安全疑问'],
]

export default function RecipeFeedback({ name, id }: { name: string; id?: number }) {
  const [sent, setSent] = useState('')
  const [busy, setBusy] = useState(false)
  const { taste, toggle } = useTaste()
  const favorite = taste.likes.includes(name)
  const feedback = async (kind: string) => {
    if (busy || sent) return
    setBusy(true)
    try {
      const r = await call<{ ok: boolean }>('library/feedback', { kind, name, recipe_id: id || 0 })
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
      {sent ? (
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
          <Text className='vote-caption'>反馈只提交菜名、编号和问题类型。</Text>
        </>
      )}
    </View>
  )
}
