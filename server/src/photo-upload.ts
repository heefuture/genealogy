import multipart from '@fastify/multipart'
import {randomUUID} from 'node:crypto'
import type {FastifyInstance, FastifyRequest} from 'fastify'
import type {Pool,PoolClient} from 'pg'
import {ApiError} from './errors.js'
import {invalid,object,transaction} from './families.js'
import type {Authenticate} from './invites.js'
import {album,albumPath,missing,resolveOwner,stale,type Owner,type PhotoOptions} from './photos.js'
import {MAX_PHOTO_BYTES} from './photo-storage.js'

const path = albumPath+'/batches'
function expired():never { throw new ApiError(410,'BATCH_EXPIRED','本次上传已失效，请重新选择') }
function unavailable():never { throw new ApiError(503,'REVIEW_UNAVAILABLE','照片检查服务尚未就绪') }
function busy():never { throw new ApiError(429,'PHOTO_LIMIT','照片处理繁忙，请稍后重试') }

async function begin(db:PoolClient,o:Owner,raw:unknown) {
  const {version,profile,quantity,scope,source,confirmed,requestId} =
    object(raw,['version','profile','quantity','scope','source','confirmed','requestId'])
  if (confirmed!==true || !['self','family','archive'].includes(String(source)) || typeof source!=='string'
    || (scope!=='editors' && scope!=='members')) invalid('请先核实所有出镜人的照片展示授权')
  if (typeof quantity!=='number' || !Number.isInteger(quantity) || quantity<1 || quantity>9) invalid('每人最多 9 张照片')
  if (typeof requestId!=='string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(requestId)) invalid()
  const prior = (await db.query(`SELECT *,expires_at<=now() AS expired FROM photo_batches
    WHERE account_id=$1 AND request_id=$2`,[o.account,requestId])).rows[0]
  if (prior) {
    if (prior.family_id!==o.family || prior.person_id!==o.person ||
      Number(prior.album_version)!==version || Number(prior.person_version)!==profile ||
      prior.scope!==scope || prior.source!==source || prior.quantity!==quantity) stale()
    if (prior.state==='complete') return {batch:prior.id,complete:true}
    if (prior.state!=='pending' || prior.expired) expired()
  }
  if (version!==o.version || profile!==o.profile) stale()
  if (prior) return {batch:prior.id,complete:false}
  const count=(await album(db,o)).photos.length
  if (count+quantity>9) invalid('每人最多 9 张照片，请减少选择数量')
  const {rows:[rate]}=await db.query(`SELECT count(*) AS recent,
    count(*) FILTER (WHERE state='pending' AND expires_at>now()) AS active FROM photo_batches
    WHERE account_id=$1 AND consent_at>now()-interval '10 minutes'`,[o.account])
  if (+rate.recent>=50 || +rate.active>=3) busy()
  const batch=randomUUID()
  await db.query(`INSERT INTO photo_batches
    (id,family_id,person_id,account_id,request_id,album_version,person_version,quantity,source,scope)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [batch,o.family,o.person,o.account,requestId,version,profile,quantity,source,scope])
  await db.query(`INSERT INTO person_photos(family_id,person_id,batch_id,slot,storage_key,scope)
    SELECT $1,$2,$3,i,gen_random_uuid(),$5 FROM generate_series(0,$4::int-1) AS i`,
    [o.family,o.person,batch,quantity,scope])
  return {batch,complete:false}
}

async function grant(db:PoolClient,o:Owner,req:FastifyRequest,mode:'upload'|'finish'|'cancel') {
  const {batch}=object(req.params)
  if (typeof batch!=='string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(batch)) invalid()
  const {rows:[b]}=await db.query(`SELECT *,expires_at<=clock_timestamp() AS expired FROM photo_batches
    WHERE id=$1 AND account_id=$2 AND family_id=$3 AND person_id=$4 FOR UPDATE`,
    [batch,o.account,o.family,o.person])
  if (!b) missing()
  if (mode==='cancel' || (mode==='finish' && b.state==='complete')) return b
  if (b.state!=='pending' || b.expired) expired()
  if (+b.album_version!==o.version || +b.person_version!==o.profile) stale()
  return b
}

async function receive(req:FastifyRequest) {
  let bytes:Buffer|undefined
  try {
    for await (const part of req.parts()) {
      if (bytes || part.type!=='file' || part.fieldname!=='photo') invalid()
      bytes=await part.toBuffer()
      if (part.file.truncated || bytes.length>MAX_PHOTO_BYTES) throw new Error('too large')
    }
  } catch (e) {
    if (e instanceof ApiError) throw e
    throw new ApiError(413,'INVALID_UPLOAD','每次仅能传一张不超过 8 MB 的照片')
  }
  return bytes ?? invalid('请选择照片')
}

export async function reviewPhoto(review:PhotoOptions['review'],preview:Buffer,timeout=8000) {
  if (!review) unavailable()
  const controller=new AbortController()
  let timer:NodeJS.Timeout|undefined
  try {
    const deadline=new Promise<never>((_,reject)=>{
      timer=setTimeout(()=>{controller.abort();reject(new Error('timeout'))},timeout)
    })
    const passed=await Promise.race([review(preview,controller.signal),deadline])
    if (passed!==true) throw new ApiError(422,'REVIEW_FAILED','照片未通过内容检查，请重新选择')
  } catch (e) {
    if (e instanceof ApiError) throw e
    throw new ApiError(503,'REVIEW_TIMEOUT','照片检查未完成，请稍后重试')
  } finally { clearTimeout(timer) }
}

export async function bumpAlbum(db:PoolClient,o:Owner) {
  await db.query('UPDATE persons SET photo_version=photo_version+1 WHERE family_id=$1 AND id=$2',[o.family,o.person])
  await db.query('UPDATE families SET version=version+1,graph_version=graph_version+1 WHERE id=$1',[o.family])
  return album(db,{...o,version:o.version+1})
}

export function registerUploads(app:FastifyInstance,pool:Pool,authenticate:Authenticate,
  options:PhotoOptions,sweep:()=>Promise<void>) {
  // Scope multipart parsing to these routes. JSON endpoints retain their 16 KiB limit.
  app.register(async api=>{
    await api.register(multipart,{limits:{files:1,fields:0,parts:2,fileSize:MAX_PHOTO_BYTES+1}})
    let running=0
    api.post(path,async req=>{
      const account=await authenticate(req)
      return transaction(pool,true,async db=>{
        const o=await resolveOwner(db,req,account,true)
        if (!options.review) unavailable()
        return begin(db,o,req.body)
      })
    })
    api.post(path+'/:batch/:slot',async req=>{
      const account=await authenticate(req)
      const slot=object(req.params).slot
      if (typeof slot!=='string' || !/^[0-8]$/.test(slot)) invalid()
      const lookup=async (db:PoolClient)=>{
        const o=await resolveOwner(db,req,account,true)
        const b=await grant(db,o,req,'upload')
        const {rows:[row]}=await db.query('SELECT id,state,storage_key FROM person_photos WHERE batch_id=$1 AND slot=$2',
          [b.id,Number(slot)])
        return row ?? missing()
      }
      // Never hold a transaction open while waiting for a device, decoder or reviewer.
      await transaction(pool,true,lookup)
      if (running>=2) busy()
      running++
      try {
        const images=await options.storage.prepare(await receive(req))
        await reviewPhoto(options.review,images.preview)
        await transaction(pool,true,async db=>{
          const file=await lookup(db)
          if (file.state==='checked') return
          if (file.state!=='reserved') stale()
          // A process crash may have left uncommitted bytes at this reserved key.
          await options.storage.remove(file.storage_key)
          await options.storage.put(file.storage_key,images)
          await db.query("UPDATE person_photos SET state='checked',reviewed_at=now() WHERE id=$1",[file.id])
        })
        return {checked:true}
      } finally { running-- }
    })
    api.post(path+'/:batch/finish',async req=>{
      const account=await authenticate(req)
      return transaction(pool,true,async db=>{
        const o=await resolveOwner(db,req,account,true)
        const b=await grant(db,o,req,'finish')
        if (b.state==='complete') return album(db,o)
        const count=(await album(db,o)).photos.length
        if (count+b.quantity>9) stale()
        const result=await db.query(`UPDATE person_photos SET position=slot+$2::int,state='visible'
          WHERE batch_id=$1 AND state='checked'`,[b.id,count])
        if (result.rowCount!==b.quantity) invalid('还有照片未完成检查，本次未发布')
        await db.query("UPDATE photo_batches SET state='complete' WHERE id=$1",[b.id])
        await db.query(`INSERT INTO operation_logs(family_id,account_id,action,target_type,target_id,target_version)
          VALUES ($1,$2,'photo.upload','person',$3,$4)`,[o.family,o.account,o.person,o.version+1])
        return bumpAlbum(db,o)
      })
    })
    api.post(path+'/:batch/cancel',async req=>{
      const account=await authenticate(req)
      await transaction(pool,true,async db=>{
        const o=await resolveOwner(db,req,account,true)
        const b=await grant(db,o,req,'cancel')
        if (b.state==='complete') stale()
        if (b.state!=='pending') return
        await db.query("UPDATE photo_batches SET state='cancelled' WHERE id=$1",[b.id])
        await db.query("UPDATE person_photos SET state='retired',retired_at=now() WHERE batch_id=$1",[b.id])
      })
      await sweep()
      return {cancelled:true}
    })
  })
}
