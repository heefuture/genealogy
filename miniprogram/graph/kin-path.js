// Adapted from prototype/kin-path.js for the mini program JS runtime.
'use strict'

// Only recorded, visible people and relations in this family may form a path.
function findKinPath(people,from,to){
 const valid=i=>Number.isInteger(i)&&i>=0&&i<people.length&&people[i]!=null&&typeof people[i]==='object'
 if(!Array.isArray(people)||!valid(from)||!valid(to))return null
 if(from===to)return {ids:[from],steps:[]}
 const edges=Array.from(people,()=>new Map())
 for(let i=0;i<people.length;i++){
  if(!valid(i))continue
  for(const parent of people[i].parents||[]){
   if(!valid(parent)||parent===i)continue
   edges[i].set(parent,'up')
   edges[parent].set(i,'down')
  }
  for(const mate of people[i].mates||[]){
   if(!valid(mate)||mate===i||edges[i].has(mate))continue
   edges[i].set(mate,'mate')
   edges[mate].set(i,'mate')
  }
 }
 // Finish each breadth-first layer before expanding it. Equal-length routes
 // can then prefer fewer marriage edges without enumerating all possible paths.
 const reached=new Map([[from,{depth:0,marriages:0}]]),queue=[from]
 for(const id of queue){
  if(id===to)break
  const prev=reached.get(id),depth=prev.depth+1
  for(const [next,step] of edges[id]){
   const marriages=prev.marriages+Number(step==='mate')
   const old=reached.get(next)
   if(old&&(old.depth<depth||old.marriages<=marriages))continue
   if(!old)queue.push(next)
   reached.set(next,{id,step,depth,marriages})
  }
 }
 if(!reached.has(to))return null
 const ids=[to],steps=[]
 while(ids[ids.length-1]!==from){
  const link=reached.get(ids[ids.length-1])
  ids.push(link.id)
  steps.push(link.step)
 }
 return {ids:ids.reverse(),steps:steps.reverse()}
}
module.exports=findKinPath
