import test from 'node:test'
import assert from 'node:assert/strict'
import { parseOrigin, probeServer, localOrigin } from '../miniprogram/core/server-check'

const ready = {statusCode:200, data:{service:'genealogy', version:1, status:'ready'}}
const waiting = {statusCode:503, data:{...ready.data,status:'not_ready'}}
type Request = {
  url:string
  success:(result:unknown)=>void
  fail:(err:{errMsg:string})=>void
  complete:()=>void
}
function simulator(request:(p:Request)=>unknown, envVersion='develop', platform='devtools') {
  const storage = new Map<string,string>()
  Object.assign(globalThis,{wx:{
    getAccountInfoSync:()=>({miniProgram:{envVersion}}),
    getDeviceInfo:()=>({platform}),
    getStorageSync:(k:string)=>storage.get(k),
    setStorageSync:(k:string,v:string)=>storage.set(k,v),
    getLocalIPAddress:({success}:any)=>success({localip:'192.168.1.22', netmask:'255.255.255.0'}),
    request
  }})
  return storage
}

test('开发者工具有独立后端编译入口，默认仍为欢迎页，不关闭全局域名校验',()=>{
  const project = require('../project.config.json')
  const app = require('../miniprogram/app.json')
  assert.equal(project.cloudfunctionRoot,undefined)
  assert.equal(project.appid,'touristappid')
  assert.notEqual(project.setting.urlCheck,false)
  assert.ok(project.condition.miniprogram.list.some((c:any)=>c.pathName==='pages/server-check/index'))
  assert.equal(app.pages[0],'pages/start/index')
  assert.ok(app.pages.includes('pages/server-check/index'))
})

test('仅接受完整 IPv4 或 HTTPS 域名，禁止账号密码、查询参数和额外路径',()=>{
  const cases=['', 'localhost', '127.0.0.1:3000', 'http://127.1', 'http://0.0.0.0', 'http://169.254.169.254',
    'https://192.168.0.256', 'http://01.2.3.4', 'https://1.2.3.4:0','https://1.2.3.4:65536',
    'https://1.2.3.4:01','https://api.test/path','https://api.test?a=b','https://api.test#token',
    'https://user:password@api.test','http://api.test','https://a..test','https://-a.test','file:///a']
  for (const value of cases) assert.equal(parseOrigin(value),null,value)
  for (const value of [localOrigin,'http://192.168.1.1:3000','https://example.org','https://api.example.org:65535'])
    assert.equal(parseOrigin('  '+value+'/  ')?.origin,value)
})

test('体验版和正式版不连网，真机开发版 IP 限同网段非本机地址',async()=>{
  let calls=0
  function request(p:Request){calls++;p.success(ready)}
  for(const version of ['trial','release']) {
    simulator(request,version)
    assert.equal(await probeServer(localOrigin),'unsupported')
  }
  simulator(request,'develop','ios')
  for(const host of [localOrigin, 'http://192.168.1.22', 'http://192.168.2.8', 'http://203.0.113.7']) {
    assert.equal(await probeServer(host),'lan')
  }
  assert.equal(await probeServer('http://bad'),'invalid')
  assert.equal(calls,0)
  assert.equal(await probeServer('http://192.168.1.8:3000'),'ready')
  assert.equal(await probeServer('https://example.org'),'ready')
  assert.equal(calls,2)
})

test('只发送只读检查请求，不附带家谱数据、令牌或登录信息',async()=>{
  let options:unknown
  const storage=simulator(p=>{options=p;p.success(ready);p.complete()})
  storage.set('yunpu:local:v1','private')
  assert.equal(await probeServer(localOrigin),'ready')
  assert.deepEqual(JSON.parse(JSON.stringify(options)),{
    url:'http://127.0.0.1:3000/health/ready',method:'GET',dataType:'json',
    redirect:'manual',enableCache:false,timeout:10000
  })
  assert.equal(storage.size,1)
})

test('严格区分就绪、数据库未就绪、网关重定向、服务标识或版本不匹配',async()=>{
  simulator(p=>p.success(waiting))
  assert.equal(await probeServer(localOrigin),'not_ready')
  for(const data of [null,'bad',waiting.data,{...ready.data,service:'other'},{...ready.data,version:2}]){
    simulator(p=>p.success({...ready,data}))
    assert.equal(await probeServer(localOrigin),'protocol')
  }
  for(const statusCode of [302,401,503]) {
    simulator(p=>p.success({...ready,statusCode}))
    assert.equal(await probeServer(localOrigin),'protocol')
  }
  simulator(p=>p.complete())
  assert.equal(await probeServer(localOrigin),'protocol')
})

test('网络错误和超时不展示原文，超时释放请求且允许重试',async()=>{
  simulator(()=>{throw Error('secret')})
  assert.equal(await probeServer(localOrigin),'unreachable')
  simulator(p=>p.fail({errMsg:'request:fail timeout'}))
  assert.equal(await probeServer(localOrigin),'timeout')
  let aborted=false
  simulator(()=>({abort(){aborted=true}}))
  assert.equal(await probeServer(localOrigin,20),'timeout')
  assert.ok(aborted)
  simulator(p=>p.success(ready))
  assert.equal(await probeServer(localOrigin),'ready')
})

test('检查页仅手动发起，防止连点，离开页面后不再保存结果',async()=>{
  const pending:Request[]=[]
  const storage=simulator(p=>pending.push(p))
  let page:any
  Object.assign(globalThis,{Page:(p:any)=>{page=p;p.setData=(v:object)=>Object.assign(p.data,v)}})
  require('../miniprogram/pages/server-check/index')
  page.onLoad()
  assert.equal(page.data.origin,localOrigin)
  assert.equal(pending.length,0)
  const first=page.check()
  await page.check()
  assert.equal(pending.length,1)
  pending[0].success(ready)
  await first
  assert.equal(page.data.status,'ready')
  assert.equal(storage.get('yunpu:dev:server-origin'),localOrigin)
  page.input({detail:{value:'https://api.test'}})
  const second=page.check()
  page.onUnload()
  pending[1].success(ready)
  await second
  assert.equal(storage.get('yunpu:dev:server-origin'),localOrigin)
})
