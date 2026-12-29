import { current, themeOf, apply, modeLabel, notifyError } from '../../core/session'
import { themeNames } from '../../core/palette'
Page({
  data:{ title:'',theme:'paper',caption:'',modeLabel,role:'',owner:false,count:0,editing:false,name:'',busy:false },
  onShow(){
    const f=current()
    if(!f){wx.reLaunch({url:'/pages/start/index'});return}
    this.setData({title:f.name,theme:themeOf(f),role:{owner:'管理员',editor:'修谱人',member:'普通成员'}[f.role],
      owner:f.role==='owner', count:f.people.length,caption:(f.themeOverride?'':'跟随家族 · ')+themeNames[themeOf(f)],editing:false})
  },
  switchFamily(){wx.navigateTo({url:'/pages/start/index?choose=1'})},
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
