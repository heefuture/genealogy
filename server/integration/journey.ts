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
  } finally {
    await app.close()
  }
}
