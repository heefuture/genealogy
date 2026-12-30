import { current, themeOf, apply, accountId } from '../../core/session'
import { getAlbum, photoImage } from '../../core/photos'
import { paintBars } from '../../core/palette'
import { markLocation } from '../../core/home'
import { personNo, Family } from '../../core/model'
import { ask, parseId, personRow, relativeRows, report } from './helpers'

const batch = 20
const emptyStrip = {
  strip: [] as { id: string; src: string }[], photoCount: 0, avatar: '', avatarId: '', photoHint: ''
}

function details(f: Family, id: number) {
  const p = f.people[id]
  const rows: {label: string; text: string}[] = []
  const add = (label: string, text: string) => {
    if (text) rows.push({ label, text })
  }
  if (p.life === '待考') return rows
  add('别名', p.alias)
  if (p.birth && (p.life === '已故' || p.birthScope === '本谱成员' || f.role !== 'member')) {
    add('出生', p.birth === '待考' ? '待考' : p.birth + ' 年' + (p.month ? ' ' + p.month + ' 月' : ''))
  }
  if (p.life === '已故' && p.death) add('去世', p.death === '待考' ? '待考' : p.death + ' 年')
  add('支系', p.branch)
  add('简介', p.bio)
  add('来源', p.source)
  return rows
}

Page({
  data: {
    ...emptyStrip, account: '', photosEnabled: false,
    familyId: '', id: -1, theme: 'paper', valid: false, busy: false,
    name: '', initial: '', meta: '', status: '', familyName: '',
    hidden:false, online:false, editable: false, me: false, fields: [] as ReturnType<typeof details>,
    rows: [] as ReturnType<typeof relativeRows>, count: 0
  },
  photoTicket: 0,
  onLoad(options) {
    this.setData({ id: parseId(options.id), familyId: current()?.id || '', account: accountId() })
  },
  onShow() {
    this.refresh(Math.max(this.data.rows.length, batch))
    return this.readPhotos()
  },
  onHide() {
    ++this.photoTicket
    this.setData(emptyStrip)
  },
  onUnload() { ++this.photoTicket },
  async readPhotos() {
    const ticket = ++this.photoTicket
    const { familyId, account, id, photosEnabled, valid } = this.data
    this.setData(emptyStrip)
    if (!valid || !photosEnabled || !account) return
    const role = current()?.role
    const active = () => {
      const f = current()
      return ticket === this.photoTicket && accountId() === account && f?.id === familyId &&
        f.role === role && !!f.people[id] && f.people[id].life !== '待考'
    }
    this.setData({ photoHint: '读取中…' })
    try {
      const { photos, version } = await getAlbum(familyId, id)
      if (!active()) return
      const strip = photos.slice(0, 4).map(p => ({ id: p.id, src: '' }))
      const avatarId = photos.find(p => p.avatar)?.id || ''
      this.setData({ strip, avatarId, photoCount: photos.length,
        photoHint: photos.length ? '' : this.data.editable && version>0 ? '添加照片' : '暂无可见照片' })
      const ids = new Set([avatarId, ...strip.map(p => p.id)])
      await Promise.all([...ids].filter(Boolean).map(async photoId => {
        const src = await photoImage(familyId, id, photoId, 'thumb')
        if (!active()) return
        const index = strip.findIndex(p => p.id === photoId)
        if (index >= 0) this.setData({ ['strip[' + index + '].src']: src })
        if (avatarId === photoId) this.setData({ avatar: src })
      }))
    } catch {
      if (!active()) return
      ++this.photoTicket
      this.setData({ ...emptyStrip, photoHint: '点此重新读取' })
    }
  },
  openPhotos(e: WechatMiniprogram.TouchEvent) {
    const { id, familyId, strip, avatarId, busy } = this.data
    const f = this.family()
    if (busy || !f || !accountId() || f.people[id].life === '待考') return
    const photo = e.currentTarget.dataset.photo
    if (photo && photo !== avatarId && !strip.some(p => p.id === photo)) return
    const url = '/pages/photos/index?id=' + id + '&familyId=' + familyId
    wx.navigateTo({ url: photo ? url + '&photo=' + encodeURIComponent(photo) : url })
  },
  family() {
    const f = current()
    if (!f) {
      wx.reLaunch({ url: '/pages/start/index' })
      return null
    }
    if (accountId() !== this.data.account || f.id !== this.data.familyId || !f.people[this.data.id] || f.people[this.data.id].deleted) {
      this.setData({ valid: false, rows: [], fields: [], name: '', initial: '', familyName: '' })
      return null
    }
    return f
  },
  refresh(limit: number) {
    const f = this.family()
    if (!f) return
    const { id } = this.data
    paintBars(themeOf(f))
    const p = f.people[id]
    const rows = relativeRows(f, id)
    const { initial, meta } = personRow(f, id)
    this.setData({
      valid: true, theme: themeOf(f), familyName: f.name, me: id === f.me,
      hidden:!!p.hidden, online:!!accountId(), editable: !p.hidden && f.role !== 'member', name: p.name, initial,
      photosEnabled: !!accountId() && p.life !== '待考',
      status: p.hidden ? '资料已隐藏' : [p.life === '待考' ? '状态待考' : p.life, p.sex !== '未注明' && p.sex].filter(Boolean).join(' · '),
      meta,
      fields: details(f, id), count: rows.length, rows: rows.slice(0, limit)
    })
  },
  more() {
    this.refresh(this.data.rows.length + batch)
  },
  reportContent(){
    const f=this.family()
    if(f&&accountId()&&!f.people[this.data.id].hidden&&!this.data.busy)
      wx.navigateTo({url:'/pages/reports/index?family='+f.id+'&subject=person&no='+(this.data.id+1)})
  },
  suggest() {
    if (!this.data.busy && accountId() && this.family()) {
      wx.navigateTo({url:'/pages/suggestions/index?id='+this.data.id})
    }
  },
  async bookmark() {
    if (this.data.busy) return
    const f = this.family()
    if (!f) return
    this.setData({ busy: true })
    const id = this.data.id
    const previous = f.me
    const clear = previous === id
    try {
      if (previous !== null && !clear && f.people[previous]) {
        const ok = await ask('更改「我」书签',
          '从' + f.people[previous].name + '（' + personNo(previous) + '）改为' +
          f.people[id].name + '（' + personNo(id) + '）。只影响你在本谱中的定位和关系路径。', '确认更改')
        if (!ok || this.family()?.me !== previous) return
      }
      await apply({ type: 'bookmark', id: clear ? null : id })
      if (!this.family()) return
      this.onShow()
      wx.showToast({ title: clear ? '已取消私人书签' : '已设为我', icon: 'success' })
    } catch (error) {
      report(error)
    } finally {
      this.setData({ busy: false })
    }
  },
  async locate() {
    if (this.data.busy || !this.family()) return
    this.setData({ busy: true })
    try {
      const { id } = this.data
      const updated = await apply({ type: 'focus', id })
      if (!this.family()) return
      markLocation(updated.id, id)
      wx.switchTab({ url: '/pages/home/index' })
    } catch (error) {
      report(error)
    } finally {
      this.setData({ busy: false })
    }
  },
  openRelative(e: WechatMiniprogram.TouchEvent) {
    const id = Number(e.currentTarget.dataset.id)
    const f = this.family()
    if (this.data.busy || !f?.people[id]) return
    const url = '/pages/person/index?id=' + id
    if (getCurrentPages().length >= 8) wx.redirectTo({ url })
    else wx.navigateTo({ url })
  },
  openEditor(e: WechatMiniprogram.TouchEvent) {
    const f = this.family()
    if (this.data.busy || !f || f.role === 'member') return
    const mode = e.currentTarget.dataset.mode
    const path = mode === 'edit' ? 'edit' : 'relation'
    wx.navigateTo({ url: '/pages/' + path + '/index?id=' + this.data.id + '&mode=' + mode })
  },
  home() {
    wx.switchTab({ url: '/pages/home/index' })
  }
})
