import { switchMode } from '../start/account'
import { businessOrigin } from '../../core/remote'
import { isOnline, accountId, familyRequest, current, themeOf, apply, modeLabel, notifyError } from '../../core/session'
import { paintBars, themeNames } from '../../core/palette'
Page({
  data:{ title:'',theme:'paper',caption:'',modeLabel:'',online:false,account:'',available:false,role:'',owner:false,canReview:false,successor:false,count:0,editing:false,name:'',busy:false,bookmark:'' },
  onShow(){
    const f=current()
    if(!f){wx.reLaunch({url:'/pages/start/index'});return}
    paintBars(themeOf(f),true)
    this.setData({successor:false,online:isOnline(),modeLabel:modeLabel(),account:accountId(),available:!!businessOrigin(),
      title:f.name,theme:themeOf(f),bookmark:f.me===null?'':f.people[f.me]?.name||'',role:{owner:'管理员',editor:'修谱人',member:'普通成员'}[f.role],
      owner:f.role==='owner',canReview:f.role!=='member', count:f.people.filter(p=>!p.deleted).length,caption:(f.themeOverride?'':'跟随家族 · ')+themeNames[themeOf(f)],editing:false})
    if(accountId() && f.role!=='owner') {
      void familyRequest<{pending:{to:string}|null}>(f.id,'/succession').then(state=>{
        if(current()===f && state.pending?.to===accountId())this.setData({successor:true})
      }).catch(()=>{ /* The management page rechecks the current offer before any action. */ })
    }
  },
  applications(){if(!this.data.busy&&accountId())wx.navigateTo({url:'/pages/join/index?mine=1'})},
  collaborate(e:WechatMiniprogram.TouchEvent){
    const page=e.currentTarget.dataset.page
    if(!this.data.busy && current() && isOnline())wx.navigateTo({url:'/pages/'+page+'/index'})
  },
  members(){
    if(!this.data.busy && current()?.role==='owner' && isOnline()) wx.navigateTo({url:'/pages/members/index'})
  },
  async changeMode(){
    if(this.data.busy)return
    this.setData({busy:true})
    try{await switchMode()}catch(e){notifyError(e)}
    finally{this.setData({busy:false})}
  },
  switchFamily(){wx.navigateTo({url:'/pages/start/index?choose=1'})},
  profile(){
    const id=current()?.me
    if(id===null||id===undefined){wx.switchTab({url:'/pages/directory/index'});return}
    wx.navigateTo({url:'/pages/person/index?id='+id})
  },
  appearance(){wx.navigateTo({url:'/pages/appearance/index'})},
  rename(){if(current()?.role==='owner')this.setData({editing:true,name:this.data.title})},
  input(e:WechatMiniprogram.Input){this.setData({name:e.detail.value})},
  cancel(){this.setData({editing:false})},
  async save(){
    if(this.data.busy)return
    this.setData({busy:true})
    try{const f=await apply({type:'rename',name:this.data.name});this.setData({title:f.name,editing:false})}
    catch(e){notifyError(e)}
    finally{this.setData({busy:false})}
  }
})
