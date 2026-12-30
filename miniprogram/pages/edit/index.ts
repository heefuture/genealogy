import { Family, Person, PersonInput, RelationKind, RelationOp, personNo } from '../../core/model'
import { paintBars } from '../../core/palette'
import { accountId, apply, current, modeLabel, themeOf } from '../../core/session'
import { ask, confirmRelation, fallback, kinds, parseId, personRow, related, report, titles } from '../person/helpers'

type Link = Omit<RelationOp, 'next'>
type Match = ReturnType<typeof personRow> & { canLink: boolean }
const pages = { self: '从自己开始', first: '记录第一位家人', new: '新增家人', edit: '编辑资料', link: '新增亲属' }
const lives: Person['life'][] = ['在世', '已故', '待考']
const sexes: Person['sex'][] = ['未注明', '男', '女']
const scopes: Person['birthScope'][] = ['仅管理员和修谱人', '本谱成员']
const months = ['不详', ...Array.from({ length: 12 }, (_, i) => (i + 1) + ' 月')]

function draft(id: number, p?: Person): PersonInput {
  return {
    name: p && p.name !== fallback(id) ? p.name : '', alias: p?.alias || '',
    life: p?.life || '在世', sex: p?.sex || '未注明', gen: p?.gen || '',
    birth: p?.birth || '', month: p?.month || null, death: p?.death || '',
    birthScope: p?.birthScope || scopes[0], branch: p?.branch || '',
    source: p?.source || '', bio: p?.bio || '', adult: false
  }
}

function changes(p: Person | undefined, input: PersonInput) {
  const messages: string[] = []
  if (p && p.life !== '待考' && input.life === '待考') {
    messages.push('改为待考会恢复代号，清除姓名、别名、生卒年月、支系、来源和简介。已有关系保留。')
  } else if (p?.death && input.life === '在世') {
    messages.push('切换为在世后，会清除原去世年。')
  }
  if (p && p.life !== '待考' && input.life !== p.life && accountId()) {
    messages.push('变更在世状态会撤回此人的全部照片授权，移除已有照片和头像，无法恢复。')
  }
  if (input.birth.trim() && input.life !== '待考' && (input.life === '已故' || input.birthScope === scopes[1]) &&
      p?.birthScope !== scopes[1] && (p?.birth || input.life === '在世')) {
    messages.push('本谱所有成员将能看到出生年月。')
  }
  return messages.join('\n')
}

Page({
  data: {
    theme: 'paper', familyId: '', version: -1, id: -1, mode: 'new', modeLabel: '', online:false, heading: '', note: '',
    link: null as Link | null, valid: false, expanded: false, dirty: false, blocked: false,
    lives, sexes, scopes, months, draft: draft(0), placeholder: '', busy: false,
    duplicates: [] as Match[], remaining: 0
  },
  onLoad(options) {
    const f = current()
    const mode = options.mode as keyof typeof pages
    if (!f || !Object.prototype.hasOwnProperty.call(pages, mode) || f.role === 'member') return
    const id = mode === 'edit' ? parseId(options.id) : f.people.length
    const original = f.people[id]
    if (original?.deleted || original?.hidden) return
    if (mode === 'edit' && !original) return
    if ((mode === 'self' || mode === 'first') && f.people.some(p=>!p.deleted)) return
    let link: Link | null = null
    let note = personNo(id)
    if (mode === 'link') {
      const from = parseId(options.from)
      const old = options.old === undefined ? null : parseId(options.old)
      const kind = options.kind as RelationKind
      if (!f.people[from] || f.people[from].hidden || f.people[from].deleted || !kinds.includes(kind)) return
      if (old !== null && !related(f, from, kind).includes(old)) return
      link = { from, old, kind }
      note = f.people[from].name + '（' + personNo(from) + '）的' + titles[kind]
    }
    if (mode === 'self') note = '保存后将这位家人设为「我」，书签仅自己可见。'
    const input = draft(id, original)
    this.setData({
      familyId: f.id, version: f.version, modeLabel: modeLabel(), online:!!accountId(), id, mode, link, draft: input, note,
      heading: pages[mode], placeholder: fallback(id),
      expanded: !!(input.life === '已故' || input.birth || input.branch || input.bio || input.source)
    })
    wx.setNavigationBarTitle({ title: pages[mode] })
  },
  onShow() {
    const f = this.check()
    if (f) {
      paintBars(themeOf(f))
      this.setData({ valid: true, theme: themeOf(f) })
    }
  },
  check() {
    const f = current()
    if (!f) {
      wx.reLaunch({ url: '/pages/start/index' })
      return null
    }
    if (f.id !== this.data.familyId || f.version !== this.data.version || f.role === 'member') {
      this.setData({ valid: false, draft: draft(0), duplicates: [], note: '' })
      wx.disableAlertBeforeUnload({})
      return null
    }
    return f
  },
  modify(patch: Partial<PersonInput>) {
    if (!this.data.dirty) wx.enableAlertBeforeUnload({ message: '资料还未保存，确认离开吗？' })
    this.setData({ dirty: true, draft: { ...this.data.draft, ...patch }, duplicates: [] })
  },
  input(e: WechatMiniprogram.Input) {
    const field = e.currentTarget.dataset.field
    if (['name', 'alias', 'gen', 'birth', 'death', 'branch', 'source', 'bio'].includes(field)) {
      this.modify({ [field]: e.detail.value })
    }
  },
  life(e: WechatMiniprogram.TouchEvent) {
    const value = e.currentTarget.dataset.value
    const blocked = !lives.includes(value)
    if (this.data.mode === 'self' && !blocked && value !== '在世') return
    const patch: Partial<PersonInput> = { adult: false }
    if (!blocked) {
      patch.life = value
      if (value === '在世' && this.data.draft.life !== '在世') patch.birthScope = scopes[0]
    }
    this.modify(patch)
    this.setData({ blocked, expanded: value === '已故' || this.data.expanded })
  },
  sex(e: WechatMiniprogram.TouchEvent) {
    const sex = e.currentTarget.dataset.value
    if (sexes.includes(sex)) this.modify({ sex })
  },
  month(e: { detail: { value: string | number } }) {
    this.modify({ month: Number(e.detail.value) || null })
  },
  scope(e: { detail: { value: string | number } }) {
    this.modify({ birthScope: scopes[Number(e.detail.value)] })
  },
  confirmAdult(e: { detail: { value: string[] } }) {
    this.modify({ adult: e.detail.value.includes('adult') })
  },
  expand() {
    this.setData({ expanded: !this.data.expanded })
  },
  findDuplicates(f: Family, limit: number) {
    const { draft: input, id, link } = this.data
    const name = input.life === '待考' ? fallback(id) : input.name.trim() || input.alias.trim() || fallback(id)
    if (name === f.people[id]?.name) return false
    const excluded = link ? [link.from, ...related(f, link.from, link.kind)] : []
    const duplicates: Match[] = []
    let total = 0
    f.people.forEach((p, index) => {
      if (p.hidden || p.deleted || p.name !== name || index === id) return
      total++
      if (duplicates.length < limit) {
        duplicates.push({ ...personRow(f, index), canLink: !!link && !excluded.includes(index) })
      }
    })
    if (!total) return false
    this.setData({ duplicates, remaining: total - duplicates.length })
    return true
  },
  more() {
    const f = this.check()
    if (f) this.findDuplicates(f, this.data.duplicates.length + 20)
  },
  revise() {
    this.setData({ duplicates: [] })
  },
  async useExisting(e: WechatMiniprogram.TouchEvent) {
    const f = this.check()
    const { link, busy, duplicates } = this.data
    const next = Number(e.currentTarget.dataset.id)
    if (!f || busy || !link || !duplicates.some(p => p.id === next && p.canLink)) return
    const op = { ...link, next }
    this.setData({ busy: true })
    try {
      if (!await confirmRelation(f, op) || !this.check()) return
      await apply({ type: 'relation', op })
      this.finish()
    } catch (error) {
      report(error)
    } finally {
      this.setData({ busy: false })
    }
  },
  async save() {
    const f = this.check()
    const { id, mode, busy, blocked, draft: input, link, duplicates } = this.data
    if (!f || busy || blocked) return
    if (!input.adult) return report(new Error('请先确认成年和资料依据'))
    const allowDuplicate = duplicates.length > 0
    if (!allowDuplicate && this.findDuplicates(f, 20)) {
      wx.pageScrollTo({ scrollTop: 0, duration: 0 })
      return
    }
    this.setData({ busy: true })
    try {
      const notice = changes(f.people[id], input)
      if (notice && !await ask('确认资料变更', notice, '确认保存')) return
      if (link) {
        const name = input.life === '待考' ? fallback(id) : input.name.trim() || input.alias.trim() || fallback(id)
        if (!await confirmRelation(f, { ...link, next: id }, { name, sex: input.sex })) return
      }
      if (!this.check()) return
      if (mode === 'edit') await apply({ type: 'edit', id, input, allowDuplicate,
        confirmPhotoLoss: !!accountId() && f.people[id].life !== input.life && !!notice })
      else await apply({ type: 'add', input, self: mode === 'self', link: link || undefined, allowDuplicate })
      this.finish()
    } catch (error) {
      this.setData({ duplicates: [] })
      report(error)
    } finally {
      this.setData({ busy: false })
    }
  },
  finish() {
    wx.disableAlertBeforeUnload({})
    const { familyId, mode } = this.data
    const delta = mode === 'link' ? 2 : 1
    if (current()?.id === familyId && (mode === 'edit' || mode === 'link') && getCurrentPages().length > delta) {
      wx.navigateBack({ delta })
    } else this.home()
  },
  home() {
    wx.switchTab({ url: '/pages/home/index' })
  }
})
