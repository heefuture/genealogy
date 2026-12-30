import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readdir,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import sharp from 'sharp'
import {PhotoStorage} from '../src/photo-storage.js'
import {withCollaboration} from './collab.js'

test('隐藏保留匿名边，删除不复用谱号，旧预览、旧链接与未完成清理均受保护',{timeout:120000},async t=>{
  const root=await mkdtemp(join(tmpdir(),'genealogy-privacy-'))
  const storage=new PhotoStorage(root)
  t.after(()=>rm(root,{recursive:true,force:true}))
  const {owner,guest,family,path,admin,call}=await withCollaboration(t,{storage})
  const a=owner.token,b=guest.token,f=family.id
  await admin.query("INSERT INTO family_members(family_id,account_id,role) VALUES ($1,$2,'member')",[f,guest.accountId])
  const input={adult:true,life:'在世',sex:'男',name:'原测试',alias:'别名甲',bio:'仅供验证',gen:'3',birth:'1980'}
  const write=(version:number,cmd:object,status=200)=>call(path+'/commands',a,{version,requestId:'c'+version,cmd},status)
  await write(1,{type:'add',self:true,input})
  await write(2,{type:'add',input:{...input,name:'另一人',alias:'',bio:'',birth:''},link:{kind:'children',old:null,from:0}})
  const {rows:[{id}]}=await admin.query('SELECT id FROM persons WHERE family_id=$1 AND person_no=1',[f])
  const ids=[f,id,owner.accountId]
  await admin.query(`INSERT INTO photo_batches(id,family_id,person_id,account_id,request_id,album_version,
    person_version,quantity,source,scope,state) VALUES(gen_random_uuid(),$1,$2,$3,'test',1,1,1,'self','members','complete')`,ids)
  await admin.query(`INSERT INTO person_photos(family_id,person_id,batch_id,slot,storage_key,state,scope,position,reviewed_at,avatar)
    SELECT family_id,person_id,id,0,gen_random_uuid(),'visible','members',0,now(),true FROM photo_batches`)
  const key=(await admin.query('SELECT storage_key FROM person_photos')).rows[0].storage_key
  const fixture=await sharp({create:{width:8,height:8,channels:3,background:'white'}}).png().toBuffer()
  await storage.put(key,await storage.prepare(fixture))
  await admin.query(`INSERT INTO issues(family_id,person_id,author_id,kind,field,before_value,proposed_value,evidence,
    base_version,person_versions,request_id,request_hash) VALUES ($1,$2,$3,'profile','name','原测试','新测试','原测试',1,'{1}','x','x')`,ids)
  const memory=(body:string)=>admin.query(`INSERT INTO memory_editions(family_id,article,version,author_id,saved_by,kind,title,body,source,branch,
    first_gen,event_year,note,state,checked_at,published_at,approved_by) VALUES($1,gen_random_uuid(),1,$2,$2,
      '家训','家训',$3,'','','','','','published',now(),now(),$2)`,[f,owner.accountId,body])
  await memory('无关篇目')
  const post=(op:string,data:object,status=200)=>call(path+'/privacy/'+op,a,data,status)
  const start=async(kind:string,no=1)=>{
    const {id}=await post('submit',{kind,no,note:'请核对',requestId:kind+no})
    const target={id,version:1,no,confirmed:true}
    await post('decide',{...target,action:'verify',method:'已知渠道回访'})
    return {...target,version:2,action:'preview'}
  }
  const hide=await start('hide')
  const old=await post('decide',hide)
  await memory('别名甲的经历')
  const apply=(r:object,stamp:string,status=200)=>post('decide',{...r,action:'apply',stamp},status)
  const ref=(await admin.query("SELECT article,version FROM memory_editions WHERE body='别名甲的经历'")).rows[0]
  await call(path+'/memories/read',b,ref)
  await apply(hide,old.stamp,409)
  const plan=await post('decide',hide)
  assert.deepEqual([plan.links,plan.photos,plan.issues,plan.articles.length],[1,1,1,1])
  assert.equal((await apply(hide,plan.stamp)).status,'done')
  assert.equal((await readdir(root)).length,2)
  for(const token of [a,b]){
    await call(path+'/memories/read',token,ref,410)
    const snapshot=await call(path,token)
    assert.equal(snapshot.people[0].hidden,true)
    assert.deepEqual(snapshot.people[1].parents,[0])
    assert.equal(snapshot.me,null)
    assert.doesNotMatch(JSON.stringify(snapshot),/原测试|别名甲|仅供验证|1980|avatar/)
    await call(path+'/people/0/photos',token,undefined,404)
    assert.doesNotMatch(JSON.stringify(await call(path+'/suggestions',token)),/原测试|新测试/)
  }
  await write(4,{type:'edit',id:0,input},400)
  const del=await start('delete')
  assert.equal((await apply(del,(await post('decide',del)).stamp)).status,'cleaning')
  const snapshot=await call(path,b)
  assert.equal(snapshot.people[0].deleted,true)
  assert.equal(snapshot.initial,1)
  assert.deepEqual(snapshot.people[1].parents,[])
  assert.equal((await call('families',a))[0].count,1)
  for(const table of ['persons','issues','memory_editions','privacy_requests']){
    assert.doesNotMatch(JSON.stringify((await admin.query('SELECT * FROM '+table)).rows),/原测试|别名甲|仅供验证|新测试/)
  }
  assert.equal((await admin.query("SELECT body FROM memory_editions WHERE state='published'")).rows[0].body,'无关篇目')
  assert.ok((await admin.query('SELECT cleaned_at FROM person_photos')).rows[0].cleaned_at)
  assert.deepEqual(await readdir(root),[])
  const finish={...del,action:'finish',version:3}
  await post('decide',{...finish,confirmed:false},409)
  await admin.query('UPDATE person_photos SET cleaned_at=NULL')
  await post('decide',finish,409)
  await admin.query('UPDATE person_photos SET cleaned_at=now()')
  assert.equal((await post('decide',finish)).status,'done')
  const last=await start('delete',2)
  await apply(last,(await post('decide',last)).stamp)
  const rebuilt=await write(6,{type:'add',self:true,input})
  assert.equal(rebuilt.me,2)
  assert.equal(rebuilt.initial,2)
})
