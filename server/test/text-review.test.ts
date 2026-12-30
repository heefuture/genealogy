import assert from 'node:assert/strict'
import {test} from 'node:test'
import {createServer} from 'node:http'
import {assessText,textReviewer,type TextInput} from '../src/text-review.js'

const text:TextInput={kind:'family',fields:{name:'示例家谱'}}
test('文字检查默认关闭，演示仅回环地址，生产环境拒绝模拟放行',async()=>{
  const local={TEXT_REVIEW:'local-fixtures'}
  assert.equal(await assessText(text,textReviewer({},'127.0.0.1')),'unavailable')
  assert.throws(()=>textReviewer(local,'0.0.0.0'))
  assert.throws(()=>textReviewer({...local,NODE_ENV:'production'},'127.0.0.1'))
  assert.equal(await assessText(text,textReviewer(local,'127.0.0.1')),'passed')
  assert.equal(await assessText({...text,fields:{name:'测试拒绝'}},textReviewer(local,'127.0.0.1')),'failed')
})
test('常见联系方式和证件号码在本地拦截，检查器收不到原文',async()=>{
  let n=0
  for(const value of ['１２３ ４５６７-８９０１','a@example.invalid','12345\u200b678901','12345678901234567X','a\0b']){
    assert.equal(await assessText({kind:'person',fields:{bio:value}},async()=>{n++;return true}),'failed')
  }
  assert.equal(n,0)
})
test('文字检查异常、拒绝、超时与不响应均不能写入',async()=>{
  let stopped=false
  assert.equal(await assessText(text,async()=>false),'failed')
  assert.equal(await assessText(text,async()=>{throw Error('private')}),'timeout')
  assert.equal(await assessText(text,(_,s)=>new Promise(()=>s.addEventListener('abort',()=>{stopped=true})),10),'timeout')
  assert.ok(stopped)
})
test('本机文字检查服务只接受明确判定，不跟随重定向',async t=>{
  let verdict='allow',status=204,calls=0
  const token='test-only-token-123'
  const server=createServer(async(req,res)=>{
    calls++
    let data=''
    for await(const part of req)data+=part
    assert.deepEqual(JSON.parse(data),text)
    assert.equal(req.headers.authorization,'Bearer '+token)
    res.writeHead(status,{'Text-Verdict':verdict,Location:'/forbidden'})
    res.end()
  })
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>{server.closeAllConnections();server.close()})
  const address=server.address()
  assert.ok(address&&typeof address==='object')
  const env={TEXT_REVIEW:'service',TEXT_REVIEW_URL:'http://127.0.0.1:'+address.port,TEXT_REVIEW_TOKEN:token}
  for(const url of ['http://example.invalid','https://user@example.invalid','https://example.invalid?a=b','https://example.invalid#token'])
    assert.throws(()=>textReviewer({...env,TEXT_REVIEW_URL:url},'127.0.0.1'))
  const check=textReviewer(env,'127.0.0.1')
  assert.equal(await assessText(text,check),'passed')
  verdict='reject'
  assert.equal(await assessText(text,check),'failed')
  verdict='unknown'
  assert.equal(await assessText(text,check),'timeout')
  status=307
  assert.equal(await assessText(text,check),'timeout')
  assert.equal(calls,4)
})
