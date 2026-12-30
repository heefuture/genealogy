import test from 'node:test'
import assert from 'node:assert/strict'
import {withCollaboration} from './collab.js'

test('隐私申请仅本人和本谱管理员可见，亲属专用码限人、一次提交、无资料回显',{timeout:120000},async t=>{
  const {owner,guest,family,path,admin,call,login}=await withCollaboration(t)
  const editor=await login('editor')
  const a=owner.token,b=guest.token,c=editor.token
  await admin.query("INSERT INTO family_members(family_id,account_id,role) VALUES ($1,$2,'member'),($1,$3,'editor')",
    [family.id,guest.accountId,editor.accountId])
  await call(path+'/commands',a,{version:1,requestId:'create',cmd:{type:'add',input:{adult:true,life:'在世',sex:'男',name:'示例甲'}}})
  const p=path+'/privacy/'
  const post=(op:string,token:string,data:object,status=200)=>call(p+op,token,data,status)
  const data={kind:'appeal',note:'请核对',no:1,requestId:'apply'}
  const mine=async(token:string)=>(await post('list',token,{inbox:false,offset:0})).items
  const inbox=async()=>(await post('list',a,{inbox:true,offset:0})).items
  await post('submit',b,{...data,no:2},410)
  await post('submit',b,{...data,note:'１２３-４５６７８９０１'},400)
  const row=await post('submit',b,data)
  assert.deepEqual(await post('submit',b,data),row)
  await post('submit',b,{...data,requestId:'another'},400)
  assert.equal((await mine(c)).length,0)
  await post('list',c,{inbox:true,offset:0},403)
  assert.equal((await inbox()).length,1)
  const decision={id:row.id,version:1,action:'verify',method:'本人当面核实',confirmed:true,no:1}
  await post('decide',c,decision,403)
  await post('decide',a,{...decision,no:2},400)
  await post('decide',a,decision)
  await post('decide',b,{...decision,action:'cancel'},409)
  await post('decide',b,{...decision,version:2,action:'cancel'})
  assert.equal((await mine(b))[0].status,'cancelled')
  const other=await call('families',a,{requestId:'other',name:family.name})
  await call('families/'+other.id+'/privacy/decide',a,decision,410)
  await post('code',b,{no:1},403)
  const external=(code:string,status=200)=>call('privacy/guest','',{code,kind:'appeal',note:'请核实口述依据',requestId:'case'},status)
  const revoked=await post('code',a,{no:1})
  await post('code',a,{no:1,revoke:true})
  await external(revoked.code,410)
  const expired=await post('code',a,{no:1})
  await admin.query("UPDATE privacy_codes SET expires_at=now()-interval '1 second'")
  await external(expired.code,410)
  const old=await post('code',a,{no:1})
  const {code}=await post('code',a,{no:1})
  await external(old.code,410)
  const response=await external(code)
  assert.deepEqual(Object.keys(response).sort(),['id','status'])
  assert.deepEqual(await external(code),response)
  const ticket=(await inbox())[0]
  assert.ok(ticket.guest)
  await post('decide',a,{...decision,id:response.id})
  await post('decide',a,{...decision,id:response.id,action:'complete',version:2,result:'已复核'})
  assert.deepEqual(await call('privacy/guest','',{code}),{id:response.id,status:'done'})
  assert.equal((await call('privacy/mine',b)).length,1)
  await admin.query("UPDATE privacy_requests SET updated_at=now()-interval '31 days' WHERE code_id IS NOT NULL")
  await call('privacy/guest','',{code},410)
  assert.ok(!(await admin.query('SELECT digest FROM privacy_codes')).rows.some(x=>x.digest.toString()===code))
})
