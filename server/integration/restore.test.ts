import test from 'node:test'
import assert from 'node:assert/strict'
import {startCluster} from './cluster.js'
import {buildApi} from './test-api.js'
import {migrate,readMigrations,ready} from '../src/schema.js'

test('9.5 旧备份不可直接覆盖撤回记录，当前全库备份可在隔离环境恢复并核对',{timeout:120000},async t=>{
  const {host,admin,runtime,dumpGraph,dumpDatabase}=await startCluster(t)
  const migrations=readMigrations()
  const api=buildApi(runtime,migrations,{appId:'recovery-test',exchange:async code=>code})
  t.after(async()=>{await api.close();await runtime.end();await admin.end()})
  await migrate(admin,migrations,'genealogy_api')
  const origin=await api.listen({host,port:0})
  let token=''
  async function call(url:string,body?:object,status=200){
    const res=await fetch(origin+'/v1/'+url,{method:body?'POST':'GET',
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body)})
    assert.equal(res.status,status,url)
    return res.json()
  }
  token=(await call('auth/wechat',{code:'drill'})).token
  const first=await call('families',{name:'隔离演练甲',requestId:'a'})
  const second=await call('families',{name:'隔离演练乙',requestId:'b'})
  const path='families/'+first.id
  const add=(where:string,name:string,version:number)=>call(where+'/commands',{version,requestId:'card'+version,
    cmd:{type:'add',input:{name,life:'在世',adult:true,sex:'未注明'}}})
  await add(path,'待清除示例',1)
  await add(path,'另一位示例',2)
  await add('families/'+second.id,'独立示例',1)
  const old=dumpGraph()
  async function apply(no:number,kind:string){
    const {id}=await call(path+'/privacy/submit',{kind,no,note:'虚构演练',requestId:kind})
    const decide=(data:object)=>call(path+'/privacy/decide',{id,no,confirmed:true,version:2,...data})
    await decide({action:'verify',version:1,method:'本人当面核实'})
    const {stamp}=await decide({action:'preview'})
    await decide({action:'apply',stamp})
  }
  await apply(1,'delete')
  await apply(2,'hide')
  const legacy=old()
  try{
    assert.equal((await legacy.query('SELECT display_name FROM persons WHERE family_id=$1 AND person_no=1',[first.id])).rows[0].display_name,'待清除示例')
    await call(path+'/commands',{version:5,requestId:'restore-old',cmd:{type:'relation',op:{from:0,kind:'children',old:null,next:1}}},400)
    const live=await call(path)
    assert.ok(live.people[0].deleted&&live.people[1].hidden)
    assert.doesNotMatch(JSON.stringify(live),/待清除示例|另一位示例/)
  }finally{await legacy.end()}

  // Restore synthetic data only. No listener serves the review database.
  const restored=dumpDatabase()()
  try{
    assert.equal(await ready(restored,migrations),true)
    const {rows}=await restored.query('SELECT display_name,withdrawn_at,hidden_at FROM persons WHERE family_id=$1 ORDER BY person_no',[first.id])
    assert.ok(rows[0].withdrawn_at&&rows[0].display_name===null)
    assert.ok(rows[1].hidden_at)
    const states=await restored.query('SELECT kind,status FROM privacy_requests ORDER BY id')
    assert.deepEqual(states.rows,[{kind:'delete',status:'cleaning'},{kind:'hide',status:'done'}])
    assert.equal((await restored.query('SELECT display_name FROM persons WHERE family_id=$1',[second.id])).rows[0].display_name,'独立示例')
    assert.equal((await restored.query('SELECT count(*)::integer AS n FROM sessions')).rows[0].n,0)
    assert.equal((await call('families/'+second.id)).people[0].name,'独立示例')
  }finally{await restored.end()}
})
