const {test}=require('node:test')
const assert=require('node:assert/strict')
const layout=require('./tree-layout')
const createLuPeople=require('./lu-family')
const sample=()=>createLuPeople((name,avatar,gen,sex)=>({name,gen,sex,parents:[],mates:[]}))
test('陆氏七代百人，姓名、性别、世次与本人书签完整',()=>{
 const people=sample()
 assert.equal(people.length,100)
 assert.equal(new Set(people.map(p=>p.name)).size,100)
 assert(people.every(p=>p.name.length===3&&['男','女'].includes(p.sex)))
 assert.deepEqual([1,2,3,4,5,6,7].map(g=>people.filter(p=>p.gen===g).length),[2,6,12,18,22,24,16])
 assert.equal(people[70].name,'陆知远')
 assert.deepEqual(people[70].parents,[48,49])
 assert.notEqual(people[0].mates,sample()[0].mates)
})
test('三支均可追溯至同一对祖先，所有配偶互相指向',()=>{
 const people=sample()
 for(const [i,p] of people.entries()){
  assert.equal(p.mates.length,p.gen===7?0:1)
  for(const j of p.mates){
   assert.deepEqual(people[j].mates,[i])
   assert.equal(people[j].gen,p.gen)
  }
  if(!p.name.startsWith('陆')||p.gen===1){
   assert.deepEqual(p.parents,[])
   continue
  }
  assert.equal(p.parents.length,2)
  const [a,b]=p.parents
  assert.equal(people[a].gen,p.gen-1)
  assert.equal(people[a].mates[0],b)
  assert(people[a].name.startsWith('陆'))
 }
 assert.equal(people.filter(p=>p.parents.includes(0)).length,3)
})
test('全图七层，百人卡片互不遮挡，亲子连线覆盖所有子女',()=>{
 const people=sample(),{nodes,links,w,h}=layout(people)
 assert.equal(nodes.length,100)
 assert.equal(new Set(nodes.map(n=>n.y)).size,7)
 assert.equal(links.filter(l=>l.kind==='mate').length,42)
 const targets=links.flatMap(l=>l.targets||[])
 assert.equal(targets.length,57)
 assert.equal(new Set(targets).size,57)
 for(const n of nodes){
  for(const other of nodes.slice(n.i+1))assert(Math.abs(n.x-other.x)>=w||Math.abs(n.y-other.y)>=h)
  const parents=links.filter(l=>l.targets?.includes(n.i)).flatMap(l=>l.source)
  assert.deepEqual(parents,people[n.i].parents)
 }
})
function family(count,couples,children){
 const people=Array.from({length:count},()=>({mates:[],parents:[]}))
 for(const [a,b] of couples){people[a].mates.push(b);people[b].mates.push(a)}
 for(const [i,...parents] of children)people[i].parents=parents
 const graph=layout(people)
 const {nodes,links,w,h}=graph
 assert.deepEqual(nodes.map(n=>n.i),people.map((_,i)=>i))
 assert.equal(links.filter(l=>l.kind==='mate').length,couples.length)
 assert(!links.some(l=>/NaN|Infinity|undefined/.test(l.d)))
 for(const n of nodes){
  assert(n.x>=0&&n.x+w<=graph.width&&n.y>=0&&n.y+h<=graph.height)
  const from=links.filter(l=>l.targets?.includes(n.i)).flatMap(l=>l.source)
  assert.deepEqual(from.sort(),people[n.i].parents.slice().sort())
  for(const parent of from)assert(nodes[parent].y+h<n.y)
  for(const other of nodes.slice(n.i+1)){
   assert(Math.abs(n.x-other.x)>=w||Math.abs(n.y-other.y)>=h)
  }
 }
 return graph
}
test('林氏三代十二人，含外祖父母和两个子女支系',()=>{
 const {links}=family(12,[[0,1],[2,3],[6,7],[8,9]],[[2,0,1],[6,0,1],[3,8,9],[4,2,3],[5,2,3],[10,6,7],[11,6,7]])
 assert.equal(links.filter(l=>l.kind==='child').length,4)
})
test('一位家人、未关联人物与独立支系均入图',()=>{
 family(1,[],[])
 family(13,[[2,1],[5,6]],[[0,1,2],[3,4],[7,5],[8,5,6]])
})
test('多位配偶与单亲子女分别连线，不能自动补另一位家长',()=>{
 family(9,[[0,1],[0,2]],[[3,0,1],[4,0,2],[5,0],[6,1],[7,2],[8,1,2]])
})
test('多子女与非配偶共同家长',()=>{
 family(30,[],Array.from({length:28},(_,i)=>[i+2,0,1]))
})
test('亲属跨层时仍按亲子方向排列',()=>{
 family(6,[[1,3],[2,4]],[[1,0],[2,1],[3,2],[4,3],[5,1,4]])
})
