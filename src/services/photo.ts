import Taro from '@tarojs/taro'

// The canvas redraw strips metadata and also turns a PNG screenshot into JPEG.
// Keep the entire JSON body below 1 MiB, including the Base64 expansion.
const MAX_BYTES = 675000
function canvasNode() {
  return new Promise<Taro.Canvas>((resolve, reject) => {
    Taro.createSelectorQuery()
      .select('#pantryPhoto')
      .fields({ node: true })
      .exec((results) => {
        const canvas = results[0]?.node
        if (!canvas?.createImage) reject(Error('当前微信暂不支持转换图片，请手动选择食材'))
        else resolve(canvas)
      })
  })
}
export async function preparePhoto(path: string) {
  const canvas = await canvasNode()
  const picture = canvas.createImage()
  await new Promise<void>((resolve, reject) => {
    picture.onload = () => resolve()
    picture.onerror = () => reject(Error('无法读取图片，请换一张'))
    picture.src = path
  })
  if (!picture.width || !picture.height) throw Error('图片尺寸无效，请换一张')
  const files = Taro.getFileSystemManager()
  try {
    for (const edge of [1024, 720]) {
      const ratio = Math.min(1, edge / Math.max(picture.width, picture.height))
      const w = (canvas.width = Math.max(1, Math.round(picture.width * ratio)))
      const h = (canvas.height = Math.max(1, Math.round(picture.height * ratio)))
      const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, w, h)
      ctx.drawImage(picture as unknown as CanvasImageSource, 0, 0, w, h)
      const { tempFilePath: filePath } = await Taro.canvasToTempFilePath({
        canvas,
        fileType: 'jpg',
        width: w,
        height: h,
        destWidth: w,
        destHeight: h,
        quality: edge === 1024 ? 0.78 : 0.6,
      })
      const size = await new Promise<number>((resolve, reject) =>
        files.getFileInfo({ filePath, success: (r) => resolve(r.size), fail: reject })
      )
      if (!size || size > MAX_BYTES) continue
      const data = await new Promise<string | ArrayBuffer>((resolve, reject) =>
        files.readFile({ filePath, encoding: 'base64', success: (r) => resolve(r.data), fail: reject })
      )
      if (typeof data === 'string' && data.startsWith('/9j/') && data.length <= 900000) return data
    }
    throw Error('图片过大或格式不支持，请换一张')
  } finally {
    canvas.width = canvas.height = 1
  }
}
