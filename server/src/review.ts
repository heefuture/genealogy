import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { ApiError } from './errors.js'
import { forbidden, id, invalid, object, transaction } from './families.js'
import { graph } from './graph.js'
import {
  type Authenticate, suggestionsPath, context, issues, present, checkProposal,
  requiredText, requireVersion, requestKey, requireDuplicateConfirmation
} from './suggestions.js'

import {checkedWrite,proposedText,type RequireText} from './checked-write.js'
import type {TextReviewer} from './text-review.js'

type Context = Awaited<ReturnType<typeof context>>
type Issue = Awaited<ReturnType<typeof issues>>[number]

// Only the accepted field is patched. The normal profile validator has already
// checked the merged card. Never write a masked profile or change birth scope.
const columns = {
  name:['display_name'], alias:['alias'], gen:['generation'], sex:['sex'], branch:['branch'],
  birth:['birth_year','birth_precision'], death:['death_year','death_precision'],
  source:['source'], bio:['bio']
} as const

async function apply(c:Context,issue:Issue,body:Record<string,unknown>,check:RequireText) {
  const plan=checkProposal(c,issue)
  requireDuplicateConfirmation(plan.duplicate,body)
  if (plan.type==='relation') {
    return graph.write(c.db,c.family,c.account,{type:'relation',op:plan.op},check)
  }
  check('person',proposedText(issue.field,issue.proposed_value))
  const keys=columns[issue.field!]
  const assignments=keys.map((key,index)=>key+'=$'+(index+3)).join(',')
  const result=await c.db.query(`UPDATE persons SET ${assignments},version=version+1
    WHERE family_id=$1 AND id=$2 AND withdrawn_at IS NULL`,
    [c.family,issue.person_id,...keys.map(key=>plan.normalized[key])])
  if(result.rowCount!==1) throw new ApiError(409,'STALE_PERSON','人物已变更，请重新核对')
  return {targetType:'person',targetId:issue.person_id}
}

async function review(c:Context,issueId:string,body:Record<string,unknown>,check:RequireText) {
  const {key,hash}=requestKey(body)
  const [issue]=await issues(c,issueId)
  if (!issue || issue.author_id===c.account) forbidden()
  const item=present(c,issue)
  if (!item) forbidden()
  if (issue.status!=='pending') {
    if(issue.reviewer_id===c.account && issue.review_id===key && issue.review_hash===hash) return item
    throw new ApiError(409,'ALREADY_REVIEWED','这条建议已处理，请刷新查看结果')
  }
  if (body.decision!=='accept' && body.decision!=='reject') invalid()
  if ((body.rechecked!==undefined && typeof body.rechecked!=='boolean') ||
      (body.allowDuplicate!==undefined && typeof body.allowDuplicate!=='boolean')) invalid()
  requireVersion(c.version,body.version)
  const accepted = body.decision==='accept'
  const reason = accepted ? null : requiredText(body.reason,100,'驳回原因')
  if(reason)check('suggestion',{reason})
  let target = {targetType:'issue',targetId:issueId}
  if (accepted) {
    if (item.stale && body.rechecked!==true) {
      throw new ApiError(400,'RECHECK_REQUIRED','原记录已改变，请重新比对后再确认')
    }
    target=await apply(c,issue,body,check)
    await c.db.query('UPDATE families SET version=version+1, graph_version=graph_version+1 WHERE id=$1',[c.family])
    c.version++
  }
  // The family lock covers graph edits, membership changes, replay and the receipt.
  await c.db.query(`INSERT INTO issue_revisions
    (family_id,issue_id,reviewer_id,status,reason,family_version,request_id,request_hash)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [c.family,issueId,c.account,accepted?'accepted':'rejected',reason,c.version,key,hash])
  await c.db.query(`INSERT INTO operation_logs(family_id,account_id,action,target_type,target_id,target_version)
    VALUES ($1,$2,$3,$4,$5,$6)`,
    [c.family,c.account,accepted?'suggest.accept':'suggest.reject',target.targetType,target.targetId,c.version])
  const after=accepted ? await context(c.db,c.family,c.account,false,true) : c
  return present(after,(await issues(after,issueId))[0]!)
}

export function registerReview(app:FastifyInstance,pool:Pool,authenticate:Authenticate,reviewText?:TextReviewer) {
  app.post(suggestionsPath+'/:suggestionId/review',async request=>{
    const account=await authenticate(request)
    const params=object(request.params)
    const family=id(params.id), issueId=id(params.suggestionId)
    const body=object(request.body,['requestId','version','decision','reason','rechecked','allowDuplicate'])
    return checkedWrite(request,account,authenticate,reviewText,check=>
      transaction(pool,true,async db=>review(await context(db,family,account,true,true),issueId,body,check)))
  })
}
