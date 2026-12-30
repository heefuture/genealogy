// Adapted from prototype/branch-view.js for the mini program JS runtime.
'use strict'

// Keep original person IDs for navigation. Only the layout gets renumbered.
function createBranchView(people,index,layout,me=null){
 const groups=new Map(),byChildren=new Map(),folded=new Set()
 let mine=null
 for(const [i,children] of index.children.entries()){
  if(!children.length)continue
  const key=children.join(',')
  const match=byChildren.get(key)
  if(match&&people[i].mates.includes(match.id)){
   match.partner=i
   continue
  }
  const group={id:i,partner:null}
  groups.set(i,group)
  byChildren.set(key,group)
 }
 function below(id){
  const group=groups.get(id)
  if(!group.below)group.below=index.below(id)
  return group.below
 }
 function reset(id=null){
  mine=Number.isInteger(id)&&id>=0&&id<people.length&&people[id]!=null&&!people[id].deleted?id:null
  folded.clear()
 }
 function toggle(id){
  if(!groups.has(id))return
  mine=null
  if(!folded.delete(id))folded.add(id)
 }
 function reveal(id){
  if(mine!=null&&!index.lineage(mine).has(id))mine=null
  for(const root of folded)if(below(root).has(id))folded.delete(root)
 }
 // Tracing a relationship can reveal hidden people without changing the saved view.
 function compute(route=[]){
  const lineage=mine==null?null:index.lineage(mine)
  const own=lineage&&!route.some(i=>!lineage.has(i))
  const visible=new Set(own?lineage:people.keys())
  for(const i of visible)if(people[i].deleted)visible.delete(i)
  for(const root of folded){
   const hidden=below(root)
   if(!route.some(i=>hidden.has(i)))for(const i of hidden)visible.delete(i)
  }
  const subset=index.project(visible)
  let graph=layout(subset.people)
  // Wide horizontal cards suit a narrow lineage, but squeeze a row of four grandparents.
  const linear=!!own&&visible.size>2&&graph.width<3*graph.w
  if(linear)graph=layout(subset.people,true)
  const positions=new Map()
  for(const node of graph.nodes){
   node.i=subset.ids[node.i]
   positions.set(node.i,node)
  }
  for(const link of graph.links){
   if(link.kind==='mate')link.pair=link.pair.map(i=>subset.ids[i])
   else{
    link.source=link.source.map(i=>subset.ids[i])
    link.targets=link.targets.map(i=>subset.ids[i])
   }
  }
  return {...graph,positions,linear}
 }
 reset(me)
 return {groups,folded,below,toggle,reveal,reset,compute,get mine(){return mine}}
}
module.exports=createBranchView
