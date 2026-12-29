import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createApp } from '../src/app.js'
import { connectionOptions, listenOptions } from '../src/config.js'
import { pending, readMigrations } from '../src/schema.js'

test('live 独立于数据库，ready 可从错误中恢复且不回显内部信息', async t => {
  let attempts = 0
  const api = createApp(async () => {
    attempts++
    if (attempts === 1) throw Error('database-credentials')
    return attempts > 2
  })
  t.after(() => api.close())
  const live = await api.inject('/health/live')
  assert.deepEqual(live.json(), {service:'genealogy',version:1,status:'alive'})
  assert.equal(attempts,0)
  for (const code of [503,503,200]) {
    const res = await api.inject('/health/ready')
    assert.equal(res.statusCode, code)
    assert.equal(res.headers['cache-control'],'no-store')
    assert.deepEqual(res.json(),{service:'genealogy',version:1,status:code === 200 ? 'ready' : 'not_ready'})
  }
  assert.equal((await api.inject({method:'POST',url:'/health/ready'})).statusCode,404)
  assert.equal((await api.inject('/families')).statusCode,404)
})

test('多个同时到达的检查共享一次查询', async t => {
  let count = 0
  let release!: (value:boolean)=>void
  const result = new Promise<boolean>(resolve => {release=resolve})
  const api = createApp(async () => {count++; return result})
  t.after(() => api.close())
  await api.ready()
  const requests = Promise.all(Array.from({length:8},()=>api.inject('/health/ready')))
  await new Promise(resolve => setImmediate(resolve))
  release(true)
  assert.equal((await requests).every(r=>r.statusCode===200),true)
  assert.equal(count,1)
})

test('默认仅绑定本机，不使用空密码或借用迁移凭据启动 API', () => {
  assert.deepEqual(listenOptions({}),{host:'127.0.0.1',port:3000})
  for (const PORT of ['0','-1','3000x','65536','']) assert.throws(()=>listenOptions({PORT}))
  const env = {PGDATABASE:'test',PGUSER:'reader',MIGRATION_USER:'migrator',MIGRATION_PASSWORD:'demo'}
  assert.throws(()=>connectionOptions(env,'api'))
  assert.equal(connectionOptions(env,'migrate').user,'migrator')
  assert.equal(connectionOptions({...env,PGPASSWORD:'demo'},'api').user,'reader')
})

test('迁移序列缺口、旧脚本被改写或数据库版本更高时停止', () => {
  const migrations=readMigrations()
  assert.equal(migrations[0]?.version,'001_initial.sql')
  assert.deepEqual(pending(migrations,[]),migrations)
  assert.deepEqual(pending(migrations,migrations),[])
  assert.throws(()=>pending(migrations,[{version:'002_unknown.sql',checksum:''}]))
  assert.throws(()=>pending(migrations,[{version:'001_initial.sql',checksum:'changed'}]))
  assert.throws(()=>pending(migrations,[...migrations,...migrations]))
})
