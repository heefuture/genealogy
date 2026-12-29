import { current, themeOf, apply, modeLabel, notifyError } from '../../core/session'
import { paintBars, themeNames } from '../../core/palette'
Page({
  data:{ title:'',theme:'paper',caption:'',modeLabel,role:'',owner:false,count:0,editing:false,name:'',busy:false,bookmark:'' },
  onShow(){
    const f=current()
    if(!f){wx.reLaunch({url:'/pages/start/index'});return}
    paintBars(themeOf(f),true)
    this.setData({title:f.name,theme:themeOf(f),bookmark:f.me===null?'':f.people[f.me]?.name||'',role:{owner:'管理员',editor:'修谱人',member:'普通成员'}[f.role],
      owner:f.role==='owner', count:f.people.length,caption:(f.themeOverride?'':'跟随家族 · ')+themeNames[themeOf(f)],editing:false})
  },
  switchFamily(){wx.navigateTo({url:'/pages/start/index?choose=1'})},
  profile(){
    const id=current()?.me
    if(id===null||id===undefined){wx.switchTab({url:'/pages/directory/index'});return}
    wx.navigateTo({url:'/pages/person/index?id='+id})
  },
  appearance(){wx.navigateTo({url:'/pages/appearance/index'})},
  rename(){this.setData({editing:true,name:this.data.title})},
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
