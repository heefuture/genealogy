import {current,themeOf,accountId} from '../../core/session'
import {paintBars} from '../../core/palette'
import {card,kinds,search,pageUrl} from '../../core/memories'

Page({
  data:{theme:'paper',name:'',tabs:['全部',...kinds],tab:'全部',q:'',edit:false,owner:false,
    entries:[] as ReturnType<typeof card>[],more:false,loading:false,error:''},
  family:'',account:'',seq:0,
  onLoad(options) {
    this.family=options.family||current()?.id||''
    this.account=accountId()
  },
  valid(){
    return !!this.account && this.account===accountId() && current()?.id===this.family
  },
  onShow(){return this.load(false)},
  onHide(){++this.seq;this.setData({entries:[],more:false,loading:false})},
  onUnload(){++this.seq},
  async load(append:boolean){
    const ticket=++this.seq
    if(!this.valid()){
      this.setData({entries:[],edit:false,owner:false,name:'',error:'请返回当前在线家谱重新打开'})
      return
    }
    const f=current()!, theme=themeOf(f)
    paintBars(theme)
    const offset=append?this.data.entries.length:0
    const tab=f.role==='member' && this.data.tab==='草稿'?'全部':this.data.tab
    this.setData({name:f.name,theme,tab,loading:true,error:'',...(!append?{entries:[],more:false}:{})})
    try {
      const result=await search(this.family,tab,this.data.q.trim(),offset)
      if(ticket!==this.seq||!this.valid())return
      const edit=result.role!=='member'
      const entries=this.data.entries.concat(result.items.map(card))
      this.setData({entries,edit,owner:result.role==='owner',loading:false,more:result.more,
        tabs:['全部',...kinds,...(edit?['草稿']:[])]})
    }catch(e){
      if(ticket===this.seq && this.valid()) this.setData({entries:[],more:false,loading:false,
        error:e instanceof Error?e.message:'暂时无法读取'})
    }
  },
  create(){
    if(!this.valid()||!this.data.edit||this.data.loading)return
    const kind=kinds.find(k=>k===this.data.tab)||'家训'
    wx.navigateTo({url:'/pages/memory/index?family='+this.family+'&create=1&kind='+kinds.indexOf(kind)})
  },
  filter(e:WechatMiniprogram.TouchEvent){
    const tab=e.currentTarget.dataset.tab
    if(!this.data.tabs.includes(tab))return
    this.setData({tab,q:''})
    return this.load(false)
  },
  input(e:WechatMiniprogram.Input){this.setData({q:e.detail.value,more:false})},
  find(){return this.load(false)},
  clear(){this.setData({q:''});return this.find()},
  more(){if(this.data.more && !this.data.loading)return this.load(true);return undefined},
  open(e:WechatMiniprogram.TouchEvent){
    const entry=this.data.entries.find(x=>x.key===e.currentTarget.dataset.key)
    if(entry && this.valid())wx.navigateTo({url:pageUrl(this.family,entry)})
  }
})
