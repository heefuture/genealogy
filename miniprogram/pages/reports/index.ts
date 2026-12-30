import {accountId,current,familyRequest,refreshFamily,requestId,themeOf} from '../../core/session'
import {confirmAction,checkFamily,warning} from '../../core/privacy'
import {paintBars} from '../../core/palette'
import {personNo} from '../../core/model'

type Subject='family'|'person'|'photo'
type Target={subject:Subject;no?:number;photo?:string}
type Row=Target & {id:string;category:string;result:string|null;changed:boolean;available:boolean;createdAt:string}
type Response={version:number;items:Row[];more:boolean}
function label(t:Target){
  return t.subject==='family'?'家谱名称':personNo(t.no!-1)+(t.subject==='photo'?' · 个人照片':' · 人物资料')
}
const empty={rows:[] as (Row & {label:string;date:string})[],busy:false,message:'',target:'',familyName:'',
  offset:0,more:false,owner:false,version:0}
Page({
  data:{...empty,theme:'paper',inbox:false,category:'',categories:['涉及隐私','内容不当','资料有误','未经授权']},
  ticket:0,family:'',account:'',draft:null as Target|null,token:'',original:0,
  onLoad(options){
    this.family=current()?.id||''
    this.account=accountId()
    this.original=current()?.version||0
    if(options.family!==this.family)return
    const no=Number(options.no)
    if(!Number.isSafeInteger(no)||no<=0)return
    if(options.subject==='person')this.draft={subject:'person',no}
    if(options.subject==='photo'&&options.photo&&/^[1-9]\d*$/.test(options.photo))
      this.draft={subject:'photo',no,photo:options.photo}
  },
  onShow(){return this.load(this.data.inbox)},
  onHide(){++this.ticket;this.setData(empty)},
  onUnload(){++this.ticket},
  async load(inbox=false,offset=0){
    const t=++this.ticket
    this.setData({...empty,busy:true,inbox})
    try{
      checkFamily(this.family,this.account)
      const f=await refreshFamily(this.family)
      if(t!==this.ticket)return
      checkFamily(this.family,this.account,inbox)
      const result=await familyRequest<Response>(this.family,'/reports/list',{inbox,offset})
      if(t!==this.ticket)return
      if(result.version!==f.version)throw Error('家谱已更新，请刷新核对')
      const theme=themeOf(f)
      paintBars(theme)
      let message=''
      if(this.draft&&this.original!==f.version){
        this.draft=null
        message='家谱有变化，请重新打开原内容进行举报。'
      }
      this.setData({familyName:f.name,theme,version:f.version,owner:f.role==='owner',more:result.more,offset,
        target:this.draft?label(this.draft):'',message,
        rows:result.items.map(row=>({...row,label:label(row),date:row.createdAt.slice(0,10)}))})
    }catch(error){if(t===this.ticket)this.setData({message:warning(error)})}
    finally{if(t===this.ticket)this.setData({busy:false})}
  },
  familyReport(){
    this.draft={subject:'family'}
    this.original=this.data.version
    this.token=''
    this.setData({target:'家谱名称',category:'',message:''})
  },
  select(e:WechatMiniprogram.TouchEvent){
    this.token=''
    this.setData({category:e.currentTarget.dataset.value})
  },
  browse(e:WechatMiniprogram.TouchEvent){
    if(this.data.busy)return
    const {tab,delta}=e.currentTarget.dataset
    if(tab){
      this.draft=null
      this.setData({category:''})
      return this.load(tab==='admin')
    }
    return this.load(this.data.inbox,Math.max(0,this.data.offset+Number(delta||0)))
  },
  async submit(){
    const {busy,category,version}=this.data
    if(!this.draft||busy||!category)return
    const t=this.ticket
    const target=this.draft
    this.setData({busy:true,message:''})
    try{
      if(!await confirmAction('确认举报',label(target)+' · '+category+'。管理员会核对本谱内容。','提交')||t!==this.ticket)return
      checkFamily(this.family,this.account)
      if(!this.token)this.token=requestId()
      await familyRequest(this.family,'/reports',{...target,category,version,requestId:this.token})
      if(t!==this.ticket)return
      this.draft=null
      this.setData({category:''})
      wx.showToast({title:'已提交举报',icon:'success'})
      await this.load()
    }catch(error){if(t===this.ticket)this.setData({message:warning(error)})}
    finally{if(t===this.ticket)this.setData({busy:false})}
  },
  view(e:WechatMiniprogram.TouchEvent){
    const row=this.data.rows.find(x=>x.id===e.currentTarget.dataset.id)
    if(!row?.available||this.data.busy||!this.data.inbox||current()?.id!==this.family)return
    if(row.subject==='family'){wx.switchTab({url:'/pages/me/index'});return}
    const person=row.no!-1
    wx.navigateTo({url:row.photo?'/pages/photos/index?id='+person+'&familyId='+this.family+'&photo='+row.photo:
      '/pages/person/index?id='+person})
  },
  async resolve(e:WechatMiniprogram.TouchEvent){
    const {id,result}=e.currentTarget.dataset
    const {busy,inbox,version,rows}=this.data
    const row=rows.find(x=>x.id===id)
    if(!inbox||busy||!row||row.result)return
    const t=this.ticket
    this.setData({busy:true,message:''})
    try{
      if(!await confirmAction('确认复核结果',row.label+' · '+result+'。请确认已核对实际内容，回执不会修改资料。')||t!==this.ticket)return
      checkFamily(this.family,this.account,true)
      await familyRequest(this.family,'/reports/resolve',{id,result,version,confirmed:true})
      if(t===this.ticket)await this.load(true)
    }catch(error){if(t===this.ticket)this.setData({message:warning(error)})}
    finally{if(t===this.ticket)this.setData({busy:false})}
  }
})
