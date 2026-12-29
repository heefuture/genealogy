import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Pool, PoolClient } from 'pg'
import { ApiError } from './errors.js'
import { access, forbidden, id, invalid, object, transaction } from './families.js'

type Transfer = { id:string; from:string; to:string }

function stale(): never {
  throw new ApiError(409,'VERSION_CONFLICT','家谱或交接状态已改变，请重新核对')
}

async function pending(db:PoolClient, family:string, actor:string) {
  const {rows} = await db.query<Transfer>(`SELECT id, initiator_id AS "from", successor_id AS "to"
    FROM public.ownership_transfers WHERE family_id=$1 AND status='pending'
    AND $2 IN (initiator_id, successor_id)`,[family,actor])
  return rows[0] ?? null
}

async function familyName(db:PoolClient, family:string) {
  const {rows} = await db.query<{name:string}>(
    'SELECT name FROM public.families WHERE id=$1 AND dissolved_at IS NULL',[family])
  return rows[0]?.name ?? forbidden()
}

async function invalidateInvitations(db:PoolClient, family:string) {
  await db.query(`UPDATE public.invitations SET status='revoked', updated_at=now()
    WHERE family_id=$1 AND status IN ('open','pending')`,[family])
}

async function transferOwner(db:PoolClient, family:string, current:Transfer) {
  // A partial unique index enforces at most one active owner. Both changes
  // commit together and the family lock excludes a concurrent role change.
  const demoted = await db.query(`UPDATE public.family_members SET role='member', version=version+1
    WHERE family_id=$1 AND account_id=$2 AND role='owner' AND status='active'`,[family,current.from])
  if (demoted.rowCount !== 1) stale()
  const promoted = await db.query(`UPDATE public.family_members SET role='owner', version=version+1
    WHERE family_id=$1 AND account_id=$2 AND role<>'owner' AND status='active'`,[family,current.to])
  if (promoted.rowCount !== 1) stale()
  await invalidateInvitations(db,family)
}

async function change(db:PoolClient, family:string, actor:string, body:Record<string,unknown>) {
  const member = await access(db,family,actor,true)
  const name = await familyName(db,family)
  const {version,action} = body
  if (!Number.isSafeInteger(version)) invalid()
  if (version !== member.version) stale()
  const owner = member.role === 'owner'
  const base = ['action','version']
  let target = family
  let type = 'transfer'

  if (action === 'offer') {
    object(body,[...base,'accountId'])
    if (!owner) forbidden()
    const successor = id(body.accountId)
    if (successor === actor) invalid('请选择本谱的其他成员')
    if (await pending(db,family,actor)) stale()
    const {rows} = await db.query<{id:string}>(`INSERT INTO public.ownership_transfers
      (family_id,initiator_id,successor_id)
      SELECT family_id,$2,account_id FROM public.family_members
      WHERE family_id=$1 AND account_id=$3 AND status='active' AND role<>'owner' RETURNING id`,
      [family,actor,successor])
    target = rows[0]?.id ?? invalid('请选择本谱已加入的成员')
  } else if (action === 'accept' || action === 'decline' || action === 'withdraw') {
    object(body,[...base,'transferId'])
    const offer = await pending(db,family,actor)
    if (!offer || (action === 'withdraw' ? !owner || offer.from !== actor : owner || offer.to !== actor)) forbidden()
    if (offer.id !== id(body.transferId)) stale()
    const result = await db.query(`UPDATE public.ownership_transfers SET status=$3, resolved_at=now()
      WHERE family_id=$1 AND id=$2 AND status='pending'`,
      [family,offer.id,{accept:'accepted',decline:'declined',withdraw:'withdrawn'}[action]])
    if (result.rowCount !== 1) stale()
    if (action === 'accept') await transferOwner(db,family,offer)
    target = offer.id
  } else if (action === 'leave' || action === 'dissolve') {
    if (action === 'leave') {
      object(body,base)
      if (owner) invalid('管理员需先完成管理权交接')
      type = 'member'
      target = actor
    } else {
      object(body,[...base,'name','confirmed'])
      if (!owner) forbidden()
      if (body.name !== name || body.confirmed !== true) invalid('请输入完整谱名并再次确认')
      type = 'family'
      await db.query('UPDATE public.families SET dissolved_at=now() WHERE id=$1',[family])
      await invalidateInvitations(db,family)
    }
    // A departure removes access and private preferences, never the people or links.
    await db.query(`UPDATE public.family_members SET status='removed', role='member', version=version+1,
      me_person_id=NULL, focus_person_id=NULL, theme_override=NULL
      WHERE family_id=$1 AND status='active' AND ($2 OR account_id=$3)`,[family,action==='dissolve',actor])
  } else invalid()

  const permissionsChanged = action === 'accept' || action === 'leave' || action === 'dissolve'
  await db.query(`UPDATE public.families SET version=version+1, access_version=access_version+$2
    WHERE id=$1`,[family,permissionsChanged ? 1 : 0])
  await db.query(`INSERT INTO public.operation_logs
    (family_id,account_id,action,target_type,target_id,target_version) VALUES ($1,$2,$3,$4,$5,$6)`,
    [family,actor,'succession.'+action,type,target,version+1])
  return {status:action}
}

export function registerSuccession(app:FastifyInstance, pool:Pool,
  authenticate:(r:FastifyRequest)=>Promise<string>) {
  const path = '/v1/families/:id/succession'
  app.get(path,async request=>{
    const actor = await authenticate(request)
    const family = id(object(request.params).id)
    return transaction(pool,false,async db=>{
      const {role,version} = await access(db,family,actor,false)
      const name = await familyName(db,family)
      const transfer = await pending(db,family,actor)
      const candidates = role === 'owner' && !transfer
        ? (await db.query(`SELECT account_id AS "accountId",role FROM public.family_members
          WHERE family_id=$1 AND status='active' AND role<>'owner' ORDER BY account_id`,[family])).rows
        : []
      return {name,version,role,pending:transfer,candidates}
    })
  })
  app.post(path,async request=>{
    const actor = await authenticate(request)
    const family = id(object(request.params).id)
    const body = object(request.body)
    return transaction(pool,true,db=>change(db,family,actor,body))
  })
}
