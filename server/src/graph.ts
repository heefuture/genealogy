import type {PoolClient} from 'pg'
import {ApiError} from './errors.js'

import type {RequireText} from './checked-write.js'

type Fields = Record<string, unknown>
type YearPrecision = 'unrecorded' | 'exact' | 'approximate' | 'unknown'
const sexes = {male:'男',female:'女',unspecified:'未注明'} as const
const lives = {living:'在世',deceased:'已故',unknown:'待考'} as const
type Card = {
  avatar:string|null; private_card:boolean
  id:string; person_no:number; version:string; withdrawn:boolean
  display_name:string|null; alias:string|null; generation:number|null
  sex:keyof typeof sexes; life:keyof typeof lives; branch:string|null
  birth_year:number|null; birth_precision:YearPrecision|null; birth_month:number|null
  birth_scope:'members'|'editors'; death_year:number|null; death_precision:YearPrecision
  source:string|null; bio:string|null
}
type Edge = {id:string; kind:'parent'|'spouse'; from_id:string; to_id:string}

function check(ok:unknown, message:string): asserts ok {
  if (!ok) throw new ApiError(400,'INVALID_GRAPH',message)
}
function object(value:unknown): asserts value is Fields {
  check(value && typeof value === 'object' && !Array.isArray(value),'请核对人物和关系资料')
}
function text(value:unknown, max:number, title:string) {
  if (value === undefined) return ''
  check(typeof value === 'string' && !value.includes('\0') && value.trim().length <= max,
    title + '最多 ' + max + ' 个字')
  return value.trim()
}
function code(no:number) {
  return '成员 ' + String(no).padStart(3,'0')
}
function parseYear(raw:string): [number|null,YearPrecision] {
  if (!raw || raw === '待考') return [null,raw ? 'unknown' : 'unrecorded']
  check(/^约?[1-9]\d{0,3}$/.test(raw),'年份请填写数字、约年或待考')
  return [Number(raw.replace('约','')),raw.startsWith('约') ? 'approximate' : 'exact']
}
function renderYear(value:number|null, precision:YearPrecision|null) {
  if (precision === 'unknown') return '待考'
  return value ? (precision === 'approximate' ? '约' : '') + value : ''
}

// Only explicitly confirmed adult profiles are accepted. Never spread raw input into SQL.
function profile(input:unknown, self:boolean) {
  object(input)
  check(input.adult === true,'请先确认成年和资料依据')
  check(input.life === '在世' || input.life === '已故' || input.life === '待考','请核对在世状态')
  check(input.sex === '男' || input.sex === '女' || input.sex === '未注明','请选择性别或未注明')
  const unknown = input.life === '待考'
  const deceased = input.life === '已故'
  const field = (key:string,max:number,title:string) => unknown ? '' : text(input[key],max,title)
  const gen = text(input.gen,3,'世次')
  check(!gen || /^[1-9]\d{0,2}$/.test(gen),'世次应为 1 到 999')
  const name = field('name',16,'姓名')
  const alias = field('alias',16,'别名')
  const [birth,bp] = parseYear(field('birth',5,'出生年'))
  const [death,dp] = parseYear(deceased ? field('death',5,'去世年') : '')
  const month = unknown || input.month === undefined ? null : input.month
  check(month === null || (birth && typeof month === 'number' && Number.isInteger(month) && month >= 1 && month <= 12),
    '请核对出生年月')
  const today = new Date()
  check(!death || death <= today.getFullYear(),'去世年不能晚于今年')
  check(!birth || !death || birth <= death,'去世年不能早于出生年')
  if (birth) {
    const age = (death || today.getFullYear()) - birth
    check(age > 18 || (age === 18 && (death || !month || month <= today.getMonth()+1)),
      '仅可记录已确认成年的家人，请核对年份')
  }
  return {
    display_name:name || null, alias:alias && name !== alias ? alias : null,
    generation:gen ? Number(gen) : null, sex:input.sex === '男' ? 'male' : input.sex === '女' ? 'female' : 'unspecified',
    life:unknown ? 'unknown' : deceased ? 'deceased' : 'living',
    branch:field('branch',16,'支系') || null, source:field('source',60,'来源') || null, bio:field('bio',150,'简介') || null,
    birth_year:birth, birth_precision:bp, birth_month:month,
    birth_scope:deceased || (!unknown && input.birthScope === '本谱成员') ? 'members' : 'editors',
    death_year:death, death_precision:dp, record_basis:self ? 'self_confirmed' : 'authority_confirmed'
  }
}

function person(row:Card) {
  const masked = row.withdrawn || row.private_card
  const hidden = masked || row.life === 'unknown'
  return {
    ...(row.withdrawn ? {deleted:true} : row.private_card ? {hidden:true} : {}),
    ...(!hidden && row.avatar ? {avatar:row.avatar} : {}),
    name:hidden ? code(row.person_no) : row.display_name || row.alias || code(row.person_no),
    alias:hidden || !row.display_name ? '' : row.alias || '',
    gen:masked || !row.generation ? '' : String(row.generation),
    sex:masked ? '未注明' : sexes[row.sex], life:masked ? '待考' : lives[row.life],
    branch:hidden ? '' : row.branch || '', source:hidden ? '' : row.source || '', bio:hidden ? '' : row.bio || '',
    birth:hidden ? '' : renderYear(row.birth_year,row.birth_precision), month:hidden ? null : row.birth_month,
    death:!masked && row.life === 'deceased' ? renderYear(row.death_year,row.death_precision) : '',
    birthScope:!hidden && row.birth_scope === 'members' ? '本谱成员' : '仅管理员和修谱人',
    parents:[] as number[], mates:[] as number[], version:Number(row.version)
  }
}

async function edges(db:PoolClient, family:string) {
  return (await db.query<Edge>(
    'SELECT id,kind,from_id,to_id FROM public.relations WHERE family_id=$1 ORDER BY id',[family])).rows
}

// Protocol IDs are stable zero-based offsets into ONE family's person_no sequence.
// bigint database keys stay strings and are resolved only from rows of that family.
async function read(db:PoolClient, family:string, role:string) {
  const editor = role === 'owner' || role === 'editor'
  if (!editor && role !== 'member') throw new ApiError(403,'NO_PERMISSION','没有本谱权限')
  const {rows} = await db.query<Card>(`
    SELECT (SELECT p.id FROM public.person_photos p JOIN public.photo_batches b ON b.id=p.batch_id
              WHERE p.family_id=$1 AND p.person_id=persons.id AND p.avatar
                AND b.state='complete' AND p.state='visible' AND ($2 OR p.scope='members')) AS avatar,
      id, person_no, version, withdrawn_at IS NOT NULL AS withdrawn, hidden_at IS NOT NULL AS private_card, display_name, alias,
      generation, sex, life, branch, source, bio, death_year, death_precision, birth_scope,
      CASE WHEN $2 OR birth_scope='members' THEN birth_year END AS birth_year,
      CASE WHEN $2 OR birth_scope='members' THEN birth_precision END AS birth_precision,
      CASE WHEN $2 OR birth_scope='members' THEN birth_month END AS birth_month
    FROM public.persons WHERE family_id=$1 ORDER BY person_no`,[family,editor])
  const people = rows.map(person)
  if (!people.length) return people
  const byId = new Map<string,number>()
  for (const [i,row] of rows.entries()) {
    if (row.person_no !== i+1) throw new ApiError(409,'PERSON_NUMBER_GAP','谱号异常，请核对家谱')
    if (!row.withdrawn) byId.set(row.id,i)
  }
  for (const edge of await edges(db,family)) {
    const a = byId.get(edge.from_id), b = byId.get(edge.to_id)
    if (a === undefined || b === undefined) continue
    if (edge.kind === 'parent') people[b]!.parents.push(a)
    else {
      people[a]!.mates.push(b)
      people[b]!.mates.push(a)
    }
  }
  return people
}

type Slot = Pick<Card,'id'|'person_no'|'display_name'|'alias'|'withdrawn'|'private_card'>
type Pair = Pick<Edge,'kind'|'from_id'|'to_id'>

function at(slots:Slot[], index:unknown) {
  check(typeof index === 'number' && Number.isInteger(index) && index >= 0,'请选择本谱已有的人物')
  const slot = slots[index]
  check(slot && !slot.withdrawn && !slot.private_card && slot.person_no === index+1,'请选择本谱已有的人物')
  return slot.id
}

function reach(start:string, links:Map<string,string[]>) {
  const seen = new Set<string>()
  const todo = [start]
  while (todo.length) {
    const id = todo.pop()!
    if (seen.has(id)) continue
    seen.add(id)
    for (const neighbor of links.get(id) || []) todo.push(neighbor)
  }
  return seen
}

// For a new parent -> child edge, only ancestors of the parent and descendants
// of the child can become newly related. Check both sets in linear time.
export function checkEdge(remaining:Pair[], next:Pair) {
  const parents = new Map<string,string[]>(), children = new Map<string,string[]>()
  const {from_id:a,to_id:b} = next
  check(a !== b,'不能关联自己')
  for (const edge of remaining) {
    const {from_id:p,to_id:c} = edge
    check(edge.kind !== next.kind || p !== a || c !== b,'关系已存在')
    if (edge.kind !== 'parent') continue
    if (!parents.has(c)) parents.set(c,[])
    if (!children.has(p)) children.set(p,[])
    parents.get(c)!.push(p)
    children.get(p)!.push(c)
  }
  const up = reach(a,parents)
  if (next.kind === 'spouse') {
    check(!up.has(b) && !reach(b,parents).has(a),'直系亲属不能登记为配偶')
    return
  }
  check((parents.get(b)?.length || 0) < 2,'已有两位家长，请先更换或解除')
  check(!up.has(b),'亲子关系会形成循环')
  const down = reach(b,children)
  for (const edge of remaining) {
    if (edge.kind !== 'spouse') continue
    const {from_id:x,to_id:y} = edge
    check(!(up.has(x) && down.has(y)) && !(up.has(y) && down.has(x)),'不能将配偶变为直系亲属')
  }
}

async function change(db:PoolClient, family:string, slots:Slot[], op:unknown, newPerson?:string) {
  object(op)
  const {kind,old,parentRole} = op
  check(kind === 'parents' || kind === 'children' || kind === 'mates','只支持亲子与配偶关系')
  check(parentRole === undefined || (kind !== 'mates' && (parentRole === 'father' || parentRole === 'mother'
    || parentRole === 'unspecified')),'请核对家长身份')
  const from = at(slots,op.from)
  const previous = old === null ? null : at(slots,old)
  const next = newPerson ?? (op.next === null ? null : at(slots,op.next))
  check(previous !== next,'请选择不同的人物')
  check(previous !== from && next !== from,'不能关联自己')
  const pair = (other:string):Pair => {
    const reverse = kind === 'parents' || (kind === 'mates' && BigInt(from) > BigInt(other))
    return {kind:kind === 'mates' ? 'spouse' : 'parent',from_id:reverse ? other : from,to_id:reverse ? from : other}
  }
  const existing = await edges(db,family)
  const before = previous && pair(previous)
  const removed = before && existing.find(e => e.kind === before.kind &&
    e.from_id === before.from_id && e.to_id === before.to_id)
  if (previous && !removed) throw new ApiError(409,'STALE_RELATION','原关系已变更，请刷新后重新核对')
  const inserted = next && pair(next)
  if (inserted) checkEdge(existing.filter(e => e !== removed),inserted)
  let target = ''
  if (removed) {
    target = removed.id
    const result = await db.query('DELETE FROM public.relations WHERE family_id=$1 AND id=$2',[family,target])
    if (result.rowCount !== 1) throw new ApiError(409,'STALE_RELATION','原关系已变更，请刷新后重新核对')
  }
  if (inserted) {
    const {rows} = await db.query<{id:string}>(`INSERT INTO public.relations
      (family_id,kind,from_id,to_id,parent_role) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
      [family,inserted.kind,inserted.from_id,inserted.to_id,parentRole ?? null])
    target = rows[0]!.id
  }
  await db.query('UPDATE public.persons SET version=version+1 WHERE family_id=$1 AND id=ANY($2::bigint[])',
    [family,[from,previous,next].filter(Boolean)])
  return {targetType:'relation',targetId:target}
}

// Called inside the family transaction after checking membership, taking the family
// lock, and comparing the submitted family version. A failed link rolls back the card.
async function write(db:PoolClient, family:string, account:string, cmd:Fields, checkText:RequireText) {
  check(cmd.type === 'add' || cmd.type === 'edit' || cmd.type === 'relation','未知人物操作')
  const {rows:slots} = await db.query<Slot>(`SELECT id,person_no,display_name,alias,hidden_at IS NOT NULL AS private_card,withdrawn_at IS NOT NULL AS withdrawn
    FROM public.persons WHERE family_id=$1 ORDER BY person_no`,[family])
  if (cmd.type === 'relation') return change(db,family,slots,cmd.op)
  const adding = cmd.type === 'add'
  const original = adding ? null : at(slots,cmd.id)
  const self = cmd.self === true
  const fields = profile(cmd.input,self)
  check(!self || (adding && slots.every(s=>s.withdrawn) && fields.life === 'living'),'只能从本人开始时自动设置书签')
  const number = slots.length+1
  const display = (row:Slot) => row.display_name || row.alias || code(row.person_no)
  const proposed = fields.display_name || fields.alias || code(adding ? number : (cmd.id as number)+1)
  if (cmd.allowDuplicate !== true && (!original || proposed !== display(slots[cmd.id as number]!))) {
    check(!slots.some(row => !row.withdrawn && !row.private_card && display(row) === proposed),'谱中已有同名家人，请核对后确认')
  }
  checkText('person',{name:fields.display_name,alias:fields.alias,branch:fields.branch,source:fields.source,bio:fields.bio})
  // Keys come exclusively from the fixed profile() object. All data are parameters.
  const columns = Object.keys(fields)
  const params = columns.map((_,i) => '$'+(i+3))
  if (original) {
    if (cmd.confirmPhotoLoss!==true) {
      const affected=await db.query(`SELECT 1 FROM persons p WHERE p.family_id=$1 AND p.id=$2 AND p.life<>$3
        AND EXISTS (SELECT 1 FROM person_photos x WHERE x.family_id=p.family_id AND x.person_id=p.id
          AND x.state='visible')`,[family,original,fields.life])
      check(!affected.rowCount,'请确认变更在世状态会撤回已有照片及头像')
    }
    const set = columns.map((key,i) => key+'='+params[i])
    const result = await db.query(`UPDATE public.persons SET ${set.join(',')},adult_confirmed_at=now(),version=version+1
      WHERE family_id=$1 AND id=$2 AND withdrawn_at IS NULL`,[family,original,...Object.values(fields)])
    if (result.rowCount !== 1) throw new ApiError(409,'STALE_PERSON','人物已变更，请刷新后重新核对')
    return {targetType:'person',targetId:original}
  }

  const {rows} = await db.query<{id:string}>(`INSERT INTO public.persons
    (family_id,person_no,${columns.join(',')},adult_confirmed_at)
    VALUES ($1,$2,${params.join(',')},now()) RETURNING id`,[family,number,...Object.values(fields)])
  const id = rows[0]!.id
  let focus = id
  if (cmd.link !== undefined) {
    object(cmd.link)
    focus = at(slots,cmd.link.from)
    await change(db,family,slots,cmd.link,id)
  }
  if (slots.every(s=>s.withdrawn)) {
    await db.query('UPDATE public.families SET initial_person_id=$2 WHERE id=$1',[family,id])
  }
  await db.query(`UPDATE public.family_members SET focus_person_id=$3,
      me_person_id=CASE WHEN $4 THEN $3 ELSE me_person_id END, version=version+1
    WHERE family_id=$1 AND account_id=$2 AND status='active'`,[family,account,focus,self])
  return {targetType:'person',targetId:id}
}

export const graph = {read,write}

// Proposal validation must use the same profile and relationship rules as direct edits.
export { edges, profile }
