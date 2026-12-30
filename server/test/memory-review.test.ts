import test from 'node:test'
import assert from 'node:assert/strict'
import {fields,assess,memoryReviewer} from '../src/memory-review.js'
const data={kind:'家训',title:'惜物',text:'',branch:'',year:'',source:'',start:'',note:''}
test('字段边界、类别隔离和检查超时',async()=>{
  for(const item of [{title:''},{kind:'字辈',text:' 、，'},{branch:'错'},{year:'2000'},{kind:'大事记',text:'事',year:'01'},
    {kind:'字辈',text:'德',start:'1000'},{title:'字'.repeat(41)},{unknown:true}])
    assert.throws(()=>fields({...data,...item}))
  const e=fields(data)
  assert.equal(await assess(e),'unavailable')
  assert.equal(await assess(e,async()=>false),'failed')
  assert.equal(await assess({...e,source:'电话 １２３ ４５６７ ８９０１'},async()=>true),'failed')
  assert.equal(await assess(e,async()=>new Promise(()=>{}),15),'timeout')
  const local={MEMORY_REVIEW:'local-fixtures'}
  assert.throws(()=>memoryReviewer(local,'0.0.0.0'))
  assert.throws(()=>memoryReviewer({...local,NODE_ENV:'production'},'127.0.0.1'))
  assert.equal(await assess(e,memoryReviewer(local,'127.0.0.1')),'passed')
})
