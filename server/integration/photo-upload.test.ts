import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readdir,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import sharp from 'sharp'
import {withCollaboration} from './collab.js'
import {PhotoStorage,MAX_PHOTO_BYTES} from '../src/photo-storage.js'
import {photoOptions,cleanPhotos} from '../src/photos.js'
import {reviewPhoto} from '../src/photo-upload.js'

test('检查器未配置、未明确通过或超时均不能放行，本地模式不允许生产或外网监听',async()=>{
  const env={PHOTO_REVIEW:'local-fixtures'}
  assert.equal(photoOptions({},'127.0.0.1').review,undefined)
  assert.throws(()=>photoOptions(env,'0.0.0.0'))
  assert.throws(()=>photoOptions({...env,NODE_ENV:'production'},'127.0.0.1'))
  await reviewPhoto(photoOptions(env,'127.0.0.1').review,Buffer.alloc(2))
  await assert.rejects(reviewPhoto(undefined,Buffer.alloc(2)),{code:'REVIEW_UNAVAILABLE'})
  let aborted=false
  await assert.rejects(reviewPhoto(async (_image,signal)=>new Promise<boolean>(()=> {
    signal.addEventListener('abort',()=>{aborted=true})
  }),Buffer.alloc(2),20),{code:'REVIEW_TIMEOUT'})
  assert.equal(aborted,true)
})

test('6.6 真实 multipart 边界、拒绝、重试、过期、竞态和容量', {timeout:120000}, async t=>{
  const dir=await mkdtemp(join(tmpdir(),'genealogy-upload-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  let review='pass'
  const storage=new PhotoStorage(dir)
  const {base,call,admin,path,owner,guest,family}=await withCollaboration(t,{storage,review:async()=>{
    if (review==='timeout') throw new Error('offline')
    return review==='pass'
  }})
  const token=owner.token
  await call(path+'/commands',token,{version:1,requestId:'person',cmd:{type:'add',
    input:{name:'测试',adult:true,life:'在世',sex:'未注明'}}})
  await admin.query("INSERT INTO family_members(family_id,account_id,role) VALUES ($1,$2,'editor')",
    [family.id,guest.accountId])
  const root=path+'/people/0/photos',batches=root+'/batches'
  const input={quantity:2,version:1,profile:1,source:'family',scope:'members',confirmed:true,requestId:'a'}
  const start=async(requestId:string,quantity:number,version=1)=>batches+'/'+
    (await call(batches,token,{...input,quantity,requestId,version})).batch
  const raw=Buffer.alloc(600*500*3)
  for (let i=0;i<raw.length;i++) raw[i]=(i*79+(i>>5))%251
  const png=await sharp(raw,{raw:{width:600,height:500,channels:3}}).png({compressionLevel:0}).toBuffer()
  assert.ok(png.length>16384)
  async function send(batch:string,i:number,expected=200,bytes:Uint8Array=png,auth=token) {
    const body=new FormData()
    body.append('photo',new Blob([new Uint8Array(bytes)],{type:'image/jpeg'}),'fake.jpg')
    const res=await fetch(base+'/v1/'+batch+'/'+i,{method:'POST',headers:{Authorization:'Bearer '+auth},body})
    const data=await res.json()
    assert.equal(res.status,expected,JSON.stringify(data))
    return data
  }
  const count=async(n:number)=>assert.equal((await call(root,token)).photos.length,n)
  await call(batches,token,{...input,confirmed:false},400)
  await call(batches,token,{...input,source:'other'},400)
  await call(batches,token,{...input,quantity:10},400)
  const first=await start('a',2)
  assert.equal(first,await start('a',2))
  await call(batches,token,{...input,quantity:3},409)
  await send(first,0,404,png,guest.token)
  await send(first,0)
  await send(first,1,400,Buffer.from('not actually a jpg file'))
  await send(first,1,413,Buffer.alloc(MAX_PHOTO_BYTES+1))
  await call(first+'/finish',token,{},400)
  await count(0)
  review='reject'
  assert.equal((await send(first,1,422)).code,'REVIEW_FAILED')
  review='timeout'
  assert.equal((await send(first,1,503)).code,'REVIEW_TIMEOUT')
  await count(0)
  assert.equal((await readdir(dir)).length,2)
  await call(first+'/cancel',token,{})
  assert.deepEqual(await readdir(dir),[])
  await call(first+'/finish',token,{},410)
  review='pass'
  const timeout=await start('timeout',1)
  await send(timeout,0)
  await admin.query("UPDATE photo_batches SET expires_at=now()-interval '1 minute' WHERE request_id='timeout'")
  await call(timeout+'/finish',token,{},410)
  await cleanPhotos(admin,storage)
  assert.deepEqual(await readdir(dir),[])
  const many=await start('many',8)
  for (let i=0;i<8;i++) await send(many,i)
  await send(many,7)
  await count(0)
  const finish=await call(many+'/finish',token,{})
  assert.equal(finish.photos.length,8)
  assert.deepEqual(await call(many+'/finish',token,{}),finish)
  assert.equal((await call(batches,token,{...input,quantity:8,requestId:'many'})).complete,true)
  await call(batches,token,{...input,version:2,requestId:'excess'},400)
  await count(8)
  const one=await start('one',1,2),other=await start('two',1,2)
  await send(one,0)
  await send(other,0)
  await call(one+'/finish',token,{})
  await call(other+'/finish',token,{},409)
  await call(other+'/cancel',token,{})
  await count(9)
  assert.equal((await readdir(dir)).length,18)
  await admin.query('UPDATE families SET dissolved_at=now() WHERE id=$1',[family.id])
  await call(root,token,undefined,403)
  await cleanPhotos(admin,storage)
  assert.deepEqual(await readdir(dir),[])
})
