import { PropsWithChildren } from 'react'
import Taro, { useLaunch } from '@tarojs/taro'
import { loadThemeFonts } from './utils/themeFonts'

import { refreshCatalog } from './services/kitchen'
import './app.scss'

function App({ children }: PropsWithChildren<any>) {
  useLaunch(() => {
    void loadThemeFonts()
    void refreshCatalog()
    Taro.onAppShow(() => { void refreshCatalog() })
  })

  return children
}

export default App
