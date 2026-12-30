import type {FastifyInstance,FastifyRequest} from 'fastify'
import type {Pool,PoolClient} from 'pg'
import {ApiError} from './errors.js'
import {access,forbidden,id,invalid,object,transaction} from './families.js'
import type {Authenticate} from './invites.js'
import {reviewService} from './photo-review.js'
import {PhotoStorage} from './photo-storage.js'

export type PhotoOptions = {
  storage:PhotoStorage
  review?:(preview:Buffer, signal:AbortSignal)=>Promise<boolean>
}
export function photoOptions(env:NodeJS.ProcessEnv,host:string):PhotoOptions {
  const storage = new PhotoStorage(env.PHOTO_DIR || './private/photos')
  const mode = env.PHOTO_REVIEW || 'disabled'
  if (mode === 'disabled') return {storage}
  if (mode === 'service') return {storage,review:reviewService(env)}
  if (mode !== 'local-fixtures' || env.NODE_ENV === 'production' || host !== '127.0.0.1') {
    throw new Error('Invalid photo review settings')
  }
  return {storage,review:async()=>true}
}

export const albumPath = '/v1/families/:id/people/:index/photos'
export type Owner = {family:string;person:string;account:string;editor:boolean;version:number;profile:number}
export function missing():never { throw new ApiError(404,'NO_PHOTO','照片已不可用') }
export function stale():never { throw new ApiError(409,'PHOTO_CHANGED','照片或资料已变更，请刷新后重新核对') }

export async function resolveOwner(db:PoolClient,request:FastifyRequest,account:string,write:boolean):Promise<Owner> {
  const params = object(request.params)
  const family = id(params.id)
  const index = params.index
  if (typeof index!=='string' || !/^(0|[1-9]\d{0,9})$/.test(index) || Number(index)>=2147483647) invalid()
  const auth = await access(db,family,account,write)
  const editor = auth.role!=='member'
  if (write && !editor) forbidden()
  const {rows:[p]} = await db.query(`SELECT id,photo_version,version FROM public.persons
    WHERE family_id=$1 AND person_no=$2 AND life<>'unknown'
      AND withdrawn_at IS NULL AND hidden_at IS NULL AND adult_confirmed_at IS NOT NULL`,[family,Number(index)+1])
  if (!p) missing()
  return {family,person:p.id,account,editor,version:Number(p.photo_version),profile:Number(p.version)}
}

export async function album(db:PoolClient,o:Owner) {
  const {rows} = await db.query(`SELECT p.id,p.scope,p.avatar,b.source FROM public.person_photos p
    JOIN public.photo_batches b ON p.batch_id=b.id
    WHERE p.family_id=$1 AND p.person_id=$2 AND p.state='visible' AND b.state='complete'
      AND ($3 OR p.scope='members') ORDER BY p.position`,[o.family,o.person,o.editor])
  return {version:o.editor ? o.version : 0,
    photos:rows.map(({id,scope,avatar,source})=>({id,scope,avatar,...(o.editor?{source}:{})}))}
}

// Only committed tombstones may be deleted. Interrupted or failed jobs are retried.
export async function cleanPhotos(pool:Pool,storage:PhotoStorage) {
  await pool.query(`WITH expired AS (
      UPDATE public.photo_batches SET state='cancelled'
      WHERE state='pending' AND expires_at<=now() RETURNING id)
    UPDATE public.person_photos SET state='retired',retired_at=now()
      WHERE batch_id IN (SELECT id FROM expired) AND state IN ('reserved','checked')`)
  const {rows} = await pool.query(`SELECT id,storage_key FROM public.person_photos
    WHERE state='retired' AND cleaned_at IS NULL ORDER BY retired_at LIMIT 100`)
  for (const row of rows) {
    try {
      await storage.remove(row.storage_key)
      await pool.query('UPDATE public.person_photos SET cleaned_at=now() WHERE id=$1',[row.id])
    } catch { console.warn('Photo cleanup will retry') }
  }
}

export function registerPhotos(app:FastifyInstance,pool:Pool,authenticate:Authenticate,options:PhotoOptions) {
  const {storage} = options
  let job:Promise<void> | undefined
  function sweep() {
    return job ??= cleanPhotos(pool,storage).catch(()=>console.warn('Photo cleanup unavailable'))
      .finally(()=>{job=undefined})
  }
  const timer = setInterval(sweep,60_000)
  timer.unref()
  app.addHook('onClose',async()=>{clearInterval(timer);await job})
  app.get(albumPath,async request=>{
    const account=await authenticate(request)
    return transaction(pool,false,async db=>album(db,await resolveOwner(db,request,account,false)))
  })
  app.get(albumPath+'/:photo/:size',async (request,reply)=>{
    const account=await authenticate(request)
    const {photo,size}=object(request.params)
    if (size!=='thumb' && size!=='preview') missing()
    const key = await transaction(pool,false,async db=>{
      const o=await resolveOwner(db,request,account,false)
      const {rows:[row]}=await db.query(`SELECT p.storage_key FROM public.person_photos p
        JOIN public.photo_batches b ON p.batch_id=b.id
        WHERE p.family_id=$1 AND p.person_id=$2 AND p.id=$3
          AND p.state='visible' AND b.state='complete' AND ($4 OR p.scope='members')`,
        [o.family,o.person,id(photo),o.editor])
      return row?.storage_key ?? missing()
    })
    return reply.header('X-Content-Type-Options','nosniff').type('image/jpeg').send(await storage.read(key,size))
  })
  return sweep
}
