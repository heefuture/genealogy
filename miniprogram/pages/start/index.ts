import { current, lastId, listFamilies, modeLabel, newFamily, notifyError, openFamily, openExample, requestId } from '../../core/session'
import type { Summary } from '../../core/store'

function enter() { wx.reLaunch({url:'/pages/home/index'}) }
Page({
  data:{ families:[] as Summary[], loading:true, busy:false, creating:false, title:'我的家谱',
    token:'', modeLabel, problem:'', choosing:false, activeId:'', hasExample:false },
  onLoad(options) {
    this.setData({choosing: options.choose === '1'})
    this.refresh()
  },
  async refresh() {
    this.setData({loading:true,problem:''})
    try {
      const families = await listFamilies()
      this.setData({families,activeId:current()?.id || '',hasExample:families.some(f=>f.id==='example-lu')})
      const last = lastId()
      if (!this.data.choosing && last && families.some(f=>f.id===last)) {
        await openFamily(last)
        enter()
      }
    } catch(e) { this.setData({problem:e instanceof Error ? e.message : '读取家谱失败'}) }
    finally { this.setData({loading:false}) }
  },
  showForm() { this.setData({creating:true, title:'我的家谱',token:requestId()}) },
  cancel() { if(!this.data.busy)this.setData({creating:false}) },
  input(e: WechatMiniprogram.Input) { this.setData({title:e.detail.value,token:requestId()}) },
  async save() {
    if(this.data.busy)return
    this.setData({busy:true})
    try { await newFamily(this.data.title,this.data.token);enter() }
    catch(e) { notifyError(e) }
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
