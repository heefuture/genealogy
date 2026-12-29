import test from 'node:test'
import assert from 'node:assert/strict'
import { createFamily } from '../miniprogram/core/domain'
import { businessOrigin, loginRepository } from '../miniprogram/core/remote'
import {
  accountId, apply, changeMember, current, isOnline, lastId, listFamilies, listMembers, newFamily,
  openExample, openFamily, resumeSession, signIn, signOut
} from '../miniprogram/core/session'

type Request = {
  url:string; method:string; data:any; header:Record<string,string>
  success:(r:{statusCode:number;data:unknown})=>void
  fail:(e:{errMsg:string})=>void
  redirect:string
}
const ready = (id:string) => ({...createFamily(id,'线上测试谱'),memberVersion:1})
const token = 't'.repeat(43)
const auth = {token,accountId:'7',expiresAt:'2099-01-01T00:00:00.000Z'}
const reply = (p:Request,data:unknown,statusCode=200) => p.success({statusCode,data})
const tick = () => new Promise(resolve=>setImmediate(resolve))
function mock() {
  const storage = new Map<string,string>([['yunpu:dev:server-origin','https://check.example.org']])
  const pages:any[] = []
  const requests:Request[] = []
  const launches:string[] = []
  const messages:string[] = []
  const state = {
    loginCount:0, platform:'devtools', channel:'develop', account:auth,
    handle:(p:Request)=>reply(p,ready('1')),
    storage, requests, launches, messages, pages
  }
  Object.assign(globalThis,{
    wx:{
      getAccountInfoSync:()=>({miniProgram:{envVersion:state.channel}}),
      getDeviceInfo:()=>({platform:state.platform}),
      getStorageSync:(k:string)=>storage.get(k),
      setStorageSync:(k:string,v:string)=>storage.set(k,v),
      login:(p:any)=>{ state.loginCount++;p.success({code:'temporary-code'}) },
      reLaunch:(p:any)=>launches.push(p.url),
      showModal:(p:any)=>p.success({confirm:true}),
      showToast:(p:any)=>messages.push(p.title),
      request:(p:Request)=>{
        requests.push(p)
        if (p.url.endsWith('/auth/wechat')) return reply(p,state.account)
        if (p.url.endsWith('/auth/logout')) return reply(p,undefined,204)
        state.handle(p)
      }
    },
    getCurrentPages:()=>pages,
    Page:(p:any)=>{p.setData=(v:object)=>Object.assign(p.data,v);pages.push(p)}
  })
  return state
}

test('微信登录使用固定业务地址，开发者工具之外不发送凭据，令牌仅进请求头',async()=>{
  const s=mock()
  for (const [platform,channel] of [['ios','develop'],['devtools','trial'],['devtools','release']]) {
    s.platform=platform
    s.channel=channel
    assert.equal(businessOrigin(),'')
    await assert.rejects(loginRepository(),/未配置/)
  }
  assert.equal(s.loginCount,0)
  assert.equal(s.requests.length,0)
  s.platform='devtools'
  s.channel='develop'
  const api=await loginRepository()
  s.handle=p=>reply(p,{accountId:'7',expiresAt:auth.expiresAt})
  await api.session()
  await api.logout()
  await assert.rejects(api.list(),/失效/)
  assert.equal(s.loginCount,1)
  assert.equal(s.storage.size,1)
  assert.deepEqual(s.requests.map(p=>[p.url,p.method,p.header.Authorization,p.redirect]),[
    ['http://127.0.0.1:3000/v1/auth/wechat','POST',undefined,'manual'],
    ['http://127.0.0.1:3000/v1/auth/session','GET','Bearer '+token,'manual'],
    ['http://127.0.0.1:3000/v1/auth/logout','POST','Bearer '+token,'manual']
  ])
  assert.deepEqual(s.requests[0].data,{code:'temporary-code'})
  assert.equal(JSON.stringify(api).includes(token),false)
})

test('练习和在线数据分离，错误响应、离线及退出均不写入本机谱', async()=>{
  const s=mock()
  const local=await newFamily('我的练习谱','local-test')
  const before=[...s.storage]
  await signIn()
  assert.equal(current(),null)
  assert.equal(lastId(),'')
  assert.equal(accountId(),'7')
  await assert.rejects(openExample(),/本机练习/)
  await newFamily('线上测试谱','retry-create')
  assert.deepEqual(s.requests.at(-1)?.data,{name:'线上测试谱',requestId:'retry-create'})
  s.handle=p=>reply(p,ready('9'))
  await assert.rejects(openFamily('2'),/响应异常/)
  s.handle=p=>p.fail({errMsg:'sensitive'})
  await assert.rejects(apply({type:'rename',name:'新名字'}),/连接失败/)
  const previous=s.requests.at(-1)?.data
  assert.equal(previous.memberVersion,1)
  assert.equal(current()?.name,'线上测试谱')
  s.handle=p=>reply(p,{...ready('1'),version:2,name:'新名字'})
  await apply({type:'rename',name:'新名字'})
  assert.deepEqual(s.requests.at(-1)?.data,previous)
  assert.equal(current()?.name,'新名字')
  await signOut()
  assert.deepEqual([...s.storage],before)
  assert.equal(lastId(),local.id)
  assert.equal((await openFamily(local.id)).name,'我的练习谱')
})

test('甲切乙再切甲时旧响应失效，旧账号迟到的 401 不清除新会话',async()=>{
  const s=mock()
  await signIn()
  const jobs:Request[]=[]
  s.handle=p=>{jobs.push(p)}
  const first=openFamily('1')
  const other=openFamily('2')
  const last=openFamily('1')
  reply(jobs[2],{...ready('1'),version:3})
  await last
  reply(jobs[0],ready('1'))
  await assert.rejects(first,/切换/)
  assert.equal(current()?.version,3)
  await signOut()
  s.account={...auth,accountId:'8',token:'x'.repeat(43)}
  await signIn()
  reply(jobs[1],{},401)
  await assert.rejects(other,/切换/)
  assert.equal(accountId(),'8')
  assert.equal(s.launches.length,0)
  await signOut()
})

test('权限撤回、编辑冲突和会话过期均清除在线快照，未主动退出时禁止回落到练习谱',async()=>{
  const s=mock()
  await signIn()
  for(const status of [403,409,401]){
    s.handle=p=>reply(p,ready('1'))
    await openFamily('1')
    s.handle=p=>reply(p,{code:'TEST',message:'internal'},status)
    await assert.rejects(apply({type:'rename',name:'修改'}))
    assert.equal(current(),null)
    assert.equal(s.launches.at(-1),'/pages/start/index?reason='+status)
  }
  assert.equal(accountId(),'')
  assert.equal(isOnline(),true)
  await assert.rejects(listFamilies(),/重新登录/)
  await assert.rejects(newFamily('误写','test'),/重新登录/)
  assert.equal(s.storage.size,1)
  await signOut()
  assert.equal(isOnline(),false)
})

test('连续切换个人主题按成员版本依次写入，最后一次选择生效，断网恢复上次成功状态',async()=>{
  const s=mock()
  await signIn()
  await openFamily('1')
  require('../miniprogram/pages/appearance/index')
  const screen=s.pages[0]
  screen.onShow()
  const select=(id:string)=>screen.choose({currentTarget:{dataset:{id}}})
  const jobs:Request[]=[]
  s.handle=p=>{jobs.push(p)}
  const first=select('jade'), second=select('gold')
  await tick()
  assert.equal(jobs.length,1)
  reply(jobs[0],{...ready('1'),memberVersion:2,themeOverride:'jade'})
  await first
  await tick()
  assert.equal(jobs[1].data.memberVersion,2)
  assert.equal(jobs[1].data.cmd.value,'gold')
  reply(jobs[1],{...ready('1'),memberVersion:3,themeOverride:'gold'})
  await second
  assert.equal(screen.data.saved,'gold')
  s.handle=p=>p.fail({errMsg:'internal'})
  await select('night')
  assert.equal(screen.data.saved,'gold')
  assert.equal(screen.data.busy,false)
  await signOut()
})

test('只有本谱管理员能查看与调整成员，操作前确认并携带谱版本',async()=>{
  const s=mock()
  await signIn()
  s.handle=p=>reply(p,{...ready('1'),role:'editor'})
  await openFamily('1')
  const count=s.requests.length
  await assert.rejects(listMembers(),/管理员/)
  await assert.rejects(changeMember('8','removed'),/管理员/)
  assert.equal(s.requests.length,count)
  s.handle=p=>reply(p,ready('1'))
  await openFamily('1')
  require('../miniprogram/pages/members/index')
  const screen=s.pages[0]
  screen.onLoad()
  const list=[{accountId:'7',role:'owner'},{accountId:'8',role:'member'}]
  s.handle=p=>p.method==='GET'?reply(p,list):reply(p,{...ready('1'),version:2})
  await screen.onShow()
  assert.deepEqual(screen.data.rows,list)
  const update=(account:string)=>screen.update({currentTarget:{dataset:{account,role:'editor'}}})
  await update('7')
  assert.equal(s.requests.at(-1)?.method,'GET')
  await update('8')
  const request=s.requests.at(-2)!
  assert.ok(request.url.endsWith('/v1/families/1/members'))
  assert.deepEqual(request.data,{accountId:'8',role:'editor',version:1,requestId:request.data.requestId})
  assert.equal(current()?.version,2)
  await signOut()
})

test('前台恢复读取最新家族主题，权限下降重建页面，断网清空未复核快照',async()=>{
  const s=mock()
  await signIn()
  await openFamily('1')
  s.handle=p=>reply(p,{...ready('1'),defaultTheme:'jade',version:2})
  await resumeSession()
  assert.equal(current()?.defaultTheme,'jade')
  s.handle=p=>reply(p,{...ready('1'),role:'member',version:3})
  await resumeSession()
  assert.equal(current()?.role,'member')
  assert.equal(s.launches.at(-1),'/pages/home/index')
  s.handle=p=>p.fail({errMsg:'offline'})
  await resumeSession()
  assert.equal(current(),null)
  assert.equal(isOnline(),true)
  assert.equal(s.launches.at(-1),'/pages/start/index?reason=network')
  await signOut()
})
