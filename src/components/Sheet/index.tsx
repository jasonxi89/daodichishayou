import { Button, ScrollView, Text, View } from '@tarojs/components'
import type { ReactNode } from 'react'
import './index.scss'

interface SheetProps {
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
}

export default function Sheet({ title, onClose, children, footer }: SheetProps) {
  return (
    <View className='paper-overlay' onClick={onClose}>
      <View className='paper-sheet' role='dialog' aria-label={title} onClick={event => event.stopPropagation()}>
        <View className='paper-sheet__heading'>
          <Text className='paper-sheet__title'>{title}</Text>
          <Button className='paper-sheet__close' aria-label={`关闭${title}`} onClick={onClose}>✕</Button>
        </View>
        <ScrollView scrollY className='paper-sheet__scroll'>
          {children}
        </ScrollView>
        {footer}
      </View>
    </View>
  )
}
