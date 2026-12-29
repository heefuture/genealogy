import test from 'node:test'
import assert from 'node:assert/strict'
import { createProbe, validEnv } from '../miniprogram/core/cloud'
const { createHandler } = require('../cloudfunctions/genealogy/handler')
const request = {version:1,action:'health'}
const ok = {version:1,ok:true,data:{service:'genealogy',status:'ready'}}

function simulator(call: (params: any) => Promise<unknown>, version='develop', platform='devtools') {
  const inits:unknown[] = []
  const storage = new Map<string,string>()
  Object.assign(globalThis,{wx:{
    getAccountInfoSync:()=>({miniProgram:{envVersion:version}}),
    getDeviceInfo:()=>({platform}),
    getStorageSync:(k:string)=>storage.get(k),
    setStorageSync:(k:string,v:string)=>storage.set(k,v),
    cloud:{init:(params:unknown)=>inits.push(params),callFunction:call}
  }})
  return { inits,storage }
}

test('注册了独立的云函数目录和开发者工具检查页，SDK 固定版本',()=>{
  const project = require('../project.config.json')
  const app = require('../miniprogram/app.json')
  assert.equal(project.cloudfunctionRoot,'cloudfunctions/')
  assert.equal(project.appid,'touristappid')
  assert.ok(project.condition.miniprogram.list.some((c:any)=>c.pathName==='pages/cloud/index'))
  assert.equal(app.pages[0],'pages/start/index')
  assert.ok(app.pages.includes('pages/cloud/index'))
  const sdk = require('../cloudfunctions/genealogy/package.json').dependencies['wx-server-sdk']
  assert.match(sdk,/^\d+\.\d+\.\d+$/)
  assert.equal(require('../cloudfunctions/genealogy/package-lock.json').packages['node_modules/wx-server-sdk'].version,sdk)
  assert.deepEqual(require('../cloudfunctions/genealogy/config.json').permissions.openapi,[])
})

test('未开放客户端集合权限，成员、人物、关系和幂等索引有隔离范围',()=>{
  assert.deepEqual(require('../cloud/collection.rules.json'),{read:false,write:false})
  const {collections} = require('../cloud/database.json')
  const names = collections.map((c:any)=>c.name)
  assert.deepEqual(names,['users','families','family_members','persons','relations','operation_logs','request_records'])
  const table = (name:string)=>collections.find((c:any)=>c.name===name)
  assert.deepEqual(table('family_members').unique,[['familyId','accountId']])
  assert.deepEqual(table('request_records').unique,[['accountId','action','scope','requestId']])
  assert.deepEqual(table('relations').unique,[['familyId','kind','fromId','toId']])
  assert.deepEqual(table('persons').unique,[['familyId','number']])
})

test('只接受 health，每次从平台取身份，拒绝伪造身份且不回显任何标识',async()=>{
  let identity: any = { APPID:'app-private',OPENID:'opaque-id' }
  let calls = 0
  const api = createHandler(()=>{calls++;return identity})
  for (const event of [null,{}, { ...request,action:'write' },{ ...request,version:2 }]){
    assert.equal((await api(event)).code,'UNSUPPORTED_REQUEST')
  }
  assert.equal(calls,0)
  assert.deepEqual(await api(request),ok)
  identity = {}
  assert.deepEqual(await api({...request,role:'owner',APPID:'fake',userInfo:{openId:'fake'},OPENID:'fake'}),
    {ok:false,version:1,code:'MISSING_WX_CONTEXT'})
  assert.equal(calls,2)
  const broken = createHandler(()=>{throw Error('sensitive')})
  assert.deepEqual(await broken(request),{ok:false,version:1,code:'CONTEXT_ERROR'})
})

test('默认不初始化，不在真机或发布版发请求，不把网址或 AppID 当成环境 ID',async()=>{
  for(const env of ['','a b','https://example','wx1234567890abcdef','../dir'])assert.equal(validEnv(env),false)
  for(const [version,platform] of [['trial','devtools'],['release','devtools'],['develop','ios']]){
    const {inits}=simulator(async()=>{throw Error()},version,platform)
    assert.equal(await createProbe()('test-env-1'),'unsupported')
    assert.equal(inits.length,0)
  }
  const {inits}=simulator(async()=>{throw Error()})
  assert.equal(await createProbe()(''),'invalid')
  assert.deepEqual(inits,[])
})

test('模拟微信调用端到端连接，重试固定目标环境，绝不携带本机家谱',async()=>{
  const calls:any[]=[]
  const api=createHandler(()=>({APPID:'demo',OPENID:'demo'}))
  const {inits,storage}=simulator(async p=>{calls.push(p);return {result:await api(p.data)}})
  storage.set('yunpu:local:v1','do not transmit')
  const probe=createProbe()
  for (const env of ['dev-one','dev-two']) {
    assert.equal(await probe(env),'ready')
    assert.deepEqual(calls.at(-1),{name:'genealogy',config:{env},data:request})
  }
  assert.deepEqual(inits,[{env:'dev-one',traceUser:false}])
  assert.equal(storage.size,1)
})

test('网络错误、超时、无身份、返回结构不兼容不会误报连通，失败可重试',async()=>{
  const check=createProbe(20)
  simulator(async()=>{throw Error('secret')})
  assert.equal(await check('dev-one'),'unreachable')
  simulator(async()=>new Promise(()=>{}))
  assert.equal(await check('dev-one'),'timeout')
  simulator(async()=>({result:{ok:false,version:1,code:'MISSING_WX_CONTEXT'}}))
  assert.equal(await check('dev-one'),'context')
  for(const result of [undefined, 'bad', {...ok,version:2}, {...ok,data:{service:'other',status:'ready'}}]){
    simulator(async()=>({result}))
    assert.equal(await check('dev-one'),'protocol')
  }
  simulator(async()=>({result:ok}))
  assert.equal(await check('dev-one'),'ready')
})

test('连接页只在明确操作后调用一次，切走后不会写回过期结果',async()=>{
  let count=0, complete!:(value:unknown)=>void
  const {storage}=simulator(()=>{count++;return new Promise(resolve=>{complete=resolve})})
  let page:any
  Object.assign(globalThis,{Page:(p:any)=>{page=p;p.setData=(v:object)=>Object.assign(p.data,v)}})
  require('../miniprogram/pages/cloud/index')
  page.onLoad()
  assert.equal(count,0)
  page.input({detail:{value:' dev-one '}})
  const first=page.check()
  await page.check()
  assert.equal(count,1)
  complete({result:ok})
  await first
  assert.equal(page.data.status,'ready')
  assert.equal(storage.get('yunpu:dev:cloud-env'),'dev-one')
  page.input({detail:{value:'dev-two'}})
  const second=page.check()
  page.onUnload()
  complete({result:ok})
  await second
  assert.equal(storage.get('yunpu:dev:cloud-env'),'dev-one')
})
