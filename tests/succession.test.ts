import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createFamily } from '../miniprogram/core/domain'
import { accountId, current, openFamily, signIn, signOut } from '../miniprogram/core/session'

let config:any
Object.assign(globalThis,{Page:(p:unknown)=>{config=p}})
require('../miniprogram/pages/succession/index')
function page() {
  const p = {...config,data:{...config.data},setData(fields:object) {Object.assign(this.data,fields)}}
  p.onLoad()
  return p
}
const tap = (action:string,candidate?:string)=>({currentTarget:{dataset:{action,candidate}}})

async function setup(owner:boolean) {
  const family = {...createFamily('1','私有家谱'),memberVersion:1,role:owner?'owner':'member'}
  const state = {
    confirm:true, lost:false, confirmations:[] as string[], requests:[] as any[], launches:[] as string[],
    pending:owner ? null : {id:'51',from:'2',to:'1'} as {id:string;from:string;to:string}|null,
    family
  }
  Object.assign(globalThis,{wx:{
    getAccountInfoSync:()=>({miniProgram:{envVersion:'develop'}}),
    getDeviceInfo:()=>({platform:'devtools'}),
    login:(p:any)=>p.success({code:'fake'}),
    reLaunch:(p:any)=>state.launches.push(p.url),
    showToast:()=>{},
    showModal:(p:any)=>{state.confirmations.push(p.title);p.success({confirm:state.confirm})},
    request:(p:any)=>{
      const reply=(data:unknown)=>p.success({statusCode:200,data})
      if (p.url.endsWith('/auth/wechat')) return reply({token:'x'.repeat(43),accountId:'1',expiresAt:'2099-01-01T00:00:00Z'})
      if (p.url.endsWith('/auth/logout')) return reply({})
      if (p.url.endsWith('/families/1')) return reply({...family})
      if (p.url.endsWith('/families/2')) return reply({...family,id:'2',name:'另一家谱'})
      assert.ok(p.url.endsWith('/families/1/succession'))
      if (p.method==='GET') return reply({name:family.name,role:family.role,version:family.version,
        pending:state.pending,candidates:[{accountId:'2',role:'editor'}]})
      state.requests.push(p.data)
      if (state.lost) return p.fail({errMsg:'lost response'})
      family.version++
      state.pending = p.data.action==='offer' ? {id:'52',from:'1',to:'2'} : null
      if (p.data.action==='accept') family.role='owner'
      return reply({status:p.data.action})
    }
  }})
  await signIn()
  await openFamily(family.id)
  const screen = page()
  await screen.onShow()
  return {state,screen}
}

test('仅提名当前家谱成员，防连点，交接可撤回，解散需要完整谱名和再次确认',async t=>{
  const {state,screen} = await setup(true)
  t.after(signOut)
  await screen.act(tap('offer','7'))
  await screen.act(tap('leave'))
  assert.equal(state.requests.length,0)
  await Promise.all([screen.act(tap('offer','2')),screen.act(tap('offer','2'))])
  assert.deepEqual(state.requests,[{action:'offer',version:1,accountId:'2'}])
  await screen.act(tap('withdraw'))
  assert.deepEqual(state.requests.at(-1),{action:'withdraw',version:2,transferId:'52'})
  screen.toggleForm()
  screen.input({detail:{value:'私有'}})
  await screen.act(tap('dissolve'))
  assert.equal(state.confirmations.length,2)
  screen.input({detail:{value:'私有家谱'}})
  state.confirm=false
  await screen.act(tap('dissolve'))
  assert.equal(state.requests.length,2)
  state.confirm=true
  await screen.act(tap('dissolve'))
  assert.deepEqual(state.requests.at(-1),{action:'dissolve',version:3,name:'私有家谱',confirmed:true})
  assert.equal(current(),null)
  assert.equal(accountId(),'1')
  assert.equal(state.launches.at(-1),'/pages/start/index')
})

test('继任者确认后刷新管理员身份，切谱后旧页面无法操作',async t=>{
  const {state,screen} = await setup(false)
  t.after(signOut)
  await screen.act(tap('withdraw'))
  assert.equal(state.requests.length,0)
  await screen.act(tap('accept'))
  assert.deepEqual(state.requests[0],{action:'accept',version:1,transferId:'51'})
  assert.equal(current()?.role,'owner')
  assert.equal(state.launches.at(-1),'/pages/home/index')
  await openFamily('2')
  await screen.act(tap('leave'))
  assert.equal(state.requests.length,1)
  assert.equal(current()?.id,'2')
})

test('婉拒保留当前身份，确认退出后清空谱面但保留会话',async t=>{
  const {state,screen} = await setup(false)
  t.after(signOut)
  await screen.act(tap('decline'))
  assert.equal(current()?.role,'member')
  await screen.act(tap('leave'))
  assert.deepEqual(state.requests,[{action:'decline',version:1,transferId:'51'},{action:'leave',version:2}])
  assert.equal(current(),null)
  assert.equal(accountId(),'1')
})

test('退出请求丢失回复，立即关闭旧谱，保留会话后重新读取列表',async t=>{
  const {state,screen} = await setup(false)
  t.after(signOut)
  state.lost=true
  await screen.act(tap('leave'))
  assert.equal(current(),null)
  assert.equal(accountId(),'1')
  assert.equal(state.launches.at(-1),'/pages/start/index')
})
