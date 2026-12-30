import test from 'node:test'
import assert from 'node:assert/strict'
import {withCollaboration} from './collab.js'

test('分谱举报只记分类，管理员需实际处理，报告不可越权和重复办结',{timeout:120000},async t=>{
  const {admin,owner,guest,family,path,call}=await withCollaboration(t)
  const a=owner.token,b=guest.token,f=family.id
  await admin.query("INSERT INTO family_members(family_id,account_id,role) VALUES ($1,$2,'member')",[f,guest.accountId])
  const reports=path+'/reports'
  const report={subject:'family',requestId:'r1',category:'涉及隐私',version:1}
  const first=await call(reports,b,report)
  assert.deepEqual(await call(reports,b,report),first)
  await call(reports,b,{...report,requestId:'other'},400)
  await call(reports+'/list',b,{offset:0,inbox:true},403)
  assert.equal((await call(reports+'/list',a,{offset:0,inbox:false})).items.length,0)
  const resolve={...first,result:'已调整或撤下',confirmed:true,version:1}
  await call(reports+'/resolve',b,resolve,403)
  await call(reports+'/resolve',a,resolve,400)
  await call(path+'/commands',a,{version:1,requestId:'rename',cmd:{type:'rename',name:'新谱名'}})
  await call(reports+'/resolve',a,resolve,409)
  await call(reports+'/resolve',a,{...resolve,version:2})
  await call(reports+'/resolve',a,{...resolve,version:2,result:'复核后保留'},409)
  const input={name:'虚拟人物',sex:'女',life:'在世',adult:true}
  await call(path+'/commands',a,{version:2,requestId:'add',cmd:{type:'add',input}})
  const card={...report,subject:'person',no:1,version:3,requestId:'r2'}
  await call(reports,b,{...card,no:2},410)
  const second=await call(reports,b,card)
  await call(path+'/commands',a,{version:3,requestId:'edit',cmd:{type:'edit',id:0,input:{...input,name:'调整后'}}})
  await call(reports+'/resolve',a,{...resolve,...second,version:4})
  await admin.query(`INSERT INTO photo_batches(id,family_id,person_id,account_id,request_id,album_version,
    person_version,quantity,source,scope,state) SELECT gen_random_uuid(),family_id,id,$2,'photo',1,1,1,'self','editors',
    'complete' FROM persons WHERE family_id=$1`,[f,owner.accountId])
  const {rows:[p]}=await admin.query(`INSERT INTO person_photos(family_id,person_id,batch_id,slot,storage_key,state,scope,position,reviewed_at)
    SELECT family_id,person_id,id,0,gen_random_uuid(),'visible','editors',0,now() FROM photo_batches RETURNING id`)
  const photo={...card,subject:'photo',photo:p.id,version:4,requestId:'p1'}
  await call(reports,b,photo,410)
  await admin.query("UPDATE person_photos SET scope='members'")
  const third=await call(reports,b,photo)
  await call(reports+'/resolve',a,{...resolve,...third,version:4},400)
  await admin.query("UPDATE person_photos SET scope='editors'")
  await call(reports+'/resolve',a,{...resolve,...third,version:4})
  const mine=await call(reports+'/list',b,{offset:0,inbox:false})
  assert.ok(mine.items.length===3&&mine.items.every((x:{result:string;photo:null})=>x.result===resolve.result&&!x.photo))
  assert.doesNotMatch(JSON.stringify(mine),/虚拟人物|调整后|新谱名|reporter/)
  const other=await call('families',a,{requestId:'next',name:'新谱名'})
  await call('families/'+other.id+'/reports/resolve',a,resolve,410)
})
