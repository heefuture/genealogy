// Local checks only. This file cannot create resources or deploy a function.
const assert = require('node:assert/strict')
const { main } = require('../cloudfunctions/genealogy')

async function check() {
  // Exercise the packaged SDK entry without a cloud request or a database.
  const response = await main({version: 1, action: 'not-supported'})
  assert.deepEqual(response, {version: 1, ok:false, code:'UNSUPPORTED_REQUEST'})
  console.log('云函数入口与 SDK 加载通过，未发起云端请求')
}

check().catch(error => { console.error(error); process.exitCode = 1 })
