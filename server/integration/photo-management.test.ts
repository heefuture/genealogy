import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp, readdir, rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import sharp from 'sharp'
import {PhotoStorage} from '../src/photo-storage.js'
import {cleanPhotos} from '../src/photos.js'
import {withCollaboration} from './collab.js'

type Photo = {id:string;avatar:boolean;scope:string;source?:string}

test('6.4–6.5 双谱三角色照片管理、可见范围和撤回', {timeout:120000}, async t => {
  const root = await mkdtemp(join(tmpdir(), 'genealogy-album-'))
  const storage = new PhotoStorage(root)
  const {admin,call,login,owner,guest,family,path,base} = await withCollaboration(t, {storage, review:async()=>true})
  t.after(() => rm(root, {recursive:true, force:true}))
  const editor = await login('photo-editor')
  const other = await call('families', guest.token, {name:family.name, requestId:'other'})
  await admin.query(`INSERT INTO family_members(family_id,account_id,role)
    VALUES ($1,$2,'editor'),($1,$3,'member'),($4,$5,'member')`,
    [family.id,editor.accountId,guest.accountId,other.id,owner.accountId])
  const otherPath = 'families/' + other.id
  const add = (p:string, token:string, version:number, name:string) => call(p+'/commands', token,
    {version,requestId:'create-'+version,cmd:{type:'add',input:{adult:true,life:'在世',sex:'未注明',name}}})
  await add(path, owner.token, 1, '测试甲')
  await add(path, owner.token, 2, '测试乙')
  await add(otherPath, guest.token, 1, '测试甲')
  const photos = path+'/people/0/photos'
  const otherPhotos = otherPath+'/people/0/photos'
  const secondPerson = path+'/people/1/photos'
  const card = async (token:string) => (await call(path, token)).people[0]
  const ids = (items:Photo[]) => items.map(item => item.id)
  const jpeg = await sharp({create:{width:360,height:240,channels:3,background:'#884411'}}).jpeg().toBuffer()
  let serial = 0
  async function upload(p:string, token:string, version:number, quantity:number, scope:string) {
    const batch = await call(p+'/batches', token, {
      version,requestId:'add-'+(++serial),quantity,scope,source:'family',confirmed:true,profile:1
    })
    assert.equal(batch.complete, false)
    const url = p+'/batches/'+batch.batch
    for (let slot=0; slot<quantity; slot++) {
      const body = new FormData()
      body.append('photo', new Blob([new Uint8Array(jpeg)], {type:'image/jpeg'}), 'example.jpg')
      const res = await fetch(base+'/v1/'+url+'/'+slot, {method:'POST',headers:{Authorization:'Bearer '+token},body})
      assert.equal(res.status, 200, await res.text())
    }
    return url
  }
  async function image(p:string, token:string, id:string, expected:number) {
    for (const size of ['thumb','preview']) {
      const res = await fetch(base+'/v1/'+p+'/'+id+'/'+size,{headers:{Authorization:'Bearer '+token}})
      assert.equal(res.status, expected, p+'/'+size)
      assert.equal(res.headers.get('cache-control'), 'no-store')
      if (expected === 200) {
        assert.equal(res.headers.get('content-type'), 'image/jpeg')
        assert.equal(res.headers.get('x-content-type-options'), 'nosniff')
        const info = await sharp(Buffer.from(await res.arrayBuffer())).metadata()
        assert.deepEqual([info.format,info.width], ['jpeg',size==='thumb' ? 240 : 360])
      } else {
        assert.notEqual(res.headers.get('content-type'), 'image/jpeg')
        await res.arrayBuffer()
      }
    }
  }
  assert.deepEqual(await call(photos,owner.token), {version:1,photos:[]})
  const batch = await upload(photos,editor.token,1,3,'editors')
  const album = await call(batch+'/finish',editor.token,{})
  assert.equal(album.photos.length, 3)
  const [a,b,c] = album.photos.map((item:Photo)=>item.id)
  const separate = await upload(otherPhotos,guest.token,1,1,'members')
  const otherAlbum = await call(separate+'/finish',guest.token,{})
  const otherId = otherAlbum.photos[0].id
  let version = album.version
  async function manage(action:object, token=owner.token) {
    const updated = await call(photos+'/manage',token,{version,action})
    assert.equal(updated.version, version+1)
    version = updated.version
    return updated.photos as Photo[]
  }
  await t.test('同名谱与同谱不同人物隔离，普通成员不能管理或读取受限照片', async () => {
    assert.equal(album.photos[0].source, 'family')
    assert.deepEqual(await call(photos,owner.token), album)
    assert.deepEqual((await call(photos,guest.token)).photos, [])
    await image(photos,owner.token,a,200)
    await image(photos,guest.token,a,404)
    await image(otherPhotos,guest.token,a,404)
    await image(secondPerson,owner.token,a,404)
    await call(secondPerson+'/manage',owner.token,{version:1,action:{type:'avatar',id:a}},404)
    await call(photos+'/manage',owner.token,{version,action:{type:'delete',id:otherId}},404)
    for (const action of [{type:'avatar',id:a},{type:'delete',id:a},{type:'order',ids:[b,c,a]},
      {type:'scope',id:a,scope:'members',confirmed:true},{type:'revoke'}]) {
      await call(photos+'/manage',guest.token,{version,action},403)
    }
    await call(otherPhotos+'/manage',owner.token,{version:otherAlbum.version,action:{type:'delete',id:otherId}},403)
    await image(otherPhotos,owner.token,otherId,200)
  })
  await t.test('排序必须提交完整排列，切换头像只保留一个，旧版本不能覆盖', async () => {
    for (const list of [[a,b],[a,a,b],[a,c,otherId]]) {
      await call(photos+'/manage',owner.token,{version,action:{type:'order',ids:list}},400)
    }
    assert.deepEqual(ids(await manage({type:'order',ids:[c,a,b]},editor.token)), [c,a,b])
    await call(photos+'/manage',editor.token,{version:album.version,action:{type:'delete',id:a}},409)
    await manage({type:'avatar',id:b})
    const changed = await manage({type:'avatar',id:a},editor.token)
    assert.deepEqual(ids(changed.filter(item=>item.avatar)), [a])
    assert.equal((await card(editor.token)).avatar, a)
    assert.equal((await card(guest.token)).avatar, undefined)
  })
  await t.test('扩大范围需重新确认，缩小范围立即阻止头像及旧图片地址，姓名保留', async () => {
    const widen = {type:'scope',id:a,scope:'members'}
    await call(photos+'/manage',owner.token,{version,action:widen},400)
    await manage({...widen,confirmed:true})
    assert.deepEqual((await call(photos,guest.token)).photos, [{id:a,scope:'members',avatar:true}])
    assert.equal((await card(guest.token)).avatar, a)
    await image(photos,guest.token,a,200)
    await manage({type:'scope',id:a,scope:'editors'},editor.token)
    await image(photos,guest.token,a,404)
    const profile = await card(guest.token)
    assert.equal(profile.avatar, undefined)
    assert.equal(profile.name, '测试甲')
    const events = await admin.query(`SELECT scope,account_id FROM photo_scope_events
      WHERE family_id=$1 AND photo_id=$2 ORDER BY photo_version`, [family.id,a])
    assert.deepEqual(events.rows, [{scope:'members',account_id:owner.accountId},{scope:'editors',account_id:editor.accountId}])
  })
  await t.test('删除头像只移除选中照片，顺序连续，已失去成员权限的账号不能再取图', async () => {
    assert.deepEqual(ids(await manage({type:'delete',id:a})), [c,b])
    await cleanPhotos(admin,storage)
    assert.equal((await readdir(root)).length, 6)
    await image(photos,owner.token,a,404)
    assert.equal((await card(owner.token)).avatar, undefined)
    const positions = await admin.query(`SELECT position FROM person_photos
      WHERE family_id=$1 AND state='visible' ORDER BY position`, [family.id])
    assert.deepEqual(positions.rows, [{position:0},{position:1}])
    await manage({type:'scope',id:c,scope:'members',confirmed:true})
    await manage({type:'avatar',id:c})
    await image(photos,guest.token,c,200)
    await call(path+'/members',owner.token,{version:(await call(path,owner.token)).version,
      requestId:'remove',accountId:guest.accountId,role:'removed'})
    await image(photos,guest.token,c,403)
    await call(photos,guest.token,undefined,403)
  })
  await t.test('撤回同时取消未发布批次、清理两种文件、保留日志和另一谱的照片', async () => {
    const pending = await upload(photos,editor.token,version,1,'members')
    assert.deepEqual(await manage({type:'revoke'}), [])
    await call(pending+'/finish',editor.token,{},410)
    await cleanPhotos(admin,storage)
    const items = await admin.query(`SELECT state,cleaned_at,avatar FROM person_photos WHERE family_id=$1`, [family.id])
    assert.equal(items.rowCount, 4)
    assert.ok(items.rows.every(row=>row.state==='retired' && row.cleaned_at && !row.avatar))
    const uncommitted = await admin.query('SELECT state FROM photo_batches WHERE id=$1',[pending.split('/').pop()])
    assert.equal(uncommitted.rows[0].state, 'cancelled')
    assert.equal((await readdir(root)).length, 2)
    await image(photos,editor.token,c,404)
    await image(otherPhotos,guest.token,otherId,200)
    const profile = await card(owner.token)
    assert.equal(profile.name, '测试甲')
    assert.equal(profile.avatar, undefined)
    const logs = await admin.query(`SELECT action,target_type,target_version FROM operation_logs
      WHERE family_id=$1 AND action IN ('photo.avatar','photo.delete','photo.order','photo.scope','photo.revoke')
      ORDER BY id`, [family.id])
    assert.deepEqual(logs.rows.map(row=>row.action), ['photo.order','photo.avatar','photo.avatar','photo.scope',
      'photo.scope','photo.delete','photo.scope','photo.avatar','photo.revoke'])
    for (const row of logs.rows) {
      assert.equal(row.target_type, ['photo.order','photo.revoke'].includes(row.action) ? 'person' : 'person_photo')
      assert.ok(Number(row.target_version)>1)
    }
    assert.equal(Number(logs.rows.at(-1).target_version), version)
  })
  await t.test('修谱权降级后恢复不能复用旧批次，其他人已授权的照片保留',async()=>{
    const pending=await upload(photos,editor.token,version,1,'editors')
    for (const role of ['member','editor']) {
      await call(path+'/members',owner.token,{version:(await call(path,owner.token)).version,
        requestId:'change-'+role,accountId:editor.accountId,role})
      await call(pending+'/finish',editor.token,{},role==='member'?403:410)
    }
    assert.deepEqual((await call(photos,editor.token)).photos,[])
    await image(otherPhotos,guest.token,otherId,200)
  })
  await t.test('改为待考会撤销照片，重新确认在世后旧授权不会恢复',async()=>{
    const edit=async(life:string)=>call(otherPath+'/commands',guest.token,{
      version:(await call(otherPath,guest.token)).version,requestId:'life-'+(life==='待考'?1:2),
      cmd:{type:'edit',id:0,confirmPhotoLoss:true,input:{adult:true,life,sex:'未注明',name:'测试甲'}}})
    await call(otherPath+'/commands',guest.token,{
      version:(await call(otherPath,guest.token)).version,requestId:'unconfirmed',
      cmd:{type:'edit',id:0,input:{adult:true,life:'待考',sex:'未注明'}}},400)
    await image(otherPhotos,guest.token,otherId,200)
    await edit('待考')
    await call(otherPhotos,guest.token,undefined,404)
    await call(otherPhotos+'/batches',guest.token,{},404)
    await image(otherPhotos,guest.token,otherId,404)
    await edit('在世')
    assert.deepEqual((await call(otherPhotos,guest.token)).photos,[])
    await image(otherPhotos,guest.token,otherId,404)
    await cleanPhotos(admin,storage)
    assert.deepEqual(await readdir(root),[])
  })
})
