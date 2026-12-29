import { accountId, current, familyRequest, refreshFamily, themeOf, notifyError } from '../../core/session'
import { dateLabel } from '../../core/invitations'
import { ask } from '../person/helpers'
import { paintBars } from '../../core/palette'

type Application={id:string;accountId:string;name:string;note:string;appliedAt:string;expiresAt:string}
Page({
  data:{familyId:'',theme:'paper',name:'',busy:false,loading:true,problem:'',
    rows:[] as (Application & {when:string;until:string})[],rejecting:'',reason:''},
  seq:0,
  onLoad(){this.setData({familyId:current()?.id||''})},
  onUnload(){++this.seq},
  allowed(){
    const f=current()
    return !!(f&&f.id===this.data.familyId&&f.role==='owner'&&accountId())
  },
  async onShow(){
    const f=current()
    if(!f||!this.allowed()){this.setData({rows:[],loading:false,problem:'仅本谱管理员可以审批。'});return}
    const ticket=++this.seq
    paintBars(themeOf(f))
    this.setData({name:f.name,theme:themeOf(f),loading:true,problem:'',rows:[]})
    try{
      const rows=await familyRequest<Application[]>(f.id,'/applications')
      if(ticket===this.seq&&this.allowed())this.setData({rows:rows.map(row=>({...row,
        when:dateLabel(row.appliedAt),until:dateLabel(row.expiresAt)}))})
    }catch(e){if(ticket===this.seq)this.setData({problem:'加载失败，请重试。'})}
    finally{if(ticket===this.seq)this.setData({loading:false})}
  },
  input(e:WechatMiniprogram.Input){this.setData({reason:e.detail.value})},
  cancel(){this.setData({rejecting:'',reason:''})},
  async decide(e:WechatMiniprogram.TouchEvent){
    const {id,decision}=e.currentTarget.dataset
    const row=this.data.rows.find(item=>item.id===id)
    if(!this.allowed()||!row||this.data.busy||this.data.loading)return
    const accept=decision==='approve'
    if(!accept && this.data.rejecting!==id){this.setData({rejecting:id,reason:''});return}
    this.setData({busy:true})
    try{
      const note=accept?'通过后对方将以普通成员身份查阅本谱。':'拒绝后本次邀请将失效。'
      if(!await ask(accept?'确认通过申请':'确认拒绝申请',row.name+'（账号 '+row.accountId+'）'+note,accept?'通过':'拒绝'))return
      if(!this.allowed())return
      await familyRequest(this.data.familyId,'/applications/'+id+'/decision',
        {decision,applicantId:row.accountId,reason:accept?'':this.data.reason.trim()})
      this.cancel()
      await refreshFamily(this.data.familyId)
      wx.showToast({title:accept?'已加入本谱':'已拒绝申请',icon:'success'})
      await this.onShow()
    }catch(e){notifyError(e);await this.onShow()}
    finally{this.setData({busy:false})}
  }
})
