import {createHash} from 'node:crypto'
import type {PoolClient} from 'pg'
import {ApiError} from './errors.js'

type Target={id:string;family_id:string;person_id:string;person_no:number;display_name:string|null;
  alias:string|null;kind:'hide'|'delete';version:number;current_version:string}
const affected='family_id=$1 AND (person_id=$2 OR old_id=$2 OR next_id=$2)'
export async function impact(db:PoolClient,r:Target) {
  const args=[r.family_id,r.person_id]
  const words=[r.display_name,r.alias].filter((v):v is string=>!!v).sort((a,b)=>b.length-a.length)
  const links=(await db.query('SELECT id FROM public.relations WHERE family_id=$1 AND (from_id=$2 OR to_id=$2) ORDER BY id',args)).rows
  const photos=(await db.query(`SELECT id,state,version FROM person_photos WHERE family_id=$1
    AND person_id=$2 AND cleaned_at IS NULL ORDER BY id`,args)).rows
  const issues=(await db.query('SELECT id FROM issues WHERE '+affected+' ORDER BY id',args)).rows
  // Match literal names, including older editions. Never expose archived text in the preview.
  const editions=(await db.query(`WITH matches AS (
    SELECT DISTINCT article FROM memory_editions WHERE family_id=$1 AND EXISTS
      (SELECT 1 FROM unnest($2::text[]) AS names(word) WHERE strpos(title,word)>0 OR strpos(body,word)>0
       OR strpos(source,word)>0 OR strpos(branch,word)>0 OR strpos(note,word)>0))
    SELECT e.id,e.article,e.state,CASE WHEN state<>'archived' THEN title END AS title
    FROM memory_editions e JOIN matches USING(article) WHERE family_id=$1 ORDER BY e.id DESC`,
    [r.family_id,words])).rows
  const articles=new Map<string,string>()
  for(const e of editions)if(!articles.has(e.article)||!articles.get(e.article))articles.set(e.article,e.title)
  const feedback=(await db.query(`SELECT id FROM memory_feedback WHERE family_id=$1 AND
    (article=ANY($3::uuid[]) OR EXISTS(SELECT 1 FROM unnest($2::text[]) AS names(word) WHERE strpos(reason,word)>0))
    ORDER BY id`,[r.family_id,words,[...articles.keys()]])).rows
  const stamp=createHash('sha256').update(JSON.stringify([r.id,r.version,r.current_version,links,photos,issues,editions,feedback])).digest('hex')
  const preview={stamp,links:links.length,photos:photos.length,issues:issues.length,feedback:feedback.length,
    articles:[...articles.values()].map(title=>title||'历史存档')}
  return {preview,articles:[...articles.keys()],feedback:feedback.map(f=>f.id),words}
}

export async function processTarget(db:PoolClient,r:Target,account:string,plan:Awaited<ReturnType<typeof impact>>) {
  const family=r.family_id,person=r.person_id,args=[family,person]
  const erase=r.kind==='delete'
  await db.query("UPDATE memory_editions SET state='archived' WHERE family_id=$1 AND article=ANY($2::uuid[])",[family,plan.articles])
  await db.query(`UPDATE memory_feedback SET closed_at=now(),closed_by=$3 WHERE family_id=$1
    AND id=ANY($2::bigint[]) AND closed_at IS NULL`,[family,plan.feedback,account])
  await db.query(`UPDATE privacy_codes SET revoked_at=now() WHERE family_id=$1 AND person_id=$2 AND used_at IS NULL`,args)
  await db.query(`UPDATE family_members SET version=version+1,
    focus_person_id=CASE WHEN focus_person_id=$2 THEN NULL ELSE focus_person_id END,
    me_person_id=CASE WHEN me_person_id=$2 THEN NULL ELSE me_person_id END
    WHERE family_id=$1 AND (focus_person_id=$2 OR me_person_id=$2)`,args)
  if(erase){
    for(const word of plan.words){
      await db.query(`UPDATE memory_editions SET title=replace(title,$3,'＊'),body=replace(body,$3,'＊'),
        note=replace(note,$3,'＊'),source=replace(source,$3,'＊'),branch=replace(branch,$3,'＊')
        WHERE family_id=$1 AND article=ANY($2::uuid[])`,[family,plan.articles,word])
      await db.query(`UPDATE memory_feedback SET reason=replace(reason,$3,'＊')
        WHERE family_id=$1 AND id=ANY($2::bigint[])`,[family,plan.feedback,word])
    }
    await db.query(`UPDATE issue_revisions SET reason='已清除' WHERE family_id=$1 AND reason IS NOT NULL
      AND issue_id IN (SELECT id FROM issues WHERE ${affected})`,args)
    await db.query(`UPDATE issues SET evidence='已清除',before_value=CASE WHEN kind='profile' THEN '' END,
      proposed_value=CASE WHEN kind='profile' THEN '' END WHERE ${affected}`,args)
    await db.query(`WITH removed AS (DELETE FROM public.relations WHERE family_id=$1
      AND (from_id=$2 OR to_id=$2) RETURNING from_id,to_id)
      UPDATE persons SET version=version+1 WHERE family_id=$1 AND id<>$2 AND
      id IN (SELECT from_id FROM removed UNION SELECT to_id FROM removed)`,args)
    // The photo reset trigger retires both visible and unfinished uploads in the same transaction.
    await db.query(`UPDATE persons SET display_name=NULL,alias=NULL,generation=NULL,sex='unspecified',life='unknown',
      branch=NULL,birth_year=NULL,birth_precision='unrecorded',birth_month=NULL,birth_scope='editors',
      death_year=NULL,death_precision='unrecorded',source=NULL,bio=NULL,record_basis=NULL,
      withdrawn_at=now(),version=version+1 WHERE family_id=$1 AND id=$2`,args)
    await db.query(`UPDATE privacy_requests SET note='已清除',result='' WHERE family_id=$1 AND person_id=$2`,args)
  }else{
    await db.query('UPDATE persons SET hidden_at=now(),version=version+1 WHERE family_id=$1 AND id=$2',args)
  }
  await db.query(`UPDATE families SET version=version+1,graph_version=graph_version+1,
    initial_person_id=CASE WHEN initial_person_id=$2 THEN (SELECT id FROM persons WHERE family_id=$1
      AND withdrawn_at IS NULL ORDER BY hidden_at IS NOT NULL,person_no LIMIT 1) ELSE initial_person_id END WHERE id=$1`,args)
  await db.query(`UPDATE privacy_requests SET status='rejected',result='资料已处理',handled_by=$4,
    version=version+1,updated_at=now() WHERE family_id=$1 AND person_id=$2 AND id<>$3
    AND status IN ('pending','verified') AND ($5 OR kind='hide')`,[family,person,r.id,account,erase])
}

export async function ensureClean(db:PoolClient,r:Target){
  const files=await db.query('SELECT 1 FROM person_photos WHERE family_id=$1 AND person_id=$2 AND cleaned_at IS NULL LIMIT 1',
    [r.family_id,r.person_id])
  if(files.rowCount)throw new ApiError(409,'FILES_PENDING','照片仍在清理，请稍后刷新')
}
