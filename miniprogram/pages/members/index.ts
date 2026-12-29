import { accountId, changeMember, current, listMembers, notifyError, themeOf } from '../../core/session'
import type { Member, MemberChange } from '../../core/remote'
import { paintBars } from '../../core/palette'
import { ask } from '../person/helpers'

const labels = {owner:'管理员',editor:'修谱人',member:'普通成员'}

Page({
  data:{
    theme:'paper', name:'', familyId:'', account:'', version:0, rows:[] as Member[],
    busy:false, loading:false, problem:''
  },
  ticket:0,
  onLoad() {
    this.setData({familyId:current()?.id || '',account:accountId()})
  },
  onUnload() { ++this.ticket },
  family() {
    const f = current()
    if (f?.id !== this.data.familyId || f.role !== 'owner' || !accountId() || this.data.account !== accountId()) {
      this.setData({name:'',rows:[],problem:'仅本谱管理员可查看成员。'})
      return null
    }
    return f
  },
  async onShow() {
    const ticket = ++this.ticket
    const f = this.family()
    if (!f) return
    paintBars(themeOf(f))
    this.setData({loading:true,theme:themeOf(f),name:f.name,version:f.version,rows:[],problem:''})
    try {
      const rows = await listMembers()
      if (this.ticket === ticket && this.family()) this.setData({rows})
    } catch(e) {
      if (this.ticket === ticket) this.setData({problem:e instanceof Error ? e.message : '读取成员失败'})
    } finally {
      if (this.ticket === ticket) this.setData({loading:false})
    }
  },
  async update(e:WechatMiniprogram.TouchEvent) {
    if (this.data.busy || this.data.loading) return
    const row = this.data.rows.find(item=>item.accountId===e.currentTarget.dataset.account)
    const role = e.currentTarget.dataset.role as MemberChange
    if (!row || row.role === 'owner' || !['editor','member','removed'].includes(role) || role === row.role) return
    const title = role === 'removed' ? '移除成员' : '设为'+labels[role]
    const hint = role === 'removed' ? '将失去本谱访问权限。家谱中的人物和关系仍会保留。' :
      role === 'editor' ? '将可以修改本谱人物、亲属关系，查看受限出生年月。' : '将失去修谱权限，仍可查阅本谱。'
    const f = this.family()
    if (!f || f.version !== this.data.version) return this.onShow()
    this.setData({busy:true})
    try {
      if (!await ask(title,(row.name ? row.name+' · ' : '')+'账号 '+row.accountId+' '+hint,'确认')) return
      if (this.family()?.version !== f.version) return
      await changeMember(row.accountId,role)
      wx.showToast({title:'成员权限已更新',icon:'success'})
      await this.onShow()
    } catch(e) { notifyError(e) }
    finally { this.setData({busy:false}) }
  }
})
