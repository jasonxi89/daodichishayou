import { Button, Text, View } from '@tarojs/components'
import { useState } from 'react'
import './index.scss'

export default function CookingSteps({ steps }: { steps: string[] }) {
  const [done, setDone] = useState<number[]>([])
  if (!steps.length) return null
  if (steps[0] === '暂无步骤信息') return <Text>{steps[0]}</Text>
  const toggle = (index: number) => setDone(prev => prev.includes(index)
    ? prev.filter(i => i !== index)
    : [...prev, index])
  return (
    <View className='cook-steps'>
      <Text className='cook-progress' aria-live='polite'>
        {done.length ? `已完成 ${done.length} / ${steps.length} 步` : '做好一步，点一下打勾'}
      </Text>
      {steps.map((step, index) => (
        <Button
          className={`cook-step ${done.includes(index) ? 'cook-step--done' : ''}`}
          key={index}
          aria-label={`第 ${index + 1} 步，${step}`}
          aria-pressed={done.includes(index)}
          onClick={() => toggle(index)}
        >
          <Text className='cook-step__number'>{done.includes(index) ? '✓' : index + 1}</Text>
          <Text className='cook-step__text'>{step}</Text>
        </Button>
      ))}
    </View>
  )
}
