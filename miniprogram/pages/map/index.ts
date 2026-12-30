import { Theme } from '../../core/model'
import { paintBars } from '../../core/palette'
import { current, themeOf } from '../../core/session'
import { Atlas, Gesture, visibleId } from '../../graph/engine'

type Tap = WechatMiniprogram.TouchEvent
type Row = ReturnType<Atlas['results']>[number]
type Sheet = '' | 'find' | 'branches' | 'details' | 'bookmark'
const PAGE = 20
const toast = (title: string) => wx.showToast({ title, icon: 'none' })

Page({
  data: {
    theme: 'paper' as Theme,
    name: '', total: 0, count: 0, hasMe: false, mine: false, folded: 0, ready: false,
    style: '', mode: '', percent: '', tiny: false, condensed: false, vertical: false, portraits: false,
    cards: [] as unknown[], rails: [] as unknown[], markers: [] as unknown[],
    tracing: false, detail: null as ReturnType<Atlas['details']> | null,
    sheet: '' as Sheet, query: '', rows: [] as Row[], matches: 0, guard: false
  },
  atlas: null as Atlas | null,
  gesture: new Gesture(),
  offset: { left: 0, top: 0 },
  drawing: false,
  pending: false,
  onShow() {
    const family = current()
    if (!family) {
      wx.reLaunch({ url: '/pages/start/index' })
      return
    }
    if (!family.people.some(p=>!p.deleted)) {
      wx.switchTab({ url: '/pages/home/index' })
      return
    }
    paintBars(themeOf(family))
    const last = this.atlas?.family
    if (!last || last.id !== family.id || last.version !== family.version || last.me !== family.me || last.role !== family.role) {
      this.atlas = null
      this.gesture = new Gesture()
      this.setData({
        name: family.name, theme: themeOf(family), total: family.people.filter(p=>!p.deleted).length,
        hasMe: visibleId(family, family.me) !== null,
        ready: false, sheet: '', guard: false, tracing: false, detail: null,
        cards: [], markers: [], rails: [], rows: []
      }, () => this.measure())
    } else {
      this.atlas!.family = family
      this.setData({theme:themeOf(family)})
      this.measure()
    }
  },
  onResize() { this.measure() },
  measure() {
    const family = current()
    if (!family) return
    wx.createSelectorQuery().in(this).select('#viewport').boundingClientRect().exec(([rect]) => {
      if (!rect || !rect.width || !rect.height || current() !== family) return
      this.offset = { left: rect.left, top: rect.top }
      if (this.atlas) this.atlas.resize(rect.width, rect.height)
      else this.atlas = new Atlas(family, rect.width, rect.height)
      this.refresh()
    })
  },
  refresh() {
    const a = this.atlas
    if (!a) return
    const tracing = !!a.trace
    this.setData({
      ready: true, tracing, mine: a.mine, folded: a.branches.folded.size, count: a.graph.nodes.length,
      detail: a.details(), guard: tracing || !!this.data.sheet
    })
    this.draw()
  },
  // Coalesce rapid pinch events while the preceding patch crosses the view bridge.
  draw() {
    if (!this.atlas) return
    if (this.drawing) {
      this.pending = true
      return
    }
    this.drawing = true
    this.setData(this.atlas.frame(), () => {
      this.drawing = false
      if (this.pending) {
        this.pending = false
        this.draw()
      }
    })
  },
  touches(e: Tap) {
    return e.touches.map(t => ({
      identifier: t.identifier, x: t.clientX - this.offset.left, y: t.clientY - this.offset.top
    }))
  },
  resetGesture(e: Tap) { this.gesture.reset(this.touches(e)) },
  move(e: Tap) {
    if (this.atlas && this.gesture.update(this.touches(e), this.atlas)) this.draw()
  },
  zoom(e: Tap) {
    this.atlas?.zoom(Number(e.currentTarget.dataset.factor))
    this.draw()
  },
  zoomArea(e: Tap) {
    if (!this.data.tiny || this.gesture.moved) return
    this.atlas?.zoomArea({ x: e.detail.x - this.offset.left, y: e.detail.y - this.offset.top })
    this.draw()
  },
  fit() { this.atlas?.fit(); this.draw() },
  useAll() { this.atlas?.scope(false); this.refresh() },
  useMine() {
    if (!this.data.hasMe) return this.open('bookmark')
    this.atlas?.scope(true)
    this.refresh()
  },
  locateMe() {
    const id = this.atlas?.me
    if (id == null) return this.open('bookmark')
    this.locate(id)
  },
  locate(id: number) {
    if (this.atlas?.locate(id)) toast('已切换到全部家谱')
    this.close()
    this.refresh()
  },
  toggle(e: Tap) {
    if (this.gesture.moved) return
    this.atlas?.toggle(Number(e.currentTarget.dataset.id))
    this.refresh()
  },
  select(e: Tap) {
    if (!this.atlas || this.gesture.moved) return
    const action = this.atlas.select(Number(e.currentTarget.dataset.id))
    if (action === 'skip') return
    if (action === 'details') this.open('details')
    this.refresh()
  },
  exitTrace() { this.atlas?.restore(); this.refresh() },
  directory() { wx.switchTab({ url: '/pages/directory/index' }) },
  profile() {
    if (!this.atlas || current() !== this.atlas.family) return
    this.close()
    wx.navigateTo({ url: '/pages/person/index?id=' + this.atlas.selected })
  },
  find() { this.open('find') },
  branches() { this.open('branches') },
  details() { this.open('details') },
  open(sheet: Sheet) {
    this.setData({ sheet, query: '', guard: true })
    if (sheet === 'find' || sheet === 'branches') this.search('')
  },
  search(query: string, limit = PAGE) {
    if (!this.atlas) return
    const rows = this.atlas.results(this.data.sheet === 'branches', query)
    this.setData({ query, matches: rows.length, rows: rows.slice(0, limit) })
  },
  input(e: WechatMiniprogram.Input) { this.search(e.detail.value) },
  more() {
    if (this.data.rows.length < this.data.matches) this.search(this.data.query, this.data.rows.length + PAGE)
  },
  choose(e: Tap) {
    const id = Number(e.currentTarget.dataset.id)
    if (this.data.sheet !== 'branches') return this.locate(id)
    if (this.atlas?.mine) toast('已切换到全部家谱')
    this.atlas?.toggle(id)
    this.close()
    this.refresh()
  },
  expand() { this.close(); this.useAll() },
  close() { this.setData({ sheet: '', guard: !!this.atlas?.trace }) },
  // One page-container consumes system back for the topmost modal, then the trace.
  onBack() {
    if (!this.data.guard) return
    if (this.data.sheet) {
      this.setData({ sheet: '', guard: false }, () => {
        if (this.atlas?.trace) this.setData({ guard: true })
      })
    } else this.exitTrace()
  }
})
