import { current, accountId, themeOf, requestId } from '../../core/session'
import { personNo } from '../../core/model'
import { paintBars } from '../../core/palette'
import { Album, Scope, Source, choosePhotos, getAlbum, managePhotos, photoImage, releasePhoto, uploadPhotos } from '../../core/photos'
import { ask, parseId, report } from '../person/helpers'

type Action = Parameters<typeof managePhotos>[3]
type Card = Album['photos'][number] & { thumb: string; sourceLabel: string }
const sources: Record<Source, string> = { self: '本人提供', family: '家属提供', archive: '家藏资料' }
const draft = {
  pending: [] as string[], source: '' as Source | '', scope: 'editors' as Scope, confirmed: false,
  attempted: false, progress: 0, uploadIssue: ''
}
const cleared = { cards: [] as Card[], active: -1, large: '', largeIssue: '' }
const message = (e: unknown) => e instanceof Error ? e.message : '读取失败，请重试'
const expired = (e: unknown) => [401,403,404,409,410].includes((e as {status?:number})?.status || 0)

Page({
  data: {
    ...draft, ...cleared,
    familyId: '', account: '', person: -1, version: -1, name: '', meta: '', theme: 'paper',
    editable: false, loading: false, busy: false, picking: false, problem: '', notice: '',
    sources: (Object.keys(sources) as Source[]).map(key => ({key, label:sources[key]}))
  },
  ticket: 0,
  imageTicket: 0,
  hidden: false,
  gone: false,
  requested: '',
  retryId: '',
  job: null as ReturnType<typeof uploadPhotos> | null,
  onLoad(options) {
    this.requested = options.photo || ''
    this.setData({ person:parseId(options.id), familyId:options.familyId || '', account:accountId() })
  },
  onShow() {
    this.hidden = false
    if (!this.data.busy) return this.load()
    return undefined
  },
  reportPhoto(){
    const {familyId,account,person,busy,cards,active}=this.data
    const photo=cards[active]?.id
    if(!busy&&photo&&current()?.id===familyId&&accountId()===account)
      wx.navigateTo({url:'/pages/reports/index?family='+familyId+'&subject=photo&no='+(person+1)+'&photo='+photo})
  },
  onHide() {
    this.hidden = true
    this.requested = this.data.cards[this.data.active]?.id || ''
    this.clean()
  },
  onUnload() {
    this.gone = true
    this.clean()
  },
  clean() {
    ++this.ticket
    this.closeLarge()
    this.job?.cancel()
    this.job = null
    this.resetDraft()
    this.setData({ ...cleared, busy:false, loading:false })
  },
  valid(write = false) {
    const { familyId, person, account } = this.data
    const f = current()
    return !this.gone && !!account && account === accountId() && f?.id === familyId &&
      !!f.people[person] && f.people[person].life !== '待考' && (!write || f.role !== 'member')
  },
  live(ticket: number) {
    return this.ticket === ticket && !this.hidden && this.valid()
  },
  canEdit() {
    const { editable, loading, busy, picking, version, problem } = this.data
    return !this.hidden && editable && !loading && !busy && !picking && !problem && version >= 0 && this.valid(true)
  },
  unavailable(problem: string) {
    this.clean()
    this.setData({ name:'', meta:'', editable:false, problem })
  },
  async load(notice = '') {
    if (this.hidden || this.data.busy) return
    if (!this.valid()) return this.unavailable('家谱、账号或人物状态已变化，请返回资料页核对。')
    const ticket = ++this.ticket
    const { familyId, person } = this.data
    const f = current()!
    const theme = themeOf(f)
    paintBars(theme)
    this.closeLarge()
    this.setData({ ...cleared, loading:true, problem:'', notice, theme, name:f.people[person].name,
      meta:f.name + ' · ' + personNo(person), editable:f.role !== 'member' })
    try {
      const album = await getAlbum(familyId, person)
      if (!this.live(ticket)) return
      if (this.data.pending.length && (!this.valid(true) || album.version !== this.data.version)) {
        this.resetDraft()
        this.setData({ notice:'照片已更新，请重新选择并核对授权。' })
      }
      const photo = this.requested
      this.requested = ''
      this.present(album, photo)
    } catch (e) {
      if (this.live(ticket)) this.unavailable(message(e))
    }
  },
  retry() { return this.load() },
  present(album: Album, photo: string) {
    const ticket = ++this.ticket
    this.closeLarge()
    const cards = album.photos.map(p => ({ ...p, thumb:'', sourceLabel:p.source ? sources[p.source] : '' }))
    this.setData({ cards, version:album.version, loading:false, busy:false, editable:album.version>0 && this.valid(true) })
    if (photo) {
      const index = cards.findIndex(p => p.id === photo)
      if (index >= 0) void this.preview(index)
      else this.setData({ notice:'这张照片已不可见。' })
    }
    void this.thumbnails(ticket)
  },
  async thumbnails(ticket: number) {
    const { cards, familyId, person } = this.data
    // Limit concurrent private reads. Never resend all image data while updating a single tile.
    for (let i = 0; i < cards.length && this.live(ticket); i += 3) {
      await Promise.all(cards.slice(i,i + 3).map(async (p, j) => {
        try {
          const thumb = await photoImage(familyId, person, p.id, 'thumb')
          if (this.live(ticket)) this.setData({ ['cards[' + (i+j) + '].thumb']:thumb })
        } catch (e) {
          if (!this.live(ticket)) return
          if (expired(e)) this.unavailable('照片或可见范围已更新，请重新读取。')
          else this.setData({ notice:'部分缩略图加载失败，点照片可重试查看大图。' })
        }
      }))
    }
  },
  open(e: WechatMiniprogram.TouchEvent) {
    return this.preview(Number(e.currentTarget.dataset.index))
  },
  slide(e: {detail:{current:number; source:string}}) {
    if (e.detail.source === 'touch' && e.detail.current !== this.data.active && this.data.active >= 0)
      void this.preview(e.detail.current)
  },
  retryLarge() { return this.preview(this.data.active) },
  async preview(index: number) {
    const { cards, familyId, person, pending, busy, picking } = this.data
    if (busy || picking || pending.length || !cards[index] || this.hidden || !this.valid()) return
    const serial = ++this.imageTicket
    const ticket = this.ticket
    const old = this.data.large
    this.setData({ active:index, large:'', largeIssue:'' })
    if (old) releasePhoto(old)
    try {
      const path = await photoImage(familyId, person, cards[index].id, 'preview')
      if (!this.live(ticket) || serial !== this.imageTicket) releasePhoto(path)
      else this.setData({ large:path })
    } catch (e) {
      if (serial !== this.imageTicket || !this.live(ticket)) return
      if (expired(e)) this.unavailable('照片或可见范围已更新，请重新读取。')
      else this.setData({ largeIssue:message(e) })
    }
  },
  closeLarge() {
    ++this.imageTicket
    if (this.data.large) releasePhoto(this.data.large)
    this.setData({ active:-1, large:'', largeIssue:'' })
  },
  async choose() {
    const { cards, active, pending, version } = this.data
    if (!this.canEdit() || active >= 0 || pending.length || cards.length >= 9) return
    this.setData({ picking:true, notice:'' })
    try {
      const paths = await choosePhotos(9 - cards.length)
      // Native media selection can suspend and resume this Page before the callback.
      if (!paths.length || !this.valid(true)) return
      if (version !== this.data.version || paths.length > 9 - cards.length) {
        this.setData({ notice:'照片数量已更新，请重新选择。' })
        return
      }
      this.setData({ ...draft, pending:paths })
      wx.enableAlertBeforeUnload?.({message:'这批照片还未添加，确定离开吗？'})
    } catch (e) {
      if (this.valid(true)) report(e)
    } finally {
      if (!this.gone) this.setData({ picking:false })
    }
  },
  select(e: WechatMiniprogram.TouchEvent) {
    if (!this.canEdit() || this.data.attempted) return
    const { source, scope } = e.currentTarget.dataset
    if (Object.prototype.hasOwnProperty.call(sources, source)) this.setData({ source, confirmed:false })
    if (scope === 'editors' || scope === 'members') this.setData({ scope, confirmed:false })
  },
  confirm(e: {detail:{value:string[]}}) {
    if (this.canEdit() && !this.data.attempted) this.setData({ confirmed:e.detail.value.includes('yes') })
  },
  resetDraft() {
    this.retryId = ''
    if (this.data.pending.length) wx.disableAlertBeforeUnload?.({})
    this.setData(draft)
  },
  cancel() {
    if (this.data.attempted) {
      this.clean()
      return this.load('已停止本次添加。请核对列表，已提交的照片可逐张删除。')
    }
    this.resetDraft()
    return undefined
  },
  async upload() {
    const { familyId, person, version, pending, source, scope, confirmed } = this.data
    if (!this.canEdit() || !pending.length) return
    if (!source || !confirmed) return report(new Error('请先选择来源并核实照片授权'))
    const ticket = this.ticket
    this.setData({ attempted:true, busy:true, progress:0, uploadIssue:'' })
    try {
      if (!this.retryId) this.retryId = requestId()
      this.job = uploadPhotos(familyId, person, version, pending, { source, scope, confirmed },
        progress => { if (this.live(ticket)) this.setData({ progress }) }, this.retryId)
      const album = await this.job.promise
      if (!this.live(ticket)) return
      this.job = null
      this.resetDraft()
      this.setData({ notice:'已添加 ' + pending.length + ' 张照片。' })
      this.present(album, '')
    } catch (e) {
      if (!this.live(ticket)) return
      this.setData({ busy:false })
      if (expired(e)) {
        this.job?.cancel()
        this.job = null
        this.resetDraft()
        await this.load('照片或权限已变化，请核对后再添加。')
      } else this.setData({ uploadIssue:message(e) })
    }
  },
  async manage(e: WechatMiniprogram.TouchEvent) {
    if (!this.canEdit() || this.data.pending.length) return
    const { familyId, person, active, cards, version, name } = this.data
    const kind = e.currentTarget.dataset.kind
    const p = cards[active]
    if (!cards.length || (!p && kind !== 'revoke')) return
    let action: Action
    let next = p?.id || ''
    let prompt: [string,string,string] | null = null
    if (kind === 'revoke') {
      prompt = ['撤回全部照片授权', '将清除' + name + '的全部 ' + cards.length + ' 张照片和头像，保留人物资料和亲属关系。此操作无法撤销。', '确认撤回']
      action = { type:'revoke' }
      next = ''
    } else if (kind === 'delete') {
      prompt = ['删除这张照片', '将永久删除这张照片。' + (p.avatar ? '头像将恢复为姓名首字。' : ''), '确认删除']
      action = { type:'delete', id:p.id }
      next = cards[active+1]?.id || cards[active-1]?.id || ''
    } else if (kind === 'avatar' && !p.avatar) {
      action = { type:'avatar', id:p.id }
    } else if (kind === 'scope') {
      const expand = p.scope === 'editors'
      prompt = expand ? ['改为本谱成员可见', '照片及其头像将向本谱所有成员展示。请确认本人和其他出镜人已授权此范围。', '已核实']
        : ['缩小可见范围', '照片及其头像将仅对管理员和修谱人可见。', '确认更改']
      action = { type:'scope', id:p.id, scope:expand ? 'members' : 'editors', confirmed:true }
    } else if (kind === 'earlier' || kind === 'later') {
      const to = active + (kind === 'earlier' ? -1 : 1)
      if (!cards[to]) return
      const ids = cards.map(c => c.id)
      ids.splice(to,0,...ids.splice(active,1))
      action = { type:'order', ids }
    } else return
    const ticket = this.ticket
    this.setData({ busy:true })
    try {
      if (prompt && !await ask(...prompt)) return
      if (!this.live(ticket) || !this.valid(true)) return
      const album = await managePhotos(familyId, person, version, action)
      if (!this.live(ticket)) return
      this.present(album, next)
      wx.showToast({title:kind === 'revoke' ? '已撤回全部授权' : '已更新', icon:'success'})
    } catch (e) {
      if (!this.live(ticket)) return
      this.setData({ busy:false })
      await this.load(message(e))
    } finally {
      if (this.live(ticket)) this.setData({ busy:false })
    }
  }
})
