import { accountId, signIn, invitationRequest, notifyError } from '../../core/session'
import { validInvite, dateLabel } from '../../core/invitations'
import { ask } from '../person/helpers'

Page({
  data:{signed:false,busy:false,linked:false,ready:false,until:'',problem:''},
  token:'',
  onLoad(options){
    this.token=validInvite(options.invite||'')?options.invite!:''
    this.setData({signed:!!accountId(),linked:!!this.token})
    if(this.token&&accountId())void this.preview()
  },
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
        this.setData({signed:true})
      }
      const result=await invitationRequest<{expiresAt:string}>('preview',{token:this.token})
      this.setData({ready:true,until:dateLabel(result.expiresAt)})
    }catch(e){this.setData({problem:e instanceof Error?e.message:'请重新检查邀请'});notifyError(e)}
    finally{this.setData({busy:false})}
  },
  home(){wx.reLaunch({url:'/pages/start/index?local=1'})}
})
