import type { FastifyInstance, FastifyRequest } from 'fastify'
import { createHash, randomBytes } from 'node:crypto'
import type { Pool, PoolClient } from 'pg'
import { ApiError } from './errors.js'
import { access, transaction, id, object, invalid, forbidden } from './families.js'

export type Authenticate = (request:FastifyRequest)=>Promise<string>
export const invitePath = '/v1/families/:id/invitations'
const hash = (value:string)=>createHash('sha256').update(value).digest()
export const publicStatus = `CASE WHEN status IN ('open','pending') AND expires_at<=now()
  THEN 'expired' ELSE status END`
export function unavailable():never {
  throw new ApiError(410,'INVITE_UNAVAILABLE','邀请已失效，请联系管理员重新邀请')
}
export async function owner(db:PoolClient,family:string,account:string,write:boolean) {
  const auth=await access(db,family,account,write)
  if (auth.role!=='owner') forbidden()
  return auth
}
export async function logInvite(db:PoolClient,family:string,actor:string,action:string,target:string,version:number) {
  await db.query(`INSERT INTO operation_logs(family_id,account_id,action,target_type,target_id,target_version)
    VALUES($1,$2,$3,'invitation',$4,$5)`,[family,actor,action,target,version])
}

// Acquire locks in family -> invitation order, the same as revocation and handover.
// Never reveal a family name, id or member information to a token holder.
export async function invitation(db:PoolClient,raw:unknown,account:string,write:boolean) {
  if(typeof raw!=='string' || !/^[a-zA-Z0-9_-]{32}$/.test(raw)) unavailable()
  const digest=hash(raw)
  const {rows:[found]}=await db.query('SELECT family_id FROM invitations WHERE token_hash=$1',[digest])
  if(!found) unavailable()
  const family=found.family_id as string
  const exists=await db.query('SELECT id FROM families WHERE id=$1 AND dissolved_at IS NULL'+
    (write?' FOR UPDATE':''),[family])
  if(!exists.rowCount) unavailable()
  const {rows:[invite]}=await db.query(`SELECT i.id, i.family_id, i.expires_at AS "expiresAt",i.status
    FROM invitations i JOIN family_members m ON m.family_id=i.family_id AND m.account_id=i.issuer_id
    WHERE i.token_hash=$1 AND i.family_id=$2 AND m.role='owner' AND m.status='active'
      AND i.expires_at>clock_timestamp() AND i.status='open'
      AND NOT EXISTS (SELECT 1 FROM family_members old WHERE old.family_id=i.family_id
        AND old.account_id=$3 AND old.removed_at>=i.created_at)`+(write?' FOR UPDATE OF i':''),[digest,family,account])
  if(!invite) unavailable()
  if((await db.query("SELECT 1 FROM family_members WHERE family_id=$1 AND account_id=$2 AND status='active'",
      [family,account])).rowCount) throw new ApiError(409,'ALREADY_MEMBER','你已经是本谱成员')
  return invite
}

export function registerInvites(app:FastifyInstance,pool:Pool,authenticate:Authenticate) {
  app.post(invitePath,async request=>{
    const account=await authenticate(request)
    const family=id(object(request.params).id)
    const {requestId,hours}=object(request.body,['requestId','hours'])
    if(typeof requestId!=='string'||!/^[\w.-]{1,128}$/.test(requestId) ||
        (hours!==24 && hours!==72 && hours!==168)) invalid('请选择邀请有效期')
    return transaction(pool,true,async db=>{
      const auth=await owner(db,family,account,true)
      const issued=await db.query('SELECT id FROM invitations WHERE family_id=$1 AND issuer_id=$2 AND request_id=$3',
        [family,account,requestId])
      if(issued.rowCount) throw new ApiError(409,'ALREADY_ISSUED','邀请已生成，若未收到请撤回后重新生成')
      const recent=await db.query(`SELECT id FROM invitations WHERE family_id=$1
        AND created_at>now()-interval '1 minute' LIMIT 20`,[family])
      if(recent.rows.length>=20) throw new ApiError(429,'INVITE_LIMIT','请稍后再邀请')
      const token=randomBytes(24).toString('base64url')
      const {rows:[row]}=await db.query(`INSERT INTO invitations(family_id,issuer_id,request_id,token_hash,expires_at)
        VALUES ($1,$2,$3,$4,now()+make_interval(hours=>$5::integer))
        RETURNING id,status,expires_at AS "expiresAt"`,[family,account,requestId,hash(token),hours])
      await logInvite(db,family,account,'invite.issue',row.id,auth.version)
      return {...row,token}
    })
  })
  app.get(invitePath,async request=>{
    const account=await authenticate(request)
    const family=id(object(request.params).id)
    return transaction(pool,false,async db=>{
      await owner(db,family,account,false)
      return (await db.query(`SELECT id, ${publicStatus} AS status, expires_at AS "expiresAt"
        FROM invitations WHERE family_id=$1 ORDER BY (status IN ('open','pending') AND expires_at>now()) DESC,id DESC`,
        [family])).rows
    })
  })
  app.post(invitePath+'/:invite/revoke',async request=>{
    const account=await authenticate(request)
    const params=object(request.params),family=id(params.id),target=id(params.invite)
    return transaction(pool,true,async db=>{
      const auth=await owner(db,family,account,true)
      const result=await db.query(`UPDATE invitations SET status='revoked',updated_at=now()
        WHERE family_id=$1 AND id=$2 AND status IN ('open','pending') AND expires_at>clock_timestamp()`,
        [family,target])
      if(!result.rowCount) unavailable()
      await logInvite(db,family,account,'invite.revoke',target,auth.version)
      return {status:'revoked'}
    })
  })
  app.post('/v1/invitations/preview',async request=>{
    const account=await authenticate(request)
    const {token}=object(request.body,['token'])
    return transaction(pool,false,async db=>{
      const invite=await invitation(db,token,account,false)
      return {status:'open',expiresAt:invite.expiresAt}
    })
  })
}
