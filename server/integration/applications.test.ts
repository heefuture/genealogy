import test from 'node:test'
import assert from 'node:assert/strict'
import {withCollaboration} from './collab.js'

test('5.2 并发抢占、审批权限、拒绝和过期、移除后仅能持新卡重新申请',async t=>{
  const {admin,call,send,guest,owner,login,path,issue,invites}=await withCollaboration(t)
  const third=await login('another')
  const apply='invitations/apply',mine='invitations/mine',review=path+'/applications'
  const card=await issue()
  const body={name:'家人',note:'请核对',token:card.token}
  await call(apply,guest.token,{...body,role:'owner'},400)
  const claimed=await Promise.all([guest,third].map(u=>send(apply,u.token,body)))
  assert.deepEqual(claimed.map(x=>x.status).sort(),[200,410])
  const [who,other]=claimed[0]!.status===200?[guest,third]:[third,guest]
  await call(apply,who.token,body,410)
  assert.deepEqual(await call('families',who.token),[])
  await call(path,who.token,undefined,403)
  await call(review,who.token,undefined,403)
  assert.deepEqual(await call(mine,other.token),[])
  assert.equal((await call(mine,who.token))[0].familyName,null)
  const rows=await call(review,owner.token)
  assert.equal(rows.length,1)
  assert.equal(rows[0].accountId,who.accountId)
  const decision=review+'/'+card.id+'/decision'
  const approve={decision:'approve',applicantId:who.accountId}
  await call(decision,other.token,approve,403)
  await call(decision,owner.token,{...approve,applicantId:other.accountId},410)
  await call(decision,owner.token,{...approve,role:'editor'},400)
  const old=await issue()
  await call(apply,who.token,{...body,token:old.token},409)
  const results=await Promise.all([1,2].map(()=>send(decision,owner.token,approve)))
  assert.deepEqual(results.map(x=>x.status).sort(),[200,410])
  assert.equal((await call(path,who.token)).role,'member')
  assert.equal((await call(mine,who.token))[0].familyName,'协作测试谱')
  await call(path+'/members',owner.token,{accountId:who.accountId,version:2,requestId:'remove',role:'removed'})
  assert.equal((await call(mine,who.token))[0].status,'removed')
  await call(apply,who.token,{...body,token:old.token},410)
  await call(decision,owner.token,approve,410)
  await call(path,who.token,undefined,403)
  for(const state of ['rejected','expired','revoked','approved']){
    const next=await issue()
    const endpoint=review+'/'+next.id+'/decision'
    await call(apply,who.token,{...body,token:next.token})
    if(state==='expired') await admin.query(`UPDATE invitations SET created_at=now()-interval '2 days',
      expires_at=now()-interval '1 day' WHERE id=$1`,[next.id])
    if(state==='revoked') await call(invites+'/'+next.id+'/revoke',owner.token,{})
    if(state==='rejected') await call(endpoint,owner.token,{...approve,decision:'reject',reason:'需核对'})
    if(state==='approved') await call(endpoint,owner.token,approve)
    await call(endpoint,owner.token,approve,410)
    const receipt=(await call(mine,who.token))[0]
    assert.equal(receipt.status,state)
    if(state==='rejected') assert.equal(receipt.reason,'需核对')
    if(state!=='approved') await call(path,who.token,undefined,403)
  }
  assert.equal((await call(path,who.token)).role,'member')
  assert.equal((await call(path+'/members',owner.token)).length,2)
})
