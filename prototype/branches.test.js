const {test}=require('node:test')
const assert=require('node:assert/strict')
const layout=require('./tree-layout')
const createView=require('./branch-view')
const indexBranches=require('./branches')
const createLu=require('./lu-family')
const people=createLu((name,avatar,gen,sex)=>({name,gen,sex,parents:[],mates:[]}))
const index=indexBranches(people)
const makeView=()=>createView(people,index,layout)

test('首次进入由本谱的我决定视图，索引零也有效',()=>{
 for(const id of [70,0,99]){
  const v=createView(people,index,layout,id)
  assert.equal(v.mine,id)
  assert.deepEqual(new Set(v.compute().positions.keys()),index.lineage(id))
 }
})
test('未设置或失效的书签均打开全谱',()=>{
 for(const id of [null,undefined,-1,100,1.2,'0',NaN]){
  const v=createView(people,index,layout,id)
  assert.equal(v.mine,null)
  assert.equal(v.compute().nodes.length,100)
 }
})
test('手动切换和折叠只作用于当前视图，重新进入时恢复直系分支',()=>{
 const open=()=>createView(people,index,layout,70)
 const v=open()
 v.reset()
 assert.equal(v.mine,null)
 assert.equal(v.compute().nodes.length,100)
 v.toggle(2)
 assert.equal(v.compute().nodes.length,69)
 assert.equal(v.mine,null)
 assert.equal(open().compute().nodes.length,14)
 v.reset(70)
 assert.equal(v.folded.size,0)
 assert.equal(v.compute().nodes.length,14)
})

test('陆知远所在的直系分支包含七代十四人，保留配偶、孩子和双方祖先',()=>{
 const subset=index.project(index.lineage(70))
 assert.equal(subset.ids.length,14)
 assert.deepEqual(subset.people.map(p=>p.name),[
  '陆守德','林秀兰','陆文静','陈嘉豪','陆启航','李秀英','陆承琳','徐志强',
  '陆景昕','许宏伟','陆知远','潘晓雯','陆安宁','陆安和'
 ])
 const view=makeView()
 view.reset(70)
 const g=view.compute()
 assert.equal(g.linear,true)
 assert.equal(g.positions.get(70).i,70)
 assert.equal(new Set(g.nodes.map(n=>n.y)).size,7)
 assert.deepEqual(g.links.find(l=>l.source?.includes(70)).source,[70,71])
})
test('四位祖辈同排时使用竖卡，避免横卡过小',()=>{
 const family=Array.from({length:7},()=>({parents:[],mates:[]}))
 family[0].parents=[1,2]
 family[1].parents=[3,4]
 family[2].parents=[5,6]
 const g=createView(family,indexBranches(family),layout,0).compute()
 assert.equal(g.nodes.length,7)
 assert.equal(g.linear,false)
 assert(g.h>g.w)
})
test('父系与母系都保留，配偶的家长和旁支不自动纳入',()=>{
 const ps=Array.from({length:11},()=>({parents:[],mates:[]}))
 ps[0].parents=[1,2];ps[1].parents=[3];ps[2].parents=[4]
 ps[5].parents=[1,2];ps[0].mates=[6];ps[6].mates=[0];ps[6].parents=[7]
 ps[8].parents=[0,6];ps[8].mates=[9];ps[9].mates=[8];ps[9].parents=[10]
 assert.deepEqual(indexBranches(ps).lineage(0),new Set([0,1,2,3,4,6,8,9]))
})
test('多个分支可以独立收起和展开，恢复后不改动原数据',()=>{
 const before=JSON.stringify(people),v=makeView()
 assert.equal(v.groups.size,42)
 for(const [id,count] of [[2,69],[6,43],[2,74],[6,100]]){
  v.toggle(id)
  const g=v.compute()
  assert.equal(g.nodes.length,count)
  assert(g.positions.has(id))
  for(const l of g.links.filter(l=>l.source)){
   for(const i of [...l.source,...l.targets])assert(g.positions.has(i))
  }
 }
 assert.equal(JSON.stringify(people),before)
})
test('展开父分支时保留子分支的折叠状态，找人只展开目标路径',()=>{
 const v=makeView()
 v.toggle(48);v.toggle(4);v.toggle(6);v.toggle(4)
 assert(!v.compute().positions.has(70))
 v.toggle(4);v.reveal(70)
 assert.deepEqual([...v.folded],[6])
 assert(v.compute().positions.has(70))
 v.reset(70);v.reveal(99)
 assert.equal(v.mine,null)
 assert.equal(v.compute().nodes.length,100)
})
test('未设我不会误用第一人，始祖视图保留全体后代',()=>{
 assert.equal(index.lineage(null).size,0)
 assert.equal(index.below(-1).size,0)
 assert.deepEqual(index.project(new Set([null,0,-1,1000])).ids,[0])
 const v=makeView()
 v.reset(0)
 assert.equal(v.compute().nodes.length,100)
 assert(!v.compute().linear)
})
