import assert from 'node:assert/strict'
import {test} from 'node:test'
import {withCollaboration} from './collab.js'
import type {TextInput} from '../src/text-review.js'

test('文字检查保护所有公开写入、精简载荷、重放与在途撤权',{timeout:120000},async t=>{
  const seen:TextInput[]=[]
  function latch(){
    let resolve!:()=>void
    const promise=new Promise<void>(done=>{resolve=done})
    return {promise,resolve}
  }
  const waiting=latch(),release=latch()
  let deny=false
  const {admin,call,owner,guest,path,family}=await withCollaboration(t,undefined,undefined,async data=>{
    seen.push(data)
    if(data.fields.name==='暂停检查'){
      waiting.resolve()
      await release.promise
    }
    if(data.fields.name==='模拟超时')throw Error('private')
    return !deny&&!Object.values(data.fields).includes('拒绝文字')
  })
  const a=owner.token,b=guest.token
  await admin.query("INSERT INTO family_members(family_id,account_id,role) VALUES ($1,$2,'member')",[family.id,guest.accountId])
  const cmd=(version:number,requestId:string,cmd:object,token=a,status=200)=>
    call(path+'/commands',token,{version,requestId,cmd},status)
  await call('families',a,{name:'拒绝文字',requestId:'blocked'},422)
  await cmd(1,'name',{type:'rename',name:'模拟超时'},a,503)
  await cmd(1,'name',{type:'rename',name:'拒绝文字'},a,422)
  const input={adult:true,name:'演示甲',bio:'虚拟资料',birth:'1980',month:2,sex:'女',life:'在世'}
  const create={type:'add',input}
  const n=seen.length
  await cmd(1,'x',create,b,403)
  await cmd(1,'x',{type:'add',input:{...input,bio:'12345678901'}},a,422)
  assert.equal(seen.length,n)
  await cmd(1,'x',create)
  assert.deepEqual(seen.at(-1),{kind:'person',fields:{name:'演示甲',bio:'虚拟资料'}})
  await cmd(1,'x',create)
  assert.equal(seen.length,n+1)
  await cmd(2,'bad',{type:'edit',id:0,input:{...input,alias:'拒绝文字'}},a,422)
  const suggest={version:2,person:0,kind:'profile',field:'name',value:'新称呼',evidence:'家人确认',requestId:'one'}
  await call(path+'/suggestions',b,{...suggest,evidence:'拒绝文字'},422)
  await call(path+'/suggestions',b,{...suggest,value:'拒绝文字'},422)
  const issue=await call(path+'/suggestions',b,suggest)
  assert.deepEqual(seen.at(-1),{kind:'suggestion',fields:{name:'新称呼',evidence:'家人确认'}})
  const url=path+'/suggestions/'+issue.id+'/review'
  const accept={version:2,decision:'accept',requestId:'check'}
  deny=true
  await call(url,a,accept,422)
  await call(url,a,{...accept,decision:'reject',reason:'拒绝文字'},422)
  assert.equal((await call(path,a)).people[0].name,'演示甲')
  deny=false
  await call(url,a,accept)
  assert.equal((await call(path,a)).people[0].name,'新称呼')
  await call(path+'/members',a,{version:3,role:'editor',accountId:guest.accountId,requestId:'promote'})
  const pending=cmd(4,'pending',{type:'add',input:{...input,name:'暂停检查'}},b,403)
  await waiting.promise
  try{
    await call(path+'/members',a,{version:4,role:'member',accountId:guest.accountId,requestId:'demote'})
  }finally{release.resolve()}
  await pending
  const result=await call(path,a)
  assert.equal(result.version,5)
  assert.equal(result.people.length,1)
  assert.equal((await call('families',a)).length,1)
  assert.equal((await admin.query('SELECT id FROM issues')).rowCount,1)
  assert.doesNotMatch(JSON.stringify((await admin.query('SELECT * FROM operation_logs')).rows),/演示甲|拒绝文字|新称呼/)
})
