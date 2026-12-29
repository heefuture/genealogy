import { current, themeOf, apply, notifyError } from '../../core/session'
import { Theme, themes } from '../../core/model'
import { paintBars, themeNames } from '../../core/palette'

Page({
  data:{ name:'',owner:false,family:false,theme:'paper' as Theme,saved:'',preview:'',base:'',busy:false,
    options: themes.map(id=>({id,label:themeNames[id]})) },
  onShow(){this.read(false)},
  read(family:boolean){
    const f=current()
    if(!f){wx.reLaunch({url:'/pages/start/index'});return}
    const saved=family?f.defaultTheme:f.themeOverride||'follow'
    paintBars(family?f.defaultTheme:themeOf(f))
    this.setData({name:f.name,owner:f.role==='owner',family,theme:family?f.defaultTheme:themeOf(f),base:themeNames[f.defaultTheme],saved,preview:''})
  },
  personal(){if(!this.data.busy)this.read(false)},
  defaults(){if(!this.data.busy&&this.data.owner)this.read(true)},
  async choose(e:WechatMiniprogram.TouchEvent){
    const id=e.currentTarget.dataset.id as Theme|'follow'
    if(this.data.family){
      if(id!=='follow'&&!this.data.busy){paintBars(id);this.setData({theme:id,preview:id===this.data.saved?'':id})}
      return
    }
    if(this.data.busy||this.data.saved===id)return
    this.setData({busy:true})
    try{await apply({type:'theme',value:id==='follow'?null:id})}catch(err){notifyError(err)}
    finally{this.read(false);this.setData({busy:false})}
  },
  async confirm(){
    if(this.data.busy||!this.data.preview||!this.data.owner)return
    this.setData({busy:true})
    try{await apply({type:'defaultTheme',value:this.data.preview as Theme});wx.navigateBack()}
    catch(e){notifyError(e);this.read(true)}
    finally{this.setData({busy:false})}
  }
})
