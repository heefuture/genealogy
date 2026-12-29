import assert from 'node:assert/strict'
import type { TestContext } from 'node:test'
import type { Pool } from 'pg'
import { buildApi } from '../src/api.js'
import { readMigrations } from '../src/schema.js'

type Login = {token:string;accountId:string;expiresAt:string}
export async function journey(t: TestContext, admin: Pool, runtime: Pool) {
  // Test-only identity provider. The deployed entry point never exposes it.
  const provider = {appId:'local-test',exchange:async (code:string) => 'mock-'+code.split('.')[0]}
  const app = buildApi(runtime,readMigrations(),provider)
  const url = await app.listen({host:'127.0.0.1',port:0})
  try {
    async function call(path:string,token='',payload?:object,status=200) {
      const reply = await fetch(url+'/v1/'+path,{
        method:payload?'POST':'GET',
        headers:{...(token?{Authorization:'Bearer '+token}:{}),...(payload?{'Content-Type':'application/json'}:{})},
        body:payload?JSON.stringify(payload):undefined
      })
      assert.equal(reply.headers.get('cache-control'),'no-store')
      const result = reply.status===204 ? null : await reply.json()
      assert.equal(reply.status,status,path+' HTTP '+reply.status+' '+(result?.code??''))
      return result
    }
    const login = (code:string): Promise<Login> => call('auth/wechat','',{code})
    await t.test('4.2 同一身份并发首登、不同设备独立退出、过期和跨应用隔离',async()=>{
      const [one,two] = await Promise.all([login('one.a'),login('one.b')])
      assert.equal(one.accountId,two.accountId)
      assert.notEqual(one.token,two.token)
      assert.match(one.token,/^[A-Za-z0-9_-]{43}$/)
      assert.deepEqual(Object.keys(one).sort(),['accountId','expiresAt','token'])
      assert.deepEqual(await call('auth/session',one.token),{accountId:one.accountId,expiresAt:one.expiresAt})
      const rows = await admin.query('SELECT token_hash FROM sessions WHERE account_id=$1',[one.accountId])
      assert.equal(rows.rowCount,2)
      assert.ok(rows.rows.every(row=>row.token_hash.byteLength===32))
      await call('auth/logout',one.token,{},204)
      await call('auth/logout',one.token,{},204)
      await call('auth/session',one.token,undefined,401)
      await call('auth/session',two.token)
      const other = buildApi(runtime,readMigrations(),{...provider,appId:'another-app'})
      try {
        assert.equal((await other.inject({url:'/v1/auth/session',headers:{authorization:'Bearer '+two.token}})).statusCode,401)
        const login2 = await other.inject({url:'/v1/auth/wechat',method:'POST',payload:{code:'one.c'}})
        assert.equal(login2.statusCode,200)
        assert.notEqual(login2.json().accountId,two.accountId)
      } finally {await other.close()}
      await admin.query(`UPDATE sessions SET created_at=now()-interval '2 days', expires_at=now()-interval '1 day'
        WHERE account_id=$1`,[two.accountId])
      await call('auth/session',two.token,undefined,401)
    })

    await t.test('4.3 并发建谱去重、同名谱隔离、成员撤权和个人主题',async()=>{
      const owner = await login('owner.a'), guest = await login('guest.a')
      const create = {name:'同名家谱',requestId:'create-1'}
      const [a,again] = await Promise.all([call('families',owner.token,create),call('families',owner.token,create)])
      assert.deepEqual(a,again)
      assert.equal(a.role,'owner')
      assert.equal(a.version,1)
      assert.equal(a.defaultTheme,'paper')
      const second = await call('families',owner.token,{...create,requestId:'create-2'})
      assert.notEqual(a.id,second.id)
      await call('families',owner.token,{...create,name:'另一份'},409)
      const path = 'families/'+a.id
      const members = path+'/members', commands = path+'/commands'
      assert.equal((await call('families',owner.token)).length,2)
      assert.deepEqual(await call('families',guest.token),[])
      await call(path,guest.token,undefined,403)
      await call(path,'',undefined,401)
      await call(members,owner.token,{version:1,accountId:owner.accountId,role:'removed',requestId:'owner'},403)
      await call(members,owner.token,{version:1,accountId:guest.accountId,role:'editor',requestId:'stranger'},403)
      // Membership is provisioned only in the test fixture. No public self-enrolment endpoint.
      await admin.query('INSERT INTO family_members(family_id,account_id) VALUES ($1,$2)',[a.id,guest.accountId])
      const list = await call('families',guest.token)
      assert.deepEqual(list,[{id:a.id,name:a.name,role:'member',count:0}])
      await call('families/'+second.id,guest.token,undefined,403)
      await call(members,guest.token,undefined,403)
      assert.equal((await call(members,owner.token)).length,2)
      const personal = {version:1,memberVersion:1,cmd:{type:'theme',value:'night'},requestId:'preference'}
      await call(commands,guest.token,{version:1,cmd:personal.cmd,requestId:'no-personal-version'},400)
      const changed = await call(commands,guest.token,personal)
      assert.equal(changed.themeOverride,'night')
      assert.equal(changed.memberVersion,2)
      assert.equal(changed.version,1)
      await call(commands,guest.token,{...personal,requestId:'stale'},409)
      const familyTheme = {version:1,requestId:'family-theme',cmd:{type:'defaultTheme',value:'song'}}
      await call(commands,guest.token,familyTheme,403)
      const next = await call(commands,owner.token,familyTheme)
      assert.equal(next.themeOverride,null)
      assert.equal(next.defaultTheme,'song')
      assert.equal((await call(path,guest.token)).themeOverride,'night')
      const promoted = await call(members,owner.token,{version:2,accountId:guest.accountId,role:'editor',requestId:'promote'})
      assert.equal(promoted.version,3)
      assert.equal((await call(path,guest.token)).role,'editor')
      await call(commands,guest.token,{version:3,requestId:'rename',cmd:{type:'rename',name:'越权'}},403)
      await call(members,owner.token,{version:3,accountId:guest.accountId,role:'removed',requestId:'revoke'})
      await call(path,guest.token,undefined,403)
      await call(commands,guest.token,personal,403)
      assert.deepEqual(await call('families',guest.token),[])
      await call(commands,owner.token,{version:3,requestId:'stale',cmd:{type:'rename',name:'旧版本'}},409)
      const final = await call(commands,owner.token,{version:4,requestId:'rename',cmd:{type:'rename',name:'甲谱'}})
      assert.equal(final.name,'甲谱')
      assert.equal((await call('families/'+second.id,owner.token)).name,create.name)
      assert.equal((await admin.query('SELECT action FROM operation_logs WHERE family_id=$1',[a.id])).rowCount,6)
    })

    await t.test('4.4 从零录入三代、资料可见性、关系替换与失败回滚',async()=>{
      const owner = await login('author.a'), reader = await login('reader.a'), editor = await login('editor.a')
      const f = await call('families',owner.token,{name:'三代谱',requestId:'start'})
      await admin.query(`INSERT INTO family_members(family_id,account_id,role) VALUES
        ($1,$2,'member'),($1,$3,'editor')`,[f.id,reader.accountId,editor.accountId])
      const path = 'families/'+f.id
      const input = (name:string) => ({name,life:'在世',sex:'未注明',adult:true})
      let sequence = 0
      const save = (version:number,cmd:object,status=200,token=owner.token,requestId='step-'+(++sequence)) =>
        call(path+'/commands',token,{version,cmd,requestId},status)
      const self = {type:'add',self:true,input:{...input('本人'),birth:'约1980',month:5,alias:'小名'}}
      await save(1,self,403,reader.token)
      const first = await save(1,self,200,owner.token,'once')
      assert.deepEqual([first.initial,first.me,first.focus],[0,0,0])
      assert.equal(first.people[0].birth,'约1980')
      assert.equal(first.people[0].month,5)
      assert.deepEqual(first,await save(1,self,200,owner.token,'once'))
      const privateView = await call(path,reader.token)
      assert.equal(privateView.me,null)
      assert.equal(privateView.people[0].birth,'')
      assert.equal(privateView.people[0].month,null)
      assert.equal(privateView.people[0].name,'本人')
      assert.equal((await call(path,editor.token)).people[0].month,5)
      await save(2,{type:'add',input:input('本人')},400)
      await save(2,{type:'add',input:{...input('子辈'),adult:false}},400)
      await save(2,{type:'add',input:{...input('子辈'),birth:'2999'}},400)
      await save(2,{type:'add',input:input('子辈'),link:{from:0,kind:'children',old:null}},200,editor.token)
      const third = await save(3,{type:'add',input:input('长辈'),link:{from:0,kind:'parents',old:null}})
      assert.deepEqual(third.people.map((p:{parents:number[]})=>p.parents),[[2],[0],[]])
      const preference = (version:number,memberVersion:number,type:string,id:number,status=200)=>
        call(path+'/commands',reader.token,{version,memberVersion,requestId:'personal-'+memberVersion,cmd:{type,id}},status)
      assert.equal((await preference(4,1,'bookmark',2)).me,2)
      assert.equal((await preference(4,2,'focus',1)).focus,1)
      assert.equal((await call(path,owner.token)).me,0)
      const relation = (from:number,kind:string,old:number|null,next:number|null) =>
        ({type:'relation',op:{from,kind,old,next}})
      await save(4,relation(0,'parents',2,1),400)
      await save(4,relation(1,'mates',null,2),400)
      await save(4,relation(1,'parents',2,null),409)
      await save(4,relation(0,'parents',null,999),400)
      await save(4,{type:'add',input:input('应回滚'),link:{from:99,kind:'parents',old:null}},400)
      const kept = await call(path,owner.token)
      assert.equal(kept.version,4)
      assert.equal(kept.people.length,3)
      assert.deepEqual(kept.people[0].parents,[2])
      const fourth = await save(4,{type:'add',input:{...input('隐去姓名'),life:'待考',bio:'隐去内容'}})
      assert.equal(fourth.people[3].name,'成员 004')
      assert.equal(fourth.people[3].bio,'')
      const linked = await save(5,relation(0,'parents',2,3))
      assert.deepEqual(linked.people[0].parents,[3])
      const paired = await save(6,relation(3,'mates',null,2))
      assert.deepEqual(paired.people[2].mates,[3])
      assert.deepEqual(paired.people[3].mates,[2])
      const unlinked = await save(7,relation(2,'mates',3,null))
      assert.deepEqual(unlinked.people[3].mates,[])
      const profile = {...input('更正姓名'),birth:'1960',birthScope:'本谱成员'}
      await save(8,{type:'edit',id:2,input:profile})
      assert.equal((await call(path,reader.token)).people[2].birth,'1960')
      const audit = await admin.query('SELECT action FROM operation_logs WHERE family_id=$1',[f.id])
      assert.equal(audit.rowCount,11)
      await admin.query('UPDATE persons SET withdrawn_at=now() WHERE family_id=$1 AND person_no=3',[f.id])
      assert.equal((await call(path,reader.token)).me,null)
      assert.equal((await call(path,owner.token)).people[2].name,'成员 003')
      await preference(9,3,'bookmark',2,400)
      await save(9,{type:'edit',id:2,input:profile},400)
    })
  } finally {
    await app.close()
  }
}
