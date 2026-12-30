import {current,accountId,refreshFamily,requestId,privacyReceipts,themeOf} from '../../core/session'
import {guestPrivacy} from '../../core/remote'
import {paintBars} from '../../core/palette'
import {privacyError,privacyKinds} from '../../core/privacy-form'
import {Case,Kind,List,Receipt,states,choices,describe,post,confirmAction,checkFamily,warning} from '../../core/privacy'

const kinds=Object.keys(privacyKinds) as Kind[]
const empty={rows:[] as (Receipt & Partial<Case> & {label:string;date:string})[],people:[] as ReturnType<typeof choices>,
  guestResult:'',note:'',code:'',no:0,person:'',owner:false,more:false,offset:0,message:'',busy:false}
Page({
  data:{...empty,theme:'paper',guest:false,mine:false,kind:'hide' as Kind,kinds,privacyKinds,states},
  family:'',account:'',ticket:0,retry:null as {key:string;id:string}|null,
  onLoad(options){
    this.family=current()?.id||''
    this.account=accountId()
    this.setData({guest:options.guest==='1',mine:options.guest!=='1'&&options.mine==='1'})
  },
  onShow(){return this.refresh()},
  onHide(){++this.ticket;this.retry=null;this.setData(empty)},
  onUnload(){++this.ticket},
  async refresh(offset=0){
    if(this.data.guest)return
    const ticket=++this.ticket
    this.setData({busy:true,rows:[],message:'',more:false})
    try{
      if(this.data.mine){
        const rows=await privacyReceipts<Receipt[]>()
        if(ticket===this.ticket && accountId()===this.account)this.setData({rows:rows.map(r=>({...r,date:r.updatedAt.slice(0,10),label:''}))})
        return
      }
      checkFamily(this.family,this.account)
      const f=await refreshFamily(this.family)
      if(ticket!==this.ticket)return
      checkFamily(this.family,this.account)
      const {items,more}=await post<List>(f.id,'list',{inbox:false,offset})
      if(ticket!==this.ticket)return
      const theme=themeOf(f)
      paintBars(theme)
      this.setData({theme,owner:f.role==='owner',people:choices(f),more,offset,
        rows:items.map(r=>({...r,date:r.updatedAt.slice(0,10),label:describe(f,r.no)}))})
    }catch(e){if(ticket===this.ticket)this.setData({...empty,message:warning(e)})}
    finally{if(ticket===this.ticket)this.setData({busy:false})}
  },
  turn(e:WechatMiniprogram.TouchEvent){
    if(!this.data.busy)return this.refresh(Math.max(0,this.data.offset+Number(e.currentTarget.dataset.delta)))
  },
  select(e:WechatMiniprogram.PickerChange){
    const p=this.data.people[Number(e.detail.value)]
    if(p)this.setData({no:p.no,person:p.label,message:''})
  },
  choose(e:WechatMiniprogram.TouchEvent){this.setData({kind:e.currentTarget.dataset.kind,message:''})},
  text(e:WechatMiniprogram.Input){this.setData({note:e.detail.value})},
  enter(e:WechatMiniprogram.Input){this.setData({code:e.detail.value.trim(),message:'',guestResult:''})},
  review(){if(this.data.owner&&!this.data.busy)wx.navigateTo({url:'/pages/privacy-review/index'})},
  lookup(){return this.send(true)},
  submit(){return this.send(false)},
  async send(lookup:boolean){
    if(this.data.busy||this.data.mine)return
    const {guest,kind,no,code,note,person}=this.data
    const ticket=this.ticket
    const problem=guest?!/^[\w-]{32}$/.test(code)&&'请填写完整的亲属专用码':!no&&'请先选择人物'
    if(problem||(!lookup&&privacyError(note)))return this.setData({message:problem||privacyError(note)})
    this.setData({busy:true,message:'',guestResult:''})
    try{
      if(!lookup && !await confirmAction(privacyKinds[kind],(guest?'提交到专用码对应的家谱':person)+'。请确认你是本人或获授权代理人，管理员将另行核实。','提交申请'))return
      if(ticket!==this.ticket)return
      const key=JSON.stringify([this.family,this.account,kind,no,code,note])
      if(this.retry?.key!==key)this.retry={key,id:requestId()}
      const body={kind,note,requestId:this.retry.id}
      if(guest){
        const r=await guestPrivacy<Pick<Receipt,'id'|'status'>>(lookup?{code}:{code,...body})
        if(ticket!==this.ticket)return
        this.retry=null
        this.setData({guestResult:'申请 '+r.id+' · '+states[r.status],note:''})
      }else{
        checkFamily(this.family,this.account)
        await post(this.family,'submit',{...body,no})
        if(ticket!==this.ticket)return
        this.retry=null
        this.setData({note:'',no:0,person:''})
        wx.showToast({title:'已提交申请',icon:'success'})
        await this.refresh()
      }
    }catch(e){if(ticket===this.ticket)this.setData({message:warning(e)})}
    finally{if(ticket===this.ticket)this.setData({busy:false})}
  },
  async cancel(e:WechatMiniprogram.TouchEvent){
    const row=this.data.rows.find(r=>r.id===e.currentTarget.dataset.id)
    if(!row||this.data.busy||this.data.mine)return
    const ticket=this.ticket
    this.setData({busy:true})
    try{
      if(!await confirmAction('撤回申请',row.label+' · '+privacyKinds[row.kind],'撤回')||ticket!==this.ticket)return
      checkFamily(this.family,this.account)
      await post(this.family,'decide',{id:row.id,version:row.version,action:'cancel'})
      if(ticket===this.ticket)await this.refresh()
    }catch(e){if(ticket===this.ticket)this.setData({message:warning(e)})}
    finally{if(ticket===this.ticket)this.setData({busy:false})}
  }
})
