import test from 'node:test'
import assert from 'node:assert/strict'
import {setTimeout as delay} from 'node:timers/promises'
import {mkdtemp,rm,readdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import sharp from 'sharp'
import {startCluster} from '../server/dist/integration/cluster.js'
import {buildApi} from '../server/dist/integration/test-api.js'
import {PhotoStorage} from '../server/dist/src/photo-storage.js'
import {migrate,readMigrations} from '../server/dist/src/schema.js'
import * as user from '../miniprogram/core/session'
import {clearPreviews,photoImage,uploadPhotos} from '../miniprogram/core/photos'

test('6.6 小程序选择、上传、重试、横栏、预览、头像和撤回贯通 HTTP 与 PG', {timeout:120000}, async t=>{
  const {host,admin,runtime}=await startCluster(t)
  const dir=await mkdtemp(join(tmpdir(),'genealogy-photos-'))
  const migrations=readMigrations()
  const api=buildApi(runtime,migrations,{appId:'album-dev',exchange:async()=> 'local-owner'},
    {storage:new PhotoStorage(dir),review:async()=>true})
  try {
    await migrate(admin,migrations,'genealogy_api')
    const origin=await api.listen({host,port:0})
    const jpg=await sharp({create:{width:500,height:320,channels:3,background:'#ebdab5'}}).jpeg().toBuffer()
    const files=new Map<string,ArrayBuffer>()
    const errors:string[]=[],progress:number[]=[]
    let definition:any,lost=true,aborts=0,pickCount=4
    const target=(p:any)=>{
      const url=new URL(p.url)
      assert.equal(url.origin,'http://127.0.0.1:3000')
      assert.equal(url.search,'')
      assert.ok(!p.url.includes('Bearer'))
      return origin+url.pathname
    }
    Object.assign(globalThis,{
      Page:(p:any)=>{definition=p},getCurrentPages:()=>[],
      wx:{
        env:{USER_DATA_PATH:'wxfile://usr'},
        getFileSystemManager:()=>({
          writeFileSync:(id:string,bytes:ArrayBuffer)=>files.set(id,bytes),
          unlinkSync:(id:string)=>files.delete(id),
          readdirSync:()=>[...files.keys()].map(p=>p.split('/').at(-1))
        }),
        arrayBufferToBase64:(b:ArrayBuffer)=>Buffer.from(b).toString('base64'),
        getAccountInfoSync:()=>({miniProgram:{envVersion:'develop'}}), getDeviceInfo:()=>({platform:'devtools'}),
        login:(p:any)=>p.success({code:'sample-code'}),setNavigationBarTitle:()=>{},
        showModal:(p:any)=>p.success({confirm:true}),
        showToast:(p:any)=>{if(p.icon==='none')errors.push(p.title)},
        chooseMedia:(p:any)=>p.success({type:'image',tempFiles:Array.from({length:pickCount},(_,i)=>
          ({tempFilePath:'wxfile://tmp/test-'+i+'.jpg',fileType:'image',size:jpg.length}))}),
        getImageInfo:(p:any)=>p.success({width:500,height:320,type:'jpeg',path:p.src}),
        uploadFile:(p:any)=>{
          const body=new FormData()
          const controller=new AbortController()
          body.append(p.name,new Blob([jpg],{type:'image/jpeg'}),'example.jpg')
          void fetch(target(p),{method:'POST',headers:p.header,body,signal:controller.signal})
            .then(async res=>p.success({statusCode:res.status,data:await res.text()}),p.fail)
          return {abort:()=>{++aborts;controller.abort()},
            onProgressUpdate:(fn:any)=>setImmediate(()=>fn({progress:50}))}
        },
        request:async(p:any)=>{
          const res=await fetch(target(p),{method:p.method,headers:{'Content-Type':'application/json',...p.header},
            body:JSON.stringify(p.data)})
          const data=res.status===204 ? undefined : p.responseType==='arraybuffer' ? await res.arrayBuffer() : await res.json()
          if (lost && p.url.endsWith('/finish') && res.ok) { lost=false; return p.fail() }
          p.success({statusCode:res.status,data})
        }
      }
    })
    function page(name:string,args:object) {
      require('../miniprogram/pages/'+name+'/index.ts')
      const p:any={...definition,data:structuredClone(definition.data)}
      p.setData=(patch:Record<string,any>)=>{
        for (const [key,value] of Object.entries(patch)) {
          const match=/^(cards|strip)\[(\d+)\]\.(thumb|src)$/.exec(key)
          if (match) p.data[match[1]][Number(match[2])][match[3]]=value
          else p.data[key]=value
          if (key==='progress') progress.push(value)
        }
      }
      p.onLoad(args)
      return p
    }
    const tap=(dataset:object)=>({currentTarget:{dataset}})
    await user.signIn()
    const {id}=await user.newFamily('本地相片测试','create')
    await user.apply({type:'add',input:{
      name:'测试甲',alias:'',life:'在世',sex:'未注明',adult:true,birth:'1985',month:null,
      birthScope:'仅管理员和修谱人',gen:'',branch:'',source:'',bio:'',death:''}})
    const photos=page('photos',{id:'0',familyId:id})
    await photos.onShow()
    assert.equal(photos.data.version,1)
    await photos.choose()
    assert.equal(photos.data.pending.length,4,errors.join(','))
    photos.select(tap({source:'archive'}))
    photos.select(tap({scope:'members'}))
    photos.confirm({detail:{value:['yes']}})
    await photos.upload()
    assert.equal(lost,false,photos.data.uploadIssue)
    assert.equal(photos.data.attempted,true)
    assert.ok(progress.some(v=>v>0 && v<100))
    await photos.upload()
    assert.equal(photos.data.cards.length,4,photos.data.uploadIssue)
    assert.equal((await admin.query('SELECT count(*)::int AS n FROM photo_batches')).rows[0].n,1)
    pickCount=2
    await photos.choose()
    assert.equal(photos.data.pending.length,2)
    photos.select(tap({source:'family'}))
    photos.confirm({detail:{value:['yes']}})
    await photos.upload()
    assert.equal(photos.data.cards.length,6,photos.data.uploadIssue)
    assert.equal(photos.data.cards[5].scope,'editors')
    assert.equal((await admin.query('SELECT count(*)::int AS n FROM photo_batches')).rows[0].n,2)
    assert.equal((await readdir(dir)).length,12)
    await photos.preview(0)
    assert.equal(files.size,1)
    const first=photos.data.cards[0].id
    await photos.manage(tap({kind:'avatar'}))
    assert.equal(user.current()?.people[0].avatar,first)
    photos.onHide()
    const profile=page('person',{id:'0'})
    await profile.onShow()
    assert.equal(profile.data.strip.length,4)
    assert.equal(profile.data.photoCount,6)
    assert.ok(profile.data.avatar.startsWith('data:image/jpeg;base64,'))
    profile.onHide()
    assert.equal(profile.data.avatar,'')
    await photos.onShow()
    await photos.preview(1)
    assert.equal(files.size,1)
    photos.closeLarge()
    assert.equal(files.size,0)
    await photos.manage(tap({kind:'revoke'}))
    assert.equal(photos.data.cards.length,0)
    assert.equal(user.current()?.people[0].avatar,undefined)
    assert.equal(user.current()?.people[0].name,'测试甲')
    await assert.rejects(photoImage(id,0,first,'thumb'),{status:404})
    assert.deepEqual(await readdir(dir),[])
    const job=uploadPhotos(id,0,photos.data.version,['wxfile://tmp/test-0.jpg'],
      {source:'self',scope:'editors',confirmed:true},()=>job.cancel(),'cancel-one')
    await assert.rejects(job.promise)
    assert.equal(aborts,1)
    await delay(60)
    assert.equal((await admin.query("SELECT state FROM photo_batches WHERE request_id='cancel-one'")).rows[0].state,'cancelled')
    files.set('wxfile://usr/yp-preview-123-1.jpg',new ArrayBuffer(1))
    files.set('wxfile://usr/unrelated.jpg',new ArrayBuffer(1))
    clearPreviews()
    assert.deepEqual([...files.keys()],['wxfile://usr/unrelated.jpg'])
    assert.deepEqual(errors,[])
    photos.onUnload()
    await user.signOut()
  } finally {
    await api.close()
    await admin.end()
    await runtime.end()
    await rm(dir,{recursive:true,force:true})
  }
})
