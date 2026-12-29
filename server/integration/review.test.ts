import {test} from 'node:test'
import assert from 'node:assert/strict'
import {withCollaboration} from './collab.js'

test('5.4 审核必须重查权限、当前资料和关系，保留唯一回执',{timeout:120000},async t=>{
  const {admin,owner,guest,login,family,path,call,send}=await withCollaboration(t)
  const list=path+'/suggestions'
  const editor=await login('reviewer')
  await admin.query("INSERT INTO family_members(family_id,account_id,role) VALUES ($1,$2,'member'),($1,$3,'editor')",
    [family.id,guest.accountId,editor.accountId])
  let serial=0
  const input=(name:string)=>({adult:true,name,life:'在世',sex:'女',alias:'旧别名',birth:'约1950',month:6,bio:'原简介'})
  const command=(version:number,cmd:object)=>call(path+'/commands',owner.token,
    {version,requestId:'edit-'+(++serial),cmd})
  await command(1,{type:'add',input:input('甲')})
  await command(2,{type:'add',input:input('长辈甲'),link:{from:0,kind:'parents',old:null}})
  await command(3,{type:'add',input:input('长辈乙')})
  await command(4,{type:'add',input:input('乙'),link:{from:1,kind:'children',old:null}})
  const submit=(version:number,payload:object,token=guest.token)=>call(list,token,
    {person:0,version,requestId:'submit-'+(++serial),evidence:'已核对文献',...payload})
  const review=(issue:{id:string})=>list+'/'+issue.id+'/review'
  const accept=(version:number)=>({version,decision:'accept',requestId:'accept-'+(++serial)})
  const profile={kind:'profile',field:'alias',value:'新别名'}
  const relation={kind:'relation',op:{from:0,kind:'parents',old:1,next:2}}
  await t.test('阻止自审和越权驳回，必须填写原因，退回不改变人物版本',async()=>{
    const item=await submit(5,profile,editor.token)
    await call(review(item),editor.token,accept(5),403)
    const reject={version:5,decision:'reject',requestId:'reject',reason:'来源待核对'}
    await call(review(item),guest.token,reject,403)
    await call(review(item),owner.token,{...reject,reason:''},400)
    const receipt=await call(review(item),owner.token,reject)
    assert.equal(receipt.status,'rejected')
    assert.equal(receipt.reason,reject.reason)
    assert.ok(receipt.receipt)
    assert.equal(receipt.version,5)
    assert.deepEqual(await call(review(item),owner.token,reject),receipt)
    await call(review(item),owner.token,accept(5),409)
  })
  await t.test('旧版本禁止覆盖，重新核对后仅修改建议字段，不改变隐私与其他值',async()=>{
    const item=await submit(5,profile)
    await command(5,{type:'edit',id:0,input:{...input('甲'),bio:'另行核对的简介',alias:'新校对别名'}})
    await call(review(item),owner.token,accept(5),409)
    const [fresh]=await call(list,editor.token)
    assert.equal(fresh.stale,true)
    assert.equal(fresh.current,'新校对别名')
    assert.equal((await call(review(item),editor.token,accept(6),400)).code,'RECHECK_REQUIRED')
    const decision={...accept(6),rechecked:true}
    const done=await call(review(item),editor.token,decision)
    assert.equal(done.status,'accepted')
    assert.equal(done.current,'新别名')
    assert.deepEqual(await call(review(item),editor.token,decision),done)
    const [mine]=await call(list,guest.token)
    assert.equal(mine.receipt,done.receipt)
    const card=(await call(path,owner.token)).people[0]
    assert.deepEqual([card.name,card.alias,card.birth,card.month,card.bio],
      ['甲','新别名','约1950',6,'另行核对的简介'])
    assert.equal((await call(path,guest.token)).people[0].birth,'')
  })
  await t.test('并发审核一次生效，只更正一位家长，不能误改其他子女或留下可覆盖的旧建议',async()=>{
    const item=await submit(7,relation)
    const obsolete=await submit(7,{...relation,op:{...relation.op,next:null}})
    const results=await Promise.all([send(review(item),owner.token,accept(7)),send(review(item),editor.token,accept(7))])
    assert.deepEqual(results.map(r=>r.status).sort(),[200,409])
    const after=await call(path,owner.token)
    assert.equal(after.version,8)
    assert.equal(after.people.length,4)
    assert.deepEqual(after.people[0].parents,[2])
    assert.deepEqual(after.people[3].parents,[1])
    const [other]=await call(list,owner.token)
    assert.equal(other.stale,true)
    assert.equal(other.canAccept,false)
    await call(review(obsolete),editor.token,{...accept(8),rechecked:true},409)
    assert.deepEqual(await call(path,owner.token),after)
    const logs=await admin.query("SELECT action FROM operation_logs WHERE family_id=$1 AND action='suggest.accept'",[family.id])
    assert.equal(logs.rowCount,2)
  })
})
