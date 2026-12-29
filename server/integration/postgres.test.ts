import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createApp } from '../src/app.js'
import { journey } from './journey.js'
import { startCluster } from './cluster.js'
import { migrate, ready, readMigrations } from '../src/schema.js'

test('PostgreSQL 空库、事务迁移、API 及同谱约束', { timeout: 120000 }, async t => {
  const {admin,runtime,host,port,db,owner} = await startCluster(t)
  const migrations = readMigrations()
  const app = createApp(()=>ready(runtime,migrations))
  try {
    const url = await app.listen({host,port:0})
    const health = async (code:number) => {
      const response = await fetch(url+'/health/ready')
      assert.equal(response.status,code)
      assert.deepEqual(await response.json(),{service:'genealogy',version:1,status:code===200?'ready':'not_ready'})
    }
    assert.equal((await fetch(url+'/health/live')).status,200)
    await health(503)
    const apply = () => migrate(admin,migrations,'genealogy_api')
    const concurrent = await Promise.all([apply(),apply()])
    assert.deepEqual(concurrent.flat(),migrations.map(m=>m.version))
    await health(200)
    await assert.rejects(runtime.query('SELECT * FROM public.users'),{code:'42501'})
    await assert.rejects(runtime.query('CREATE TABLE public.invalid_table (id bigint)'),{code:'42501'})

    await admin.query("INSERT INTO users(app_id,open_id) VALUES ('app','user1'),('app','user2')")
    await admin.query("INSERT INTO families(name) VALUES ('同名谱'),('同名谱')")
    await admin.query("INSERT INTO family_members(family_id,account_id,role) VALUES (1,1,'owner'),(2,2,'owner')")
    await admin.query(`INSERT INTO persons(family_id, person_no, life, display_name, adult_confirmed_at)
       VALUES (1,1,'living','同名',now()), (1,2,'living','同名',now()), (2,1,'living','同名',now())`)
    await admin.query("INSERT INTO relations(family_id,kind,from_id,to_id) VALUES(1,'parent',1,2)")
    await assert.rejects(admin.query("INSERT INTO family_members(family_id,account_id,role) VALUES(1,2,'owner')"),{code:'23505'})
    await assert.rejects(admin.query('UPDATE family_members SET me_person_id=3 WHERE family_id=1'),{code:'23503'})
    await assert.rejects(admin.query("INSERT INTO relations(family_id,kind,from_id,to_id) VALUES(1,'parent',1,3)"),{code:'23503'})
    await assert.rejects(admin.query("INSERT INTO relations(family_id,kind,from_id,to_id) VALUES(1,'spouse',2,1)"),{code:'23514'})
    const request = "INSERT INTO request_records(account_id,action,scope,request_id,expires_at) VALUES (1,'create','account','abc',now()+interval '1 day')"
    await admin.query(request)
    await assert.rejects(admin.query(request),{code:'23505'})
    // Run the same entry point and role settings as the deployment's one-shot container.
    const cli = fileURLToPath(new URL('../src/migrate.js', import.meta.url))
    const output = execFileSync(process.execPath, [cli], {
      windowsHide:true, timeout:15000, encoding:'utf8',
      env:{...process.env, PGHOST:host, PGPORT:String(port), PGDATABASE:db, PGUSER:'genealogy_api',
        MIGRATION_USER:'genealogy_owner', MIGRATION_PASSWORD:owner}
    })
    assert.match(output,/Database is current/)
    assert.equal((await admin.query('SELECT id FROM persons')).rowCount,3)

    await journey(t,admin,runtime)

    const bad = {version:'999_failure.sql',checksum:'test',sql:'CREATE TABLE public.rollback_check (id int); SELECT 1/0'}
    await assert.rejects(migrate(admin,[...migrations,bad],'genealogy_api'),{code:'22012'})
    assert.equal((await admin.query("SELECT to_regclass('public.rollback_check') AS name")).rows[0].name,null)
    assert.deepEqual(await apply(),[])
    await admin.query("UPDATE schema_migrations SET checksum='invalid'")
    await health(503)
    await assert.rejects(apply(),/history mismatch/)
  } finally {
    await app.close()
    await runtime.end()
    await admin.end()
  }
})
