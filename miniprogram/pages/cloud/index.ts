import { descriptions, isCloudDebugger, probeCloud, validEnv } from '../../core/cloud'

const key = 'yunpu:dev:cloud-env'
Page({
  data: { available:false, env:'', busy:false, status:'', message:'' },
  alive: false,
  onLoad() {
    this.alive = true
    if (!isCloudDebugger()) {
      wx.reLaunch({url:'/pages/start/index'})
      return
    }
    let saved = ''
    try { saved = wx.getStorageSync(key) } catch { /* optional convenience */ }
    this.setData({available:true, env:typeof saved === 'string' && validEnv(saved) ? saved : ''})
  },
  onUnload() { this.alive = false },
  input(e:WechatMiniprogram.Input) {
    if (!this.data.busy) this.setData({env:e.detail.value, status:'', message:''})
  },
  async check() {
    if (this.data.busy || !this.data.available) return
    const env = this.data.env.trim()
    this.setData({env, busy:true, status:'', message:''})
    const result = await probeCloud(env)
    if (!this.alive) return
    if (result === 'ready') {
      try { wx.setStorageSync(key,env) } catch { /* a cache failure is not a failed probe */ }
    }
    this.setData({busy:false, status:result, message:descriptions[result]})
  },
  home() { wx.reLaunch({url:'/pages/start/index'}) }
})
