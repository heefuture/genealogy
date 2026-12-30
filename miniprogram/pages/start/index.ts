import { businessOrigin } from '../../core/remote'
import { switchMode } from './account'
import { accountId, isOnline, signIn, current, lastId, listFamilies, modeLabel, newFamily, notifyError, openFamily, openExample, requestId } from '../../core/session'
import type { Summary } from '../../core/store'

function enter() { wx.reLaunch({url:'/pages/home/index'}) }
Page({
  data:{ families:[] as Summary[], loading:true, busy:false, creating:false, title:'我的家谱',
    navHeight:88, backTop:44, keyboard:0, valid:true,
    token:'', modeLabel:'', online:false, available:false, signedIn:false, notice:'', problem:'', choosing:false, activeId:'', hasExample:false },
  viewportHeight:0,
  keyboardHeight:0,
  restoreLast:true,
  onLoad(options) {
    this.restoreLast = !options.local && !options.reason
    const notice = options.reason === '401' ? '登录已过期，请重新登录。' :
      options.reason === '403' ? '家谱访问权限已改变，请重新选择。' :
      options.reason === '409' ? '家谱已更新，请重新打开核对后再试。' :
      options.reason === 'network' ? '暂时无法确认访问权限，请联网后重新打开。' : ''
    this.setData({notice})
    const capsule = wx.getMenuButtonBoundingClientRect()
    const top = wx.getWindowInfo().statusBarHeight
    this.setData({choosing: options.choose === '1', backTop:top, navHeight: Math.max(top+44,capsule.bottom+6)})
    this.refresh()
  },
  async refresh() {
    this.setData({loading:true, problem:'', families:[], online:isOnline(), signedIn:!!accountId(),
      modeLabel:modeLabel(), available:!!businessOrigin()})
    try {
      if (isOnline() && !accountId()) return
      const families = await listFamilies()
      this.setData({families,activeId:current()?.id || '',hasExample:families.some(f=>f.id==='example-lu')})
      const last = lastId()
      if (this.restoreLast && !this.data.choosing && last && families.some(f=>f.id===last)) {
        await openFamily(last)
        enter()
      }
    } catch(e) { this.setData({problem:e instanceof Error ? e.message : '读取家谱失败'}) }
    finally { this.setData({loading:false}) }
  },
  privacy(e:WechatMiniprogram.TouchEvent){
    if(!this.data.busy)wx.navigateTo({url:'/pages/privacy/index?'+(e.currentTarget.dataset.mine?'mine':'guest')+'=1'})
  },
  receipts(){if(!this.data.busy)wx.navigateTo({url:'/pages/join/index?mine=1'})},
  join(){if(!this.data.busy&&!this.data.loading)wx.navigateTo({url:'/pages/join/index'})},
  async changeMode() {
    if (this.data.busy || this.data.loading || this.data.creating) return
    this.setData({busy:true})
    try { await switchMode() }
    catch(e) { notifyError(e) }
    finally { this.setData({busy:false}) }
  },
  async login() {
    if (this.data.busy || this.data.loading) return
    this.setData({busy:true})
    try {
      await signIn()
      wx.reLaunch({url:'/pages/start/index'})
    } catch(e) { notifyError(e) }
    finally { this.setData({busy:false}) }
  },
  back() { if (!this.data.busy) wx.navigateBack() },
  showForm() {
    if (this.data.busy || this.data.creating) return
    this.viewportHeight = wx.getWindowInfo().windowHeight
    this.keyboardHeight = 0
    this.setData({creating:true, title:'我的家谱', valid:true, token:requestId(), keyboard:0})
  },
  cancel() {
    if (!this.data.busy && this.data.creating) this.setData({creating:false, keyboard:0})
  },
  keyboardChanged(e: {detail:{height:number}}) {
    if (!this.data.creating) return
    this.keyboardHeight = e.detail.height
    this.fitKeyboard(wx.getWindowInfo().windowHeight)
  },
  onResize({size}) {
    if (this.data.creating) this.fitKeyboard(size.windowHeight)
  },
  fitKeyboard(height:number) {
    // 有些系统会先缩小可用窗口，只补足键盘仍覆盖的区域。
    const inset = Math.max(0, this.viewportHeight - height)
    this.setData({keyboard:Math.max(0, this.keyboardHeight - inset)})
  },
  input(e: WechatMiniprogram.Input) {
    if (!this.data.creating || this.data.busy) return
    const title = e.detail.value
    this.setData({title, valid:!!title.trim(), token:requestId()})
  },
  async save() {
    const {busy, creating, title, token} = this.data
    if (busy || !creating || !title.trim()) return
    this.setData({busy:true})
    try {
      await newFamily(title.trim(), token)
      this.setData({creating:false, keyboard:0})
      enter()
    } catch(e) { notifyError(e) }
    finally { this.setData({busy:false}) }
  },
  async example() {
    if(this.data.busy)return
    this.setData({busy:true})
    try { await openExample(); enter() }
    catch(e) { notifyError(e) }
    finally { this.setData({busy:false}) }
  },
  async choose(e: WechatMiniprogram.TouchEvent) {
    if(this.data.busy)return
    this.setData({busy:true})
    try { await openFamily(e.currentTarget.dataset.id); enter() }
    catch(e) { notifyError(e) }
    finally { this.setData({busy:false}) }
  }
})
