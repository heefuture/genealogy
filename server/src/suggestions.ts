import { createHash } from 'node:crypto'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Pool, PoolClient } from 'pg'
import { ApiError } from './errors.js'
import { access, forbidden, id, invalid, object, transaction } from './families.js'
import { graph, checkEdge, edges, profile } from './graph.js'

import {checkedWrite,proposedText,type RequireText} from './checked-write.js'
import type {TextReviewer} from './text-review.js'

export type Authenticate = (request:FastifyRequest) => Promise<string>
export const suggestionsPath = '/v1/families/:id/suggestions'
const fields = ['name','alias','gen','sex','branch','birth','death','source','bio'] as const
type Field = typeof fields[number]
type Kind = 'parents'|'children'|'mates'
type Input = Record<string,unknown>
type Snapshot = Awaited<ReturnType<typeof graph.read>>[number]
type Slot = {id:string; index:number; person:Snapshot; withdrawn:boolean}
type Issue = {
  id:string; author_id:string; person_id:string; base_version:string; person_versions:string[]
  kind:'profile'|'relation'; field:Field|null; link_kind:Kind|null; old_id:string|null; next_id:string|null
  before_value:string|null; proposed_value:string|null; evidence:string; request_id:string; request_hash:string
  created_at:Date; status:'pending'|'accepted'|'rejected'; reason:string|null; reviewer_id:string|null
  reviewed_at:Date|null; receipt:string|null; review_id:string|null; review_hash:string|null
}
type Proposal = Pick<Issue,'person_id'|'kind'|'field'|'link_kind'|'old_id'|'next_id'|'before_value'|'proposed_value'>

export function requiredText(value:unknown,max:number,label:string) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length>max || value.includes('\0')) {
    invalid('请填写 1 到 '+max+' 个字的'+label)
  }
  return value.trim()
}
export function requestKey(body:Input) {
  if (typeof body.requestId !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(body.requestId)) invalid()
  // Only the fixed request shape contributes. Unknown nested properties fail validation.
  const keys = [...Object.keys(body),'from','kind','old','next'].sort()
  return {key:body.requestId,hash:createHash('sha256').update(JSON.stringify(body,keys)).digest('hex')}
}
export function requireVersion(actual:number, version:unknown) {
  if (!Number.isSafeInteger(version)) invalid()
  if (version !== actual) throw new ApiError(409,'VERSION_CONFLICT','家谱已更新，请重新核对')
}

// Lock the family before reading a write snapshot, exactly as for direct edits.
export async function context(db:PoolClient,family:string,account:string,write:boolean,review=false) {
  const {role,version} = await access(db,family,account,write)
  if (review && role === 'member') forbidden()
  const people = await graph.read(db,family,role)
  const cards = await db.query<{id:string;withdrawn:boolean}>(
    'SELECT id,(withdrawn_at IS NOT NULL OR hidden_at IS NOT NULL) AS withdrawn FROM persons WHERE family_id=$1 ORDER BY person_no',[family])
  const slots:Slot[] = cards.rows.map((row,index)=>({...row,index,person:people[index]!}))
  const byId = new Map(slots.map(s=>[s.id,s]))
  const links = await edges(db,family)
  return {db,family,account,role,version,slots,byId,links}
}
type Context = Awaited<ReturnType<typeof context>>

export async function issues(c:Context, issueId?:string) {
  return (await c.db.query<Issue>(`SELECT i.*, COALESCE(r.status,'pending') AS status,r.reason,
      r.reviewer_id,r.reviewed_at,r.id AS receipt,r.request_id AS review_id,r.request_hash AS review_hash
    FROM public.issues i LEFT JOIN public.issue_revisions r
      ON r.family_id=i.family_id AND r.issue_id=i.id
    WHERE i.family_id=$1 AND ($2 OR i.author_id=$3) AND ($4::bigint IS NULL OR i.id=$4)
    ORDER BY i.id DESC`,[c.family,c.role!=='member',c.account,issueId??null])).rows
}
function at(c:Context,index:unknown) {
  if(typeof index!=='number' || !Number.isSafeInteger(index) || index<0) invalid()
  const card=c.slots[index]
  if(!card || card.withdrawn) invalid('请选择本谱已有的人物')
  return card
}
function resolve(c:Context,x:Proposal) {
  const target = c.byId.get(x.person_id)
  const old = x.old_id ? c.byId.get(x.old_id) : undefined
  const next = x.next_id ? c.byId.get(x.next_id) : undefined
  if (!target || target.withdrawn || (x.old_id && !old) || (x.next_id && !next) || old?.withdrawn || next?.withdrawn) return null
  const person = target.person
  if (x.field && (
    (person.life==='待考' && !['gen','sex'].includes(x.field)) ||
    (x.field==='birth' && c.role==='member' && person.birthScope!=='本谱成员') ||
    (x.field==='death' && person.life!=='已故')
  )) return null
  const versions=[target,old,next].flatMap(p=>p?[String(p.person.version)]:[])
  return {target,old,next,person,versions}
}
function parse(c:Context,body:Input):Proposal {
  const card = at(c,body.person)
  if (body.kind==='profile') {
    const field = body.field as Field
    if (!fields.includes(field) || typeof body.value!=='string' ||
        (body.allowDuplicate!==undefined && typeof body.allowDuplicate!=='boolean')) invalid()
    return {kind:'profile',person_id:card.id,field,before_value:card.person[field],
      proposed_value:body.value.trim(),link_kind:null,old_id:null,next_id:null}
  }
  if (body.kind!=='relation') invalid()
  const op=object(body.op,['from','kind','old','next'])
  if (op.from!==card.index || (op.kind!=='parents'&&op.kind!=='children'&&op.kind!=='mates')) invalid()
  const old = at(c,op.old)
  const next = op.next===null ? null : at(c,op.next)
  return {kind:'relation',person_id:card.id,link_kind:op.kind,old_id:old.id,next_id:next?.id??null,
    field:null,before_value:null,proposed_value:null}
}

export function checkProposal(c:Context,x:Proposal) {
  const ref = resolve(c,x)
  if (!ref) forbidden()
  const {person,target,old,next} = ref
  if (x.field) {
    const value = x.proposed_value!
    if (x.field==='name' && !value) invalid('请填写建议姓名或称呼')
    if (person[x.field]===value) throw new ApiError(400,'UNCHANGED','当前资料已与建议相同')
    if (x.field==='alias' && value===person.name) invalid('别名不能与姓名相同')
    const normalized = profile({...person,[x.field]:value,adult:true},false)
    const duplicate = x.field==='name' && c.slots.some(s=>s!==target && !s.withdrawn && s.person.name===value)
    return {type:'profile' as const,normalized,duplicate}
  }
  const kind=x.link_kind!
  if (!old || old===target || next===target || next===old) invalid('请核对原关系和建议关系')
  const pair = (other:Slot) => {
    const reverse = kind==='parents' || (kind==='mates' && BigInt(target.id)>BigInt(other.id))
    return {kind:kind==='mates'?'spouse' as const:'parent' as const,
      from_id:reverse?other.id:target.id,to_id:reverse?target.id:other.id}
  }
  const previous = pair(old)
  const edge = c.links.find(e=>e.kind===previous.kind && e.from_id===previous.from_id && e.to_id===previous.to_id)
  if(!edge) throw new ApiError(409,'STALE_RELATION','原关系已改变，请重新核对')
  if(next) checkEdge(c.links.filter(e=>e!==edge),pair(next))
  return {type:'relation' as const,duplicate:false,op:{from:target.index,kind,old:old.index,next:next?.index??null}}
}
export function requireDuplicateConfirmation(duplicate:boolean,body:Input) {
  if (duplicate && body.allowDuplicate!==true) throw new ApiError(400,'DUPLICATE_NAME','本谱已有同名人物，请再次确认')
}

const label=(s:Slot)=>s.person.name+' · 谱号 '+String(s.index+1).padStart(3,'0')
export function present(c:Context,row:Issue) {
  // Do not return even the evidence or receipt if a profile has since been
  // withdrawn, its birth scope narrowed, or the requester lost their role.
  const ref=resolve(c,row)
  if(!ref) return null
  const {target,old,next,person,versions}=ref
  let canAccept=false, duplicate=false
  if (row.status==='pending' && row.author_id!==c.account && c.role!=='member') {
    try {
      duplicate=checkProposal(c,row).duplicate
      canAccept=true
    } catch(e) { if (!(e instanceof ApiError)) throw e }
  }
  const common = {id:row.id,person:target.index,authorId:row.author_id,status:row.status,kind:row.kind,
    evidence:row.evidence,version:c.version,baseVersion:Number(row.base_version),
    stale:row.status==='pending' && versions.some((v,i)=>v!==row.person_versions[i]),
    canAccept,duplicate,reason:row.reason??'',reviewerId:row.reviewer_id,receipt:row.receipt,
    createdAt:row.created_at.toISOString(),reviewedAt:row.reviewed_at?.toISOString()??null}
  if(row.field) return {...common,field:row.field,before:row.before_value||'未填写',
    proposed:row.proposed_value||'未填写',current:person[row.field]||'未填写'}
  const kind=row.link_kind!
  const current=kind==='children' ? c.slots.filter(s=>s.person.parents.includes(target.index)) :
    person[kind].map(i=>c.slots[i]!)
  return {...common,op:{from:target.index,kind,old:old!.index,next:next?.index??null},
    before:label(old!),proposed:next?label(next):'解除关系',
    current:current.includes(old!)?label(old!):current.map(label).join('、')||'无此关系'}
}

async function submit(c:Context,body:Input,check:RequireText) {
  const {key,hash}=requestKey(body)
  const history=(await issues(c)).filter(i=>i.author_id===c.account)
  const existing=history.find(i=>i.request_id===key)
  if(existing){
    if(existing.request_hash!==hash) throw new ApiError(409,'REQUEST_CONFLICT','请求编号已使用')
    return present(c,existing)??forbidden()
  }
  requireVersion(c.version,body.version)
  const evidence=requiredText(body.evidence,150,'核对依据')
  const x=parse(c,body)
  const ref=resolve(c,x)
  if(!ref) invalid('当前资料不可更正')
  requireDuplicateConfirmation(checkProposal(c,x).duplicate,body)
  if(history.some(i=>i.status==='pending' && i.person_id===x.person_id && i.field===x.field &&
    i.proposed_value===x.proposed_value && i.link_kind===x.link_kind && i.old_id===x.old_id && i.next_id===x.next_id)) {
    throw new ApiError(400,'ALREADY_PENDING','已提交相同建议，请等待处理')
  }
  check('suggestion',{...proposedText(x.field,x.proposed_value),evidence})
  const {rows:[result]}=await c.db.query<{id:string}>(`INSERT INTO issues
    (family_id,author_id,person_id,kind,field,before_value,proposed_value,link_kind,old_id,next_id,
      evidence,base_version,person_versions,request_id,request_hash)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id`,
    [c.family,c.account,x.person_id,x.kind,x.field,x.before_value,x.proposed_value,x.link_kind,x.old_id,
      x.next_id,evidence,c.version,ref.versions,key,hash])
  await c.db.query(`INSERT INTO operation_logs(family_id,account_id,action,target_type,target_id,target_version)
    VALUES ($1,$2,'suggest.submit','issue',$3,$4)`,[c.family,c.account,result!.id,c.version])
  return present(c,(await issues(c,result!.id))[0]!)
}

export function registerSuggestions(app:FastifyInstance,pool:Pool,authenticate:Authenticate,reviewText?:TextReviewer) {
  app.get(suggestionsPath,async request=>{
    const account=await authenticate(request), family=id(object(request.params).id)
    return transaction(pool,false,async db=>{
      const c=await context(db,family,account,false)
      return (await issues(c)).map(i=>present(c,i)).filter(Boolean)
    })
  })
  app.post(suggestionsPath,async request=>{
    const account=await authenticate(request), family=id(object(request.params).id)
    const body=object(request.body)
    object(body,['requestId','version','person','kind','evidence',
      ...(body.kind==='profile'?['field','value','allowDuplicate']:['op'])])
    return checkedWrite(request,account,authenticate,reviewText,check=>
      transaction(pool,true,async db=>submit(await context(db,family,account,true),body,check)))
  })
}
