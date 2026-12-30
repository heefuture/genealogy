import {current,accountId,refreshFamily,themeOf,leaveFamily} from '../../core/session'
import {paintBars} from '../../core/palette'
import {privacyError,privacyKinds} from '../../core/privacy-form'
import {Case,List,Preview,states,choices,describe,post,confirmAction,checkFamily,warning} from '../../core/privacy'

type Item=Case & {label:string;date:string}
const reset={plan:null as Preview|null,result:'',typed:'',method:'',message:''}
const empty={...reset,rows:[] as Item[],selected:null as Item|null,offset:0,more:false,busy:false,
  people:[] as ReturnType<typeof choices>,code:'',no:0,label:'',issuing:false}
const prompts:Record<string,string>={
  verify:'我已通过所选方式独立核实本人或代理权限，并核对了谱号。',
  reject:'申请人将收到未通过的回执。请勿在说明中填写他人隐私。',
  complete:'我已实际复核申诉，完成必要更正，并核对处理说明。',
  finish:'我已核查间接提及、缓存、备份副本和恢复流程，确认所有清理项均已处理。'
}
Page({
  data:{...empty,theme:'paper',privacyKinds,states,methods:['本人当面核实','已知渠道回访','授权代理核实']},
  ticket:0,family:'',account:'',
  onLoad(){this.family=current()?.id||'';this.account=accountId()},
  home(){wx.switchTab({url:'/pages/home/index'})},
  onShow(){return this.load()},
  onHide(){++this.ticket;this.setData(empty)},
  onUnload(){++this.ticket},
  async load(offset=0){
    const ticket=++this.ticket
    this.setData({...empty,busy:true})
    try{
      checkFamily(this.family,this.account,true)
      const f=await refreshFamily(this.family)
      if(ticket!==this.ticket)return
      checkFamily(this.family,this.account,true)
      const {items,more}=await post<List>(this.family,'list',{inbox:true,offset})
      if(ticket!==this.ticket)return
      const theme=themeOf(f)
      paintBars(theme)
      this.setData({theme,people:choices(f),offset,more,
        rows:items.map(r=>({...r,label:describe(f,r.no),date:r.updatedAt.slice(0,10)}))})
    }catch(e){if(ticket===this.ticket)this.setData({message:warning(e)})}
    finally{if(ticket===this.ticket)this.setData({busy:false})}
  },
  turn(e:WechatMiniprogram.TouchEvent){
    if(!this.data.busy)return this.load(Math.max(0,this.data.offset+Number(e.currentTarget.dataset.delta)))
  },
  open(e:WechatMiniprogram.TouchEvent){
    if(this.data.busy)return
    const {id,issue}=e.currentTarget.dataset
    this.setData({...reset,selected:this.data.rows.find(x=>x.id===id)||null,issuing:!!issue,code:'',no:0,label:''})
    wx.pageScrollTo?.({scrollTop:0,duration:0})
  },
  pick(e:WechatMiniprogram.PickerChange){
    const person=this.data.people[Number(e.detail.value)]
    if(person)this.setData({...person,code:'',message:''})
  },
  copy(){
    if(this.data.code&&!this.data.busy)wx.setClipboardData({data:this.data.code})
  },
  async issue(e:WechatMiniprogram.TouchEvent){
    if(this.data.busy||!this.data.no)return
    const {no,label}=this.data,revoke=!!e.currentTarget.dataset.revoke,ticket=this.ticket
    this.setData({busy:true,message:''})
    try{
      if(!await confirmAction(revoke?'撤销未用码':'生成亲属专用码',label+'。该人物之前未使用的专用码将失效。'))return
      if(ticket!==this.ticket)return
      checkFamily(this.family,this.account,true)
      const r=await post<{code?:string}>(this.family,'code',{no,revoke})
      if(ticket===this.ticket)this.setData({code:r.code||'',message:revoke?'已撤销未用码':''})
    }catch(e){if(ticket===this.ticket)this.setData({code:'',message:warning(e)})}
    finally{if(ticket===this.ticket)this.setData({busy:false})}
  },
  method(e:WechatMiniprogram.PickerChange){this.setData({method:this.data.methods[Number(e.detail.value)]})},
  result(e:WechatMiniprogram.Input){this.setData({result:e.detail.value})},
  typed(e:WechatMiniprogram.Input){this.setData({typed:e.detail.value})},
  async act(e:WechatMiniprogram.TouchEvent){
    const {selected:r,plan,typed,result,method,busy}=this.data
    if(!r||busy)return
    const action=e.currentTarget.dataset.action as string,ticket=this.ticket
    const needsResult=action==='complete'||action==='reject'
    if(needsResult&&privacyError(result))return this.setData({message:privacyError(result)})
    if(action==='verify'&&!method)return this.setData({message:'请选择实际核实方式'})
    if((action==='apply'||action==='finish')&&(!/^\d+$/.test(typed)||Number(typed)!==r.no))
      return this.setData({message:'请重新输入对应的谱号数字'})
    this.setData({busy:true,message:''})
    try{
      const payload={id:r.id,version:r.version,action}
      if(action==='preview'){
        checkFamily(this.family,this.account,true)
        const impact=await post<Preview>(this.family,'decide',payload)
        if(ticket===this.ticket)this.setData({plan:impact,typed:''})
        return
      }
      if(action==='apply'&&!plan)return
      const apply=action==='apply',erase=r.kind==='delete'
      const text=apply?'已核对关联篇目与同名情况。'+(erase?'删除资料、照片和关系后无法恢复。':'隐藏资料和照片，保留匿名关系。'):prompts[action]
      if(!text||!await confirmAction(r.label,text,apply?(erase?'确认删除':'确认隐藏'):'确认'))return
      if(ticket!==this.ticket)return
      checkFamily(this.family,this.account,true)
      await post(this.family,'decide',{...payload,no:r.no,confirmed:true,...(needsResult?{result}:{}),
        ...(action==='verify'?{method}:{}),...(apply?{stamp:plan!.stamp}:{})})
      if(ticket!==this.ticket)return
      if(apply){
        // Drop cached pages, including the previous graph and article details.
        try{await refreshFamily(this.family)}
        catch{if(ticket===this.ticket)leaveFamily(this.family);return}
        if(ticket===this.ticket)wx.reLaunch({url:'/pages/privacy-review/index'})
        return
      }
      await this.load()
    }catch(e){if(ticket===this.ticket)this.setData({plan:null,message:warning(e)})}
    finally{if(ticket===this.ticket)this.setData({busy:false})}
  }
})
