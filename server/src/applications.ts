import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { ApiError } from './errors.js'
import { transaction, id, object, invalid } from './families.js'
import { type Authenticate, invitation, publicStatus, owner, unavailable, logInvite } from './invites.js'

function text(value:unknown,max:number,required=false) {
  if(value===undefined&&!required)return ''
  if(typeof value!=='string'||/[\x00-\x1f]/.test(value)||value.trim().length>max||
    (required&&!value.trim())) invalid('请核对填写的内容和长度')
  return value.trim()
}

export function registerApplications(app:FastifyInstance,pool:Pool,authenticate:Authenticate) {
  const path='/v1/families/:id/applications'
  app.post('/v1/invitations/apply',async request=>{
    const account=await authenticate(request)
    const body=object(request.body,['token','name','note'])
    const name=text(body.name,16,true),note=text(body.note,80)
    return transaction(pool,true,async db=>{
      const target=await invitation(db,body.token,account,true)
      await db.query(`UPDATE invitations SET status='expired',updated_at=now()
        WHERE family_id=$1 AND applicant_id=$2 AND status='pending' AND expires_at<=clock_timestamp()`,
        [target.family_id,account])
      if((await db.query(`SELECT id FROM invitations WHERE family_id=$1 AND applicant_id=$2 AND status='pending'`,
          [target.family_id,account])).rowCount) {
        throw new ApiError(409,'ALREADY_PENDING','已有申请正在等待审批，请查看我的申请')
      }
      const result=await db.query(`UPDATE invitations SET applicant_id=$1,applicant_name=$2,note=$3,
        status='pending',applied_at=now(),updated_at=now()
        WHERE id=$4 AND status='open' AND expires_at>clock_timestamp() RETURNING id,status`,
        [account,name,note,target.id])
      if(!result.rowCount) unavailable()
      return result.rows[0]
    })
  })
  app.get('/v1/invitations/mine',async request=>{
    const account=await authenticate(request)
    // Pending and former members get only their own receipt, with no family data.
    const result=await pool.query(`SELECT i.id,i.status,i.reason,i.applied_at AS "appliedAt",i.expires_at AS "expiresAt",
        f.id AS "familyId",f.name AS "familyName"
      FROM (SELECT id,family_id,${publicStatus} AS status,reason,applied_at,expires_at
        FROM invitations WHERE applicant_id=$1) i
      LEFT JOIN family_members m ON m.family_id=i.family_id AND m.account_id=$1 AND m.status='active'
      LEFT JOIN families f ON f.id=m.family_id AND f.dissolved_at IS NULL AND i.status='approved'
      ORDER BY i.applied_at DESC,i.id DESC`,[account])
    return result.rows
  })
  app.get(path,async request=>{
    const account=await authenticate(request),family=id(object(request.params).id)
    return transaction(pool,false,async db=>{
      await owner(db,family,account,false)
      return (await db.query(`SELECT id,applicant_id AS "accountId",applicant_name AS name,note,
        applied_at AS "appliedAt",expires_at AS "expiresAt" FROM invitations WHERE family_id=$1
        AND status='pending' AND expires_at>now() ORDER BY applied_at,id`,[family])).rows
    })
  })
  app.post(path+'/:invite/decision',async request=>{
    const account=await authenticate(request),params=object(request.params)
    const family=id(params.id),target=id(params.invite)
    const {decision,reason,applicantId}=object(request.body,['decision','reason','applicantId'])
    if(decision!=='approve'&&decision!=='reject') invalid()
    const applicant=id(applicantId)
    const approve=decision==='approve'
    const note=approve?'':text(reason,80)
    return transaction(pool,true,async db=>{
      const auth=await owner(db,family,account,true)
      const result=await db.query(`UPDATE invitations SET status=$4,reviewer_id=$5,reason=$6,updated_at=now()
        WHERE family_id=$1 AND id=$2 AND applicant_id=$3 AND applicant_id<>$5 AND issuer_id=$5
          AND status='pending' AND expires_at>clock_timestamp() RETURNING status`,
        [family,target,applicant,approve?'approved':'rejected',account,note])
      if(!result.rowCount) unavailable()
      if(approve) {
        const member=await db.query(`INSERT INTO family_members(family_id,account_id,role)
          VALUES ($1,$2,'member') ON CONFLICT (family_id,account_id) DO UPDATE SET
          role='member', status='active', version=family_members.version+1,
          me_person_id=NULL,focus_person_id=NULL,theme_override=NULL
          WHERE family_members.status='removed'`,[family,applicant])
        if(!member.rowCount) throw new ApiError(409,'ALREADY_MEMBER','申请人已是本谱成员')
        await db.query('UPDATE families SET version=version+1,access_version=access_version+1 WHERE id=$1',[family])
      }
      await logInvite(db,family,account,'application.'+decision,target,auth.version+(approve?1:0))
      return result.rows[0]
    })
  })
}
