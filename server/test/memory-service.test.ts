import {createServer} from 'node:http'
import {once} from 'node:events'
import test from 'node:test'
import assert from 'node:assert/strict'
import {fields,assess,memoryReviewer} from '../src/memory-review.js'

test('只发送文字字段，审核回复必须明确有效，拒绝重定向及错误响应',async t=>{
  const e=fields({kind:'家训',title:'惜物',text:'',branch:'',year:'',source:'',start:'',note:''})
  let status=204,verdict='allow',calls=0
  const server=createServer(async(req,res)=>{
    ++calls
    const bytes:Buffer[]=[]
    for await(const b of req) bytes.push(b)
    assert.deepEqual(JSON.parse(Buffer.concat(bytes).toString()),e)
    res.writeHead(status,{'Memory-Verdict':verdict,Location:'/other'}).end()
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.closeAllConnections();server.close()})
  const addr=server.address()
  if(!addr||typeof addr==='string')throw Error()
  const env={MEMORY_REVIEW:'service',MEMORY_REVIEW_URL:'http://127.0.0.1:'+addr.port,
    MEMORY_REVIEW_TOKEN:'x'.repeat(24)}
  assert.throws(()=>memoryReviewer({...env,MEMORY_REVIEW_URL:'http://example.invalid'},'127.0.0.1'))
  const review=memoryReviewer(env,'127.0.0.1')
  assert.equal(await assess(e,review),'passed')
  verdict='reject'
  assert.equal(await assess(e,review),'failed')
  verdict=''
  assert.equal(await assess(e,review),'timeout')
  status=307
  assert.equal(await assess(e,review),'timeout')
  assert.equal(calls,4)
})
