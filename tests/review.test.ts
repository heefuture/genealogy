import test from 'node:test'
import assert from 'node:assert/strict'
import { applyCommand, createFamily } from '../miniprogram/core/domain'
import { current, openFamily, signIn, signOut } from '../miniprogram/core/session'
import type { PersonInput, Role } from '../miniprogram/core/model'
import type { Suggestion } from '../miniprogram/core/proposals'

const tap=(dataset:object)=>({currentTarget:{dataset}})
const ok={detail:{value:['ok']}}
const accept=tap({decision:'accept'}),reject=tap({decision:'reject'})
const input:PersonInput = {name:'小林',alias:'',gen:'',branch:'',birth:'1987',month:null,death:'',
  source:'',bio:'',life:'在世',sex:'女',birthScope:'仅管理员和修谱人',adult:true}
let page:any
async function setup(role:Role='editor',own=false) {
  const family = applyCommand(applyCommand(createFamily('20','林家谱'),{type:'add',input}),
    {type:'add',input:{...input,name:'林晓'}})
  family.role=role
  family.memberVersion=1
  const suggestion:Suggestion={id:'5',person:0,authorId:own?'3':'7',status:'pending',kind:'profile',field:'name',
    before:'旧名',proposed:'林晓',current:'小林',evidence:'家人核实',version:family.version,baseVersion:1,stale:true,
    canAccept:true,duplicate:true,reason:'',reviewerId:null,receipt:null,createdAt:'2026-01-01',reviewedAt:null}
  const state={forms:[] as any[],notices:[] as string[],reads:0,conflict:false,lost:false}
  Object.assign(globalThis,{
    Page:(p:any)=>{page=p},
    wx:{
      getDeviceInfo:()=>({platform:'devtools'}),getAccountInfoSync:()=>({miniProgram:{envVersion:'develop'}}),
      login:(p:any)=>p.success({code:'mock'}),showModal:(p:any)=>p.success({confirm:true}),
      showToast:(p:any)=>state.notices.push(p.title),
      request:(p:any)=>{
        const answer=(data:unknown)=>p.success({statusCode:200,data:structuredClone(data)})
        if (p.url.endsWith('/auth/wechat')) return answer({accountId:'3',token:'a'.repeat(43),expiresAt:'2099-01-01'})
        if (p.url.endsWith('/auth/logout')) return answer({})
        if (p.url.endsWith('/families/20')) return answer(family)
        if (p.url.endsWith('/families/20/suggestions')) {state.reads++;return answer([suggestion])}
        assert.ok(p.url.endsWith('/families/20/suggestions/5/review'))
        state.forms.push(p.data)
        if (state.conflict) {
          suggestion.current='再次修改'
          suggestion.version=++family.version
          return p.success({statusCode:409,data:{code:'VERSION_CONFLICT'}})
        }
        if (state.lost) return p.fail({errMsg:'response lost'})
        suggestion.status=p.data.decision==='accept'?'accepted':'rejected'
        suggestion.reason=p.data.reason||''
        suggestion.reviewerId='3'
        suggestion.receipt='R001'
        if (suggestion.status==='accepted') {
          family.people[0].name=suggestion.proposed
          suggestion.version=++family.version
        }
        return answer(suggestion)
      }
    }
  })
  require('../miniprogram/pages/review/index')
  await signIn()
  await openFamily(family.id)
  const p={...page,data:structuredClone(page.data),setData(values:object){Object.assign(this.data,values)}}
  p.onLoad()
  await p.onShow()
  p.open(tap({index:0}))
  return {p,state}
}
test.afterEach(async()=>{await signOut()})

test('普通成员无法请求核对队列，修谱人不能处理本人提交的建议',async()=>{
  const member=await setup('member')
  assert.equal(member.state.reads,0)
  assert.equal(member.p.data.items.length,0)
  await signOut()
  const self=await setup('owner',true)
  assert.equal(self.p.data.chosen,'')
  await self.p.decide(accept)
  assert.equal(self.state.forms.length,0)
})

test('采纳前重新核对旧记录和同名人物，重复点击一次生效并更新当前家谱',async()=>{
  const {p,state}=await setup()
  assert.equal(p.data.duplicates[0].id,1)
  await p.decide(accept)
  p.recheck(ok)
  await p.decide(accept)
  assert.equal(state.forms.length,0)
  p.confirmName(ok)
  await Promise.all([p.decide(accept),p.decide(accept)])
  assert.equal(state.forms.length,1)
  assert.equal(state.forms[0].rechecked,true)
  assert.equal(state.forms[0].allowDuplicate,true)
  assert.equal(p.data.pending,0)
  assert.equal(current()?.people[0].name,'林晓')
  p.tab(tap({tab:'history'}))
  assert.equal(p.data.items[0].receipt,'R001')
})

test('驳回必须给出理由，网络重试沿用原编号，处理记录保留原因',async()=>{
  const {p,state}=await setup()
  p.reject()
  await p.decide(reject)
  assert.equal(state.forms.length,0)
  p.reason({detail:{value:'  请核实  '}})
  state.lost=true
  await p.decide(reject)
  state.lost=false
  await p.decide(reject)
  assert.deepEqual(state.forms[0],state.forms[1])
  assert.equal(state.forms[1].reason,'请核实')
  p.tab(tap({tab:'history'}))
  assert.equal(p.data.items[0].reason,'请核实')
  assert.equal(current()?.people[0].name,'小林')
})

test('审核期间发生冲突时清除旧确认，重新读取核对依据和家谱版本',async()=>{
  const {p,state}=await setup()
  p.recheck(ok)
  p.confirmName(ok)
  state.conflict=true
  await p.decide(accept)
  assert.equal(p.data.chosen,'')
  assert.equal(p.data.rechecked,false)
  assert.equal(p.data.keepName,false)
  assert.equal(p.data.items[0].current,'再次修改')
  assert.equal(p.data.items[0].version,current()?.version)
  assert.match(p.data.notice,/重新核对/)
})
