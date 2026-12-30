import { directoryRows, markLocation, pageSize } from '../../core/home'
import { paintBars } from '../../core/palette'
import { apply, current, notifyError, themeOf } from '../../core/session'

let lastTop = 0

Page({
  data: {
    familyId: '',
    familyName: '',
    role: '',
    theme: 'paper',
    query: '',
    limit: pageSize,
    top: 0,
    count: 0,
    busy: false,
    matches: { rows: [], total: 0, remaining: 0 } as ReturnType<typeof directoryRows>,
  },

  onShow() {
    const f = current()
    if (!f) {
      wx.reLaunch({ url: '/pages/start/index' })
      return
    }

    const reset = this.data.familyId !== f.id || this.data.role !== f.role
    paintBars(themeOf(f),true)
    const query = reset ? '' : this.data.query
    const limit = reset ? pageSize : this.data.limit
    if (reset) this.scrollToStart()
    this.setData({
      familyId: f.id, familyName: f.name, role: f.role, theme: themeOf(f),
      count: f.people.filter(p=>!p.deleted).length, query, limit, top: lastTop,
      matches: directoryRows(f, query, limit),
    })
  },

  onUnload() {
    lastTop = 0
  },

  scrolled(e: WechatMiniprogram.ScrollViewScroll) {
    lastTop = Math.max(0, e.detail.scrollTop)
  },

  scrollToStart() {
    // 先同步实际滚动值，避免连续两次传 0 时原生组件不复位。
    if (this.data.top !== lastTop) this.setData({ top: lastTop })
    lastTop = 0
    this.setData({ top: 0 })
  },

  search(e: WechatMiniprogram.Input) {
    this.filterBy(e.detail.value)
  },

  clear() {
    this.filterBy('')
  },

  filterBy(query: string) {
    const f = current()
    if (!f || f.id !== this.data.familyId || f.role !== this.data.role) return
    this.scrollToStart()
    this.setData({ query, limit: pageSize, matches: directoryRows(f, query, pageSize) })
  },

  more() {
    const f = current()
    if (!f || f.id !== this.data.familyId || f.role !== this.data.role || !this.data.matches.remaining) return
    const limit = this.data.limit + pageSize
    this.setData({ limit, matches: directoryRows(f, this.data.query, limit) })
  },

  profile(e: WechatMiniprogram.TouchEvent) {
    if (this.data.busy) return
    wx.navigateTo({ url: '/pages/person/index?id=' + Number(e.currentTarget.dataset.id) })
  },

  async locate(e: WechatMiniprogram.TouchEvent) {
    const f = current()
    const id = Number(e.currentTarget.dataset.id)
    if (!f || f.id !== this.data.familyId || !f.people[id] || this.data.busy) return
    this.setData({ busy: true })
    try {
      if (f.focus !== id) await apply({ type: 'focus', id })
      if (current()?.id !== f.id) return
      markLocation(f.id, id)
      wx.switchTab({ url: '/pages/home/index' })
    } catch (error) {
      notifyError(error)
    } finally {
      this.setData({ busy: false })
    }
  },

  add() {
    if (!this.data.busy && this.data.role !== 'member') {
      const mode = this.data.count ? 'new' : 'first'
      wx.navigateTo({ url: '/pages/edit/index?mode=' + mode })
    }
  },

  choose() {
    if (!this.data.busy) wx.navigateTo({ url: '/pages/start/index?choose=1' })
  },
})
