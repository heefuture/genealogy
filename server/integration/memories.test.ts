import {test} from 'node:test'
import assert from 'node:assert/strict'
import {withCollaboration} from './collab.js'

type Edition={article:string;version:number;state:string;title:string}
const ref=({article,version}:Edition)=>({article,version})
const fields={kind:'家训',title:'惜物',source:'家人口述',text:'一粥一饭',branch:'',start:'',note:'',year:''}
test('家族记忆 · 双谱四账号及完整版本流程',{timeout:120000},async t=>{
  let verdict='pass'
  let release:()=>void=()=>{}
  let signal:()=>void=()=>{}
  const entered=new Promise<void>(resolve=>{signal=resolve})
  const {admin,path,family,owner,guest,login,call,send}=await withCollaboration(t,undefined,async input=>{
    assert.deepEqual(Object.keys(input).sort(),Object.keys(fields).sort())
    if(verdict==='timeout') throw Error('offline')
    if(verdict==='pause') await new Promise<void>(resolve=>{release=resolve;signal()})
    return verdict!=='reject'
  })
  const a=owner.token,b=guest.token,c=await login('reader'),d=await login('second-editor')
  const other=await call('families',a,{name:family.name,requestId:'second'})
  await admin.query(`INSERT INTO family_members(family_id,account_id,role) VALUES
    ($1,$2,'editor'),($1,$3,'member'),($1,$4,'editor')`,[family.id,guest.accountId,c.accountId,d.accountId])
  const root=path+'/memories/'
  const post=(op:string,token:string,data?:object,status=200)=>call(root+op,token,data,status)
  const list=(token:string,kind='全部',query='',offset=0)=>post('list',token,{kind,query,offset})
  let step=0
  const draft=(target:Edition|null=null,title='惜物')=>({target:target?ref(target):null,
    published:target?.state==='published',fields:{...fields,title},requestId:'draft-'+(++step)})
  const add=draft()
  await post('save',c.token,add,403)
  const entry=await post('save',b,add)
  await t.test('草稿仅作者与管理员可见，跨谱、造状态、重复请求',async()=>{
    assert.deepEqual(await post('save',b,add),entry)
    await post('save',b,{...add,fields:{...fields,title:'误用编号'}},409)
    await post('save',b,{...draft(),state:'published'},400)
    for(const token of [c.token,d.token]) await post('read',token,ref(entry),410)
    await call('families/'+other.id+'/memories/read',a,ref(entry),410)
    assert.equal((await list(d.token,'草稿')).items.length,0)
    assert.equal((await list(a,'草稿')).items.length,1)
    assert.equal((await list(c.token,'全部','惜物')).items.length,0)
    assert.equal((await post('featured',a)).entry,null)
    await post('publish',a,ref(entry),400)
  })
  let published=entry
  await t.test('超时和拒绝可重试，改文后旧检查失效，只有管理员能展示',async()=>{
    verdict='timeout'
    assert.equal((await post('check',b,ref(entry))).state,'timeout')
    verdict='reject'
    assert.equal((await post('check',a,ref(entry))).state,'failed')
    await post('publish',a,ref(entry),400)
    verdict='pass'
    assert.equal((await post('check',b,ref(entry))).state,'passed')
    await post('publish',b,ref(entry),403)
    const changed=await post('save',b,draft(entry,'珍惜粮食'))
    await post('publish',a,ref(entry),410)
    await post('publish',a,ref(changed),400)
    await post('check',b,ref(changed))
    published=await post('publish',a,ref(changed))
    assert.equal((await post('read',c.token,ref(published))).entry.title,'珍惜粮食')
    assert.equal((await list(c.token,'家训','一粥')).items.length,1)
  })
  await t.test('多人修订冲突和迟到的检查不会改动已展示原文',async()=>{
    const attempts=await Promise.all([1,2].map(i=>send(root+'save',b,draft(published,'修订'+i))))
    assert.deepEqual(attempts.map(r=>r.status).sort(),[200,409])
    const rev=attempts.find(r=>r.status===200)!.data
    assert.equal((await post('featured',c.token)).entry.title,published.title)
    verdict='pause'
    const checking=send(root+'check',b,ref(rev))
    await entered
    const changed=await post('save',b,draft(rev,'修订定稿'))
    release()
    assert.equal((await checking).status,410)
    verdict='pass'
    await post('publish',a,ref(changed),400)
    await post('check',b,ref(changed))
    const old=published
    published=await post('publish',a,ref(changed))
    await post('read',c.token,ref(old),410)
    await post('withdraw',a,ref(old),410)
    assert.equal((await post('featured',c.token)).entry.title,'修订定稿')
  })
  await t.test('纠正、举报仅管理员核实，撤下同时保留未完成修订并作废旧链接',async()=>{
    const report={requestId:'report',target:ref(published),category:'内容有误',reason:'请核对原文'}
    await post('report',c.token,report)
    await post('report',c.token,report)
    await post('inbox',b,{offset:0},403)
    const box=await post('inbox',a,{offset:0})
    assert.equal(box.items.length,1)
    const pending=await post('save',b,draft(published,'暂存'))
    await post('check',a,ref(pending))
    await post('withdraw',b,ref(published),403)
    const recycled=await post('withdraw',a,ref(published))
    assert.equal(recycled.state,'withdrawn')
    await post('publish',a,ref(recycled),400)
    await post('publish',a,ref(pending),410)
    for(const token of [a,b,c.token]) {
      await post('read',token,ref(published),410)
      assert.equal((await list(token,'全部','修订')).items.length,0)
      assert.equal((await post('featured',token)).entry,null)
    }
    assert.equal((await list(a,'草稿')).items.length,2)
    assert.equal((await post('inbox',a,{offset:0})).items[0].current,false)
    const resolve={target:ref(published),id:box.items[0].id}
    await post('resolve',b,resolve,403)
    await post('resolve',a,resolve)
    await post('resolve',a,resolve,409)
    assert.equal((await post('inbox',a,{offset:0})).items.length,0)
  })
  await t.test('年代待考排末尾，分页、搜索及移除成员后重新鉴权',async()=>{
    for(let i=0;i<21;i++) {
      const data=draft()
      data.fields={...fields,title:'纪事'+i,kind:'大事记',year:i?String(2000-i):''}
      const e=await post('save',b,data)
      await post('check',b,ref(e))
      await post('publish',a,ref(e))
    }
    const first=await list(c.token,'大事记')
    assert.equal(first.items.length,20)
    assert.equal(first.items[0].year,'1980')
    assert.equal(first.more,true)
    assert.equal((await list(c.token,'大事记','',20)).items[0].year,'')
    assert.equal((await list(c.token,'大事记','%')).items.length,0)
    await call(path+'/members',a,{role:'removed',accountId:c.accountId,requestId:'remove',version:family.version})
    await post('read',c.token,ref(first.items[0]),403)
    await post('featured',c.token,undefined,403)
    const {rows}=await admin.query("SELECT * FROM operation_logs WHERE action LIKE 'memory.%'")
    assert.ok(rows.length>60)
    assert.ok(!JSON.stringify(rows).includes('惜物'))
  })
})
