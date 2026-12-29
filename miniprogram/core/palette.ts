import { Theme } from './model'
import * as colors from './colors'

export function paintBars(theme: Theme, tab = false) {
  const scheme = colors[theme]
  const dark = theme === 'gold' || theme === 'night'
  wx.setNavigationBarColor?.({backgroundColor:scheme.backgroundColor,frontColor:dark?'#ffffff':'#000000'})
  if (!tab) return
  wx.setTabBarStyle?.({...scheme,borderStyle:dark?'black':'white'})
  for (let index=0;index<3;index++) {
    const base = 'assets/tab-'+theme+'-'+index
    wx.setTabBarItem?.({index,iconPath:base+'.png',selectedIconPath:base+'-on.png'})
  }
}
export const themeNames: Record<Theme,string> = { paper:'暖宣纸',jade:'青山黛',song:'宋韵雅白',gold:'朱砂鎏金',night:'水墨玄青' }
