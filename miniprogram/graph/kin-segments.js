// Adapted from prototype/kin-segments.js for the mini program JS runtime.
'use strict'

// Reuse the layout's junctions and detours. A family link contains every
// sibling, so only draw the stem and the part of the rail used by this step.
function kinSegments(graph,path){
 if(!path||!path.steps.length)return []
 const {positions,links,w,h}=graph
 const result=[]
 for(const [j,step] of path.steps.entries()){
  const from=path.ids[j],to=path.ids[j+1]
  if(!positions.has(from)||!positions.has(to))return []
  if(step==='mate'){
   const mate=links.find(l=>l.kind==='mate'&&l.pair.includes(from)&&l.pair.includes(to))
   if(!mate)return []
   result.push(mate)
   continue
  }
  const [parent,child]=step==='up'?[to,from]:[from,to]
  const link=links.find(l=>l.kind==='child'&&l.source.includes(parent)&&l.targets.includes(child))
  if(!link)return []
  const a=positions.get(parent),b=positions.get(child)
  let d=''
  if(link.source.length===2){
   const other=positions.get(link.source.find(i=>i!==parent))
   const edge=a.x<other.x?a.x+w:a.x
   d=`M${edge} ${a.y+h/2}H${(a.x+other.x+w)/2}`
  }
  result.push({kind:'child',d:d+link.stem+`H${b.x+w/2}V${b.y}`})
 }
 return result
}
module.exports=kinSegments
