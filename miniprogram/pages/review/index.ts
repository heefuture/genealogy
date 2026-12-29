import { current, accountId, requestId, familyRequest, refreshFamily, notifyError, themeOf } from '../../core/session'
import { entries, sameName, Entry, Suggestion } from '../../core/proposals'
import { pageSize } from '../../core/home'
import { paintBars } from '../../core/palette'
import { ask } from '../person/helpers'

Page({
  data:{
    theme:'paper', familyId:'', account:'', familyName:'', busy:false, loading:false,
    problem:'', notice:'', history:false, pending:0, total:0, items:[] as Entry[],
    chosen:'', reason:'', declining:false, rechecked:false, keepName:false,
    duplicates:[] as ReturnType<typeof sameName>
  },
  all:[] as Entry[],
  ticket:0,
  sent:{body:'',key:''},
  onLoad() {
    this.setData({account:accountId(),familyId:current()?.id||''})
  },
  onUnload(){++this.ticket},
  family() {
    const f=current()
    if (f && f.id===this.data.familyId && this.data.account && this.data.account===accountId() &&
      (f.role==='owner' || f.role==='editor')) return f
    this.all=[]
    this.clear()
    this.setData({items:[],problem:'仅本谱管理员和修谱人可以核对建议。',familyName:'',notice:''})
    return null
  },
  clear() {
    this.setData({chosen:'',reason:'',declining:false,rechecked:false,keepName:false,duplicates:[]})
  },
  async onShow() {
    if (!this.data.busy) await this.load()
  },
  async load() {
    const f=this.family()
    if (!f || this.data.busy) return
    const ticket=++this.ticket
    this.setData({loading:true,problem:'',familyName:f.name,theme:themeOf(f)})
    paintBars(themeOf(f))
    try {
      const list=await entries(f.id,true)
      if (ticket!==this.ticket || !this.family()) return
      const selected=this.data.items.find(x=>x.id===this.data.chosen)
      this.all=list
      const pending=list.filter(x=>x.status==='pending')
      const same=selected && pending.find(x=>x.id===selected.id && x.version===selected.version && !x.mine)
      if (!same) this.clear()
      this.setData({pending:pending.length})
      this.showItems(this.data.history,same ? Math.max(pageSize,this.data.items.length) : pageSize)
    } catch(e) {
      if (ticket!==this.ticket || !this.family()) return
      this.all=[]
      this.clear()
      this.setData({items:[],problem:e instanceof Error ? e.message : '暂时无法读取建议'})
    } finally { if (ticket===this.ticket) this.setData({loading:false}) }
  },
  showItems(history:boolean,limit:number) {
    const list=this.all.filter(x=>history ? x.status!=='pending' : x.status==='pending')
    this.setData({history,total:list.length,items:list.slice(0,limit)})
  },
  tab(e:WechatMiniprogram.TouchEvent) {
    const history=e.currentTarget.dataset.tab==='history'
    if (this.data.busy || history===this.data.history || !this.family()) return
    this.clear()
    this.showItems(history,pageSize)
  },
  more() {
    if (!this.data.busy && this.family()) this.showItems(this.data.history,this.data.items.length+pageSize)
  },
  open(e:WechatMiniprogram.TouchEvent) {
    const f=this.family()
    const item=this.data.items[Number(e.currentTarget.dataset.index)]
    if (!f || this.data.busy || !item || item.mine || item.status!=='pending') return
    this.clear()
    const duplicates=item.duplicate ? sameName(f,item.person,item.proposed) : []
    this.setData({chosen:item.id,duplicates,notice:''})
  },
  close(){if (!this.data.busy) this.clear()},
  view(e:WechatMiniprogram.TouchEvent) {
    const item=this.data.items[Number(e.currentTarget.dataset.index)]
    if (!this.data.busy && item && this.family()?.people[item.person]) {
      wx.navigateTo({url:'/pages/person/index?id='+item.person})
    }
  },
  recheck(e:{detail:{value:string[]}}) {
    if (!this.data.busy) this.setData({rechecked:e.detail.value.includes('ok')})
  },
  confirmName(e:{detail:{value:string[]}}) {
    if (!this.data.busy) this.setData({keepName:e.detail.value.includes('ok')})
  },
  reject() {if (!this.data.busy) this.setData({declining:!this.data.declining})},
  reason(e:WechatMiniprogram.Input) {if (!this.data.busy) this.setData({reason:e.detail.value})},
  async decide(e:WechatMiniprogram.TouchEvent) {
    const f=this.family()
    const {chosen,declining,rechecked,keepName}=this.data
    const item=this.data.items.find(x=>x.id===chosen)
    if (!f || !item || item.status!=='pending' || item.mine || this.data.busy || this.data.loading) return
    const decision=e.currentTarget.dataset.decision
    const accept=decision==='accept'
    if ((!accept && decision!=='reject') || declining===accept) return
    const reason=this.data.reason.trim()
    if (!accept && !reason) return notifyError(new Error('请填写驳回原因'))
    if (accept && (!item.canAccept || (item.stale && !rechecked) || (item.duplicate && !keepName))) {
      return notifyError(new Error('请先核对当前资料和同名人物'))
    }
    const ticket=++this.ticket
    this.setData({busy:true})
    try {
      const action=accept?'采纳':'驳回'
      const detail=accept ? '将更新本谱的'+item.fieldLabel+'记录，同时生成处理回执。' : '申请人会看到驳回原因。'
      if (!await ask('确认'+action+'建议',item.target+'\n'+detail,'确认'+action)) return
      if (this.ticket!==ticket || !this.family()) return
      if (this.family()?.version!==item.version) {
        this.setData({notice:'本谱已变化，请重新核对。',busy:false})
        this.clear()
        return this.load()
      }
      const input=accept ? {version:item.version,decision,rechecked,allowDuplicate:keepName} :
        {version:item.version,decision,reason}
      const body=JSON.stringify([chosen,input])
      if (body!==this.sent.body) this.sent={body,key:requestId()}
      const result=await familyRequest<Suggestion>(f.id,'/suggestions/'+chosen+'/review',
        {...input,requestId:this.sent.key})
      if (ticket!==this.ticket || !this.family()) return
      this.clear()
      this.setData({notice:'已'+action+'建议 '+chosen+' · 回执 '+result.receipt,items:[]})
      if (accept) {
        // Once committed, a failed read must never be presented as a failed approval.
        try {await refreshFamily(f.id)}
        catch {
          if (ticket===this.ticket && this.family()) this.setData({problem:'已采纳，请重新读取最新资料。'})
          return
        }
      }
      if (ticket!==this.ticket || !this.family()) return
      this.setData({busy:false})
      await this.load()
    } catch(error) {
      if (ticket!==this.ticket || !this.family()) return
      if ((error as {status?:number}).status===409) {
        this.clear()
        this.setData({notice:'建议或原记录已变化，请重新核对。',busy:false})
        await this.load()
      } else notifyError(error)
    } finally { if (ticket===this.ticket) this.setData({busy:false}) }
  }
})
