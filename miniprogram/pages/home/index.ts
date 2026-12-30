import { Entry,featured,pageUrl } from '../../core/memories'
import { accountId,apply, current, notifyError, themeOf } from '../../core/session'
import { paintBars } from '../../core/palette'
import { atPerson, chart, focusedPerson, pageSize, relativeRows, takeLocation } from '../../core/home'
import type { HomeView } from '../../core/home'
import type { Family, Role } from '../../core/model'

// 只记录浏览位置。回退时用本谱最新可见资料重新计算姓名和连线。
let familyId = ''
let role: Role | null = null
let view: HomeView | null = null
const history: HomeView[] = []

function sameView(a: HomeView, b: HomeView) {
  return a.id === b.id && a.list === b.list && a.batch === b.batch && a.group === b.group
}

function remember(next: HomeView) {
  if (view && !sameView(view, next)) history.push(view)
  view = next
}

function profile(id: number) {
  wx.navigateTo({ url: '/pages/person/index?id=' + id })
}

Page({
  data: {
    theme: 'paper',
    familyName: '', memoryOnline:false, memoryTitle:'',
    count: 0,
    canEdit: false,
    list: false,
    canBack: false,
    away: false,
    atMe: false,
    busy: false,
    tree: null as ReturnType<typeof chart> | null,
    relatives: null as ReturnType<typeof relativeRows> | null,
  },

  onShow() {
    const family = current()
    if (!family) {
      wx.reLaunch({ url: '/pages/start/index' })
      return
    }
    const id = focusedPerson(family)
    paintBars(themeOf(family),true)
    if (family.id !== familyId || role !== family.role || id === null || (view && family.people[view.id]?.deleted) || history.some(entry=>family.people[entry.id]?.deleted)) {
      familyId = family.id
      role = family.role
      view = null
      history.length = 0
    }
    if (id !== null) {
      const located = takeLocation(family.id, id)
      if (!view || view.id !== id || located) remember(atPerson(id))
    }
    this.paint(family)
    return this.refreshMemory(family)
  },
  memorySeq:0, canStartMemory:false, featuredEntry:null as Entry|null,
  onHide(){this.clearMemory()},
  clearMemory(){
    ++this.memorySeq
    this.featuredEntry=null
    this.canStartMemory=false
    this.setData({memoryOnline:false,memoryTitle:''})
  },
  async refreshMemory(f:Family){
    this.clearMemory()
    if (!accountId()||!f.people.some(p=>!p.deleted))return
    const seq=this.memorySeq
    this.setData({memoryOnline:true,memoryTitle:'翻阅家族记忆'})
    try {
      const {entry,role}=await featured(f.id)
      if(seq!==this.memorySeq||current()?.id!==f.id)return
      this.featuredEntry=entry
      this.canStartMemory=!entry && role!=='member'
      this.setData({memoryTitle:entry?entry.kind+' · '+entry.title:
        role==='member'?'家族记忆暂未收录':'记下第一句家训'})
    }catch{ /* The list retries on open. */ }
  },
  memories(e:WechatMiniprogram.TouchEvent){
    if(!accountId()||current()?.id!==familyId)return
    const entry=this.featuredEntry
    if(e.currentTarget.dataset.read && this.canStartMemory){
      wx.navigateTo({url:'/pages/memory/index?family='+familyId+'&create=1&kind=0'})
      return
    }
    wx.navigateTo({url:entry && e.currentTarget.dataset.read?pageUrl(familyId,entry):
      '/pages/memories/index?family='+familyId})
  },

  onUnload() {
    ++this.memorySeq
    familyId = ''
    role = null
    history.length = 0
    view = null
  },

  paint(family: Family) {
    this.setData({
      theme: themeOf(family),
      familyName: family.name,
      count: family.people.filter(p=>!p.deleted).length,
      canEdit: family.role !== 'member' && (!view || !family.people[view.id].hidden),
      canBack: history.length > 0,
      list: !!view && view.list,
      away: !!view && family.initial !== null && family.initial !== view.id,
      atMe: !!view && family.me === view.id,
      tree: view && !view.list ? chart(family, view) : null,
      relatives: view && view.list ? relativeRows(family, view) : null,
    })
  },

  async move(next: HomeView, action: 'move' | 'prior' | 'reset' = 'move') {
    const family = current()
    if (!family || family.id !== familyId || family.role !== role || !family.people[next.id] || family.people[next.id].deleted || this.data.busy) return
    this.setData({ busy: true })
    try {
      const updated = family.focus === next.id ? family : await apply({ type: 'focus', id: next.id })
      if (familyId !== family.id || current()?.id !== family.id) return
      if (action === 'prior') history.pop()
      if (action === 'reset') history.length = 0
      if (action === 'move') remember(next)
      else view = next
      this.paint(updated)
    } catch (error) {
      notifyError(error)
    } finally {
      this.setData({ busy: false })
    }
  },

  async selectPerson(e: WechatMiniprogram.TouchEvent) {
    const id = Number(e.currentTarget.dataset.id)
    if (!view || this.data.busy) return
    if (id === view.id) profile(id)
    else await this.move(atPerson(id))
  },

  showProfile(e: WechatMiniprogram.TouchEvent) {
    profile(Number(e.currentTarget.dataset.id))
  },

  async prior() {
    const previous = history[history.length - 1]
    if (previous) await this.move(previous, 'prior')
  },

  async reset() {
    const family = current()
    if (family && family.initial !== null) await this.move(atPerson(family.initial), 'reset')
  },

  async mine() {
    const family = current()
    if (!family) return
    if (this.data.away && this.data.atMe) return this.reset()
    if (family.me !== null && family.people[family.me]) return this.move(atPerson(family.me))
    wx.showModal({
      title: '还没有设置「我」',
      content: '从名录打开自己的资料，点「设为我」。这枚书签仅自己可见。',
      confirmText: '打开名录',
      success: result => {
        if (result.confirm) wx.switchTab({ url: '/pages/directory/index' })
      },
    })
  },

  toggle(e: WechatMiniprogram.TouchEvent) {
    const family = current()
    if (!family || !view || this.data.busy) return
    view = { ...view, list: e.currentTarget.dataset.mode === 'list' }
    this.paint(family)
  },

  flip(e: WechatMiniprogram.TouchEvent) {
    const family = current()
    const tree = this.data.tree
    if (!family || !tree || !view || this.data.busy) return
    const cursor = e.currentTarget.dataset.direction === 'next' ? tree.next : tree.prev
    if (!cursor) return
    view = { ...view, ...cursor }
    this.paint(family)
  },

  more() {
    const family = current()
    if (!family || !view || !this.data.relatives?.remaining || this.data.busy) return
    view = { ...view, limit: view.limit + pageSize }
    this.paint(family)
  },

  switchFamily() {
    if (!this.data.busy) wx.navigateTo({ url: '/pages/start/index?choose=1' })
  },

  begin(e: WechatMiniprogram.TouchEvent) {
    if (!this.data.canEdit) return
    const mode = e.currentTarget.dataset.mode === 'self' ? 'self' : 'first'
    wx.navigateTo({ url: '/pages/edit/index?mode=' + mode })
  },

  action() {
    if (!view || this.data.busy) return
    if (!this.data.canEdit) return profile(view.id)
    wx.navigateTo({ url: '/pages/relation/index?id=' + view.id + '&mode=add' })
  },

  openMap() {
    if (!this.data.busy) wx.navigateTo({ url: '/pages/map/index' })
  },
})
