import type {FastifyInstance} from 'fastify'
import type {Pool,PoolClient} from 'pg'
import {access,transaction,invalid,forbidden,id,object} from './families.js'
import type {Authenticate} from './suggestions.js'
import {ApiError} from './errors.js'

const path='/v1/families/:id/reports'
function stale():never{throw new ApiError(409,'REPORT_CHANGED','内容或处理状态已变更，请刷新后核对')}
function missing():never{throw new ApiError(410,'REPORT_MISSING','内容已不可用，请刷新后核对')}
async function log(db:PoolClient,family:string,account:string,target:string,action:string,version:number){
  await db.query(`INSERT INTO operation_logs(family_id,account_id,action,target_type,target_id,target_version)
    VALUES($1,$2,$3,'content_report',$4,$5)`,[family,account,action,target,version])
}
const join=` FROM content_reports r JOIN families f ON f.id=r.family_id
  LEFT JOIN persons p ON p.family_id=f.id AND p.id=r.person_id
  LEFT JOIN person_photos ph ON ph.family_id=f.id AND ph.person_id=p.id AND ph.id=r.photo_id`
// Reordering a photo does not resolve a complaint. Restricting access or retiring it can.
const changed=`CASE r.subject WHEN 'family' THEN r.target_version<>f.title_version
  WHEN 'person' THEN p.profile_version<>r.target_version
  ELSE ph.state<>'visible' OR p.hidden_at IS NOT NULL OR p.withdrawn_at IS NOT NULL
    OR (r.target_version=1 AND ph.scope='editors') END`
export function registerReports(app:FastifyInstance,pool:Pool,authenticate:Authenticate){
  app.post(path,async request=>{
    const account=await authenticate(request),family=id(object(request.params).id)
    const b=object(request.body,['subject','category','no','photo','requestId','version'])
    const {subject,category,requestId}=b
    if(!['family','person','photo'].includes(subject as string)||
      !['涉及隐私','内容不当','资料有误','未经授权'].includes(category as string)||
      typeof requestId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(requestId))invalid()
    if(subject==='family'?b.no!==undefined:typeof b.no!=='number'||!Number.isInteger(b.no)||b.no<1||b.no>2147483647)invalid()
    if(subject!=='photo'&&b.photo!==undefined)invalid()
    const photo=subject==='photo'?id(b.photo):null
    return transaction(pool,true,async db=>{
      const auth=await access(db,family,account,true)
      const {rows:[old]}=await db.query('SELECT r.id,r.subject,r.category,p.person_no,r.photo_id'+join+
        ' WHERE r.family_id=$1 AND r.reporter=$2 AND r.request_id=$3',[family,account,requestId])
      if(old){
        if(old.subject!==subject||old.category!==category||old.person_no!==(b.no??null)||old.photo_id!==photo)stale()
        return {id:old.id}
      }
      if(auth.version!==b.version)stale()
      const {rows:[target]}=await db.query(`SELECT p.id,CASE WHEN $3::bigint IS NOT NULL THEN
          CASE WHEN ph.scope='members' THEN 1 ELSE 2 END ELSE COALESCE(p.profile_version,f.title_version) END AS revision
        FROM families f LEFT JOIN persons p ON p.family_id=f.id AND p.person_no=$2
          AND p.withdrawn_at IS NULL AND p.hidden_at IS NULL
        LEFT JOIN person_photos ph ON ph.family_id=f.id AND ph.person_id=p.id AND ph.id=$3
          AND ph.state='visible' AND ($4 OR ph.scope='members')
        LEFT JOIN photo_batches pb ON pb.id=ph.batch_id AND pb.state='complete'
        WHERE f.id=$1 AND ($2 IS NULL OR p.id IS NOT NULL) AND ($3 IS NULL OR pb.id IS NOT NULL)`,
        [family,b.no??null,photo,auth.role!=='member'])
      if(!target)missing()
      const {rows:[row]}=await db.query(`INSERT INTO content_reports
        (family_id,reporter,subject,person_id,photo_id,category,target_version,request_id)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING RETURNING id`,
        [family,account,subject,target.id,photo,category,target.revision,requestId])
      if(!row)invalid('已提交过这个对象，请在我的举报中查看进度')
      await log(db,family,account,row.id,'report.submit',1)
      return {id:row.id}
    })
  })
  app.post(path+'/list',async request=>{
    const account=await authenticate(request),family=id(object(request.params).id)
    const {inbox,offset}=object(request.body,['inbox','offset'])
    if(typeof inbox!=='boolean'||typeof offset!=='number'||!Number.isSafeInteger(offset)||offset<0)invalid()
    return transaction(pool,false,async db=>{
      const auth=await access(db,family,account,false)
      if(inbox&&auth.role!=='owner')forbidden()
      const {rows}=await db.query(`SELECT r.id,r.subject,r.category,r.result,r.created_at AS "createdAt",
          p.person_no AS no,CASE WHEN $3 AND ph.state='visible' AND p.hidden_at IS NULL
            AND p.withdrawn_at IS NULL THEN ph.id END AS photo,
          CASE WHEN $3 THEN ${changed} END AS changed,
          CASE WHEN $3 AND (p.id IS NULL OR (p.hidden_at IS NULL AND p.withdrawn_at IS NULL))
            AND (ph.id IS NULL OR ph.state='visible') THEN true ELSE false END AS available
        ${join} WHERE r.family_id=$1 AND ($3 OR r.reporter=$2)
        ORDER BY (r.result IS NULL) DESC,r.id DESC LIMIT 21 OFFSET $4`,[family,account,inbox,offset])
      return {items:rows.slice(0,20),more:rows.length>20,version:auth.version}
    })
  })
  app.post(path+'/resolve',async request=>{
    const account=await authenticate(request),family=id(object(request.params).id)
    const b=object(request.body,['id','result','version','confirmed'])
    const report=id(b.id)
    if(b.confirmed!==true||!['已调整或撤下','复核后保留'].includes(b.result as string))invalid()
    return transaction(pool,true,async db=>{
      const auth=await access(db,family,account,true)
      if(auth.role!=='owner')forbidden()
      const {rows:[r]}=await db.query('SELECT r.result,'+changed+' AS changed'+join+
        ' WHERE r.family_id=$1 AND r.id=$2',[family,report])
      if(!r)missing()
      if(r.result===b.result)return {id:report}
      if(r.result||auth.version!==b.version)stale()
      if(b.result==='已调整或撤下'&&!r.changed)invalid('请先实际处理对应内容，再确认结果')
      await db.query('UPDATE content_reports SET result=$3,handled_by=$4,handled_at=now() WHERE family_id=$1 AND id=$2',
        [family,report,b.result,account])
      await log(db,family,account,report,'report.resolve',2)
      return {id:report}
    })
  })
}
