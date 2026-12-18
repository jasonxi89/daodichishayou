import { useState } from 'react'
import Taro from '@tarojs/taro'
import { View, Text, Button } from '@tarojs/components'
import { call, message, useCatalog } from '../../services/kitchen'
import { flip } from '../../utils/taste'
import { uniqueNames } from '../../utils/localData'
import Sheet from '../../components/Sheet'

export default function PhotoPicker({ onAdd }: { onAdd: (names: string[]) => boolean }) {
  const { photos } = useCatalog()
  const [busy, setBusy] = useState(false)
  const [suggestions, show] = useState<string[]>([])
  const [checked, select] = useState<string[]>([])
  if (!photos) return null

  const choose = async () => {
    if (busy) return
    setBusy(true)
    try {
      const media = await Taro.chooseMedia({
        count: 1,
        mediaType: ['image'],
        sourceType: ['camera', 'album'],
        sizeType: ['compressed'],
      })
      const path = media.tempFiles[0]?.tempFilePath
      if (!path) return
      const permit = await Taro.showModal({
        title: '识别这一张食材照片？',
        content:
          '将压缩图发送到菜谱服务及所配置的 AI 服务识别。小程序后端不保存照片。请勿选择含人脸或隐私信息的图片。',
        confirmText: '同意识别',
      })
      if (!permit.confirm) return
      const compressed = await Taro.compressImage({ src: path, quality: 62, compressedWidth: 1080 })
      const jpeg = Taro.getFileSystemManager().readFileSync(compressed.tempFilePath, 'base64')
      if (typeof jpeg !== 'string' || jpeg.length > 1400000 || !jpeg.startsWith('/9j/'))
        throw Error('请使用小于 1 MB 的 JPEG 图片')
      const results = await call<{ ingredients: string[] }>(
        'library/photo',
        { jpeg },
        undefined,
        undefined,
        65000
      )
      const names = uniqueNames(results.ingredients)
      if (!names.length) throw Error('没能确认食材，请手动选择')
      show(names)
      select(names)
    } catch (err) {
      if (!String((err as { errMsg?: string })?.errMsg).includes('cancel')) message(err)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Button className='club-text' disabled={busy} onClick={choose}>
        {busy ? '识别中…' : '拍照选食材'}
      </Button>
      {!!suggestions.length && (
        <Sheet
          title='请核对食材'
          onClose={() => show([])}
          footer={
            <Button
              className='club-cta'
              disabled={!checked.length}
              onClick={() => {
                if (onAdd(checked)) show([])
              }}
            >
              加入选中的 {checked.length} 种
            </Button>
          }
        >
          <Text className='club-note'>
            点掉认错的。照片无法判断食材是否新鲜或安全，无法确认的食材请勿食用。
          </Text>
          <View className='club-choice'>
            {suggestions.map((n) => (
              <Button
                key={n}
                className={`club-chip ${checked.includes(n) ? 'chosen' : ''}`}
                onClick={() => select(flip(checked, n))}
              >
                {n}
              </Button>
            ))}
          </View>
        </Sheet>
      )}
    </>
  )
}
