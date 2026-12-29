import { accountId, current, familyRequest, leaveFamily, notifyError, refreshFamily, themeOf } from '../../core/session'
import type { Role } from '../../core/model'
import { ApiError } from '../../core/remote'
import { paintBars } from '../../core/palette'
import { ask } from '../person/helpers'

type Offer = { id:string; from:string; to:string }
type State = {
  name:string
  version:number
  role:Role
  candidates:{accountId:string; role:Role; name?:string}[]
  pending:Offer|null
}

const prompts = {
  offer:['发起交接','发起交接'],
  withdraw:['撤回交接','确认撤回'],
  accept:['接任管理员','确认接任'],
  decline:['婉拒交接','确认婉拒'],
  leave:['退出家谱','确认退出'],
  dissolve:['解散家谱','确认解散']
}
type Action = keyof typeof prompts

Page({
  data:{
    familyId:'', account:'', theme:'paper', loading:true, busy:false, problem:'',
    state:null as State|null, dissolving:false, typed:''
  },
  ticket:0,
  onLoad() {
    this.setData({familyId:current()?.id || '', account:accountId()})
  },
  onUnload() { ++this.ticket },
  active(ticket:number) {
    return ticket === this.ticket && !!this.data.account && this.data.account === accountId()
      && this.data.familyId === current()?.id
  },
  async onShow() {
    if (this.data.busy) return
    const ticket = ++this.ticket
    const f = current()
    if (!f || !this.active(ticket)) {
      this.setData({state:null,loading:false,problem:'请先选择已加入的在线家谱。'})
      return
    }
    paintBars(themeOf(f))
    this.setData({loading:true,theme:themeOf(f),state:null,problem:'',dissolving:false,typed:''})
    try {
      const state = await familyRequest<State>(f.id,'/succession')
      if (!this.active(ticket)) return
      if (current()?.version !== state.version || current()?.role !== state.role) {
        const updated = await refreshFamily(f.id)
        if (!this.active(ticket)) return
        if (updated.role !== f.role) {
          wx.reLaunch({url:'/pages/home/index'})
          return
        }
        if (updated.version !== state.version) throw new Error('家谱已更新，请重新读取。')
      }
      this.setData({state})
    } catch (err) {
      if (this.active(ticket)) this.setData({problem:err instanceof Error ? err.message : '暂时无法读取交接状态。'})
    } finally {
      if (this.active(ticket)) this.setData({loading:false})
    }
  },
  toggleForm() {
    if (this.data.state?.role === 'owner' && !this.data.busy) {
      this.setData({dissolving:!this.data.dissolving,typed:''})
    }
  },
  input(e:WechatMiniprogram.Input) {
    if (this.data.dissolving && !this.data.busy) this.setData({typed:e.detail.value})
  },
  async act(e:WechatMiniprogram.TouchEvent) {
    const {state,familyId,account,busy,loading,dissolving,typed} = this.data
    const ticket = this.ticket
    if (!state || busy || loading || !this.active(ticket)) return
    const {action, candidate} = e.currentTarget.dataset as {action:Action;candidate?:string}
    const owner = state.role === 'owner'
    const payload:Record<string,unknown> = {action,version:state.version}
    let detail = ''
    switch (action) {
      case 'offer':
        if (!owner || state.pending || !state.candidates.some(c=>c.accountId===candidate)) return
        payload.accountId = candidate
        detail = '请核对账号 '+candidate+'。对方接任「'+state.name+'」后，你将转为普通成员，未审批的申请与未用邀请将失效。'
        break
      case 'withdraw':
        if (!owner || state.pending?.from !== account) return
        payload.transferId = state.pending.id
        detail = '撤回后，账号 '+state.pending.to+' 将无法接受本次交接。你仍是管理员。'
        break
      case 'accept':
      case 'decline':
        if (owner || state.pending?.to !== account) return
        payload.transferId = state.pending.id
        detail = action === 'accept' ? '你将负责「'+state.name+'」的成员、审批及家谱管理。原管理员转为普通成员，未审批的申请与未用邀请将失效。'
          : '婉拒后，你在「'+state.name+'」中的成员身份保持不变。'
        break
      case 'leave':
        if (owner) return
        detail = '你将无法继续访问「'+state.name+'」，个人书签和本谱主题偏好会清除。人物与关系仍保留。'
        break
      case 'dissolve':
        if (!owner || !dissolving || typed !== state.name) return
        payload.name = typed
        payload.confirmed = true
        detail = '再次确认解散「'+state.name+'」。所有成员都将失去访问权限，未使用的邀请、待审申请及交接将失效。此操作无法在小程序中撤销。'
        break
      default: return
    }
    this.setData({busy:true})
    let reload = false
    try {
      if (!await ask(prompts[action][0]!,detail,prompts[action][1]!) || !this.active(ticket)) return
      if (current()?.version !== state.version || current()?.role !== state.role) {
        reload = true
        throw new Error('家谱已更新，请重新核对。')
      }
      const result = await familyRequest<{status:Action}>(familyId,'/succession',payload)
      if (!this.active(ticket)) return
      if (result.status !== action) throw new Error('请刷新以核对操作结果。')
      if (action === 'leave' || action === 'dissolve') {
        leaveFamily(familyId)
        return
      }
      await refreshFamily(familyId)
      if (!this.active(ticket)) return
      if (action === 'accept') {
        wx.reLaunch({url:'/pages/home/index'})
        return
      }
      wx.showToast({title:{offer:'等待对方接任',withdraw:'已撤回交接',decline:'已婉拒交接'}[action],icon:'success'})
      reload = true
    } catch (err) {
      if (this.active(ticket)) {
        // A lost response may mean access was already revoked. Keep the login but
        // discard this family's cached view before checking the shelf again.
        if ((action === 'leave' || action === 'dissolve') && err instanceof ApiError && err.status === 0) {
          leaveFamily(familyId)
          notifyError(new Error('结果未确认，请联网后核对家谱列表'))
          return
        }
        notifyError(err)
        reload = true
      }
    } finally {
      if (this.active(ticket)) {
        this.setData({busy:false})
        if (reload) await this.onShow()
      }
    }
  }
})
