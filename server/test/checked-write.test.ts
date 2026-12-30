import {test} from 'node:test'
import assert from 'node:assert/strict'
import type {FastifyRequest} from 'fastify'
import {checkedWrite,type RequireText} from '../src/checked-write.js'

const request={} as FastifyRequest
const identity=async()=>'1'

test('未配置检查服务时文字写入被拒，空白字段清除和非文字操作仍可执行',async()=>{
  let commits=0
  const operation=(name:string|null)=>async(check:RequireText)=>{
    check('person',{name})
    return ++commits
  }
  await assert.rejects(checkedWrite(request,'1',identity,undefined,operation('测试')),
    {statusCode:503,code:'TEXT_UNAVAILABLE'})
  assert.equal(commits,0)
  assert.equal(await checkedWrite(request,'1',identity,undefined,operation(null)),1)
  assert.equal(await checkedWrite(request,'1',identity,undefined,async()=>++commits),2)
})

test('检查通过后会话失效或身份改变，不重放写入',async()=>{
  let attempts=0
  await assert.rejects(checkedWrite(request,'1',async()=>'2',async()=>true,async check=>{
    attempts++
    check('family',{name:'模拟家谱'})
    assert.fail('不应提交')
  }),{statusCode:401,code:'SESSION_EXPIRED'})
  assert.equal(attempts,1)
})

test('已通过的文字不可替换成其他候选值，检查凭据不跨请求复用',async()=>{
  let attempts=0,reviews=0
  const run=()=>checkedWrite(request,'1',identity,async()=>{reviews++;return true},async check=>{
    check('suggestion',{evidence:++attempts%2?'原说明':'变更说明'})
    assert.fail('不应提交')
  })
  for(let i=0;i<2;i++)await assert.rejects(run(),{statusCode:409,code:'TEXT_CHANGED'})
  assert.equal(reviews,2)
})
