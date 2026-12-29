import { descriptions, developmentTarget, localOrigin, parseOrigin, probeServer } from '../../core/server-check'

const key = 'yunpu:dev:server-origin'
Page({
  data: { available:false, tools:false, origin:'', busy:false, status:'', message:'' },
  alive: false,
  onLoad() {
    const target = developmentTarget()
    if (!target) {
      wx.reLaunch({url:'/pages/start/index'})
      return
    }
    this.alive = true
    let saved = ''
    try { saved = wx.getStorageSync(key) } catch { /* optional convenience */ }
    const tools = target === 'devtools'
    const last = typeof saved === 'string' && parseOrigin(saved)
    this.setData({available:true, tools, origin:last ? last.origin : tools ? localOrigin : ''})
  },
  onUnload() { this.alive = false },
  input(e:WechatMiniprogram.Input) {
    if (!this.data.busy) this.setData({origin:e.detail.value, status:'', message:''})
  },
  async check() {
    if (this.data.busy || !this.alive) return
    const origin = this.data.origin.trim()
    this.setData({origin, busy:true, status:'', message:''})
    const result = await probeServer(origin)
    if (!this.alive) return
    if (result === 'ready') {
      try { wx.setStorageSync(key,origin) } catch { /* the connection is still healthy */ }
    }
    this.setData({busy:false, status:result, message:descriptions[result]})
  },
  home() { wx.reLaunch({url:'/pages/start/index'}) }
})
