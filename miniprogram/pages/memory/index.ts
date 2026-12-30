import {current,themeOf,accountId,requestId,notifyError} from '../../core/session'
import {paintBars} from '../../core/palette'
import {MemoryFields,emptyMemory,validateMemory} from '../../core/memory-form'
import {Entry,Ref,readEntry,labels,letters,target,memory,featured,kinds} from '../../core/memories'
import {ask} from '../person/helpers'

type Mode='read'|'edit'|'report'
function editableFields(e:Entry):MemoryFields {
  const {kind,title,text,source,year,start,branch,note}=e
  return {kind,title,text,source,year,start,branch,note}
}
Page({
  data:{name:'',theme:'paper',entry:null as Entry|null,label:'',letters:[] as ReturnType<typeof letters>,
    editable:false,owner:false,loading:true,busy:false,error:'',notice:'',
    categories:['内容有误','涉及隐私','其他举报'],category:'内容有误',reason:'',
    mode:'read' as Mode,form:emptyMemory('家训'),kinds,dirty:false},
  family:'',account:'',seq:0,ref:null as Ref|null,retry:'',fromPublished:false,
  onLoad(options){
    this.account=accountId()
    this.family=options.family||''
    if(options.create==='1'){
      const kind=kinds[Number(options.kind)]||'家训'
      this.setData({mode:'edit',form:emptyMemory(kind)})
    }else this.ref={article:options.article||'',version:Number(options.version)}
  },
  valid(){
    return !!this.account && accountId()===this.account && current()?.id===this.family
  },
  live(ticket:number){return ticket===this.seq && this.valid()},
  onShow(){return this.load()},
  onHide(){++this.seq;this.setData({entry:null,letters:[],notice:'',busy:false,loading:true})},
  onUnload(){++this.seq;this.guard(false)},
  guard(dirty:boolean){
    if(dirty===this.data.dirty)return
    this.setData({dirty})
    if(dirty)wx.enableAlertBeforeUnload?.({message:'尚未保存，离开将放弃本次修改。'})
    else wx.disableAlertBeforeUnload?.({})
  },
  display(entry:Entry){
    this.ref=target(entry)
    this.setData({entry,letters:letters(entry),label:labels[entry.state],loading:false,busy:false,error:''})
  },
  async load(){
    const seq=++this.seq
    this.setData({entry:null,letters:[],loading:true,busy:false,error:''})
    try {
      if(!this.valid())throw Error('请返回当前在线家谱重新打开')
      const f=current()!,theme=themeOf(f)
      paintBars(theme)
      this.setData({theme,name:f.name})
      const result=this.ref?await readEntry(this.family,this.ref):await featured(this.family)
      if(!this.live(seq))return
      if(this.data.mode==='edit' && result.role==='member'){
        this.guard(false)
        this.setData({form:emptyMemory('家训'),editable:false,owner:false})
        throw Error('修谱权限已变化，请返回列表')
      }
      this.setData({owner:result.role==='owner',editable:result.role!=='member',loading:false})
      if(this.ref && result.entry)this.display(result.entry)
    }catch(e){
      if(seq===this.seq)this.setData({error:e instanceof Error?e.message:'读取失败',loading:false})
    }
  },
  edit(){
    const e=this.data.entry
    if(!this.valid()||!this.data.editable||!e||this.data.busy)return
    this.fromPublished=e.state==='published'
    this.retry=''
    this.setData({form:editableFields(e),mode:'edit',notice:''})
  },
  select(e:WechatMiniprogram.TouchEvent){
    const kind=kinds.find(k=>k===e.currentTarget.dataset.kind)
    if(!kind || this.ref || this.data.busy || kind===this.data.form.kind)return
    this.retry=''
    this.setData({form:{...this.data.form,kind}})
  },
  input(e:WechatMiniprogram.Input){
    const key=e.currentTarget.dataset.key
    if(!['title','text','branch','start','year','note','source'].includes(key)||this.data.busy)return
    this.guard(true)
    this.retry=''
    this.setData({form:{...this.data.form,[key]:e.detail.value}})
  },
  async cancel(){
    const seq=this.seq
    if(this.data.busy)return
    if(this.data.dirty && !await ask('放弃本次修改？','尚未保存的文字将被清除。','放弃修改'))return
    if(!this.live(seq))return
    this.guard(false)
    if(!this.ref)wx.navigateBack({delta:1})
    else this.setData({mode:'read',notice:''})
  },
  report(){
    if(!this.valid()||this.data.busy||this.data.entry?.state!=='published')return
    this.retry=''
    this.setData({mode:'report',category:'内容有误',reason:'',notice:''})
  },
  reason(e:WechatMiniprogram.Input){
    if(this.data.busy)return
    this.retry=''
    this.guard(true)
    this.setData({reason:e.detail.value})
  },
  category(e:WechatMiniprogram.TouchEvent){
    const category=e.currentTarget.dataset.category
    if(this.data.busy||!this.data.categories.includes(category))return
    this.retry=''
    this.setData({category})
  },
  async send(){
    const {entry,reason,category,mode,busy}=this.data
    if(!this.valid()||busy||mode!=='report'||entry?.state!=='published')return
    if(!reason.trim())return notifyError(Error('请填写原因或更正依据'))
    const seq=this.seq
    this.setData({busy:true})
    try{
      this.retry ||= requestId()
      await memory(this.family,'report',{requestId:this.retry,target:target(entry),category,reason})
      if(!this.live(seq))return
      this.guard(false)
      this.setData({mode:'read',reason:'',notice:'已提交给本谱管理员核实。'})
    }catch(e){
      if(this.live(seq)){
        notifyError(e)
        if((e as {status?:number}).status===410)await this.load()
      }
    }finally{if(this.live(seq))this.setData({busy:false})}
  },
  async save(){
    if(!this.valid()||!this.data.editable||this.data.busy||this.data.mode!=='edit')return
    const f={...this.data.form}
    if(f.kind!=='字辈')f.start=f.branch=f.note=''
    if(f.kind!=='大事记')f.year=''
    const error=validateMemory(f)
    if(error)return notifyError(Error(error))
    const seq=this.seq
    this.setData({busy:true})
    try{
      this.retry ||= requestId()
      const entry=await memory<Entry>(this.family,'save',{target:this.ref,published:this.fromPublished,
        fields:f,requestId:this.retry})
      if(!this.live(seq))return
      this.guard(false)
      this.retry=''
      this.setData({mode:'read',form:emptyMemory('家训'),notice:'草稿已保存，可继续编辑或提交检查。'})
      this.display(entry)
    }catch(e){if(this.live(seq))notifyError(e)}
    finally{if(this.live(seq))this.setData({busy:false})}
  },
  async change(e:WechatMiniprogram.TouchEvent){
    const op=e.currentTarget.dataset.op
    const entry=this.data.entry
    if(!entry||!this.valid()||this.data.busy||this.data.mode!=='read'||!this.data.editable)return
    if(!['check','publish','withdraw'].includes(op)||(op!=='check'&&!this.data.owner))return
    const seq=this.seq
    this.setData({busy:true,notice:''})
    try{
      const title='《'+entry.title+'》'
      if(op==='publish' && !await ask('确认在本谱展示',title+'将向「'+this.data.name+'」成员展示。'+
        (entry.base?'确认后将替换原文。':'')+'请确认来源和展示授权。','确认展示'))return
      if(op==='withdraw' && !await ask('撤下这篇内容',title+'将从首页、搜索和阅读页移除。原文及未完成的修订分别保留为草稿。','确认撤下'))return
      if(!this.live(seq))return
      const result=await memory<Entry>(this.family,op,target(entry))
      if(!this.live(seq))return
      this.display(result)
      this.setData({notice:op==='withdraw'?'已撤下，重新展示前须再次检查。':op==='publish'?'本谱成员现在可以阅读。':''})
    }catch(err){
      if(!this.live(seq))return
      notifyError(err)
      if([409,410].includes((err as {status?:number}).status||0))await this.load()
    }finally{if(this.live(seq))this.setData({busy:false})}
  }
})
