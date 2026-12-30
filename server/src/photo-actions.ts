import type {PoolClient} from 'pg'
import {ApiError} from './errors.js'
import {id, invalid, object} from './families.js'

// The caller holds the family write lock, has checked editor access and the
// album version, and advances persons.photo_version in the same transaction.
export async function photoAction(db:PoolClient, family:string, person:string, account:string, action:unknown):Promise<void> {
  const cmd = object(action)
  const owner = [family, person]

  if (cmd.type === 'revoke') {
    object(cmd, ['type'])
    // Cancel unfinished batches too, so a late upload cannot restore a grant.
    await db.query(`UPDATE photo_batches SET state='cancelled'
      WHERE family_id=$1 AND person_id=$2 AND state='pending'`, owner)
    await db.query(`UPDATE person_photos SET state='retired', retired_at=now(), avatar=false,
      position=NULL, version=version+1 WHERE family_id=$1 AND person_id=$2 AND state<>'retired'`, owner)
  } else {
    const {rows} = await db.query<{id:string;scope:string}>(`SELECT id,scope FROM person_photos
      WHERE family_id=$1 AND person_id=$2 AND state='visible' ORDER BY position`, owner)
    const current = rows.map(row => row.id)
    // Position uniqueness is deferred until commit, including swaps.
    const reorder = async (ids:string[]) => {
      await db.query(`UPDATE person_photos SET position=array_position($3::bigint[],id)-1, version=version+1
        WHERE family_id=$1 AND person_id=$2 AND state='visible'
        AND position<>array_position($3::bigint[],id)-1`, [...owner, ids])
    }

    if (cmd.type === 'order') {
      object(cmd, ['type','ids'])
      if (!Array.isArray(cmd.ids) || !cmd.ids.length || cmd.ids.length !== current.length) invalid('请提交完整的照片顺序')
      const ids = cmd.ids.map(id)
      if (new Set(ids).size !== ids.length || !current.every(key => ids.includes(key))) invalid('请核对照片顺序')
      await reorder(ids)
    } else {
      if (cmd.type !== 'avatar' && cmd.type !== 'delete' && cmd.type !== 'scope') invalid('未知的照片操作')
      object(cmd, cmd.type === 'scope' ? ['type','id','scope','confirmed'] : ['type','id'])
      const photo = id(cmd.id)
      const target = rows.find(row => row.id === photo)
      if (!target) throw new ApiError(404, 'PHOTO_UNAVAILABLE', '照片已不可用')
      const keys = [...owner, photo]
      if (cmd.type === 'avatar') {
        // Clear first because the partial unique avatar index is immediate.
        await db.query(`UPDATE person_photos SET avatar=false, version=version+1
          WHERE family_id=$1 AND person_id=$2 AND avatar AND id<>$3`, keys)
        await db.query(`UPDATE person_photos SET avatar=true, version=version+1
          WHERE family_id=$1 AND person_id=$2 AND id=$3 AND state='visible'`, keys)
      } else if (cmd.type === 'delete') {
        await db.query(`UPDATE person_photos SET state='retired', retired_at=now(), avatar=false,
          position=NULL, version=version+1 WHERE family_id=$1 AND person_id=$2 AND id=$3 AND state='visible'`, keys)
        await reorder(current.filter(key => key !== photo))
      } else {
        if ((cmd.scope !== 'editors' && cmd.scope !== 'members') ||
            (cmd.confirmed !== undefined && typeof cmd.confirmed !== 'boolean')) invalid()
        if (cmd.scope === target.scope) invalid('照片已使用该可见范围')
        if (cmd.scope === 'members' && cmd.confirmed !== true) {
          throw new ApiError(400, 'PHOTO_CONSENT_REQUIRED', '请确认已取得扩大照片及头像可见范围的授权')
        }
        await db.query(`WITH changed AS (
          UPDATE person_photos SET scope=$4, version=version+1
          WHERE family_id=$1 AND person_id=$2 AND id=$3 AND state='visible'
          RETURNING family_id,person_id,id,scope,version
        ) INSERT INTO photo_scope_events(family_id,person_id,photo_id,account_id,scope,photo_version)
          SELECT family_id,person_id,id,$5,scope,version FROM changed`, [...keys, cmd.scope, account])
      }
      await db.query(`INSERT INTO operation_logs(family_id,account_id,action,target_type,target_id,target_version)
        SELECT family_id,$4,$5,'person_photo',id,version FROM person_photos
        WHERE family_id=$1 AND person_id=$2 AND id=$3`, [...keys, account, 'photo.' + cmd.type])
      return
    }
  }

  await db.query(`INSERT INTO operation_logs(family_id,account_id,action,target_type,target_id,target_version)
    SELECT family_id,$3,$4,'person',id,photo_version+1 FROM persons
    WHERE family_id=$1 AND id=$2`, [...owner, account, 'photo.' + cmd.type])
}
