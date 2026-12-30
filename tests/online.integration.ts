// Runs the actual mini-program repository against loopback HTTP + a fresh Postgres.
// Only the WeChat platform boundary and its one-time code exchange are simulated.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { startCluster } from '../server/dist/integration/cluster.js'
import { buildApi } from '../server/dist/integration/test-api.js'
import { migrate, readMigrations } from '../server/dist/src/schema.js'
import { loginRepository } from '../miniprogram/core/remote'
import * as client from '../miniprogram/core/session'
import type { PersonInput } from '../miniprogram/core/model'

test('4.5 小程序 → 本机 HTTP → PostgreSQL，多账号操作、丢包重试及退出', {timeout:120000},async t=>{
  const {admin,runtime,host} = await startCluster(t)
  const migrations = readMigrations()
  const app = buildApi(runtime,migrations,{appId:'test-app', exchange:async(code:string)=>code.split('.')[0]})
  try {
    await migrate(admin,migrations,'genealogy_api')
    const url = await app.listen({host,port:0})
    const storage = new Map<string,string>()
    let identity = 'owner', sequence = 0, loseReply = false
    const launches:string[] = []
    Object.assign(globalThis,{
      wx:{
        getAccountInfoSync:()=>({miniProgram:{envVersion:'develop'}}),
        getDeviceInfo:()=>({platform:'devtools'}),
        login:(p:any)=>p.success({code:identity+'.'+(++sequence)}),
        getStorageSync:(k:string)=>storage.get(k),
        setStorageSync:(k:string,v:string)=>storage.set(k,v),
        reLaunch:(p:any)=>launches.push(p.url),
        request:async (p:any)=>{
          const address = new URL(p.url)
          assert.equal(address.origin,'http://127.0.0.1:3000')
          const response = await fetch(url+address.pathname,{
            method:p.method,body:JSON.stringify(p.data),
            headers:{'Content-Type':'application/json',...p.header}
          })
          const data = response.status===204 ? undefined : await response.json()
          if (loseReply) {loseReply=false;return p.fail({errMsg:'response lost'})}
          p.success({statusCode:response.status,data})
        }
      },
      getCurrentPages:()=>[]
    })
    const local = await client.newFamily('本机谱','local-1')
    const before = [...storage]
    await client.signIn()
    assert.deepEqual(await client.listFamilies(),[])
    const f = await client.newFamily('在线谱','create')
    assert.deepEqual(await client.newFamily('在线谱','create'),f)
    const input:PersonInput = {name:'测试家人',life:'在世',sex:'女',birth:'1971',month:3,
      birthScope:'仅管理员和修谱人',alias:'',branch:'',source:'',bio:'',gen:'',death:'',adult:true}
    const add = {type:'add' as const,input,self:true}
    loseReply = true
    await assert.rejects(client.apply(add),/连接失败/)
    const first = await client.apply(add)
    assert.equal(first.people.length,1)
    assert.equal(first.me,0)
    await client.apply({type:'theme',value:'jade'})
    identity = 'relative'
    const relative = await loginRepository()
    await relative.session()
    await assert.rejects(relative.read(f.id),{status:403})
    await admin.query('INSERT INTO family_members(family_id,account_id) VALUES ($1,$2)',[f.id,relative.accountId])
    assert.equal((await client.listMembers()).length,2)
    const view = await relative.read(f.id)
    assert.equal(view.me,null)
    assert.equal(view.themeOverride,null)
    assert.equal(view.people[0].birth,'')
    await client.changeMember(relative.accountId,'editor')
    const edit = await relative.read(f.id)
    assert.equal(edit.people[0].birth,'1971')
    await relative.save(f.id,edit.version,{type:'add',input:{...input,name:'测试长辈',birth:'1946'},
      link:{from:0,kind:'parents',old:null}},'relation',edit.memberVersion)
    await client.resumeSession()
    assert.deepEqual(client.current()?.people[0].parents,[1])
    await client.changeMember(relative.accountId,'removed')
    await assert.rejects(relative.read(f.id),{status:403})
    await relative.logout()
    await client.signOut()
    assert.deepEqual([...storage],before)
    assert.deepEqual(await client.openFamily(local.id),local)
    assert.deepEqual(launches,[])
  } finally {
    await app.close()
    await runtime.end()
    await admin.end()
  }
})
