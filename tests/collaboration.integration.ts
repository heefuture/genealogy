import test from 'node:test'
import assert from 'node:assert/strict'
import {setTimeout as delay} from 'node:timers/promises'
import {startCluster} from '../server/dist/integration/cluster.js'
import {buildApi} from '../server/dist/integration/test-api.js'
import {migrate,readMigrations} from '../server/dist/src/schema.js'
import * as user from '../miniprogram/core/session'

// Use real Page handlers, the mini-program repository, HTTP and a new database.
// No membership, proposal, or transfer is created by a SQL fixture in this journey.
test('5.6 三账号从空谱发卡到审批、纠错、交接、退出与解散', {timeout:120000}, async t=>{
  const {host,admin,runtime}=await startCluster(t)
  const migrations=readMigrations()
  const api=buildApi(runtime,migrations,{appId:'collab-sample',exchange:async(code:string)=>code.split('.')[0]})
  try {
    await migrate(admin,migrations,'genealogy_api')
    const origin=await api.listen({host,port:0})
    let identity='creator', sequence=0, definition:any, route=''
    const errors:string[]=[]
    const storage=new Map<string,string>()
    const navigate=(p:any)=>{route=p.url}
    Object.assign(globalThis,{
      Page:(p:any)=>{definition=p},
      getCurrentPages:()=>[],
      wx:{
        getAccountInfoSync:()=>({miniProgram:{envVersion:'develop'}}),
        getDeviceInfo:()=>({platform:'devtools'}),
        getStorageSync:(key:string)=>storage.get(key),
        setStorageSync:(key:string,value:string)=>storage.set(key,value),
        login:(p:any)=>p.success({code:identity+'.'+(++sequence)}),
        reLaunch:navigate,redirectTo:navigate,navigateTo:navigate,
        setNavigationBarTitle:()=>{},
        showModal:(p:any)=>p.success({confirm:true}),
        showToast:(p:any)=>{if(p.icon==='none')errors.push(p.title)},
        request:async(p:any)=>{
          const url=new URL(p.url)
          assert.equal(url.origin,'http://127.0.0.1:3000')
          const reply=await fetch(origin+url.pathname,{
            method:p.method,headers:{'Content-Type':'application/json',...p.header},body:JSON.stringify(p.data)})
          const data=reply.status===204?undefined:await reply.json()
          p.success({statusCode:reply.status,data})
        }
      }
    })
    const pages=new Map<string,any>()
    const page=(name:string,options:object={})=>{
      if(!pages.has(name)){
        require('../miniprogram/pages/'+name+'/index.ts')
        pages.set(name,definition)
      }
      const instance:any={}
      for(const [key,value] of Object.entries(pages.get(name))) {
        instance[key]=typeof value==='function'?value:structuredClone(value)
      }
      instance.setData=(patch:object)=>Object.assign(instance.data,patch)
      instance.onLoad?.(options)
      return instance
    }
    const tap=(dataset:object)=>({currentTarget:{dataset}})
    const field=(value:string)=>({detail:{value}})
    const switchTo=async(name:string,family?:string)=>{
      if(user.accountId())await user.signOut()
      identity=name
      await user.signIn()
      if(family)await user.openFamily(family)
    }
    await switchTo('creator')
    const f=await user.newFamily('同心谱','start')
    await user.apply({type:'add',self:true,input:{
      name:'测试甲',alias:'',life:'在世',sex:'男',adult:true,birth:'1985',month:null,
      birthScope:'仅管理员和修谱人',gen:'',branch:'',source:'',bio:'',death:''}})
    const sender=page('invite')
    await sender.onShow()
    const cards:string[]=[]
    for(let i=0;i<2;i++){
      await sender.issue()
      const card=sender.onShareAppMessage()
      assert.ok(!JSON.stringify(card).includes(f.name))
      assert.ok(!JSON.stringify(card).includes('测试甲'))
      cards.push(new URL(card.path,'https://example.invalid').searchParams.get('invite')!)
      sender.clear()
    }
    assert.notEqual(cards[0],cards[1])
    const ids:string[]=[]
    for(const [index,account] of ['contributor','proofreader'].entries()){
      await user.signOut()
      identity=account
      const first=page('join',{invite:cards[index]})
      await first.preview()
      assert.equal(route,'/pages/join/index?invite='+cards[index])
      const join=page('join',{invite:cards[index]})
      for(let i=0;i<100&&join.data.busy;i++)await delay(20)
      assert.equal(join.data.ready,true,join.data.problem)
      ids.push(user.accountId())
      join.nameInput(field('家人'+index))
      join.noteInput(field('测试邀请'))
      await join.apply()
      assert.equal(join.data.receipts[0].status,'pending')
      assert.equal(join.data.receipts[0].familyName,null)
      assert.deepEqual(await user.listFamilies(),[])
    }
    await switchTo('creator',f.id)
    const inbox=page('applications')
    await inbox.onShow()
    assert.equal(inbox.data.rows.length,2)
    for(const row of [...inbox.data.rows]){
      await inbox.decide(tap({id:row.id,decision:'approve'}))
    }
    assert.equal(inbox.data.rows.length,0)
    const members=page('members')
    await members.onShow()
    assert.equal(members.data.rows.length,3)
    assert.equal(members.data.rows.find((r:any)=>r.accountId===ids[1]).name,'家人1')
    await members.update(tap({account:ids[1],role:'editor'}))
    await switchTo('contributor')
    const receipt=page('join',{mine:'1'})
    await receipt.receipts()
    assert.equal(receipt.data.receipts[0].status,'approved')
    await receipt.open(tap({id:f.id}))
    assert.equal(user.current()?.role,'member')
    assert.equal(user.current()?.people[0].birth,'')
    const proposal=page('suggestions',{id:'0'})
    await proposal.onShow()
    assert.equal(proposal.data.keys.includes('birth'),false)
    proposal.input(field('测试乙'))
    proposal.evidence(field('当事人核实'))
    await proposal.send()
    assert.equal(route,'/pages/suggestions/index')
    assert.equal(user.current()?.people[0].name,'测试甲')
    await switchTo('proofreader',f.id)
    assert.equal(user.current()?.role,'editor')
    const review=page('review')
    await review.onShow()
    assert.equal(review.data.pending,1)
    review.open(tap({index:0}))
    await review.decide(tap({decision:'accept'}))
    assert.equal(user.current()?.people[0].name,'测试乙')
    assert.equal(user.current()?.people[0].birth,'1985')
    await switchTo('creator',f.id)
    const transfer=page('succession')
    await transfer.onShow()
    assert.equal(transfer.data.state.candidates.find((r:any)=>r.accountId===ids[1]).name,'家人1')
    await transfer.act(tap({action:'offer',candidate:ids[1]}))
    await switchTo('proofreader',f.id)
    const accept=page('succession')
    await accept.onShow()
    assert.equal(accept.data.state.pending.to,ids[1])
    await accept.act(tap({action:'accept'}))
    assert.equal(user.current()?.role,'owner')
    await switchTo('creator',f.id)
    assert.equal(user.current()?.role,'member')
    await switchTo('contributor',f.id)
    const history=page('suggestions')
    await history.onShow()
    assert.equal(history.data.items[0].status,'accepted')
    assert.ok(history.data.items[0].receipt)
    const leave=page('succession')
    await leave.onShow()
    await leave.act(tap({action:'leave'}))
    assert.equal(user.current(),null)
    assert.deepEqual(await user.listFamilies(),[])
    await switchTo('proofreader',f.id)
    assert.equal(user.current()?.people.length,1)
    const close=page('succession')
    await close.onShow()
    close.toggleForm()
    close.input(field(f.name))
    await close.act(tap({action:'dissolve'}))
    assert.equal(user.current(),null)
    await switchTo('creator')
    assert.deepEqual(await user.listFamilies(),[])
    await user.signOut()
    assert.deepEqual(errors,[])
    assert.equal(storage.size,0)
  } finally {
    await api.close()
    await runtime.end()
    await admin.end()
  }
})
