import { createHash } from 'node:crypto'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Pool, PoolClient } from 'pg'
import { ApiError } from './errors.js'

import {checkedWrite,type RequireText} from './checked-write.js'
import type {TextReviewer} from './text-review.js'

type Body = Record<string, unknown>
type Role = 'owner' | 'editor' | 'member'
type Access = { role: Role; version: number; memberVersion: number }
type Target = { targetType: string; targetId: string }
type RequestKey = { account: string; action: 'create' | 'command'; scope: string; id: string; hash: string }

export interface GraphAdapter {
  read(db: PoolClient, familyId: string, role: string): Promise<unknown[]>
  write(db: PoolClient, familyId: string, accountId: string, cmd: Body, checkText:RequireText): Promise<Target>
}

export function invalid(message = '请检查请求参数'): never {
  throw new ApiError(400, 'INVALID_INPUT', message)
}
export function forbidden(): never {
  throw new ApiError(403, 'FORBIDDEN', '家谱不存在或访问权限已改变')
}
export function object(value: unknown, allowed?: string[]): Body {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid()
  if (allowed && Object.keys(value).some(k => !allowed.includes(k))) invalid()
  return value as Body
}
export function id(value: unknown): string {
  if (typeof value !== 'string' || !/^[1-9][0-9]{0,18}$/.test(value) ||
      BigInt(value) > 9223372036854775807n) invalid()
  return value
}
function name(value: unknown) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 12 || /[\u0000-\u001f]/.test(value)) {
    invalid('请填写 1 到 12 个字的家谱名称')
  }
  return value.trim()
}
function theme(value: unknown) {
  if (typeof value !== 'string' || !['paper','jade','song','gold','night'].includes(value)) invalid('不支持的主题')
  return value
}

// A retried command may have its JSON keys in a different order.
function canonical(value: unknown, depth = 0): string {
  if (depth > 8) invalid()
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return '[' + value.map(v => canonical(v, depth + 1)).join(',') + ']'
  return '{' + Object.entries(value).sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([k,v]) => JSON.stringify(k) + ':' + canonical(v, depth + 1)).join(',') + '}'
}

function key(account: string, scope: string, body: Body): RequestKey {
  const { requestId } = body
  if (typeof requestId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(requestId)) invalid()
  const hash = createHash('sha256').update(canonical(body)).digest('hex')
  return {account, scope, id: requestId, hash, action: scope === 'account' ? 'create' : 'command'}
}

async function replay(db: PoolClient, k: RequestKey): Promise<string | null> {
  const {rows:[row]} = await db.query(`SELECT request_hash, result_family_id, expires_at > now() AS valid
    FROM public.request_records WHERE account_id=$1 AND action=$2 AND scope=$3 AND request_id=$4`,
    [k.account, k.action, k.scope, k.id])
  if (!row) return null
  if (row.request_hash !== k.hash || !row.result_family_id || !row.valid) {
    throw new ApiError(409, 'REQUEST_CONFLICT', '请求编号已使用或过期，请刷新后重新核对')
  }
  return row.result_family_id
}

async function record(db: PoolClient, k: RequestKey, family: string, action: string, target: Target, version: number) {
  await db.query(`INSERT INTO public.operation_logs
    (family_id,account_id,action,target_type,target_id,target_version) VALUES ($1,$2,$3,$4,$5,$6)`,
    [family, k.account, action, target.targetType, target.targetId, version])
  await db.query(`INSERT INTO public.request_records
    (account_id,action,scope,request_id,request_hash,result_family_id,expires_at)
    VALUES ($1,$2,$3,$4,$5,$6,now()+interval '7 days')`, [k.account, k.action, k.scope, k.id, k.hash, family])
}

export async function transaction<T>(pool: Pool, write: boolean, run: (db: PoolClient) => Promise<T>) {
  const db = await pool.connect()
  try {
    await db.query(write ? 'BEGIN' : 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
    const result = await run(db)
    await db.query('COMMIT')
    return result
  } catch (error) {
    await db.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    db.release()
  }
}

// Every write in a family, including revocations, first locks the same family row.
export async function access(db: PoolClient, family: string, account: string, write: boolean): Promise<Access> {
  const {rows:[row]} = await db.query<Access>(`SELECT m.role, f.version::float8 AS version,
    m.version::float8 AS "memberVersion"
    FROM public.families f JOIN public.family_members m ON f.id=m.family_id
    WHERE f.id=$1 AND f.dissolved_at IS NULL AND m.account_id=$2 AND m.status='active'` + (write ? ' FOR UPDATE OF f,m' : ''), [family, account])
  return row ?? forbidden()
}

async function snapshot(db: PoolClient, family: string, account: string, graph?: GraphAdapter) {
  const {rows:[row]} = await db.query(`SELECT f.id, f.name, f.version::float8 AS version, m.role,
    m.version::float8 AS "memberVersion", f.default_theme AS "defaultTheme", m.theme_override AS "themeOverride",
    first_person.person_no-1 AS initial, me.person_no-1 AS me, focus.person_no-1 AS focus
    FROM public.families f JOIN public.family_members m ON f.id=m.family_id
    LEFT JOIN public.persons first_person ON first_person.family_id=f.id AND first_person.id=f.initial_person_id AND first_person.withdrawn_at IS NULL
    LEFT JOIN public.persons me ON me.family_id=f.id AND me.id=m.me_person_id AND me.withdrawn_at IS NULL
    LEFT JOIN public.persons focus ON focus.family_id=f.id AND focus.id=m.focus_person_id AND focus.withdrawn_at IS NULL
    WHERE f.id=$1 AND f.dissolved_at IS NULL AND m.account_id=$2 AND m.status='active'`, [family, account])
  if (!row) forbidden()
  return {...row, people: graph ? await graph.read(db, family, row.role) : []}
}

async function create(db: PoolClient, account: string, body: Body, checkText:RequireText) {
  const title = name(body.name)
  const k = key(account, 'account', body)
  // A new family has no row to lock yet. Serialize only creation attempts from this account.
  await db.query('SELECT pg_advisory_xact_lock(43,hashtext($1))', [account])
  const existing = await replay(db, k)
  if (existing) return existing
  const recent = await db.query(`SELECT 1 FROM public.request_records
    WHERE account_id=$1 AND action='create' AND created_at > now()-interval '1 minute' LIMIT 10`, [account])
  if (recent.rows.length >= 10) throw new ApiError(429, 'RATE_LIMITED', '创建过于频繁，请稍后再试')
  checkText('family',{name:title})
  const {rows:[row]} = await db.query('INSERT INTO public.families(name) VALUES ($1) RETURNING id', [title])
  await db.query("INSERT INTO public.family_members(family_id,account_id,role) VALUES ($1,$2,'owner')", [row.id, account])
  await record(db, k, row.id, 'create', {targetType:'family', targetId:row.id}, 1)
  return row.id as string
}

async function personal(db: PoolClient, family: string, account: string, cmd: Body) {
  let field: 'theme_override' | 'me_person_id' | 'focus_person_id'
  let value: string | null
  if (cmd.type === 'theme') {
    object(cmd, ['type','value'])
    field = 'theme_override'
    value = cmd.value === null ? null : theme(cmd.value)
  } else {
    object(cmd, ['type','id'])
    field = cmd.type === 'bookmark' ? 'me_person_id' : 'focus_person_id'
    if (cmd.type === 'bookmark' && cmd.id === null) value = null
    else {
      if (typeof cmd.id !== 'number' || !Number.isInteger(cmd.id) || cmd.id < 0 || cmd.id >= 2147483647) invalid()
      const {rows:[person]} = await db.query('SELECT id FROM public.persons WHERE family_id=$1 AND person_no=$2 AND withdrawn_at IS NULL AND ($3 OR hidden_at IS NULL)',
        [family, cmd.id + 1, cmd.type === 'focus'])
      if (!person) invalid('请选择本谱已有的人物')
      value = person.id
    }
  }
  await db.query(`UPDATE public.family_members SET ${field}=$3,version=version+1
    WHERE family_id=$1 AND account_id=$2`, [family, account, value])
}

async function changeRole(db: PoolClient, family: string, cmd: Body) {
  const target = id(cmd.accountId)
  const role = cmd.role
  if (role !== 'member' && role !== 'editor' && role !== 'removed') invalid('请选择有效的成员操作')
  // Only a separate, confirmed ownership transfer may affect the owner.
  const result = await db.query(`UPDATE public.family_members SET
    role=$3, status=$4, version=version+1,
    me_person_id=CASE WHEN $4='removed' THEN NULL ELSE me_person_id END,
    focus_person_id=CASE WHEN $4='removed' THEN NULL ELSE focus_person_id END,
    theme_override=CASE WHEN $4='removed' THEN NULL ELSE theme_override END
    WHERE family_id=$1 AND account_id=$2 AND status='active' AND role<>'owner'`,
    [family, target, role === 'removed' ? 'member' : role, role === 'removed' ? 'removed' : 'active'])
  if (result.rowCount !== 1) forbidden()
  return target
}

async function change(db: PoolClient, family: string, account: string, body: Body, members: boolean, checkText:RequireText, graph?: GraphAdapter) {
  const current = await access(db, family, account, true)
  const cmd = members ? body : object(body.cmd)
  const action = members ? 'member' : cmd.type
  if (typeof action !== 'string') invalid()
  const isPersonal = ['theme','focus','bookmark'].includes(action)
  const isGraph = ['add','edit','relation'].includes(action)
  if (members || action === 'rename' || action === 'defaultTheme') {
    if (current.role !== 'owner') forbidden()
  } else if (isGraph) {
    if (current.role === 'member') forbidden()
    if (!graph) throw new ApiError(503, 'GRAPH_UNAVAILABLE', '人物服务暂不可用')
  } else if (!isPersonal) invalid('未知操作')

  const k = key(account, family, body)
  if (await replay(db, k)) return
  if (!Number.isSafeInteger(body.version) ||
    ((isPersonal || body.memberVersion !== undefined) && !Number.isSafeInteger(body.memberVersion))) invalid()
  if (body.version !== current.version ||
    (body.memberVersion !== undefined && body.memberVersion !== current.memberVersion)) {
    throw new ApiError(409, 'VERSION_CONFLICT', '家谱已更新，请刷新后重新核对')
  }

  if (isPersonal) {
    await personal(db, family, account, cmd)
    await record(db, k, family, action, {targetType:'member',targetId:account}, current.memberVersion + 1)
    return
  }
  let target: Target = {targetType:'family', targetId:family}
  if (members) {
    target = {targetType:'member', targetId:await changeRole(db, family, cmd)}
  } else if (action === 'rename') {
    object(cmd, ['type','name'])
    checkText('family',{name:name(cmd.name)})
    await db.query('UPDATE public.families SET name=$2 WHERE id=$1', [family, name(cmd.name)])
  } else if (action === 'defaultTheme') {
    object(cmd, ['type','value'])
    await db.query('UPDATE public.families SET default_theme=$2 WHERE id=$1', [family, theme(cmd.value)])
  } else if (isGraph && graph) {
    target = await graph.write(db, family, account, cmd, checkText)
  } else invalid()
  await db.query(`UPDATE public.families SET version=version+1,
    graph_version=graph_version+$2, access_version=access_version+$3 WHERE id=$1`,
    [family, isGraph ? 1 : 0, members ? 1 : 0])
  await record(db, k, family, members ? 'member.' + cmd.role : action, target, current.version + 1)
}

// Only shown to an owner. A self-reported name helps distinguish accounts, but
// is never used as a person link, access decision, or transfer identifier.
export async function roster(db:PoolClient, family:string) {
  const {rows}=await db.query<{accountId:string;role:Role;name:string|null}>(`
    SELECT m.account_id AS "accountId", m.role,
      (SELECT i.applicant_name FROM invitations i WHERE i.family_id=m.family_id
        AND i.applicant_id=m.account_id AND i.status='approved' ORDER BY i.id DESC LIMIT 1) AS name
    FROM family_members m WHERE m.family_id=$1 AND m.status='active' ORDER BY m.account_id`,[family])
  return rows.map(({accountId,role,name})=>name ? {accountId,role,name} : {accountId,role})
}

export function registerFamilies(app: FastifyInstance, pool: Pool,
  authenticate: (request: FastifyRequest) => Promise<string>, graph?: GraphAdapter, reviewText?:TextReviewer) {
  const path = '/v1/families'
  app.get(path, async request => {
    const account = await authenticate(request)
    const {rows} = await pool.query(`SELECT f.id,f.name,m.role,
      (SELECT count(*)::integer FROM public.persons p WHERE p.family_id=f.id AND p.withdrawn_at IS NULL) AS count
      FROM public.family_members m JOIN public.families f ON f.id=m.family_id
      WHERE f.dissolved_at IS NULL AND m.account_id=$1 AND m.status='active' ORDER BY f.id DESC`, [account])
    return rows
  })

  app.post(path, async request => {
    const account = await authenticate(request)
    const body = object(request.body, ['name','requestId'])
    return checkedWrite(request,account,authenticate,reviewText,check=>transaction(pool, true, async db => {
      const family = await create(db, account, body, check)
      // Recheck the current membership even when creation is replayed.
      await access(db, family, account, true)
      return snapshot(db, family, account, graph)
    }))
  })

  app.get(path + '/:id', async request => {
    const account = await authenticate(request)
    const family = id(object(request.params).id)
    return transaction(pool, false, db => snapshot(db, family, account, graph))
  })

  app.get(path + '/:id/members', async request => {
    const account = await authenticate(request)
    const family = id(object(request.params).id)
    return transaction(pool, false, async db => {
      if ((await access(db, family, account, false)).role !== 'owner') forbidden()
      return roster(db,family)
    })
  })

  for (const route of ['commands', 'members']) {
    const members = route === 'members'
    app.post(path + '/:id/' + route, async request => {
      const account = await authenticate(request)
      const family = id(object(request.params).id)
      const body = object(request.body, ['requestId','version','memberVersion',...(members ? ['accountId','role'] : ['cmd'])])
      return checkedWrite(request,account,authenticate,reviewText,check=>transaction(pool, true, async db => {
        await change(db, family, account, body, members, check, graph)
        return snapshot(db, family, account, graph)
      }))
    })
  }
}
