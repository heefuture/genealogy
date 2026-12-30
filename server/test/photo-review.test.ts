import {createServer} from 'node:http'
import {once} from 'node:events'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {photoOptions} from '../src/photos.js'
import {reviewPhoto} from '../src/photo-upload.js'

test('审核适配器只接受明确的放行判定，拒绝重定向、空响应和不安全的服务地址',async t=>{
  const key=randomBytes(24).toString('hex')
  let verdict='allow', received=0
  const image=Buffer.from([255,216,255,217])
  const server=createServer(async(req,res)=>{
    received++
    assert.equal(req.method,'POST')
    assert.equal(req.headers.authorization,'Bearer '+key)
    assert.equal(req.headers['content-type'],'image/jpeg')
    const chunks:Buffer[]=[]
    for await (const chunk of req) chunks.push(chunk)
    assert.deepEqual(Buffer.concat(chunks),image)
    res.writeHead(verdict==='redirect'?307:204,verdict==='redirect'?{Location:'/other'}:{'Photo-Verdict':verdict})
    res.end()
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.closeAllConnections();server.close()})
  const socket=server.address()
  if (!socket || typeof socket==='string') throw Error()
  const env={PHOTO_REVIEW:'service',PHOTO_REVIEW_URL:'http://127.0.0.1:'+socket.port+'/review',PHOTO_REVIEW_TOKEN:key}
  const {review}=photoOptions(env,'127.0.0.1')
  assert.throws(()=>photoOptions({...env,PHOTO_REVIEW_TOKEN:''},'127.0.0.1'))
  assert.throws(()=>photoOptions({...env,PHOTO_REVIEW_URL:'http://example.invalid'},'127.0.0.1'))
  await reviewPhoto(review,image)
  verdict='reject'
  await assert.rejects(reviewPhoto(review,image),{code:'REVIEW_FAILED'})
  for (verdict of ['','error','redirect']) await assert.rejects(reviewPhoto(review,image),{code:'REVIEW_TIMEOUT'})
  assert.equal(received,5)
})
