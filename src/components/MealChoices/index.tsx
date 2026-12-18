import { Button, Text, View } from '@tarojs/components'
import Sheet from '../Sheet'
import './index.scss'

interface Props {
  choices: string[]
  skipped: string[]
  onChange: (names: string[]) => void
  onClose: () => void
}

export default function MealChoices({ choices, skipped, onChange, onClose }: Props) {
  const available = choices.filter(name => !skipped.includes(name)).length
  return (
    <Sheet
      title='候选菜单'
      onClose={onClose}
      footer={
        <View className='choices-actions'>
          <Button className='choices-reset' disabled={!skipped.length} onClick={() => onChange([])}>全部恢复</Button>
          <Button className='choices-done' onClick={onClose}>完成 · {available} 道可选</Button>
        </View>
      }
    >
      <Text className='choices-instruction'>点掉不想吃的，再点加回来。换分类后自动恢复。</Text>
      <View className='choices'>
        {choices.map(name => {
          const excluded = skipped.includes(name)
          return (
            <Button
              key={name}
              className={`choice ${excluded ? 'choice--skipped' : ''}`}
              aria-label={name}
              aria-pressed={!excluded}
              disabled={!excluded && available === 1}
              onClick={() => onChange(excluded ? skipped.filter(item => item !== name) : [...skipped, name])}
            >
              <Text className='choice__status'>{excluded ? '＋' : '✓'}</Text>
              <Text className='choice__text'>{name}</Text>
            </Button>
          )
        })}
      </View>
    </Sheet>
  )
}
