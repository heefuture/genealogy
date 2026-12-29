import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Pool } from 'pg'
import { createApp } from '../src/app.js'
import { ApiError } from '../src/errors.js'
import { registerFamilies } from '../src/families.js'

function fixture(authenticated: boolean) {
  const app = createApp(async () => true)
  const unexpected = () => { throw Error('No database access expected') }
  const pool = {connect:unexpected, query:unexpected} as unknown as Pool
  registerFamilies(app, pool, async () => {
    if (!authenticated) throw new ApiError(401, 'SESSION_EXPIRED', '请重新登录')
    return '123'
  })
  return app
}

test('家谱和成员路由均要求会话，不能根据请求参数猜测身份', async t => {
  const app = fixture(false)
  t.after(() => app.close())
  for (const suffix of ['', '/1', '/1/members']) {
    const response = await app.inject('/v1/families' + suffix + '?accountId=1')
    assert.equal(response.statusCode, 401)
  }
  for (const suffix of ['', '/1/commands', '/1/members']) {
    const response = await app.inject({method:'POST', url:'/v1/families' + suffix, payload:{accountId:'1',role:'owner'}})
    assert.equal(response.statusCode, 401)
  }
})

test('家谱 ID 必须为正的十进制 bigint，拒绝客户端伪造操作者或随建谱指定管理员', async t => {
  const app = fixture(true)
  t.after(() => app.close())
  for (const family of ['0', '01', '-1', '3.0', 'local-demo', '9223372036854775808']) {
    assert.equal((await app.inject('/v1/families/' + family)).statusCode, 400)
  }
  const path = '/v1/families'
  const create = await app.inject({method:'POST',url:path,payload:{requestId:'new', name:'练习谱',role:'owner'}})
  assert.equal(create.statusCode, 400)
  const command = await app.inject({method:'POST', url:path + '/1/commands',
    payload:{requestId:'edit', version:1, accountId:'2', cmd:{type:'rename',name:'练习谱'}}})
  assert.equal(command.statusCode, 400)
})
