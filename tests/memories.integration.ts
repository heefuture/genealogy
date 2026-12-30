import test from 'node:test'
import assert from 'node:assert/strict'
import {startCluster} from '../server/dist/integration/cluster.js'
import {buildApi} from '../server/dist/integration/test-api.js'
import {readMigrations,migrate} from '../server/dist/src/schema.js'
import * as user from '../miniprogram/core/session'

test('7.6 小程序真实页面经本地 HTTP 和 PostgreSQL 走查三角色家族记忆',{timeout:120000},async t=>{
  const {host,admin,runtime}=await startCluster(t)
  const migrations=readMigrations()
  let timeout=true
  const api=buildApi(runtime,migrations,{appId:'memory-test',exchange:async(code:string)=>code},
    undefined,async()=>{if(timeout)throw Error('timeout');return true})
  try {
    await migrate(admin,migrations,'genealogy_api')
    const origin=await api.listen({host,port:0})
    let identity='owner',definition:any,url='',confirm=true,lost=true,alert=false
    const errors:string[]=[]
    Object.assign(globalThis,{
      Page:(p:any)=>{definition=p},getCurrentPages:()=>[],
      wx:{
        getAccountInfoSync:()=>({miniProgram:{envVersion:'develop'}}),getDeviceInfo:()=>({platform:'devtools'}),
        login:(p:any)=>p.success({code:identity}),navigateTo:(p:any)=>{url=p.url},
        showModal:(p:any)=>p.success({confirm}),showToast:(p:any)=>{if(p.icon==='none')errors.push(p.title)},
        enableAlertBeforeUnload:()=>{alert=true},disableAlertBeforeUnload:()=>{alert=false},
        request:async(p:any)=>{
          const dest=new URL(p.url)
          assert.equal(dest.origin,'http://127.0.0.1:3000')
          const res=await fetch(origin+dest.pathname,{method:p.method,headers:{'Content-Type':'application/json',...p.header},
            body:JSON.stringify(p.data)})
          const data=res.status===204?undefined:await res.json()
          if(lost && res.ok && dest.pathname.endsWith('/memories/save')){lost=false;return p.fail()}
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
    const detail=()=>page('memory',Object.fromEntries(new URL(url,'https://local.invalid').searchParams))
    const tap=(dataset:object)=>({currentTarget:{dataset}})
    const input=(key:string,value:string)=>({...tap({key}),detail:{value}})
    const tab=(tab:string)=>tap({tab})
    const op=(op:string)=>tap({op})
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
    await login('member',true)
    assert.equal((await page('home')).data.memoryTitle,'家族记忆暂未收录')
    await login('editor',true)
    const home=await page('home')
    assert.equal(home.data.memoryTitle,'记下第一句家训')
    home.memories(tap({read:1}))
    assert.match(url,/create=1/)
    const library=await page('memories')
    assert.ok(library.data.tabs.includes('草稿'))
    assert.ok(!library.data.tabs.includes('反馈'))
    library.create()
    const draft=await detail()
    draft.input(input('title','敬惜字纸'))
    assert.equal(alert,true)
    confirm=false
    await draft.cancel()
    assert.equal(draft.data.form.title,'敬惜字纸')
    confirm=true
    await draft.save()
    assert.equal(draft.data.dirty,true)
    assert.match(errors.shift()!,/连接/)
    await draft.save()
    assert.equal(alert,false)
    await library.filter(tab('草稿'))
    assert.equal(library.data.entries.length,1)
    await draft.change(op('check'))
    assert.equal(draft.data.entry.state,'timeout')
    timeout=false
    await draft.change(op('check'))
    assert.equal(draft.data.entry.state,'passed')
    await draft.change(op('publish'))
    assert.equal(draft.data.entry.state,'passed')
    await login('member')
    const member=await page('memories')
    assert.equal(member.data.entries.length,0)
    assert.equal(member.data.edit,false)
    await login('owner')
    const owner=await page('memories')
    await owner.filter(tab('草稿'))
    owner.open(tap({key:owner.data.entries[0].key}))
    const check=await detail()
    await check.change(op('publish'))
    assert.equal(check.data.entry.state,'published')
    await login('member')
    const index=await page('home')
    assert.equal(index.data.memoryTitle,'家训 · 敬惜字纸')
    index.memories(tap({read:1}))
    const link=url
    const reader=await detail()
    assert.equal(reader.data.editable,false)
    reader.report()
    reader.category(tap({category:'内容有误'}))
    reader.reason({detail:{value:'请核实来源'}})
    await reader.send()
    assert.match(reader.data.notice,/管理员/)
    reader.onHide()
    assert.equal(reader.data.entry,null)
    await login('owner')
    const queue=await page('memories')
    await queue.filter(tab('反馈'))
    const row=queue.data.reports[0]
    assert.equal(row.reason,'请核实来源')
    queue.original(tap({id:row.id}))
    assert.equal(url,link)
    const originPage=await detail()
    originPage.edit()
    originPage.input(input('title','敬惜字纸，勤读书'))
    await originPage.save()
    assert.equal((await detail()).data.entry.title,'敬惜字纸')
    await originPage.change(op('check'))
    await originPage.change(op('publish'))
    assert.match((await detail()).data.error,/更新/)
    await queue.onShow()
    assert.equal(queue.data.reports[0].current,false)
    await queue.resolve(tap({id:row.id}))
    assert.equal(queue.data.reports.length,0)
    confirm=false
    await originPage.change(op('withdraw'))
    assert.equal(originPage.data.entry.state,'published')
    confirm=true
    await originPage.change(op('withdraw'))
    assert.equal(originPage.data.entry.state,'withdrawn')
    for(const kind of ['字辈','大事记']){
      await queue.filter(tab(kind))
      queue.create()
      const create=await detail()
      assert.equal(create.data.form.kind,kind)
      create.input(input('title',kind+'测试'))
      create.input(input('text',kind==='字辈'?'守 建 德':'重修家谱'))
      if(kind==='字辈')create.input(input('start','19'))
      await create.save()
      await create.change(op('check'))
      await create.change(op('publish'))
      if(kind==='字辈')assert.equal(create.data.letters[2].generation,'21 世')
    }
    await login('member')
    const end=await page('memories')
    assert.equal(end.data.entries.length,2)
    end.input({detail:{value:'敬惜'}})
    await end.find()
    assert.deepEqual(end.data.entries,[])
    await user.newFamily('本机测试谱','same')
    await end.onShow()
    assert.ok(end.data.error)
    assert.deepEqual(errors,[])
    await user.signOut()
  }finally{await api.close();await admin.end();await runtime.end()}
})
