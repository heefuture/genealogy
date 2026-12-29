'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const find=require('./kin-path')
const {kinTitle,kinStep}=require('./kin-title')
const kinSegments=require('./kin-segments')
const branches=require('./branch-view')
const index=require('./branches')
const layout=require('./tree-layout')
const lu=require('./lu-family')((name,avatar,gen,sex)=>({name,sex,gen,parents:[],mates:[]}))
const title=(people,a,b)=>kinTitle(people,find(people,a,b))

test('缺失的端点、中间人和无关联人物都不能连通',()=>{
 const people=[{parents:[1,9]},null,{parents:[1,9]},{mates:[3]}]
 for(const id of [undefined,null,'0',-1,1,2,3,9])assert.equal(find(people,0,id),null)
 assert.equal(find(people,null,0),null)
 assert.deepEqual(find(people,0,0),{ids:[0],steps:[]})
 assert.equal(title(people,0,0),'我本人')
})

test('单向记录可以反查，不能由配偶或共同子女推断未登记的关系',()=>{
 const people=[{sex:'男',mates:[1]},{sex:'女'},{parents:[0,3],sex:'女'},{}]
 assert.equal(title(people,1,0),'丈夫')
 assert.equal(title(people,2,1),'父亲的妻子')
 assert.equal(title(people,0,3),'女儿的另一位家长')
 assert.equal(title(people,3,2),'女儿')
 assert.equal(title(people,2,3),'家长')
 assert.equal(kinStep('down','未注明'),'子女')
 assert.equal(kinStep('mate',null),'配偶')
})

test('含环时取最短路径，同长时优先较少配偶连线',()=>{
 const people=[{mates:[1]},{parents:[3]},{parents:[0,3]},{}]
 assert.deepEqual(find(people,0,3),{ids:[0,2,3],steps:['down','up']})
 people[0].mates.push(3)
 assert.deepEqual(find(people,0,3),{ids:[0,3],steps:['mate']})
})

test('林氏称谓区分父系、母系、堂表、婚姻和方向，长幼未知不猜排行',()=>{
 const lin=Array.from({length:12},(_,i)=>({sex:i%2?'女':'男'}))
 for(const i of [0,2,6,8])lin[i].mates=[i+1]
 for(const [id,p] of [[2,0],[6,0],[3,8],[4,2],[5,2],[10,6],[11,6]])lin[id].parents=[p,p+1]
 assert.deepEqual(find(lin,4,10).ids,[4,2,0,6,10])
 for(const [a,b,t] of [[4,0,'祖父'],[4,9,'外祖母'],[4,5,'姐妹'],[4,6,'伯父或叔父'],
  [4,7,'伯母或婶母'],[4,10,'堂兄弟'],[4,11,'堂姐妹'],[6,5,'侄女'],[8,4,'外孙'],
  [3,1,'婆婆'],[2,8,'岳父'],[0,3,'儿媳'],[9,2,'女婿']])assert.equal(title(lin,a,b),t)
 lin[6].sex='女'
 assert.equal(title(lin,4,6),'姑母')
 assert.equal(title(lin,4,10),'表兄弟')
 assert.equal(title(lin,2,11),'外甥女')
 delete lin[6].sex
 assert.equal(title(lin,4,11),'堂表姐妹')
 assert.equal(title(lin,4,6),'父亲的兄弟姐妹')
})

test('陆氏七代示例的直系和跨支系长路径',()=>{
 assert.deepEqual(find(lu,70,28),{ids:[70,48,28],steps:['up','up']})
 assert.deepEqual(find(lu,70,99).ids,[70,48,28,14,4,0,6,18,36,58,82,99])
 for(const [id,t] of [[28,'外祖母'],[49,'父亲'],[71,'妻子'],[72,'姐妹'],[99,'下一辈旁亲']])
  assert.equal(title(lu,70,id),t)
})

test('只描亮选中的家长到指定子女，不带出配偶及其他兄弟姐妹的支线',()=>{
 const people=[{mates:[1]},{mates:[0]},...Array.from({length:3},()=>({parents:[0,1]}))]
 for(const p of people){p.parents??=[];p.mates??=[]}
 const graph=branches(people,index(people),layout).compute()
 const {w,h,positions}=graph
 const [dad,mom,child]=[0,1,2].map(i=>positions.get(i))
 const joint=(dad.x+mom.x+w)/2,mid=(dad.y+h+child.y)/2
 const tail=`M${joint} ${h/2}V${mid}H${child.x+w/2}V${child.y}`
 assert.equal(kinSegments(graph,find(people,0,2))[0].d,`M${dad.x+w} ${h/2}H${joint}`+tail)
 assert.equal(kinSegments(graph,find(people,2,1))[0].d,`M${mom.x} ${h/2}H${joint}`+tail)
 assert.deepEqual(kinSegments(graph,find(people,0,0)),[])
 assert.deepEqual(kinSegments(graph,null),[])
})

test('直系视图按原谱号高亮配偶与亲子，隐藏中间人时不展示残缺路径',()=>{
 const graph=branches(lu,index(lu),layout,70).compute()
 assert.equal(kinSegments(graph,find(lu,70,28)).length,2)
 assert.deepEqual(kinSegments(graph,find(lu,71,70))[0].pair,[70,71])
 assert.deepEqual(kinSegments(graph,find(lu,70,99)),[])
})

test('临时显示路径只展开必要的分支，原折叠集合与布局不变',()=>{
 const view=branches(lu,index(lu),layout)
 view.toggle(4)
 view.toggle(6)
 const before=view.compute(),path=find(lu,70,2)
 const visible=view.compute(path.ids)
 assert.equal(before.positions.has(70),false)
 assert.equal(visible.positions.has(70),true)
 assert.equal(visible.positions.has(99),false)
 assert.equal(kinSegments(visible,path).length,path.steps.length)
 assert.deepEqual([...view.folded],[4,6])
 assert.deepEqual(view.compute(),before)
})

test('陆氏全部一万对起终点的步数最短，每步均有记录，称谓非空',()=>{
 const graph=branches(lu,index(lu),layout).compute()
 const distance=lu.map((p,i)=>lu.map((q,j)=>i===j?0:
  p.parents.includes(j)||q.parents.includes(i)||p.mates.includes(j)||q.mates.includes(i)?1:Infinity))
 for(const k of lu.keys())for(const row of distance)for(const j of lu.keys())
  row[j]=Math.min(row[j],row[k]+distance[k][j])
 for(const a of lu.keys())for(const b of lu.keys()){
  const path=find(lu,a,b)
  assert.equal(path.ids[0],a)
  assert.equal(path.ids.at(-1),b)
  assert.equal(path.steps.length,distance[a][b])
  assert.equal(path.ids.length,path.steps.length+1)
  assert.ok(kinTitle(lu,path))
  const segments=kinSegments(graph,path)
  assert.equal(segments.length,path.steps.length)
  assert.ok(segments.every(s=>!/(NaN|undefined|Infinity)/.test(s.d)))
  path.steps.forEach((step,i)=>{
   const x=path.ids[i],y=path.ids[i+1]
   assert.equal(distance[x][y],1)
   assert.equal(step,lu[x].parents.includes(y)?'up':lu[y].parents.includes(x)?'down':'mate')
  })
 }
})
