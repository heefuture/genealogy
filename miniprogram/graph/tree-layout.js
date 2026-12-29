// Adapted from prototype/tree-layout.js for the mini program JS runtime.
'use strict'

// Layout uses only recorded links. Generation labels may be absent or inconsistent.
function layoutFamily(people,linear=false){
 const [w,h,step,gap]=linear?[130,54,172,34]:[80,110,102,68]
 if(!people.length)return {w,h,width:0,height:0,nodes:[],links:[]}
 const ids=people.map((_,i)=>i)
 const children=ids.map(()=>[]),mates=ids.map(()=>new Set())
 for(const i of ids){
  for(const p of people[i].parents)children[p].push(i)
  for(const m of people[i].mates){mates[i].add(m);mates[m].add(i)}
 }
 function components(indices,neighbors){
  const todo=new Set(indices),result=[]
  for(const first of indices){
   if(!todo.delete(first))continue
   const group=[first]
   for(const i of group)for(const j of neighbors(i))if(todo.delete(j))group.push(j)
   result.push(group)
  }
  return result
 }
 const branches=components(ids,i=>[...children[i],...people[i].parents,...mates[i]])
 const nodes=ids.map(i=>({i})),links=[]
 function levels(groups){
  const unit=new Map()
  const units=groups.map(group=>{
   const u={group,next:new Set(),degree:0,level:0}
   for(const i of group)unit.set(i,u)
   return u
  })
  for(const u of units)for(const i of u.group)for(const c of children[i])u.next.add(unit.get(c))
  for(const u of units)for(const v of u.next)v.degree++
  const queue=units.filter(u=>!u.degree)
  for(const u of queue)for(const v of u.next){
   v.level=Math.max(v.level,u.level+1)
   if(!--v.degree)queue.push(v)
  }
  return queue.length===units.length?units:null
 }
 const mean=a=>a.reduce((s,n)=>s+n,0)/a.length
 // When each household descends from just one household, give each sibling
 // its own horizontal span. Interlinked branches use the general row layout.
 function branchWidth(units){
  const byPerson=new Map()
  for(const u of units){
   if(u.group.length>2||u.group.filter(i=>people[i].parents.length).length>1)return 0
   for(const i of u.group)byPerson.set(i,u)
  }
  for(const u of units){
   const parents=u.group.reduce((all,i)=>all.concat(people[i].parents),[])
   if(parents.length){
    const unit=byPerson.get(parents[0])
    if(parents.length!==unit.group.length||parents.some(p=>byPerson.get(p)!==unit))return 0
   }
  }
  const roots=units.filter(u=>!u.level)
  if(roots.length!==1)return 0
  const padding=12
  for(const u of units.slice().sort((a,b)=>b.level-a.level)){
   u.span=Math.max(u.group.length*step,[...u.next].reduce((s,v)=>s+v.span+padding,-padding))
  }
  const queue=[[roots[0],0]]
  for(const [u,start] of queue){
   const left=start+(u.span-u.group.length*step)/2
   u.group.forEach((i,j)=>{nodes[i].x=left+j*step})
   let x=start
   for(const child of u.next){queue.push([child,x]);x+=child.span+padding}
  }
  return roots[0].span-step+w
 }
 function place(branch){
  // A marriage can bridge generations. In that case keep parent order first.
  const units=levels(components(branch,i=>mates[i]))||levels(branch.map(i=>[i]))
  const rows=[]
  for(const {level,group} of units)(rows[level]||(rows[level]=[])).push(group)
  const widths=rows.map(row=>row.reduce((count,group)=>count+group.length,0)*step-(step-w))
  let width=Math.max(...widths)
  const parentX=group=>group.reduce((all,i)=>all.concat(people[i].parents.map(p=>nodes[p].x)),[])
  const rank=group=>{
   const xs=parentX(group)
   return xs.length?mean(xs):Infinity
  }
  rows.forEach((row,r)=>{
   row.sort((a,b)=>rank(a)-rank(b)||a[0]-b[0])
   let x=(width-widths[r])/2
   for(const group of row){
    group.sort((a,b)=>rank([a])-rank([b])||a-b)
    for(const i of group){
     Object.assign(nodes[i],{x,y:r*(h+gap)})
     x+=step
    }
   }
  })
  if(branch.length>24)width=branchWidth(units)||width
  // Reserve an outer lane when a link skips a row. Never draw through a card.
  const extra=branch.some(i=>children[i].some(c=>nodes[c].y-nodes[i].y>h+gap)||
   [...mates[i]].some(m=>nodes[m].y!==nodes[i].y))?30:0
  const top=branch.some(i=>[...mates[i]].some(m=>!nodes[i].y&&!nodes[m].y&&Math.abs(nodes[m].x-nodes[i].x)>step))?20:0
  return {branch,width:width+extra,height:rows.length*(h+gap)-gap+top,top}
 }
 const blocks=branches.map(place).sort((a,b)=>b.branch.length-a.branch.length)
 const wrap=Math.max(...blocks.map(b=>b.width),Math.sqrt(blocks.reduce((s,b)=>s+b.width*b.height,0)*.75))
 let width=0,height=0,x=0,y=0
 const outside=[]
 for(const block of blocks){
  if(x&&x+block.width>wrap){x=0;y=height+gap}
  for(const i of block.branch){
   nodes[i].x+=x;nodes[i].y+=y+block.top
   outside[i]=x+block.width-6
  }
  width=Math.max(width,x+block.width);height=Math.max(height,y+block.height)
  x+=block.width+46
 }
 const joint=(a,b)=>a.y===b.y&&Math.abs(a.x-b.x)===step
 const cx=n=>n.x+w/2,cy=n=>n.y+h/2
 for(const a of nodes)for(const j of mates[a.i]){
  if(j<=a.i)continue
  const b=nodes[j],pair=[a.i,j]
  if(joint(a,b)){
   const left=a.x<b.x?a:b
   links.push({kind:'mate',pair,d:`M${left.x+w} ${cy(a)}h${step-w}`,x:left.x+(step+w)/2,y:cy(a)})
  }else if(a.y===b.y){
   const lane=a.y-16
   links.push({kind:'mate',pair,d:`M${cx(a)} ${a.y}V${lane}H${cx(b)}V${b.y}`,x:(cx(a)+cx(b))/2,y:lane})
  }else{
   const [p,q]=a.y<b.y?[a,b]:[b,a]
   const lane=outside[a.i]
   links.push({kind:'mate',pair,d:`M${cx(p)+14} ${p.y+h}v14H${lane}V${q.y-14}H${cx(q)+14}v14`,x:lane,y:(p.y+h+q.y)/2})
  }
 }
 // A shared trunk is valid only for two actual parents who are also a couple.
 const families=new Map()
 for(const child of nodes){
  const parents=people[child.i].parents.slice().sort((a,b)=>a-b)
  const [a,b]=parents.map(i=>nodes[i])
  const pair=b&&mates[a.i].has(b.i)&&joint(a,b)
  for(const source of pair?[parents]:parents.map(p=>[p])){
   const key=source.join(',')+'@'+child.y
   if(!families.has(key))families.set(key,{source,targets:[]})
   families.get(key).targets.push(child)
  }
 }
 const lanes=new Map()
 for(const {source,targets} of families.values()){
  const a=nodes[source[0]],pair=source.length===2
  const sx=mean(source.map(p=>cx(nodes[p]))),sy=pair?cy(a):a.y+h
  const ty=targets[0].y,skip=ty-a.y>h+gap
  const entry=skip?outside[a.i]-10:sx
  const ends=[entry,...targets.map(cx)]
  const left=Math.min(...ends),right=Math.max(...ends)
  if(!lanes.has(ty))lanes.set(ty,[])
  const tracks=lanes.get(ty)
  let lane=0
  while(tracks[lane]&&tracks[lane].some(([l,r])=>left<=r&&right>=l))lane++
  if(!tracks[lane])tracks[lane]=[]
  tracks[lane].push([left,right])
  const mid=ty-gap/2+(lane%2?1:-1)*Math.ceil(lane/2)*Math.min(10,48/(lane+1))
  const detour=skip?`V${a.y+h+22}H${entry}`:''
  const stem=`M${sx} ${sy}${detour}V${mid}`
  let d=`${stem}M${left} ${mid}H${right}`
  for(const c of targets)d+=`M${cx(c)} ${mid}V${ty}`
  links.push({kind:'child',d,stem,source,targets:targets.map(c=>c.i)})
 }
 return {w,h,width,height,nodes,links}
}
module.exports=layoutFamily
