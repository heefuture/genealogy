import { current, accountId, familyRequest, refreshFamily, notifyError, themeOf, requestId } from '../../core/session'
import { Family, matchesPerson } from '../../core/model'
import { paintBars } from '../../core/palette'
import { pageSize } from '../../core/home'
import { availableFields, fields, sexes, displayName, entries, sameName, Field, Entry, Suggestion } from '../../core/proposals'
import { parseId, personRow, related, relativeRows, titles, ask } from '../person/helpers'

function relations(f:Family,id:number) {
  return relativeRows(f,id).filter(r=>!f.people[r.id].hidden).map(r=>({...r,option:titles[r.kind]+' · '+displayName(f,r.id)}))
}

Page({
  data:{
    theme:'paper', familyId:'', account:'', familyName:'', version:-1, person:-1, form:false,
    busy:false, loading:false, problem:'', notice:'', dirty:false, retry:false,
    items:[] as Entry[], total:0, fieldIndex:0,
    target:null as ReturnType<typeof personRow>|null, kind:'profile',
    keys:[] as Field[], labels:[] as string[], field:'name' as Field, inputLimit:16,
    sexes, before:'', value:'', evidence:'', duplicates:[] as ReturnType<typeof sameName>,
    links:[] as ReturnType<typeof relations>, link:0, next:-1, nextLabel:'', search:'',
    candidates:[] as ReturnType<typeof personRow>[], remaining:0
  },
  ticket:0,
  all:[] as Entry[],
  submitted:{body:'',key:''},
  onLoad(options) {
    const form = options.id!==undefined
    this.setData({form,person:parseId(options.id),familyId:current()?.id||'',account:accountId()})
    wx.setNavigationBarTitle({title:form?'提交纠错建议':'我的建议'})
  },
  onUnload(){++this.ticket},
  check() {
    const f=current()
    if (f && this.data.account && accountId()===this.data.account && this.data.familyId===f.id &&
      (!this.data.form || !!f.people[this.data.person] && !f.people[this.data.person].hidden && !f.people[this.data.person].deleted)) return f
    this.all=[]
    this.setData({items:[],target:null,links:[],candidates:[],duplicates:[],value:'',evidence:'',before:'',
      loading:false,problem:'家谱或账号已变化，请重新打开。',retry:false})
    wx.disableAlertBeforeUnload?.({})
    return null
  },
  async onShow() {
    const f=this.check()
    if (!f || this.data.busy) return
    paintBars(themeOf(f))
    this.setData({theme:themeOf(f),familyName:f.name})
    if (this.data.form) {
      if (this.data.version!==f.version) this.prepare(f)
    } else await this.load()
  },
  async load() {
    const f=this.check()
    if (!f) return
    const ticket=++this.ticket
    this.setData({loading:true,problem:'',retry:true,items:[]})
    try {
      if (this.data.form) {
        const latest=await refreshFamily(f.id)
        if (ticket===this.ticket && this.check()) this.prepare(latest)
      } else {
        const list=await entries(f.id,false)
        if (ticket!==this.ticket || !this.check()) return
        this.all=list
        this.setData({total:list.length,items:list.slice(0,pageSize)})
      }
    } catch(e) {
      if (ticket===this.ticket && this.check()) this.setData({problem:e instanceof Error?e.message:'请重新读取'})
    } finally { if (ticket===this.ticket) this.setData({loading:false}) }
  },
  prepare(f:Family) {
    const {person,version,field,value,kind}=this.data
    const keys=availableFields(f,f.people[person])
    const links=relations(f,person)
    const preserve=version>=0 && keys.includes(field) && kind==='profile' && this.data.dirty
    this.setData({version:f.version,target:personRow(f,person),keys,labels:keys.map(k=>fields[k].label),links,
      link:0,kind:links.length ? kind : 'profile',notice:version<0?'':'本谱已更新，请重新核对当前记录后再提交。'})
    this.useField(preserve ? field : keys[0])
    if (preserve) this.setValue(value)
    this.resetChoice()
  },
  edit() {
    if (!this.data.dirty) {
      wx.enableAlertBeforeUnload?.({message:'纠错建议尚未提交，确认离开吗？'})
      this.setData({dirty:true})
    }
  },
  chooseMode(e:WechatMiniprogram.TouchEvent) {
    const kind=e.currentTarget.dataset.kind
    if (this.data.busy || (kind==='relation' && !this.data.links.length)) return
    this.setData({kind})
    if (kind==='relation' && this.data.next===-1) this.search('',pageSize)
  },
  useField(field:Field) {
    const f=this.check()
    if (!field || !f || !this.data.keys.includes(field)) return
    const before=f.people[this.data.person][field]
    this.setData({field,fieldIndex:this.data.keys.indexOf(field),before,value:before,inputLimit:fields[field].max,duplicates:[]})
  },
  pickField(e:{detail:{value:string}}) {
    const field=this.data.keys[Number(e.detail.value)]
    if (!this.data.busy && field!==this.data.field) this.useField(field)
  },
  setValue(value:string) {
    const f=this.check()
    if (!f) return
    const {field,person,before}=this.data
    const duplicates=field==='name' && value.trim()!==before ? sameName(f,person,value.trim()) : []
    this.setData({value,duplicates})
  },
  input(e:WechatMiniprogram.Input) {
    if (this.data.busy) return
    this.edit()
    this.setValue(e.detail.value)
  },
  sex(e:WechatMiniprogram.TouchEvent) {
    if (!this.data.busy && this.data.field==='sex') {
      this.edit()
      this.setValue(e.currentTarget.dataset.sex)
    }
  },
  evidence(e:WechatMiniprogram.Input) {
    if (this.data.busy) return
    this.edit()
    this.setData({evidence:e.detail.value})
  },
  pickLink(e:{detail:{value:string}}) {
    if (this.data.busy || !this.data.links[Number(e.detail.value)]) return
    this.setData({link:Number(e.detail.value)})
    this.resetChoice()
  },
  resetChoice() {
    if (this.data.busy) return
    this.setData({next:-1,nextLabel:'',search:'',candidates:[],remaining:0})
    if (this.data.kind==='relation') this.search('',pageSize)
  },
  search(query:string,limit:number) {
    const f=this.check()
    const {person,links,link}=this.data
    if (!f || !links[link]) return
    const exclude=new Set([person,...related(f,person,links[link].kind)])
    const candidates:ReturnType<typeof personRow>[]=[]
    let count=0
    f.people.forEach((_p,i)=>{
      if (_p.hidden || exclude.has(i) || !matchesPerson(f,i,query)) return
      if (count++<limit) candidates.push(personRow(f,i))
    })
    this.setData({search:query,candidates,remaining:count-candidates.length})
  },
  filter(e:WechatMiniprogram.Input) {this.search(e.detail.value,pageSize)},
  more() {
    if (this.data.form) this.search(this.data.search,this.data.candidates.length+pageSize)
    else this.setData({items:this.all.slice(0,this.data.items.length+pageSize)})
  },
  replace(e:WechatMiniprogram.TouchEvent) {
    const f=this.check()
    const id=Number(e.currentTarget.dataset.id)
    if (!f || this.data.busy || !this.data.candidates.some(p=>p.id===id)) return
    this.edit()
    this.setData({next:id,nextLabel:displayName(f,id)})
  },
  remove() {
    if (this.data.busy) return
    this.edit()
    this.setData({next:-2,nextLabel:'只解除这条关系'})
  },
  async send() {
    const f=this.check()
    if (!f || this.data.busy || !this.data.form) return
    const {version,person,kind,links,link,next,field,before,duplicates}=this.data
    const evidence=this.data.evidence.trim(),value=this.data.value.trim()
    const fail=(message:string)=>notifyError(new Error(message))
    if (f.version!==version) return this.prepare(f)
    if (!evidence) return fail('请填写核对依据')
    if (kind==='profile') {
      if (before===value) return fail('请填写不同的建议值')
      if (field==='name' && !value) return fail('请填写姓名或称呼')
      if (field==='gen' && value && !/^[1-9]\d{0,2}$/.test(value)) return fail('世次请填 1 到 999')
      if ((field==='birth'||field==='death') && value && value!=='待考' && !/^约?[1-9]\d{0,3}$/.test(value))
        return fail('年份请填数字、约年或待考')
      if (field==='birth' && f.people[person].month && (!value||value==='待考')) return fail('已登记出生月，请核对出生年')
    } else if (!links[link] || next===-1) return fail('请选择替换人物或解除关系')
    const old=links[link]
    const body=kind==='profile' ? {kind,version,person,evidence,field,value,allowDuplicate:!!duplicates.length} :
      {kind,version,person,evidence,op:{from:person,kind:old.kind,old:old.id,next:next===-2?null:next}}
    const ticket=++this.ticket
    this.setData({busy:true})
    try {
      if (kind==='profile' && duplicates.length &&
        !await ask('确认保留同名家人','请核对谱号、支系与家长，确认是不同的人。','保留同名')) return
      if (ticket!==this.ticket || this.check()?.version!==version) return
      const key=JSON.stringify(body)
      if (this.submitted.body!==key) this.submitted={body:key,key:requestId()}
      await familyRequest<Suggestion>(f.id,'/suggestions',{...body,requestId:this.submitted.key})
      if (ticket!==this.ticket || !this.check()) return
      wx.disableAlertBeforeUnload?.({})
      wx.showToast({title:'已提交，等待核对',icon:'success'})
      wx.redirectTo({url:'/pages/suggestions/index'})
    } catch(e) {
      if (ticket!==this.ticket || !this.check()) return
      if ((e as {status?:number}).status===409) {
        this.setData({busy:false})
        await this.load()
      } else notifyError(e)
    } finally { if (ticket===this.ticket) this.setData({busy:false}) }
  },
  view(e:WechatMiniprogram.TouchEvent) {
    const row=this.data.items[Number(e.currentTarget.dataset.index)]
    if (row && this.check()?.people[row.person]) wx.navigateTo({url:'/pages/person/index?id='+row.person})
  },
  directory(){wx.switchTab({url:'/pages/directory/index'})}
})
