import { Family, Person, RelationOp, personNo, personHint } from './model'
import { current, accountId, familyRequest, refreshFamily } from './session'
const titles = {parents:'家长',mates:'配偶',children:'子女'}

export const fields = {
  name: { label:'姓名或称呼', max:16 }, alias:{ label:'别名', max:16 },
  sex:{ label:'性别', max:3 }, gen:{ label:'世次', max:3 },
  branch:{ label:'支系', max:16 }, birth:{ label:'出生年', max:5 },
  death:{ label:'去世年', max:5 }, source:{ label:'资料来源', max:60 },
  bio:{ label:'简介', max:150 }
}
export type Field = keyof typeof fields
export const sexes = ['男','女','未注明']

export interface Suggestion {
  id:string
  person:number
  authorId:string
  status:'pending'|'accepted'|'rejected'
  kind:'profile'|'relation'
  field?:Field
  op?:RelationOp
  before:string
  proposed:string
  current:string
  evidence:string
  version:number
  baseVersion:number
  stale:boolean
  canAccept:boolean
  duplicate:boolean
  reason:string
  reviewerId:string|null
  receipt:string|null
  createdAt:string
  reviewedAt:string|null
}

export function availableFields(f:Family,p:Person) {
  return (Object.keys(fields) as Field[]).filter(key=>{
    if (p.life==='待考') return key==='sex' || key==='gen'
    if (key==='birth') return p.life==='已故' || f.role!=='member' || p.birthScope==='本谱成员'
    return key!=='death' || p.life==='已故'
  })
}

export function sameName(f:Family,person:number,value:string) {
  const matches: {id:number;label:string;hint:string}[] = []
  f.people.forEach((p,i)=>{
    if (p.name===value && i!==person) matches.push({id:i,label:displayName(f,i),hint:personHint(f,i)})
  })
  return matches
}
export function displayName(f:Family,id:number) {
  return f.people[id].name+' · '+personNo(id)
}

const labels = {pending:'待核对',accepted:'已采纳',rejected:'已驳回'}

function entry(f:Family,x:Suggestion) {
  const field = x.kind==='relation' && x.op ? titles[x.op.kind]+'关系' : x.field ? fields[x.field]?.label : ''
  return {
    ...x, fieldLabel:field, target:displayName(f,x.person), state:labels[x.status],
    mine:x.authorId===accountId(), date:x.createdAt.slice(0,10)
  }
}
export type Entry = ReturnType<typeof entry>

// Keep person offsets and card labels on the same family snapshot as the comparison.
export async function entries(id:string, review:boolean) {
  const rows = await familyRequest<Suggestion[]>(id,'/suggestions')
  let f=current()
  if (!f || f.id!==id) throw new Error('家谱已切换')
  if (rows.some(x=>x.version!==f!.version)) f=await refreshFamily(id)
  if (current()?.id!==id || !accountId() || (review && f.role==='member')) throw new Error('本谱权限已变化')
  if (rows.some(x=>x.version!==f!.version)) throw new Error('资料正在更新，请刷新后重新核对')
  const family=f
  return rows.filter(x=>(review || x.authorId===accountId()) && family.people[x.person])
    .map(x=>entry(family,x))
}
