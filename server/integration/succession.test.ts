import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildApi } from '../src/api.js'
import { migrate, readMigrations } from '../src/schema.js'
import { startCluster } from './cluster.js'

test('5.5 管理权交接、退出与解散', {timeout:120000}, async t=>{
  const {admin,runtime} = await startCluster(t)
  const migrations = readMigrations()
  const app = buildApi(runtime,migrations,{appId:'succession-test',exchange:async code=>code})
  try {
    await migrate(admin,migrations,'genealogy_api')
    const request = (path:string,token:string,payload?:object) =>
      app.inject({method:payload?'POST':'GET',url:'/v1/'+path,headers:token?{authorization:'Bearer '+token}:{},payload})
    async function call(path:string,token:string,payload?:object,status=200) {
      const response = await request(path,token,payload)
      assert.equal(response.statusCode,status,path+' '+(response.json().code ?? ''))
      return response.json()
    }
    const login = (code:string)=>call('auth/wechat','',{code})
    const owner = await login('original'), nominee = await login('next')
    const member = await login('member'), stranger = await login('stranger')
    const body = {name:'同名家谱',requestId:'create'}
    const f = await call('families',owner.token,body)
    const other = await call('families',stranger.token,body)
    const path = 'families/'+f.id, route = path+'/succession'
    await admin.query(`INSERT INTO family_members(family_id,account_id,role)
      VALUES ($1,$2,'editor'),($1,$3,'member')`,[f.id,nominee.accountId,member.accountId])
    await admin.query(`INSERT INTO persons(family_id,person_no,life,display_name,adult_confirmed_at)
      VALUES ($1,1,'living','虚构人物',now())`,[f.id])
    const invite = (token:string,requestId:string) => call(path+'/invitations',token,{hours:24,requestId})
    const open = await invite(owner.token,'initial')
    const pending = await invite(owner.token,'pending')
    await admin.query(`UPDATE invitations SET status='pending',applicant_id=$1,
      applicant_name='测试亲属',applied_at=now() WHERE id=$2`,[stranger.accountId,pending.id])
    const status = (token:string)=>call(route,token)
    const send = (action:string,version:number,extra:object={},token=owner.token,expected=200) =>
      call(route,token,{action,version,...extra},expected)

    await t.test('仅管理员提名本谱成员，交接可撤回或婉拒，其他成员不可查阅',async()=>{
      await call(route,'',undefined,401)
      await call(route,stranger.token,undefined,403)
      assert.equal((await status(owner.token)).candidates.length,2)
      assert.deepEqual((await status(nominee.token)).candidates,[])
      await send('leave',1,{},owner.token,400)
      await send('offer',1,{accountId:owner.accountId},owner.token,400)
      await send('offer',1,{accountId:stranger.accountId},owner.token,400)
      await send('offer',1,{accountId:member.accountId},nominee.token,403)
      await send('offer',1,{accountId:nominee.accountId})
      const offer = (await status(nominee.token)).pending
      assert.equal(offer.to,nominee.accountId)
      assert.equal(offer.from,owner.accountId)
      assert.equal((await status(member.token)).pending,null)
      await send('accept',2,{transferId:offer.id},member.token,403)
      await send('accept',2,{transferId:offer.id},owner.token,403)
      await send('withdraw',2,{transferId:offer.id})
      await send('offer',3,{accountId:nominee.accountId})
      const again = (await status(nominee.token)).pending
      assert.notEqual(again.id,offer.id)
      await send('accept',4,{transferId:offer.id},nominee.token,409)
      await send('decline',4,{transferId:again.id},nominee.token)
      assert.equal((await status(owner.token)).pending,null)
    })

    await t.test('移除继任者后，即使再次入谱也不能接受旧交接',async()=>{
      await send('offer',5,{accountId:member.accountId})
      const offer = (await status(member.token)).pending
      await call(path+'/members',owner.token,{version:6,accountId:member.accountId,role:'removed',requestId:'remove'})
      await admin.query("UPDATE family_members SET status='active' WHERE family_id=$1 AND account_id=$2",
        [f.id,member.accountId])
      assert.equal((await status(member.token)).pending,null)
      await send('accept',7,{transferId:offer.id},member.token,403)
      await send('offer',7,{accountId:nominee.accountId})
    })

    await t.test('交接回滚后原管理员仍在，重复接任只能生效一次，旧邀请作废',async()=>{
      const {id:transferId} = (await status(nominee.token)).pending
      // Fail the final audit write in this temporary database, after both role updates.
      await admin.query("ALTER TABLE operation_logs ADD CONSTRAINT audit_failure CHECK (action<>'succession.accept')")
      try {
        await send('accept',8,{transferId},nominee.token,500)
        assert.equal((await status(owner.token)).role,'owner')
        assert.equal((await status(nominee.token)).role,'editor')
        assert.equal((await status(nominee.token)).pending.id,transferId)
        assert.equal((await call('invitations/preview',stranger.token,{token:open.token})).status,'open')
      } finally {await admin.query('ALTER TABLE operation_logs DROP CONSTRAINT audit_failure')}
      const accept = ()=>request(route,nominee.token,{action:'accept',version:8,transferId})
      const responses = await Promise.all([accept(),accept()])
      assert.deepEqual(responses.map(r=>r.statusCode).sort(),[200,409])
      const list = await call(path+'/members',nominee.token)
      assert.deepEqual(list.filter((r:{role:string})=>r.role==='owner'),[{role:'owner',accountId:nominee.accountId}])
      assert.equal((await status(owner.token)).role,'member')
      await call('invitations/preview',stranger.token,{token:open.token},410)
      const cards = await call(path+'/invitations',nominee.token)
      assert.equal(cards.filter((c:{status:string})=>c.status==='revoked').length,2)
      await call(path+'/members',owner.token,undefined,403)
      await send('leave',9)
      await call(path,owner.token,undefined,403)
      assert.equal((await call(path,nominee.token)).people[0].name,'虚构人物')
    })

    await t.test('完整谱名和二次确认缺一不可，解散后全员失权，另一份同名谱保留',async()=>{
      const fresh = await invite(nominee.token,'final')
      await send('offer',10,{accountId:member.accountId},nominee.token)
      const confirmation = {name:f.name,confirmed:true}
      await send('dissolve',11,confirmation,member.token,403)
      await send('dissolve',11,{name:f.name},nominee.token,400)
      await send('dissolve',11,{...confirmation,name:'同名'},nominee.token,400)
      await send('dissolve',11,confirmation,nominee.token)
      await call(path,nominee.token,undefined,403)
      await call(path,member.token,undefined,403)
      await call('families',owner.token,body,403)
      await call('invitations/preview',stranger.token,{token:fresh.token},410)
      assert.deepEqual(await call('families',nominee.token),[])
      assert.equal((await call('families/'+other.id,stranger.token)).name,f.name)
      assert.equal((await admin.query('SELECT id FROM persons WHERE family_id=$1',[f.id])).rowCount,1)
      assert.equal((await admin.query("SELECT id FROM ownership_transfers WHERE family_id=$1 AND status='pending'",[f.id])).rowCount,0)
      assert.equal((await admin.query("SELECT id FROM operation_logs WHERE family_id=$1 AND action='succession.accept'",[f.id])).rowCount,1)
    })
  } finally {
    await app.close()
    await runtime.end()
    await admin.end()
  }
})
