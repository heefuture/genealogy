import {randomUUID} from 'node:crypto'
import type {FastifyInstance,FastifyRequest} from 'fastify'
import type {Pool,PoolClient} from 'pg'
import {access,transaction,forbidden,id,invalid,object} from './families.js'
import type {Authenticate} from './invites.js'
import {ApiError} from './errors.js'
import {assess,content,fields,type MemoryText,type Reviewer} from './memory-review.js'

type Ref={article:string;version:number}
type Edition=Ref & MemoryText & {state:string;base:number|null}
type Session={db:PoolClient;family:string;account:string;role:string}
const columns='article,version,kind,title,body AS text,source,branch,first_gen AS start,event_year AS year,note,state,base_version AS base'
const inDraft="state NOT IN ('published','archived')"
const visible="(state='published' OR (state<>'archived' AND ($4::text='owner' OR ($4='editor' AND author_id=$5))))"
function gone():never {throw new ApiError(410,'MEMORY_GONE','内容已更新、撤下或不可见，请返回列表核对')}
function conflict():never {throw new ApiError(409,'MEMORY_CHANGED','记录已有变动，请重新打开核对')}
function ref(body:unknown):Ref {
  const {article,version}=object(body,['article','version'])
  if(typeof article!=='string' || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(article) ||
    typeof version!=='number' || !Number.isSafeInteger(version) || version<1 || version>2147483647) invalid()
  return {article,version}
}
function key(value:unknown) {
  if(typeof value!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(value)) invalid()
  return value
}
async function log(s:Session,action:string,r:Ref) {
  await s.db.query(`INSERT INTO operation_logs(family_id,account_id,action,target_type,target_id,target_version)
    SELECT family_id,$4,$5,'memory',id,version FROM memory_editions WHERE family_id=$1 AND article=$2 AND version=$3`,
    [s.family,r.article,r.version,s.account,'memory.'+action])
}
async function read(s:Session,r:Ref):Promise<Edition> {
  const {rows:[item]}=await s.db.query<Edition>(`SELECT ${columns} FROM memory_editions
    WHERE family_id=$1 AND article=$2 AND version=$3 AND ${visible}`,[s.family,r.article,r.version,s.role,s.account])
  return item??gone()
}
function textOf(e:MemoryText):MemoryText {
  const {kind,title,text,branch,start,note,source,year}=e
  return {kind,title,text,branch,start,note,source,year}
}
async function list(s:Session,input:unknown,featured=false) {
  const {kind,query,offset}=object(input,['kind','query','offset'])
  if (typeof kind!=='string' || !['全部','家训','字辈','大事记','草稿'].includes(kind) ||
      typeof offset!=='number'||!Number.isSafeInteger(offset)||offset<0) invalid()
  const q=content(query,60)
  if (kind==='草稿' && s.role==='member') forbidden()
  const {rows}=await s.db.query<Edition>(`SELECT ${columns} FROM memory_editions
    WHERE family_id=$1 AND
      CASE WHEN $2='草稿' THEN ${inDraft} AND ($3::boolean OR author_id=$4)
        ELSE state='published' AND ($2='全部' OR kind=$2) END
      AND strpos(lower(concat_ws(' ',title,body,note,source,branch,first_gen,event_year)),lower($5))>0
    ORDER BY CASE WHEN $2='草稿' THEN created_at END DESC,
      CASE kind WHEN '家训' THEN 0 WHEN '字辈' THEN 1 ELSE 2 END,
      CASE WHEN kind='大事记' THEN NULLIF(event_year,'')::int END ASC NULLS LAST,
      published_at DESC,id DESC LIMIT 21 OFFSET $6`,[s.family,kind,s.role==='owner',s.account,q,offset])
  const items=rows.slice(0,featured?1:20).map(e=>({...e,text:Array.from(e.text).slice(0,70).join('')}))
  return {items,more:rows.length>20,role:s.role}
}
async function insert(s:Session,r:Ref,f:MemoryText,author:string,base:number|null,request:string|null,state='draft') {
  await s.db.query(`INSERT INTO memory_editions
    (family_id,article,version,base_version,author_id,saved_by,request_id,kind,title,body,source,
      branch,first_gen,event_year,note,state) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
    [s.family,r.article,r.version,base,author,s.account,request,f.kind,f.title,f.text,f.source,
      f.branch,f.start,f.year,f.note,state])
}
async function save(s:Session,input:unknown) {
  if(s.role==='member') forbidden()
  const b=object(input,['target','published','fields','requestId'])
  const request=key(b.requestId), f=fields(b.fields)
  const prior=b.target===null?null:ref(b.target)
  const {rows:[duplicate]}=await s.db.query(`SELECT article,version FROM memory_editions
    WHERE family_id=$1 AND saved_by=$2 AND request_id=$3`,[s.family,s.account,request])
  if(duplicate) {
    const e=await read(s,duplicate)
    if(JSON.stringify(f)!==JSON.stringify(textOf(e)) || (prior?
       e.article!==prior.article||e.version!==prior.version+1:e.version!==1)) conflict()
    return e
  }
  const next={article:prior?.article??randomUUID(),version:(prior?.version??0)+1}
  let base:number|null=null, author=s.account
  if(prior) {
    const old=await read(s,prior)
    if(old.kind!==f.kind || (old.state==='published')!==b.published) conflict()
    if(old.state==='published') {
      const pending=await s.db.query(`SELECT 1 FROM memory_editions WHERE family_id=$1 AND article=$2 AND ${inDraft}`,
        [s.family,prior.article])
      if(pending.rowCount) throw new ApiError(409,'REVISION_EXISTS','已有修订草稿，请从草稿中续写或联系管理员')
      base=old.version
    } else {
      base=old.base
      const {rows:[row]}=await s.db.query(`UPDATE memory_editions SET state='archived'
        WHERE family_id=$1 AND article=$2 AND version=$3 RETURNING author_id`,[s.family,prior.article,prior.version])
      author=row.author_id
    }
  }
  await insert(s,next,f,author,base,request)
  await log(s,'save',next)
  return read(s,next)
}

async function archive(s:Session,r:Ref) {
  await s.db.query("UPDATE memory_editions SET state='archived' WHERE family_id=$1 AND article=$2 AND version=$3",
    [s.family,r.article,r.version])
}
async function publish(s:Session,r:Ref) {
  if(s.role!=='owner') forbidden()
  const e=await read(s,r)
  if(e.state==='published') return e
  if(e.state!=='passed') invalid('须先通过此版本的内容检查')
  if(e.base!==null) {
    const old={article:r.article,version:e.base}
    if((await read(s,old)).state!=='published') conflict()
    await archive(s,old)
  }
  await s.db.query(`UPDATE memory_editions SET state='published',published_at=now(),approved_by=$4
    WHERE family_id=$1 AND article=$2 AND version=$3`,[s.family,r.article,r.version,s.account])
  await log(s,'publish',r)
  return read(s,r)
}
async function withdraw(s:Session,r:Ref) {
  if(s.role!=='owner') forbidden()
  const e=await read(s,r)
  if(e.state!=='published') conflict()
  const {rows}=await s.db.query(`SELECT ${columns},author_id FROM memory_editions
    WHERE family_id=$1 AND article=$2 AND state<>'archived' ORDER BY version`,[s.family,r.article])
  const next={article:r.article,version:rows[rows.length-1].version+1}
  await archive(s,r)
  // Retain unfinished work separately, invalidating its check and all old action links.
  if(rows[1]) {
    await archive(s,rows[1])
    await insert(s,{article:randomUUID(),version:1},rows[1],rows[1].author_id,null,null)
  }
  await insert(s,next,e,rows[0].author_id,null,null,'withdrawn')
  await log(s,'withdraw',r)
  return read(s,next)
}

async function report(s:Session,input:unknown) {
  const b=object(input,['target','category','reason','requestId'])
  const r=ref(b.target),reason=content(b.reason,160,true),request=key(b.requestId)
  if(!['内容有误','涉及隐私','其他举报'].includes(b.category as string)) invalid()
  if ((await read(s,r)).state!=='published') gone()
  const args=[s.family,r.article,r.version,s.account,request,b.category,reason]
  const inserted=await s.db.query(`INSERT INTO memory_feedback(family_id,article,version,reporter,request_id,category,reason)
    VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING`,args)
  if(!inserted.rowCount) {
    const match=await s.db.query(`SELECT 1 FROM memory_feedback WHERE family_id=$1 AND article=$2 AND version=$3
      AND reporter=$4 AND request_id=$5 AND category=$6 AND reason=$7`,args)
    if(!match.rowCount) conflict()
  } else await log(s,'report',r)
  return {ok:true}
}
async function inbox(s:Session,input:unknown) {
  if(s.role!=='owner') forbidden()
  const {offset}=object(input,['offset'])
  if(typeof offset!=='number'||!Number.isSafeInteger(offset)||offset<0) invalid()
  const {rows}=await s.db.query(`SELECT f.id,f.article,f.version,f.category,f.reason,e.title,
      e.state='published' AS current FROM memory_feedback f JOIN memory_editions e USING(family_id,article,version)
    WHERE f.family_id=$1 AND f.closed_at IS NULL ORDER BY f.id DESC LIMIT 21 OFFSET $2`,[s.family,offset])
  return {items:rows.slice(0,20),more:rows.length>20}
}
async function resolve(s:Session,input:unknown) {
  if(s.role!=='owner') forbidden()
  const b=object(input,['id','target'])
  const r=ref(b.target)
  const result=await s.db.query(`UPDATE memory_feedback SET closed_at=now(),closed_by=$5
    WHERE family_id=$1 AND article=$2 AND version=$3 AND id=$4 AND closed_at IS NULL`,
    [s.family,r.article,r.version,id(b.id),s.account])
  if(!result.rowCount) conflict()
  await log(s,'resolve',r)
  return {ok:true}
}

export function registerMemories(app:FastifyInstance,pool:Pool,authenticate:Authenticate,review?:Reviewer) {
  const path='/v1/families/:id/memories'
  async function run<T>(req:FastifyRequest,write:boolean,fn:(s:Session)=>Promise<T>) {
    const account=await authenticate(req)
    const family=id(object(req.params).id)
    return transaction(pool,write,async db=>{
      const {role}=await access(db,family,account,write)
      return fn({db,family,role,account})
    })
  }
  app.get(path+'/featured',req=>run(req,false,async s=>{
    const {items}=await list(s,{kind:'全部',query:'',offset:0},true)
    return {entry:items[0]??null,role:s.role}
  }))
  app.post(path+'/list',req=>run(req,false,s=>list(s,req.body)))
  app.post(path+'/read',req=>run(req,false,async s=>({entry:await read(s,ref(req.body)),role:s.role})))
  app.post(path+'/save',req=>run(req,true,s=>save(s,req.body)))
  app.post(path+'/publish',req=>run(req,true,s=>publish(s,ref(req.body))))
  app.post(path+'/withdraw',req=>run(req,true,s=>withdraw(s,ref(req.body))))
  app.post(path+'/report',req=>run(req,true,s=>report(s,req.body)))
  app.post(path+'/inbox',req=>run(req,false,s=>inbox(s,req.body)))
  app.post(path+'/resolve',req=>run(req,true,s=>resolve(s,req.body)))
  app.post(path+'/check',async req=>{
    const r=ref(req.body)
    const draft=async(s:Session)=>{
      if(s.role==='member') forbidden()
      const e=await read(s,r)
      if(e.state==='published'||e.state==='passed') conflict()
      return e
    }
    const entry=await run(req,false,draft)
    // No DB locks across the network. Check the session, role and exact edition again on return.
    const result=await assess(textOf(entry),review)
    if(result==='unavailable') throw new ApiError(409,'REVIEW_DISABLED','检查服务未配置，草稿已保留')
    return run(req,true,async s=>{
      await draft(s)
      await s.db.query(`UPDATE memory_editions SET state=$4,checked_at=now()
        WHERE family_id=$1 AND article=$2 AND version=$3`,[s.family,r.article,r.version,result])
      await log(s,'check.'+result,r)
      return read(s,r)
    })
  })
}
