import test from 'node:test'
import assert from 'node:assert/strict'
import {withCollaboration} from './collab.js'

test('5.1 单次私有邀请仅管理员发卡，预览无人物，过期撤回均失效',async t=>{
  const {admin,call,owner,guest,family,path,invites,issue}=await withCollaboration(t)
  const body={requestId:'one',hours:24}
  await call(invites,guest.token,body,403)
  await call(invites,owner.token,{...body,hours:9999},400)
  const first=await call(invites,owner.token,body)
  assert.match(first.token,/^[A-Za-z0-9_-]{32}$/)
  await call(invites,owner.token,body,409)
  const list=await call(invites,owner.token)
  assert.equal(list.length,1)
  assert.deepEqual(Object.keys(list[0]).sort(),['expiresAt','id','status'])
  const preview=(token:string,status=200)=>call('invitations/preview',guest.token,{token},status)
  assert.deepEqual(await preview(first.token),{expiresAt:first.expiresAt,status:'open'})
  await call(path,guest.token,undefined,403)
  await call(invites+'/'+first.id+'/revoke',owner.token,{})
  await preview(first.token,410)
  const expiring=await issue()
  await admin.query("UPDATE invitations SET created_at=now()-interval '2 days',expires_at=now()-interval '1 day' WHERE id=$1",[expiring.id])
  await preview(expiring.token,410)
  assert.equal((await call(invites,owner.token)).find((r:{id:string})=>r.id===expiring.id).status,'expired')
  assert.equal((await admin.query('SELECT family_id FROM invitations WHERE family_id=$1',[family.id])).rowCount,2)
})
