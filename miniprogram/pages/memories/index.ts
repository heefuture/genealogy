import {current,themeOf,accountId,notifyError} from '../../core/session'
import {paintBars} from '../../core/palette'
import {ask} from '../person/helpers'
import {memory,Feedback,target,card,kinds,search,pageUrl} from '../../core/memories'

Page({
  data:{theme:'paper',name:'',tabs:['全部',...kinds],tab:'全部',q:'',edit:false,owner:false,
    reports:[] as Feedback[],busy:false,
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
  onHide(){++this.seq;this.setData({entries:[],reports:[],more:false,loading:false,busy:false})},
  onUnload(){++this.seq},
  async load(append:boolean){
    const ticket=++this.seq
    if(!this.valid()){
      this.setData({reports:[],entries:[],edit:false,owner:false,name:'',error:'请返回当前在线家谱重新打开'})
      return
    }
    const f=current()!, theme=themeOf(f)
    paintBars(theme)
    const inbox=this.data.tab==='反馈' && f.role==='owner'
    const offset=append?(inbox?this.data.reports.length:this.data.entries.length):0
    const tab=(f.role==='member' && this.data.tab==='草稿')||(!inbox&&this.data.tab==='反馈')?'全部':this.data.tab
    this.setData({name:f.name,theme,tab,loading:true,error:'',...(!append?{entries:[],reports:[],more:false}:{})})
    try {
      if(inbox){
        const box=await memory<{items:Feedback[];more:boolean}>(this.family,'inbox',{offset})
        if(ticket===this.seq && this.valid())this.setData({loading:false,more:box.more,
          reports:this.data.reports.concat(box.items)})
        return
      }
      const result=await search(this.family,tab,this.data.q.trim(),offset)
      if(ticket!==this.seq||!this.valid())return
      const edit=result.role!=='member'
      const entries=append?this.data.entries.concat(result.items.map(card)):result.items.map(card)
      this.setData({entries,edit,owner:result.role==='owner',loading:false,more:result.more,
        tabs:['全部',...kinds,...(edit?['草稿']:[]),...(result.role==='owner'?['反馈']:[])]})
    }catch(e){
      if(ticket===this.seq && this.valid()) this.setData({entries:[],reports:[],more:false,loading:false,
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
  input(e:WechatMiniprogram.Input){
    ++this.seq
    this.setData({q:e.detail.value,more:false,loading:false})
  },
  find(){return this.load(false)},
  clear(){this.setData({q:''});return this.find()},
  more(){if(this.data.more && !this.data.loading)return this.load(true);return undefined},
  original(e:WechatMiniprogram.TouchEvent){
    const row=this.data.reports.find(x=>x.id===e.currentTarget.dataset.id)
    if(row?.current && this.valid())wx.navigateTo({url:pageUrl(this.family,row)})
  },
  async resolve(e:WechatMiniprogram.TouchEvent){
    const row=this.data.reports.find(x=>x.id===e.currentTarget.dataset.id)
    if(!row||!this.valid()||!this.data.owner||this.data.busy)return
    const seq=this.seq
    this.setData({busy:true})
    try{
      if(!await ask('完成核实','确认已核实《'+row.title+'》的这条反馈？此操作只关闭反馈。','已核实'))return
      if(seq!==this.seq||!this.valid())return
      await memory(this.family,'resolve',{id:row.id,target:target(row)})
      if(seq===this.seq&&this.valid())await this.load(false)
    }catch(err){if(seq===this.seq&&this.valid())notifyError(err)}
    finally{this.setData({busy:false})}
  },
  open(e:WechatMiniprogram.TouchEvent){
    const entry=this.data.entries.find(x=>x.key===e.currentTarget.dataset.key)
    if(entry && this.valid())wx.navigateTo({url:pageUrl(this.family,entry)})
  }
})
