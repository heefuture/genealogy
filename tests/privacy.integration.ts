import test from 'node:test'
import assert from 'node:assert/strict'
import {startCluster} from '../server/dist/integration/cluster.js'
import {buildApi} from '../server/dist/integration/test-api.js'
import {readMigrations,migrate} from '../server/dist/src/schema.js'
import * as user from '../miniprogram/core/session'

test('8.6 本地 HTTP 上的隐私申请、核实、专用码与匿名谱号',{timeout:120000},async t=>{
  const {host,admin,runtime}=await startCluster(t)
  const migrations=readMigrations()
  const api=buildApi(runtime,migrations,{appId:'privacy-test',exchange:async(code:string)=>code})
  try {
    await migrate(admin,migrations,'genealogy_api')
    const origin=await api.listen({host,port:0})
    let identity='owner',definition:any,url='',confirm=true,loseOnce=true
    Object.assign(globalThis,{
      Page:(p:any)=>{definition=p},getCurrentPages:()=>[],
      wx:{
        getAccountInfoSync:()=>({miniProgram:{envVersion:'develop'}}),getDeviceInfo:()=>({platform:'devtools'}),
        login:(p:any)=>p.success({code:identity}),navigateTo:(p:any)=>{url=p.url},
        showModal:(p:any)=>p.success({confirm}),showToast:()=>{},reLaunch:(p:any)=>{url=p.url},
        request:async(p:any)=>{
          const dest=new URL(p.url)
          assert.equal(dest.origin,'http://127.0.0.1:3000')
          const res=await fetch(origin+dest.pathname,{method:p.method,headers:{'Content-Type':'application/json',...p.header},
            body:JSON.stringify(p.data)})
          const data=res.status===204?undefined:await res.json()
          if(loseOnce&&dest.pathname.endsWith('/privacy/guest')&&p.data.kind&&res.ok){
            loseOnce=false
            return p.fail()
          }
          p.success({statusCode:res.status,data})
        }
      }
    })
    const registry=new Map<string,any>()
    async function page(name:string,params:object={}){
      if(!registry.has(name)){
        require('../miniprogram/pages/'+name+'/index.ts')
        registry.set(name,definition)
      }
      const p:any={}
      for(const [k,v] of Object.entries(registry.get(name)))p[k]=typeof v==='function'?v:structuredClone(v)
      p.setData=(data:object)=>Object.assign(p.data,data)
      p.onLoad?.(params)
      await p.onShow()
      return p
    }
    const tap=(dataset:object)=>({currentTarget:{dataset}})
    const input=(value:string)=>({detail:{value}})
    const op=(action:string)=>tap({action})
    await user.signIn()
    const f=await user.newFamily('本机测试谱','one')
    await user.apply({type:'add',input:{name:'测试甲',life:'在世',sex:'未注明',adult:true,
      birth:'',birthScope:'仅管理员和修谱人',month:null,alias:'',source:'',branch:'',gen:'',death:'',bio:''}})
    async function login(role:string,first=false){
      await user.signOut()
      identity=role
      await user.signIn()
      if(first)await admin.query('INSERT INTO family_members(family_id,account_id,role) VALUES ($1,$2,$3)',
        [f.id,user.accountId(),role])
      await user.openFamily(f.id)
    }
    const review=()=>page('privacy-review')
    let manager=await review()
    manager.pick(input('0'))
    await manager.issue(tap({}))
    const code=manager.data.code
    assert.equal(code.length,32)
    manager.onHide()
    assert.equal(manager.data.code,'')
    await user.signOut()
    const guest=await page('privacy',{guest:'1'})
    guest.enter(input(code))
    guest.choose(tap({kind:'appeal'}))
    guest.text(input('请复查'))
    await guest.submit()
    assert.match(guest.data.message,/连接/)
    await guest.submit()
    assert.match(guest.data.guestResult,/待核实/)
    assert.doesNotMatch(JSON.stringify(guest.data),/测试甲|本机测试谱/)
    await login('member',true)
    const member=await page('privacy')
    assert.equal(member.data.owner,false)
    assert.equal(member.data.no,0)
    assert.equal((await review()).data.rows.length,0)
    member.select(input('0'))
    member.text(input('请隐藏资料'))
    await member.submit()
    assert.equal(member.data.rows.length,1)
    assert.equal(member.data.rows[0].status,'pending')
    const open=(kind:string)=>{
      const row=manager.data.rows.find((r:any)=>r.kind===kind)
      assert.ok(row,manager.data.message)
      manager.open(tap({id:row.id}))
      return row.id
    }
    const verify=async(kind:string)=>{
      open(kind)
      manager.method(input('1'))
      await manager.act(op('verify'))
      open(kind)
      assert.equal(manager.data.selected.status,'verified')
    }
    await login('owner')
    manager=await review()
    await verify('appeal')
    manager.result(input('已核实'))
    await manager.act(op('complete'))
    await guest.lookup()
    assert.match(guest.data.guestResult,/已处理/)
    await verify('hide')
    await manager.act(op('preview'))
    assert.equal(manager.data.plan.links,0)
    manager.typed(input('002'))
    await manager.act(op('apply'))
    assert.match(manager.data.message,/谱号/)
    manager.typed(input('001'))
    confirm=false
    await manager.act(op('apply'))
    assert.equal(user.current()!.people[0].name,'测试甲')
    confirm=true
    await manager.act(op('apply'))
    assert.match(url,/privacy-review/)
    assert.ok(user.current()!.people[0].hidden)
    const erase=await page('privacy')
    erase.select(input('0'))
    erase.choose(tap({kind:'delete'}))
    erase.text(input('申请删除'))
    await erase.submit()
    manager=await review()
    await verify('delete')
    await manager.act(op('preview'))
    manager.typed(input('1'))
    await manager.act(op('apply'))
    assert.ok(user.current()!.people[0].deleted)
    assert.equal((await page('home')).data.count,0)
    manager=await review()
    open('delete')
    assert.equal(manager.data.selected.status,'cleaning')
    manager.typed(input('1'))
    await manager.act(op('finish'))
    open('delete')
    assert.equal(manager.data.selected.status,'done')
    await user.apply({type:'add',self:true,input:{name:'测试乙',life:'在世',sex:'未注明',adult:true,
      birth:'',birthScope:'仅管理员和修谱人',month:null,alias:'',source:'',branch:'',gen:'',death:'',bio:''}})
    const family=user.current()!
    assert.equal(family.me,1)
    const {Atlas}=require('../miniprogram/graph/engine')
    const atlas=new Atlas(family,375,540)
    atlas.branches.reset(null)
    assert.deepEqual([...atlas.branches.compute().positions.keys()],[1])
    assert.equal((await page('directory')).data.count,1)
    await user.changeMember((await user.listMembers()).find(x=>x.role==='member')!.accountId,'removed')
    await user.signOut()
    identity='member'
    await user.signIn()
    const receipts=await page('privacy',{mine:'1'})
    assert.equal(receipts.data.rows[0].status,'done')
    assert.doesNotMatch(JSON.stringify(receipts.data),/测试甲|测试乙|请隐藏资料/)
    await user.signOut()
  }finally{await api.close();await admin.end();await runtime.end()}
})
