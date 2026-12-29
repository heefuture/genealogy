import { current, accountId, themeOf, requestId, familyRequest, notifyError } from '../../core/session'
import { inviteRow, shareCard, validInvite, Invite } from '../../core/invitations'
import { paintBars } from '../../core/palette'
import { ask } from '../person/helpers'

Page({
  data:{familyId:'',name:'',theme:'paper',busy:false,problem:'',days:[1,3,7],choice:1,
    rows:[] as ReturnType<typeof inviteRow>[],card:'',until:''},
  token:'',expiresAt:'',seq:0,
  onLoad(){
    wx.hideShareMenu?.({})
    const f=current()
    if(!f||!accountId()||f.role!=='owner') {wx.reLaunch({url:'/pages/start/index'});return}
    this.setData({familyId:f.id,name:f.name,theme:themeOf(f)})
  },
  onUnload(){++this.seq;this.token=''},
  owner(){
    const f=current()
    return !!f && f.id===this.data.familyId && f.role==='owner' && !!accountId()
  },
  async onShow(){
    if(!this.owner())return
    paintBars(themeOf(current()!))
    const seq=++this.seq
    try{
      const rows=(await familyRequest<Invite[]>(this.data.familyId,'/invitations')).map(inviteRow)
      if(seq!==this.seq||!this.owner())return
      if(!rows.some(r=>r.id===this.data.card && r.status==='open'))this.clear()
      this.setData({rows,problem:'',theme:themeOf(current()!)})
    }catch(e){
      if(seq===this.seq){this.clear();this.setData({problem:'暂时无法核对邀请状态，请重试。',rows:[]});notifyError(e)}
    }
  },
  clear(){this.token='';this.expiresAt='';this.setData({card:'',until:''})},
  choose(e:WechatMiniprogram.TouchEvent){if(!this.data.busy)this.setData({choice:Number(e.currentTarget.dataset.index)})},
  async issue(){
    if(this.data.busy||!this.owner())return
    this.setData({busy:true})
    ++this.seq
    try{
      const card=await familyRequest<Invite & {token:string}>(this.data.familyId,'/invitations',
        {hours:24*this.data.days[this.data.choice],requestId:requestId()})
      if(!this.owner()||!validInvite(card.token))return
      const row=inviteRow({id:card.id,status:card.status,expiresAt:card.expiresAt})
      this.token=card.token
      this.expiresAt=card.expiresAt
      this.setData({card:row.id,until:row.until,rows:[row,...this.data.rows],problem:''})
    }catch(e){notifyError(e);await this.onShow()}
    finally{this.setData({busy:false})}
  },
  review(){if(this.owner())wx.navigateTo({url:'/pages/applications/index'})},
  copy(){
    if(!this.owner()||!this.token||Date.parse(this.expiresAt)<=Date.now()){this.clear();return}
    wx.setClipboardData({data:this.token})
  },
  onShareAppMessage(){return this.owner()?shareCard(this.token,this.expiresAt):shareCard()},
  async revoke(e:WechatMiniprogram.TouchEvent){
    const id=e.currentTarget.dataset.id
    if(!this.owner()||this.data.busy||!this.data.rows.some(r=>r.id===id&&r.canRevoke))return
    this.setData({busy:true})
    try{
      if(!await ask('撤回邀请','邀请卡将立即失效，关联的待审申请也会关闭。','撤回'))return
      await familyRequest(this.data.familyId,'/invitations/'+id+'/revoke',{})
      if(id===this.data.card)this.clear()
      await this.onShow()
    }catch(e){notifyError(e);await this.onShow()}
    finally{this.setData({busy:false})}
  }
})
