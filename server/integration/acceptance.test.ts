import {test} from 'node:test'
import assert from 'node:assert/strict'
import {startCluster} from './cluster.js'
import {buildApi} from '../src/api.js'
import {migrate, readMigrations} from '../src/schema.js'

test('4.6 并发协作、按谱恢复和 300 人家谱', {timeout:120000}, async t=>{
  const {host,admin,runtime,dumpGraph} = await startCluster(t)
  const migrations = readMigrations()
  const app = buildApi(runtime,migrations,{appId:'acceptance',exchange:async code=>code})
  try {
    await t.test('从 4.1 初始库升级，保留已有成员和家谱', async()=>{
      await migrate(admin,migrations.slice(0,1),'genealogy_api')
      await admin.query("INSERT INTO users (app_id,open_id) VALUES ('old-test','seed')")
      await admin.query("INSERT INTO families (name) VALUES ('旧测试谱')")
      await admin.query("INSERT INTO family_members (family_id,account_id,role) VALUES (1,1,'owner')")
      assert.deepEqual(await migrate(admin,migrations,'genealogy_api'),migrations.slice(1).map(x=>x.version))
      const {rows} = await runtime.query('SELECT name,role FROM families JOIN family_members m ON m.family_id=families.id')
      assert.deepEqual(rows,[{name:'旧测试谱',role:'owner'}])
    })
    const base = await app.listen({host,port:0})
    async function request(path:string,token:string,body?:object) {
      const response = await fetch(base+'/v1/'+path,{
        method:body?'POST':'GET', headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
        body:body ? JSON.stringify(body) : undefined
      })
      return {status:response.status, data:await response.json()}
    }
    async function ok(path:string,token:string,body?:object) {
      const {status,data} = await request(path,token,body)
      assert.equal(status,200,path+' HTTP '+status+' '+(data?.code??''))
      return data
    }
    const a = await ok('auth/wechat','',{code:'a'})
    const b = await ok('auth/wechat','',{code:'b'})
    const family = await ok('families',a.token,{name:'同名谱',requestId:'a'})
    const second = await ok('families',b.token,{name:'同名谱',requestId:'b'})
    const path = 'families/'+family.id, other = 'families/'+second.id
    const commands = path+'/commands'
    let serial = 0
    const change = (version:number,cmd:object)=>({requestId:'accept-'+(++serial),version,cmd})
    const relation = (old:number|null,next:number|null)=>({type:'relation',op:{from:0,kind:'parents',old,next}})
    await admin.query("INSERT INTO family_members(family_id,account_id,role) VALUES ($1,$2,'editor')",
      [family.id,b.accountId])
    for (const [i,name] of ['子女','原家长','候选甲','候选乙','撤回人'].entries()) {
      await ok(commands,a.token,change(i+1,{type:'add',input:{adult:true,name,life:'在世',sex:'未注明'}}))
    }
    await ok(commands,a.token,change(6,relation(null,1)))
    await ok(commands,a.token,change(7,relation(null,4)))
    const restore = dumpGraph()
    await t.test('两位编辑者并发替换同一位家长，只接受一份修改，另一份提示核对',async()=>{
      const pair = await Promise.all([
        request(commands,a.token,change(8,relation(1,2))),
        request(commands,b.token,change(8,relation(1,3)))
      ])
      assert.deepEqual(pair.map(p=>p.status).sort(),[200,409])
      assert.equal(pair.find(p=>p.status===409)?.data.code,'VERSION_CONFLICT')
      const after = await ok(path,a.token)
      assert.equal(after.version,9)
      assert.deepEqual(after.people[0].parents,[4,pair[0]!.status===200 ? 2 : 3])
      const logs = await admin.query('SELECT id FROM operation_logs WHERE family_id=$1 AND target_version=9',[family.id])
      assert.equal(logs.rowCount,1)
    })
    await t.test('从隔离备份核对并修复甲谱关系，保留乙谱同时修改、成员撤权和资料撤回',async()=>{
      const revoked = await ok(path+'/members',a.token,{requestId:'remove',accountId:b.accountId,role:'removed',version:9})
      assert.equal(revoked.version,10)
      await ok(commands,a.token,change(10,relation(4,null)))
      await admin.query('UPDATE persons SET withdrawn_at=now() WHERE family_id=$1 AND person_no=5',[family.id])
      const review = restore()
      try {
        const {rows} = await review.query(`SELECT p.person_no - 1 AS parent FROM relations r
          JOIN persons p ON p.id=r.from_id AND p.family_id=r.family_id
          JOIN persons c ON c.id=r.to_id AND c.family_id=r.family_id
          WHERE r.family_id=$1 AND c.person_no=1 AND r.kind='parent' ORDER BY p.person_no`,[family.id])
        assert.deepEqual(rows.map(row=>row.parent),[1,4])
        const live = await ok(path,a.token)
        const wrong = live.people[0].parents[0]
        // Replay only the verified relationship through the current API and its current version.
        const [fixed,edited] = await Promise.all([
          ok(commands,a.token,change(live.version,relation(wrong,rows[0].parent))),
          ok(other+'/commands',b.token,change(1,{type:'rename',name:'乙谱同时编辑'}))
        ])
        assert.deepEqual(fixed.people[0].parents,[1])
        assert.equal(fixed.people[4].name,'成员 005')
        assert.equal((await request(commands,a.token,change(fixed.version,relation(null,rows[1].parent)))).status,400)
        assert.equal((await request(path,b.token)).status,403)
        assert.equal((await ok(path+'/members',a.token)).length,1)
        assert.equal(edited.name,'乙谱同时编辑')
        assert.deepEqual(await ok(other,b.token),edited)
      } finally {await review.end()}
    })
    await t.test('300 人常规及极宽家谱各切换 30 次中心人物',async t=>{
      for(const wide of [false,true]){
        const title = wide?'极宽谱':'多代谱'
        const f = await ok('families',a.token,{name:title,requestId:'sample-'+wide})
        // Bulk seed synthetic profiles only. All measured reads/writes go through the API.
        await admin.query(`INSERT INTO persons(family_id,person_no,display_name,life,adult_confirmed_at)
          SELECT $1,n,'家人'||n,'living',now() FROM generate_series(1,300) n`,[f.id])
        await admin.query(`INSERT INTO relations(family_id,kind,from_id,to_id)
          SELECT c.family_id,'parent',p.id,c.id FROM persons c JOIN persons p
          ON c.family_id=p.family_id AND p.person_no=CASE WHEN $2 THEN 1 ELSE (c.person_no+1)/3 END
          WHERE c.family_id=$1 AND c.person_no>1`,[f.id,wide])
        const url = 'families/'+f.id
        const first = await ok(url,a.token)
        assert.equal(first.people.length,300)
        assert.deepEqual(first.people[299].parents,[wide ? 0 : 99])
        const elapsed:number[]=[]
        for(let i=0;i<30;i++){
          const id=(i*41)%300
          const start=performance.now()
          const value=await ok(url+'/commands',a.token,{...change(1,{type:'focus',id}),memberVersion:i+1})
          elapsed.push(performance.now()-start)
          assert.equal(value.focus,id)
          assert.equal(value.people.length,300)
          assert.equal(value.version,1)
        }
        elapsed.sort((a,b)=>a-b)
        const fast = elapsed.filter(ms=>ms<1000).length
        t.diagnostic(title+' 本机 HTTP（含数据库及 JSON 解析） '+fast+'/30 次低于 1 秒，p95 '+
          elapsed[28]!.toFixed(1)+' ms，最大 '+elapsed[29]!.toFixed(1)+' ms')
        assert.ok(fast>=29)
      }
    })
  } finally {
    await app.close()
    await runtime.end()
    await admin.end()
  }
})
