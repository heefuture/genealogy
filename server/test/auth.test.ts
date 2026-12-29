import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Pool } from 'pg'
import { buildApi } from '../src/api.js'
import { wechat } from '../src/wechat.js'

const config = {WECHAT_APP_ID:'wx'+'1'.repeat(16),WECHAT_APP_SECRET:'test-only-secret'}

test('登录凭证只交给微信官方接口，不跟随跳转，不向客户端透传密钥',async () => {
  let requested = false
  const provider = wechat(config,async (input,init) => {
    requested = true
    const url = new URL(String(input))
    assert.equal(url.origin+url.pathname,'https://api.weixin.qq.com/sns/jscode2session')
    assert.equal(url.searchParams.get('appid'),config.WECHAT_APP_ID)
    assert.equal(url.searchParams.get('secret'),config.WECHAT_APP_SECRET)
    assert.equal(url.searchParams.get('js_code'),'test&code')
    assert.equal(url.searchParams.get('grant_type'),'authorization_code')
    assert.equal(init?.redirect,'error')
    assert.ok(init?.signal)
    return Response.json({openid:'mock-id',session_key:'private',unionid:'unused'})
  })
  assert.equal(await provider!.exchange('test&code'),'mock-id')
  assert.ok(requested)
  assert.throws(()=>wechat({WECHAT_APP_ID:config.WECHAT_APP_ID}))
})

test('未配置微信时拒绝登录，配置有误不启动，禁止提交客户端指定的身份',async t=>{
  const db = new Pool({host:'127.0.0.1',port:1})
  const off = buildApi(db,[],wechat({}))
  const app = buildApi(db,[],wechat(config,async ()=>{throw Error('private details')}))
  t.after(async()=>{await app.close();await off.close();await db.end()})
  const request = {method:'POST' as const,url:'/v1/auth/wechat',payload:{code:'demo'}}
  assert.equal((await off.inject(request)).statusCode,503)
  assert.equal((await off.inject('/health/live')).statusCode,200)
  for (const payload of [{code:''},{code:'bad code'},{code:'abc',accountId:'17'},{openid:'mock-id'}]) {
    assert.equal((await app.inject({...request,payload})).statusCode,400)
  }
  const unavailable = await app.inject(request)
  assert.equal(unavailable.statusCode,502)
  assert.doesNotMatch(unavailable.body,/private|demo|secret/)
  for (const authorization of ['','Basic invalid','Bearer too-short']) {
    assert.equal((await app.inject({url:'/v1/auth/session',headers:{authorization}})).statusCode,401)
  }
})

test('微信拒绝、限流、缺失字段和网络异常均使用受控错误',async()=>{
  for (const [body,statusCode] of [
    [{errcode:40029},401],[{errcode:40226},401],[{errcode:45011},429],
    [{errcode:-1},502],[{openid:'missing-session-key'},502],[null,502]
  ] as const) {
    const provider = wechat(config,async()=>Response.json(body))
    await assert.rejects(provider!.exchange('demo'),{statusCode})
  }
})

test('同一来源频繁请求登录时触发限流',async t=>{
  const db = new Pool({host:'127.0.0.1',port:1})
  const app = buildApi(db,[],wechat(config,async()=>Response.json({errcode:40029})))
  t.after(async()=>{await app.close();await db.end()})
  const options = {method:'POST' as const,url:'/v1/auth/wechat',payload:{code:'demo'}}
  for(let i=0;i<30;i++) assert.equal((await app.inject(options)).statusCode,401)
  assert.equal((await app.inject(options)).statusCode,429)
  assert.equal((await app.inject({...options,remoteAddress:'127.0.0.2'})).statusCode,401)
})
