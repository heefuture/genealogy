import {createHash,randomBytes} from 'node:crypto'
import type {FastifyInstance,FastifyRequest} from 'fastify'
import type {Pool,PoolClient} from 'pg'
import {access,transaction,object,invalid,forbidden,id} from './families.js'
import type {Authenticate} from './invites.js'
import {ApiError} from './errors.js'

import {impact,processTarget,ensureClean} from './privacy-cleanup.js'

const path='/v1/families/:id/privacy'
const digest=(code:string)=>createHash('sha256').update(code).digest()
const receipt='id,kind,status,version,updated_at AS "updatedAt"'
function gone():never{throw new ApiError(410,'PRIVACY_UNAVAILABLE','申请或专用码不可用，请重新核对')}
function changed():never{throw new ApiError(409,'PRIVACY_CHANGED','资料或申请已变化，请刷新后重新核实')}
function note(value:unknown){
  if(typeof value!=='string'||!value.trim()||value.trim().length>100||/[\x00-\x1f]/.test(value.trim().replace(/\n/g,'')))
    invalid('请填写 1 至 100 字说明')
  const compact=value.normalize('NFKC').replace(/[\s.()‐-―−-]/g,'')
  if(/\d{11}|\S+@\S+/.test(compact))invalid('请勿填写联系方式或证件号码')
  return value.trim()
}
function number(value:unknown){
  if(typeof value!=='number'||!Number.isInteger(value)||value<1||value>2147483647)invalid('请核对谱号')
  return value
}
async function log(db:PoolClient,family:string,actor:string,action:string,target:string,version:number){
  await db.query(`INSERT INTO operation_logs(family_id,account_id,action,target_type,target_id,target_version)
    VALUES($1,$2,$3,$4,$5,$6)`,[family,actor,'privacy.'+action,action==='code'?'privacy_code':'privacy_request',target,version])
}
async function person(db:PoolClient,family:string,no:number){
  const {rows:[p]}=await db.query(`SELECT id,version,hidden_at FROM persons
    WHERE family_id=$1 AND person_no=$2 AND withdrawn_at IS NULL`,[family,no])
  return p??gone()
}

async function submit(db:PoolClient,family:string,account:string|null,body:Record<string,unknown>,
  target:{id:string;version:string;hidden_at:Date|null},code:string|null=null){
  const {kind,requestId}=body
  if(kind!=='hide'&&kind!=='delete'&&kind!=='appeal')invalid()
  if(typeof requestId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(requestId))invalid()
  const text=note(body.note)
  if(account){
    const {rows:[old]}=await db.query(`SELECT ${receipt},note,person_id FROM privacy_requests
      WHERE family_id=$1 AND applicant=$2 AND request_id=$3`,[family,account,requestId])
    if(old){
      if(old.person_id!==target.id||old.kind!==kind||old.note!==text)changed()
      return {id:old.id,status:old.status}
    }
    const pending=await db.query(`SELECT 1 FROM privacy_requests WHERE family_id=$1 AND applicant=$2
      AND person_id=$3 AND kind=$4 AND status IN ('pending','verified','cleaning')`,[family,account,target.id,kind])
    if(pending.rowCount)invalid('已有同类申请，请查看进度')
    const recent=await db.query(`SELECT 1 FROM privacy_requests WHERE applicant=$1
      AND created_at>now()-interval '1 minute' LIMIT 10`,[account])
    if(recent.rows.length>=10)throw new ApiError(429,'RATE_LIMIT','请稍后再试')
  }
  if(target.hidden_at && kind==='hide' && account)invalid('此人资料已隐藏')
  const {rows:[row]}=await db.query(`INSERT INTO privacy_requests
    (family_id,person_id,applicant,kind,note,request_id,target_version,code_id)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id,status`,[family,target.id,account,kind,text,requestId,target.version,code])
  if(account)await log(db,family,account,'submit',row.id,1)
  return row
}

// A single-use code is pre-bound by the owner. No name, person number, note or family metadata
// is disclosed to its holder. Only the same code can retrieve its limited status receipt.
async function guest(db:PoolClient,raw:unknown){
  const b=object(raw,['code','kind','note','requestId'])
  if(typeof b.code!=='string'||!/^[A-Za-z0-9_-]{32}$/.test(b.code))gone()
  const {rows:[found]}=await db.query('SELECT family_id FROM privacy_codes WHERE digest=$1',[digest(b.code)])
  if(!found)gone()
  const family=found.family_id
  const locked=await db.query('SELECT 1 FROM families WHERE id=$1 AND dissolved_at IS NULL FOR UPDATE',[family])
  if(!locked.rowCount)gone()
  const {rows:[c]}=await db.query(`SELECT c.id,c.used_at,c.expires_at>now() AS valid,p.person_no FROM privacy_codes c
    JOIN persons p ON p.family_id=c.family_id AND p.id=c.person_id
    JOIN family_members m ON m.family_id=c.family_id AND m.account_id=c.issuer
    WHERE c.family_id=$1 AND c.digest=$2 AND c.revoked_at IS NULL
      AND (c.used_at IS NOT NULL OR (m.role='owner' AND m.status='active'))`,[family,digest(b.code)])
  if(!c)gone()
  if(c.used_at){
    const {rows:[r]}=await db.query(`SELECT id,status,request_id FROM privacy_requests WHERE code_id=$1
      AND updated_at>now()-interval '30 days'`,[c.id])
    if(!r || (b.kind!==undefined && r.request_id!==b.requestId))gone()
    return {id:r.id,status:r.status}
  }
  if(!c.valid||!b.kind)gone()
  const p=await person(db,family,c.person_no)
  const result=await submit(db,family,null,b,p,c.id)
  await db.query('UPDATE privacy_codes SET used_at=now() WHERE id=$1',[c.id])
  return result
}

type Session={db:PoolClient;family:string;account:string;owner:boolean}
async function issue(s:Session,raw:unknown){
  const {db,family,account}=s
  if(!s.owner)forbidden()
  const b=object(raw,['no','revoke'])
  const p=await person(db,family,number(b.no))
  await db.query(`UPDATE privacy_codes SET revoked_at=now() WHERE family_id=$1 AND person_id=$2
    AND used_at IS NULL AND revoked_at IS NULL`,[family,p.id])
  if(b.revoke===true)return {revoked:true}
  const code=randomBytes(24).toString('base64url')
  const {rows:[row]}=await db.query(`INSERT INTO privacy_codes(family_id,person_id,issuer,digest)
    VALUES ($1,$2,$3,$4) RETURNING id`,[family,p.id,account,digest(code)])
  await log(db,family,account,'code',row.id,1)
  return {code}
}

async function list(s:Session,raw:unknown){
  const {db,family,account}=s
  const {inbox,offset}=object(raw,['inbox','offset'])
  if(typeof inbox!=='boolean'||typeof offset!=='number'||!Number.isSafeInteger(offset)||offset<0)invalid()
  if(inbox&&!s.owner)forbidden()
  const {rows}=await db.query(`SELECT r.id,r.kind,r.note,r.status,r.version,r.method,r.result,
      r.created_at AS "createdAt",r.updated_at AS "updatedAt",p.person_no AS no,
      r.target_version<>p.version AS stale,r.applicant IS NULL AS guest,
      CASE WHEN $3 THEN r.applicant END AS applicant,
      (SELECT count(*)::int FROM person_photos ph WHERE ph.family_id=r.family_id AND ph.person_id=r.person_id
        AND ph.state='retired' AND ph.cleaned_at IS NULL AND r.status='cleaning') AS files
    FROM privacy_requests r JOIN persons p ON p.family_id=r.family_id AND p.id=r.person_id
    WHERE r.family_id=$1 AND ($3 OR r.applicant=$2)
    ORDER BY (r.status IN ('pending','verified','cleaning')) DESC,r.updated_at DESC,r.id DESC LIMIT 21 OFFSET $4`,
    [family,account,inbox,offset])
  return {items:rows.slice(0,20),more:rows.length>20}
}

async function decide(s:Session,raw:unknown) {
  const {db,family,account}=s
  const b=object(raw,['id','version','action','method','result','confirmed','no','stamp'])
  const action=b.action
  if(action!=='cancel'&&!s.owner)forbidden()
  const {rows:[r]}=await db.query(`SELECT r.*,p.person_no,p.version AS current_version,p.withdrawn_at,
    p.hidden_at,p.display_name,p.alias FROM privacy_requests r JOIN persons p
      ON p.id=r.person_id AND p.family_id=r.family_id
    WHERE r.family_id=$1 AND r.id=$2 FOR UPDATE OF r`,[family,id(b.id)])
  if(!r || (action==='cancel'&&r.applicant!==account))gone()
  if(r.version!==b.version||!['pending','verified','cleaning'].includes(r.status))changed()
  if(r.status==='cleaning' && action!=='finish')changed()
  let status:string,result=''
  if(action==='cancel')status='cancelled'
  else if(action==='reject'){
    result=note(b.result)
    status='rejected'
  }else if(action==='verify'){
    if(!['本人当面核实','已知渠道回访','授权代理核实'].includes(b.method as string)||
      b.confirmed!==true||b.no!==r.person_no||r.withdrawn_at)invalid('请先核实申请人与对应谱号')
    await db.query(`UPDATE privacy_requests SET verified_by=$2,verified_at=now(),method=$3,
      target_version=$4 WHERE id=$1`,[r.id,account,b.method,r.current_version])
    status='verified'
  }else if(action==='preview'||action==='apply'){
    if(r.kind==='appeal'||r.status!=='verified'||r.verified_by!==account||r.current_version!==r.target_version||
       r.withdrawn_at||(r.kind==='hide'&&r.hidden_at))changed()
    const plan=await impact(db,r)
    if(action==='preview')return plan.preview
    if(b.confirmed!==true||b.no!==r.person_no||b.stamp!==plan.preview.stamp)changed()
    await processTarget(db,r,account,plan)
    status=r.kind==='delete'?'cleaning':'done'
    result=r.kind==='delete'?'资料已移除，等待清理核对':'资料已隐藏，保留匿名关系'
  }else if(action==='finish'){
    if(r.kind!=='delete'||r.status!=='cleaning'||!r.withdrawn_at||b.confirmed!==true||b.no!==r.person_no)changed()
    await ensureClean(db,r)
    status='done'
    result='资料已删除，管理员已核对清理项'
  }else if(action==='complete'){
    if(r.kind!=='appeal'||r.status!=='verified'||r.verified_by!==account||b.confirmed!==true)changed()
    result=note(b.result)
    status='done'
  }else invalid()
  await db.query(`UPDATE privacy_requests SET status=$2,result=$3,updated_at=clock_timestamp(),
    version=version+1,handled_by=$4 WHERE id=$1`,[r.id,status,result,account])
  await log(db,family,account,action,r.id,r.version+1)
  return {id:r.id,status}
}

export function registerPrivacy(app:FastifyInstance,pool:Pool,authenticate:Authenticate,sweep:()=>Promise<void>){
  const run=async<T>(req:FastifyRequest,write:boolean,fn:(s:Session)=>Promise<T>)=>{
    const account=await authenticate(req),family=id(object(req.params).id)
    return transaction(pool,write,async db=>{
      const {role}=await access(db,family,account,write)
      return fn({db,family,account,owner:role==='owner'})
    })
  }
  app.post(path+'/submit',req=>run(req,true,async s=>{
    const b=object(req.body,['no','kind','note','requestId'])
    return submit(s.db,s.family,s.account,b,await person(s.db,s.family,number(b.no)))
  }))
  app.post(path+'/list',req=>run(req,false,s=>list(s,req.body)))
  app.post(path+'/code',req=>run(req,true,s=>issue(s,req.body)))
  app.post(path+'/decide',async req=>{
    const result=await run(req,true,s=>decide(s,req.body))
    if('status' in result && result.status==='cleaning')await sweep()
    return result
  })
  app.get('/v1/privacy/mine',async req=>{
    const account=await authenticate(req)
    return (await pool.query(`SELECT ${receipt} FROM privacy_requests WHERE applicant=$1 ORDER BY id DESC LIMIT 100`,
      [account])).rows
  })
  let until=0
  const hits=new Map<string,number>()
  app.post('/v1/privacy/guest',req=>{
    if(Date.now()>until){until=Date.now()+60000;hits.clear()}
    const n=hits.get(req.ip)||0
    if(n>=30||(!n&&hits.size>=4096))throw new ApiError(429,'RATE_LIMIT','请稍后再试')
    hits.set(req.ip,n+1)
    return transaction(pool,true,db=>guest(db,req.body))
  })
}
