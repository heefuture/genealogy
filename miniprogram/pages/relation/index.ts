import { matchesPerson, RelationKind } from '../../core/model'
import { paintBars } from '../../core/palette'
import { apply, current, themeOf } from '../../core/session'
import {
  confirmRelation, kinds, parseId, personRow, related, relativeRows, report, titles
} from '../person/helpers'

const batch = 20
type Row = ReturnType<typeof personRow>

Page({
  data: {
    familyId: '', version: -1, theme: 'paper', busy: false, valid: false,
    from: -1, target: null as Row | null, old: null as number | null,
    kind: 'parents' as RelationKind, kindName: '', stage: 'add', query: '',
    previous: null as Row | null, rows: [] as Row[], remaining: 0,
    existing: [] as ReturnType<typeof relativeRows>, total: 0
  },
  onLoad(options) {
    const from = parseId(options.id)
    const stage = options.mode === 'manage' ? 'manage' : 'add'
    this.setData({ from, familyId: current()?.id || '', stage })
    wx.setNavigationBarTitle({ title: stage === 'manage' ? '管理亲属关系' : '添加亲属' })
  },
  onShow() {
    const f = this.check()
    if (!f) return
    const { from, stage } = this.data
    paintBars(themeOf(f))
    const rows = stage === 'manage' ? relativeRows(f, from).filter(r=>!f.people[r.id].hidden) : []
    this.setData({
      valid: true, version: f.version, theme: themeOf(f), target: personRow(f, from),
      existing: rows.slice(0, batch), total: rows.length
    })
  },
  check() {
    const f = current()
    const { familyId, from, version } = this.data
    if (!f) {
      wx.reLaunch({ url: '/pages/start/index' })
      return null
    }
    if (f.id !== familyId || f.role === 'member' || !f.people[from] || f.people[from].hidden || f.people[from].deleted ||
        (version >= 0 && version !== f.version)) {
      this.setData({ valid: false, target: null, previous: null, rows: [], existing: [] })
      return null
    }
    return f
  },
  chooseKind(e: WechatMiniprogram.TouchEvent) {
    const f = this.check()
    if (!f || this.data.busy) return
    const kind = e.currentTarget.dataset.kind as RelationKind
    if (!kinds.includes(kind)) return
    if (kind === 'parents' && f.people[this.data.from].parents.length === 2) {
      report(new Error('已有两位家长，请在资料页管理原关系'))
      return
    }
    this.setData({ kind, kindName: titles[kind], old: null })
    this.choose()
  },
  change(e: WechatMiniprogram.TouchEvent) {
    const f = this.check()
    if (!f || this.data.busy) return
    const row = this.data.existing[Number(e.currentTarget.dataset.index)]
    if (!row) return
    this.setData({
      stage: 'change', old: row.id, previous: row, kind: row.kind, kindName: titles[row.kind]
    })
  },
  choose() {
    this.setData({ stage: 'pick', query: '' })
    this.search('', batch)
  },
  previousStep() {
    const { stage, old } = this.data
    if (stage === 'change') {
      this.setData({ stage: 'manage', old: null, previous: null })
      this.onShow()
    } else {
      this.setData({ stage: old === null ? 'add' : 'change', query: '', rows: [] })
    }
  },
  search(query: string, limit: number) {
    const f = this.check()
    if (!f) return
    const { from, kind } = this.data
    const excluded = new Set([from, ...related(f, from, kind)])
    const rows: Row[] = []
    let count = 0
    f.people.forEach((_p, i) => {
      if (_p.hidden || excluded.has(i) || !matchesPerson(f, i, query)) return
      count++
      if (rows.length < limit) rows.push(personRow(f, i))
    })
    this.setData({ query, rows, remaining: count - rows.length })
  },
  input(e: WechatMiniprogram.Input) {
    this.search(e.detail.value, batch)
  },
  more() {
    const f = this.check()
    if (!f) return
    const { stage, from, existing, rows, query } = this.data
    if (stage === 'manage') {
      this.setData({ existing: relativeRows(f, from).slice(0, existing.length + batch) })
    } else this.search(query, rows.length + batch)
  },
  addNew() {
    if (this.data.busy || !this.check()) return
    const { kind, from, old } = this.data
    const suffix = old === null ? '' : '&old=' + old
    wx.navigateTo({ url: '/pages/edit/index?mode=link&from=' + from + '&kind=' + kind + suffix })
  },
  select(e: WechatMiniprogram.TouchEvent) {
    const next = Number(e.currentTarget.dataset.id)
    if (this.data.rows.some(row => row.id === next)) return this.save(next)
    return undefined
  },
  remove() {
    if (this.data.old !== null) return this.save(null)
    return undefined
  },
  async save(next: number | null) {
    const f = this.check()
    if (!f || this.data.busy) return
    const { from, kind, old } = this.data
    const op = { from, kind, old, next }
    this.setData({ busy: true })
    try {
      if (!await confirmRelation(f, op) || !this.check()) return
      await apply({ type: 'relation', op })
      if (current()?.id !== f.id) return
      wx.navigateBack()
    } catch (error) {
      report(error)
    } finally {
      this.setData({ busy: false })
    }
  },
  home() {
    wx.switchTab({ url: '/pages/home/index' })
  }
})
