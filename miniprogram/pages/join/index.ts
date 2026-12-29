import { accountId, signIn, invitationRequest, notifyError, openFamily } from '../../core/session'
import { validInvite, dateLabel, inviteRow, Invite } from '../../core/invitations'
import { ask } from '../person/helpers'

type Receipt=Invite & {familyName:string|null;familyId:string|null;reason:string|null}
Page({
  data:{signed:false,busy:false,linked:false,ready:false,until:'',problem:'',name:'',note:'',mine:false,receipts:[] as (Receipt & {label:string})[]},
  token:'',
  onLoad(options){
    this.token=validInvite(options.invite||'')?options.invite!:''
    this.setData({signed:!!accountId(),linked:!!this.token,mine:!!accountId()&&options.mine==='1'})
    if(this.token&&accountId())void this.preview()
  },
  onShow(){if(this.data.mine)void this.receipts()},
  onUnload(){this.token=''},
  input(e:WechatMiniprogram.Input){this.token=e.detail.value.trim();this.setData({problem:'',ready:false})},
  async preview(){
    if(this.data.busy)return
    if(!validInvite(this.token)){this.setData({problem:'请填写完整的 32 位邀请码。'});return}
    this.setData({busy:true,problem:''})
    try{
      if(!accountId()){
        if(!await ask('微信登录','登录后核对邀请。未经你确认不会提交申请，也不会上传练习谱。','登录'))return
        await signIn()
        // Discard any old practice pages after the identity switch.
        wx.reLaunch({url:'/pages/join/index?invite='+this.token})
        return
      }
      const result=await invitationRequest<{expiresAt:string}>('preview',{token:this.token})
      this.setData({ready:true,until:dateLabel(result.expiresAt)})
    }catch(e){this.setData({problem:e instanceof Error?e.message:'请重新检查邀请'});notifyError(e)}
    finally{this.setData({busy:false})}
  },
  nameInput(e:WechatMiniprogram.Input){this.setData({name:e.detail.value})},
  noteInput(e:WechatMiniprogram.Input){this.setData({note:e.detail.value})},
  async apply(){
    const name=this.data.name.trim()
    if(!this.data.ready||!name||this.data.busy||!accountId())return
    this.setData({busy:true,problem:''})
    try{
      if(!await ask('提交入谱申请','仅向该谱管理员提交称呼和说明，审批通过前无法查看家谱。','提交'))return
      await invitationRequest('apply',{name,note:this.data.note.trim(),token:this.token})
      this.token=''
      this.setData({mine:true,name:'',note:'',ready:false,busy:false})
      await this.receipts()
    }catch(e){this.setData({problem:e instanceof Error?e.message:'请查看申请记录再重试'})}
    finally{this.setData({busy:false})}
  },
  async receipts(){
    if(!accountId()||this.data.busy)return
    this.setData({mine:true,busy:true,problem:'',receipts:[]})
    try{
      const rows=await invitationRequest<Receipt[]>('mine')
      this.setData({receipts:rows.map(inviteRow)})
    }catch(e){notifyError(e);this.setData({problem:'暂时无法读取申请，请重试。'})}
    finally{this.setData({busy:false})}
  },
  async open(e:WechatMiniprogram.TouchEvent){
    const id=e.currentTarget.dataset.id
    if(this.data.busy||!this.data.receipts.some(row=>row.familyId===id&&row.status==='approved'))return
    this.setData({busy:true})
    try{await openFamily(id);wx.reLaunch({url:'/pages/home/index'})}
    catch(e){notifyError(e)}
    finally{this.setData({busy:false})}
  },
  home(){wx.reLaunch({url:'/pages/start/index?local=1'})}
})
