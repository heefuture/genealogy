import {test} from 'node:test'
import assert from 'node:assert/strict'
import {withCollaboration} from './collab.js'

test('5.3 结构化建议的可见范围、幂等提交和谱内约束',{timeout:120000},async t=>{
  const {admin,owner,guest,login,family,path,call}=await withCollaboration(t)
  const list=path+'/suggestions'
  const peer=await login('peer'), editor=await login('editor')
  await call(list,guest.token,undefined,403)
  await admin.query(`INSERT INTO family_members(family_id,account_id,role)
    VALUES ($1,$2,'member'),($1,$3,'member'),($1,$4,'editor')`,
    [family.id,guest.accountId,peer.accountId,editor.accountId])
  const input=(name:string)=>({adult:true,name,life:'在世',sex:'未注明',birth:'1950',month:1})
  const add=(version:number,cmd:object)=>call(path+'/commands',owner.token,
    {version,requestId:'seed-'+version,cmd:{type:'add',...cmd}})
  await add(1,{input:input('甲')})
  await add(2,{input:input('乙'),link:{from:0,kind:'parents',old:null}})
  await add(3,{input:{...input('隐去'),life:'待考'}})
  const initial=await call(path,owner.token)
  const proposal={version:4,requestId:'name',evidence:'已经核对',kind:'profile',person:0,field:'name',value:'甲一'}
  await t.test('普通成员只能看自己的建议，提交不改谱且相同请求只产生一条建议',async()=>{
    const [a,b]=await Promise.all([call(list,guest.token,proposal),call(list,guest.token,proposal)])
    assert.deepEqual(a,b)
    assert.equal(a.status,'pending')
    assert.equal(a.canAccept,false)
    assert.equal(a.authorId,guest.accountId)
    assert.deepEqual([a.before,a.proposed,a.current],['甲','甲一','甲'])
    assert.deepEqual(await call(list,peer.token),[])
    assert.equal((await call(list,editor.token))[0].canAccept,true)
    assert.equal((await call(list,owner.token)).length,1)
    await call(list,guest.token,{...proposal,value:'甲二'},409)
    assert.equal((await call(list,guest.token,{...proposal,requestId:'again'},400)).code,'ALREADY_PENDING')
    assert.deepEqual(await call(path,owner.token),initial)
  })
  await t.test('防止提交受限出生、待考隐私、越权字段和错误关系，重新检查原作者权限',async()=>{
    const reject=(overrides:object)=>call(list,guest.token,{...proposal,requestId:'invalid',...overrides},400)
    await reject({field:'birth',value:'1949'})
    await reject({person:2})
    await reject({field:'birthScope',value:'本谱成员'})
    await reject({evidence:''})
    await reject({person:8000})
    assert.equal((await reject({value:'乙'})).code,'DUPLICATE_NAME')
    const privateIssue={...proposal,requestId:'birth',field:'birth',value:'1949',evidence:'不应回传'}
    await call(list,editor.token,privateIssue)
    await admin.query("UPDATE family_members SET role='member' WHERE family_id=$1 AND account_id=$2",
      [family.id,editor.accountId])
    assert.deepEqual(await call(list,editor.token),[])
    await call(list,editor.token,privateIssue,403)
    const relation={kind:'relation',version:4,requestId:'edge',person:0,evidence:'已核对长辈',
      op:{from:0,kind:'parents',old:1,next:null}}
    await call(list,guest.token,{...relation,op:{...relation.op,next:900}},400)
    await call(list,guest.token,{...relation,op:{...relation.op,old:2}},409)
    const result=await call(list,guest.token,relation)
    assert.deepEqual(result.op,relation.op)
    assert.equal(result.proposed,'解除关系')
    assert.deepEqual(await call(path,owner.token),initial)
    await admin.query('UPDATE persons SET withdrawn_at=now() WHERE family_id=$1 AND person_no=2',[family.id])
    assert.equal((await call(list,guest.token)).length,1)
    await call(list,guest.token,relation,403)
    await admin.query("UPDATE family_members SET status='removed' WHERE family_id=$1 AND account_id=$2",
      [family.id,guest.accountId])
    await call(list,guest.token,undefined,403)
    await call(list,guest.token,proposal,403)
    const closed=(await call(list,owner.token)).find((r:{authorId:string})=>r.authorId===guest.accountId)
    assert.equal(closed.status,'rejected')
    assert.ok(closed.receipt)
  })
})
