const test=require('node:test')
const assert=require('node:assert/strict')
const {change}=require('./records')
const fixture=()=>Array.from({length:5},(_,id)=>({id,parents:id===2?[0,1]:id===3?[1]:[],mates:[]}))
test('D13 更换一位家长保留另一位家长、其他子女与原人物',()=>{
 const p=fixture(),before=structuredClone(p),op={from:2,kind:'parents',old:0,next:4}
 assert.equal(change(p,op,true),'')
 assert.deepEqual(p,before)
 assert.equal(change(p,op),'')
 before[2].parents=[1,4]
 assert.deepEqual(p,before)
 assert.ok(change(p,op))
 assert.deepEqual(p,before)
})
test('D2 共同家长和配偶独立记录，配偶可双向更换与解除',()=>{
 const p=fixture()
 assert.deepEqual(p[0].mates,[])
 assert.equal(change(p,{from:0,kind:'mates',next:1}),'')
 assert.ok(change(p,{from:1,kind:'mates',next:0}))
 assert.equal(change(p,{from:1,kind:'mates',old:0,next:4}),'')
 assert.deepEqual(p[0].mates,[])
 assert.deepEqual(p[4].mates,[1])
 assert.equal(change(p,{from:4,kind:'mates',old:1}),'')
 assert.deepEqual(p,fixture())
})
test('无效索引、自环、重复、第三位家长、无效更换和亲子环均不改谱',()=>{
 const p=fixture()
 for(const [from,kind,old,next] of [[0,'children',null,8],[2,'parents',0,2],[2,'parents',null,0],[2,'parents',null,3],[0,'mates',null,2],[0,'parents',null,2],[0,'children',2,0],[2,'parents',0,1],[3,'parents',0,4]]){
  assert.ok(change(p,{from,kind,old,next}))
  assert.deepEqual(p,fixture())
 }
})
test('从家长侧替换、解除子女不动其他线',()=>{
 const p=fixture()
 assert.equal(change(p,{from:0,kind:'children',old:2,next:3}),'')
 assert.deepEqual(p[2].parents,[1])
 assert.deepEqual(p[3].parents,[1,0])
 assert.equal(change(p,{from:0,kind:'children',old:3}),'')
 assert.deepEqual(p[3].parents,[1])
})
