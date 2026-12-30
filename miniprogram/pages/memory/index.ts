import {current,themeOf,accountId} from '../../core/session'
import {paintBars} from '../../core/palette'
import {Entry,Ref,readEntry,labels,letters,target} from '../../core/memories'

Page({
  data:{name:'',theme:'paper',entry:null as Entry|null,label:'',letters:[] as ReturnType<typeof letters>,
    editable:false,owner:false,loading:true,busy:false,error:'',notice:''},
  family:'',account:'',seq:0,ref:null as Ref|null,
  onLoad(options){
    this.account=accountId()
    this.family=options.family||''
    this.ref={article:options.article||'',version:Number(options.version)}
  },
  valid(){
    return !!this.account && accountId()===this.account && current()?.id===this.family
  },
  onShow(){return this.load()},
  onHide(){++this.seq;this.setData({entry:null,letters:[],notice:'',busy:false})},
  onUnload(){++this.seq},
  display(entry:Entry){
    this.ref=target(entry)
    this.setData({entry,letters:letters(entry),label:labels[entry.state],loading:false,busy:false,error:''})
  },
  async load(){
    const seq=++this.seq
    this.setData({entry:null,letters:[],loading:true,error:''})
    try {
      if(!this.valid())throw Error('请返回当前在线家谱重新打开')
      const f=current()!,theme=themeOf(f)
      paintBars(theme)
      this.setData({theme,name:f.name})
      const {entry,role}=await readEntry(this.family,this.ref!)
      if(seq!==this.seq||!this.valid())return
      this.setData({owner:role==='owner',editable:role!=='member'})
      this.display(entry)
    }catch(e){
      if(seq===this.seq)this.setData({error:e instanceof Error?e.message:'读取失败',loading:false})
    }
  }
})
