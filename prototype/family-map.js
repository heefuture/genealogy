'use strict'

const FamilyMap=(()=>{
 let graph,view,frame,world,observer,unbind,selected,large,branches
 let trace=null
 const bookmark=()=>Number.isInteger(f.me)&&data()[f.me]?f.me:null
 function start(){
  trace=null
  branches=createBranchView(data(),indexFamilyBranches(data()),layoutFamily,bookmark())
  selected=branches.mine??f.focus
  rebuild()
 }
 function rebuild(next=branches.compute()){
  graph=next
  large=!graph.linear&&(graph.width>850||graph.height>800)
  view=null
 }
 function change(id){
  closeSheet()
  branches.reset(id)
  selected=id??f.focus
  rebuild()
  render()
 }
 function mine(){
  if(bookmark()!=null)change(f.me)
  else sheet('还没有设置「我」','<p class="hint">在名录中打开自己的资料，点击「设为我」，然后就能查看自己的直系分支。</p>'+primary('dir','打开名录'))
 }
 function toggle(id){
  closeSheet()
  const before=graph.positions.get(id)
  const anchor=before&&view&&!view.fitted?{
   dx:(before.x+graph.w/2-view.x)*view.k,
   dy:(before.y+graph.h/2-view.y)*vertical(view.k),k:view.k
  }:null
  branches.toggle(id)
  rebuild()
  if(!graph.positions.has(selected))selected=id
  if(anchor&&graph.positions.has(id)){
   const n=graph.positions.get(id),{dx,dy,k}=anchor
   if(Math.abs(dx)<frame.clientWidth/2&&Math.abs(dy)<frame.clientHeight/2){
    view={k,x:n.x+graph.w/2-dx/k,y:n.y+graph.h/2-dy/vertical(k)}
   }
  }
  render()
 }
 function manage(){
  const rows=[...branches.groups.values()].filter(g=>branches.mine!=null||graph.positions.has(g.id))
  rows.sort((a,b)=>Number(branches.folded.has(b.id))-Number(branches.folded.has(a.id))||
   (Number(data()[a.id].gen)||0)-(Number(data()[b.id].gen)||0)||a.id-b.id)
  sheet('分支管理',`<div class="branchIntro"><small>${branches.mine!=null?'选择分支后将在全谱中折叠。':'折叠后保留这一代，隐藏下方家人。'}</small>${btn('mapAll','展开全部','red')}</div>
   <div class="search">${ic('find')}<input type="search" id="branchQuery" placeholder="搜索分支起点姓名、别名或谱号" aria-label="搜索分支"></div>
   <div id="branchList"></div>`)
  const input=$('#branchQuery')
  input.oninput=()=>{
   const q=input.value.trim()
   $('#branchList').innerHTML=rows.map(({id,partner})=>{
    const pair=partner==null?[id]:[id,partner]
    if(!pair.some(i=>matchesPerson(i,q)))return ''
    const folded=branches.folded.has(id)
    const label=pair.map(i=>esc(data()[i].name)).join(' · ')
    return btn('mapFold:'+id,`<span class="flex"><b>${label}</b><small class="sub">${generation(data()[id])} · 下含 ${branches.below(id).size} 人</small></span>
     <span class="branchAction">${ic(folded?'plus':'minus',15)}${folded?'展开':'折叠'}</span>`,'row')
   }).join('')||'<p class="hint">没有匹配的分支，请尝试其他姓名或别名。</p>'
  }
  input.oninput()
 }
 function controls(){
  const own=branches.mine!=null,partial=branches.folded.size>0
  if(!branches.groups.size&&bookmark()==null)return ''
  return `<div class="branchBar"><div>
    ${btn('mapAll',partial?'展开全部':'全部家谱',!own&&!partial?'chosen':'')}
    ${btn('mapLine','只看我这支',own?'chosen':'')}
   </div>${branches.groups.size?btn('mapBranches',ic('tree',16)+'分支管理','red'):''}</div>`
 }
 function markers(){
  if(branches.mine!=null)return ''
  const buttons=[]
  for(const {id,partner} of branches.groups.values()){
   const a=graph.positions.get(id),b=graph.positions.get(partner)
   if(!a)continue
   const x=(b&&a.y===b.y?(a.x+b.x)/2:a.x)+graph.w/2
   const y=a.y+graph.h
   const folded=branches.folded.has(id)
   const label=(folded?'展开':'折叠')+data()[id].name+'的分支'
   const parents=data()[id].parents
   const top=parents.length&&parents.every(p=>!data()[p].parents.length)
   buttons.push(`<button type="button" data-do="mapFold:${id}" class="foldDot${folded?' folded':''}${top?' topFork':''}" aria-expanded="${!folded}" aria-label="${esc(label)}" title="${esc(label)}" style="left:${x/graph.width*100}%;top:${y/graph.height*100}%"><span>${ic(folded?'plus':'minus',14)}</span></button>`)
  }
  return buttons.join('')
 }
 function sexText(p){
  return p.sex==='男'||p.sex==='女'?p.sex:''
 }
 function commonAncestor(path){
  const junction=path.steps.indexOf('down')
  return junction>0&&path.steps.every((s,j)=>s===(j<junction?'up':'down'))?path.ids[junction]:null
 }
 function traceTo(i){
  if(page!=='fullTree'||!graph.positions.has(i))return
  if(!trace&&view.k<.1){center(i);toast('已放大，再点姓名查看关系');return}
  const path=findKinPath(data(),bookmark(),i)
  if(!path?.steps.length||trace?.target===i)return relationship(i)
  const original=trace?.original??{graph,view,selected}
  const next=path.ids.every(id=>original.graph.positions.has(id))?original.graph:branches.compute(path.ids)
  const segments=kinSegments(next,path)
  if(segments.length!==path.steps.length)return relationship(i)
  trace={original,target:i,path,segments,members:new Set(path.ids)}
  rebuild(next)
  selected=i
  render()
 }
 function restore(){
  const {original}=trace
  trace=null
  rebuild(original.graph)
  view=original.view
  selected=original.selected
 }
 function endTrace(){
  if(!trace)return false
  restore()
  render()
  return true
 }
 function traceHeading(){
  const {target,path}=trace,p=data()[target],sex=sexText(p)
  return `<div class="traceHeading">
   ${ava(p,42)}
   <div class="traceInfo" aria-live="polite"><div><b>${esc(p.name)}</b><strong>${esc(kinTitle(data(),path))}</strong></div>
   <small>${sex?sex+' · ':''}${generation(p)} · ${no(target)}</small></div>
   ${btn('mapEndTrace',ic('close',15)+'退出高亮','mapFind')}
  </div>`
 }
 function traceCaption(){
  const {path,target}=trace,common=commonAncestor(path)
  const via=common!=null?' · 共同祖先 '+esc(data()[common].name):
   path.steps.length===2?' · 经'+esc(data()[path.ids[1]].name):''
  return `<div class="traceCaption"><span>关系路径 ${path.steps.length} 步${via}</span>
   ${btn('profile:'+target,'查看资料'+arrow,'red')}</div>`
 }
 function relationship(i){
  if(page!=='fullTree'||!graph.positions.has(i))return
  const people=data(),me=bookmark(),target=people[i]
  const path=findKinPath(people,me,i)
  const title=kinTitle(people,path)
  const text=sexText(target)
  let detail=''
  if(me==null){
   detail='<p class="hint">先在名录中找到自己，打开资料点「设为我」，就能查看与这位家人的关系。</p>'
  }else if(!path){
   detail='<p class="hint">当前可见的亲属记录还没有连通你们，暂时无法判断称谓。</p>'
  }else if(path.steps.length){
   const ancestor=commonAncestor(path)
   const trail=path.ids.map((id,j)=>{
    const p=people[id]
    const label=j?people[path.ids[j-1]].name+'的'+kinStep(path.steps[j-1],p.sex):'我'
    const common=id===ancestor
    return btn('mapPick:'+id,`${ava(p,34)}<span class="kinName"><b>${esc(p.name)}</b><small>${no(id)}</small></span>
     <span class="kinStep">${common?'<small>共同祖先</small>':''}${esc(label)}</span>${arrow}`,'kinStop','在谱中定位'+p.name+'，'+no(id)+'，'+label+(common?'，共同祖先':''))
   }).join('')
   detail=`<div class="kinCaption"><b>关系路径</b><small>${path.steps.length} 步 · 点人物可定位</small></div><div class="kinTrail">${trail}</div>`
  }
  const info=`<div class="kinSummary"><div class="kinWho"><strong>${esc(target.name)}</strong>
   <small>${text?text+' · ':''}${generation(target)} · ${no(i)}</small></div>
   <strong class="kinTitle">${title||(me==null?'未设置「我」':'路径未连通')}</strong></div>`
  const action=me==null?btn('dir','去名录设置','soft'):btn('mapPick:'+i,ic('target',17)+'图中定位','soft')
  sheet('与我的关系',info+detail+`<div class="kinActions">${action}${btn('profile:'+i,'查看资料','primary')}</div>`)
  overlay.querySelector('.sheet').classList.add('kinSheet')
  overlay.querySelector('[data-do=close]').focus({preventScroll:true})
 }
 function card({i,x,y}){
   const {w,h}=graph
   const p=data()[i],sex=sexText(p)
   const lit=trace?.members.has(i)
   return `<button type="button" class="node mapNode${i===selected?' focus':''}${lit?' onPath':''}" data-do="mapKin:${i}" data-sex="${sex}"
     style="left:${x}px;top:${y}px;width:${w}px;height:${h}px" aria-label="${esc(p.name)}，${sex?sex+'，':''}${no(i)}${i===f.me?'，我':''}${lit?'，路径中':''}，查看与我的关系">
     ${ava(p,48)}<b>${esc(p.name.replace(/^成员 (\d{3,})$/,"$1"))}</b><small>${generation(p)}${sex?' · '+sex:''}</small>${i===f.me?'<i>我</i>':''}</button>`
 }
 // Keep a margin around the viewport. Retain captured buttons while a drag is in progress.
 function windowCards(k,ky){
  if(graph.nodes.length<=150)return
  const box=world.querySelector('.mapCards'),left=view.x-frame.clientWidth/(2*k),top=view.y-frame.clientHeight/(2*ky)
  const right=2*view.x-left,bottom=2*view.y-top
  const keep=new Map()
  for(const n of graph.nodes){
   if(n.x+2*graph.w>=left&&n.x<=right+graph.w&&n.y+2*graph.h>=top&&n.y<=bottom+graph.h)keep.set(n.i,n)
  }
  for(const el of [...box.children]){
   const id=Number(el.dataset.do.slice(7))
   if(!keep.delete(id)&&!el.matches(':active,:focus-visible'))el.remove()
   else el.classList.toggle('focus',id===selected)
  }
  if(keep.size)box.insertAdjacentHTML('beforeend',[...keep.values()].map(card).join(''))
 }
 function html(){
  if(trace&&trace.path.ids[0]!==bookmark())restore()
  if(branches.mine!=null&&branches.mine!==bookmark()){
   branches.reset(bookmark())
   selected=branches.mine??f.focus
   rebuild()
  }
  const {nodes,links,w,h,width,height}=graph
  const line=l=>`<path class="${l.kind}" d="${l.d}"/>`+
   (l.x==null?'':`<rect x="${l.x-3}" y="${l.y-3}" width="6" height="6" transform="rotate(45 ${l.x} ${l.y})"/>`)
  const highlight=trace?`<g class="tracePath">${trace.segments.map(line).join('')}</g>`:''
  const cards=nodes.length>150?'':nodes.map(card).join('')
  const layers=new Set(nodes.map(({i})=>String(data()[i].gen)).filter(Boolean)).size
  const count=nodes.length===data().length?nodes.length:nodes.length+' / '+data().length
  const heading=trace?traceHeading():`<div class="mapHeading"><strong>${esc(f.name)}</strong><small>${f===lu?layers+' 代 · ':'共 '}${count} 人</small>
   ${btn('mapFind',ic('find',17)+'找人','mapFind','查找族人')}</div>
   ${controls()}`
  const legend=trace?traceCaption():`<div class="mapLegend"><span>亲子</span><span>配偶</span><div class="sexKey"><em data-sex="男">男</em><em data-sex="女">女</em></div><small>点姓名看与我的关系</small></div>`
  const actions=trace?btn('mapFit',ic('fit',17)+'看全路径')+btn('mapDetails:'+trace.target,'关系详情','primary'):
   (bookmark()!=null?btn('mapMe',ic('target',18)+'定位我'):'')+
   btn('mapFit',ic('fit',18)+(nodes.length<data().length?'居中':'全图'),'primary','适应当前视图')
  return `${heading}
   <div class="mapFrame" role="group" aria-label="家谱画布" tabindex="0">
    <div class="mapWorld${graph.linear?' directLine':''}${trace?' tracing':''}">
     <svg aria-hidden="true" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none"><g class="mapLines">${links.map(line).join('')}</g>${highlight}</svg>
     <div class="mapCards" style="width:${width}px;height:${height}px">${cards}</div>
     ${trace?'':markers()}
    </div>
   </div>
   ${legend}
   <div class="mapTools">
    <div>${btn('mapZoom:0.8',ic('minus'),'','缩小')}${btn('mapActual','<output></output>','','缩放至 100%')}${btn('mapZoom:1.25',ic('plus'),'','放大')}</div>
    ${actions}
   </div>`
 }
 const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n))
 const fitScale=()=>Math.min(1.15,Math.max(1,frame.clientWidth-30)/graph.width,Math.max(1,frame.clientHeight-(graph.linear?18:48))/graph.height)
 // A wide pedigree needs more space between generations to fit vertical names.
 // At normal reading size both axes return to the same scale.
 function vertical(k){
  if(!large||k>=.65)return k
  const min=trace?.fitX??fitScale(),height=trace?.fitY??Math.min(.48,(frame.clientHeight-48)/graph.height)
  return k+Math.max(0,height-min)*clamp((.65-k)/(.65-min),0,1)
 }
 function draw(){
  const {k}=view,ky=vertical(k)
  view.x=clamp(view.x,0,graph.width)
  view.y=clamp(view.y,0,graph.height)
  world.style.transform=`translate(${frame.clientWidth/2-view.x*k}px,${frame.clientHeight/2-view.y*ky}px)`
  windowCards(k,ky)
  if(world.dataset.scale===k+':'+ky)return
  world.dataset.scale=k+':'+ky
  world.style.width=graph.width*k+'px'
  world.style.height=graph.height*ky+'px'
  world.querySelector('.mapCards').style.transform=`scale(${k},${ky})`
  if(!trace){const hint=$('.mapLegend small');if(hint)hint.textContent=k<.1?'点区域放大后查看':'点姓名看与我的关系'}
  const compact=large&&k<.65
  world.classList.toggle('compact',compact)
  world.classList.toggle('sparse',k<.68)
  world.classList.toggle('smallLine',graph.linear&&k<.77)
  if(compact){
   world.style.setProperty('--label-size',Math.min(15,ky*29,k*74)/k+'px')
   world.style.setProperty('--label-ratio',k/ky)
  }
  $('.mapTools output').value=k<.01?'<1%':Math.round(k*100)+'%'
 }
 function fit(){
  if(trace){
   // Measure in layout coordinates, including detours outside the cards.
   const bounds=world.querySelector('.tracePath').getBBox()
   const nodes=trace.path.ids.map(i=>graph.positions.get(i))
   const left=Math.min(bounds.x,...nodes.map(n=>n.x))
   const right=Math.max(bounds.x+bounds.width,...nodes.map(n=>n.x+graph.w))
   const top=Math.min(bounds.y,...nodes.map(n=>n.y))
   const bottom=Math.max(bounds.y+bounds.height,...nodes.map(n=>n.y+graph.h))
   const w=frame.clientWidth-42,h=frame.clientHeight-54
   const height=h/(bottom-top)
   const k=Math.max(fitScale(),Math.min(1.2,w/(right-left),height))
   // Fit the route, not the entire surrounding tree, on both axes.
   trace.fitX=k
   trace.fitY=Math.min(.56,height)
   view={x:graph.width*k<=frame.clientWidth-16?graph.width/2:(left+right)/2,
    y:graph.height*vertical(k)<=h?graph.height/2:(top+bottom)/2,k,fitted:true}
  }else view={x:graph.width/2,y:graph.height/2,k:fitScale(),fitted:true}
  draw()
 }
 function pan(dx,dy){
  view.x-=dx/view.k;view.y-=dy/vertical(view.k);view.fitted=false
  draw()
 }
 function zoom(factor,x=frame.clientWidth/2,y=frame.clientHeight/2){
  const k=clamp(view.k*factor,Math.min(.35,fitScale()),3)
  view.x+=(x-frame.clientWidth/2)*(1/view.k-1/k)
  view.y+=(y-frame.clientHeight/2)*(1/vertical(view.k)-1/vertical(k))
  view.k=k;view.fitted=false
  draw()
 }
 function center(i){
  endTrace()
  if(!graph.positions.has(i)&&data()[i]){
   branches.reveal(i)
   rebuild()
   render()
   toast('已展开目标所在分支')
  }
  const node=graph.positions.get(i)
  if(!node)return
  selected=i
  world.querySelector('.focus')?.classList.remove('focus')
  world.querySelector(`[data-do="mapKin:${i}"]`)?.classList.add('focus')
  view={x:node.x+graph.w/2,y:node.y+graph.h/2,k:Math.max(1.3,view.k)}
  draw()
 }
 function find(){
  sheet('查找族人','<div class="search">'+ic('find')+'<input id="mapSearch" type="search" placeholder="搜索姓名、别名、支系或谱号" aria-label="输入姓名或谱号"></div><div id="mapMatches"></div>')
  const input=$('#mapSearch')
  input.oninput=()=>{
   const q=input.value.trim()
   $('#mapMatches').innerHTML=data().map((p,i)=>matchesPerson(i,q)?
    btn('mapPick:'+i,ava(p,38)+'<span class="flex">'+esc(p.name)+'<small class="sub">'+generation(p)+' · '+no(i)+'</small>'+personContext(i)+'</span>'+ic('target',17),'row'):'').join('')||'<p class="hint">没有找到这位家人</p>'
  }
  input.oninput()
  input.focus()
 }
 function mount(){
  frame=$('.mapFrame');world=$('.mapWorld')
  const resize=()=>!view||view.fitted?fit():draw()
  resize()
  observer=new ResizeObserver(resize)
  observer.observe(frame)
  unbind=window.bindTreeGestures(frame,{pan,zoom})
  frame.onclick=e=>{
   if(trace||view.k>=.1||e.target.closest('button'))return
   const rect=frame.getBoundingClientRect()
   const x=(e.clientX-rect.left)*frame.clientWidth/rect.width
   const y=(e.clientY-rect.top)*frame.clientHeight/rect.height
   view={x:view.x+(x-frame.clientWidth/2)/view.k,y:view.y+(y-frame.clientHeight/2)/vertical(view.k),k:.72}
   draw()
  }
  frame.onkeydown=e=>{
   const steps={ArrowLeft:[46,0],ArrowRight:[-46,0],ArrowUp:[0,46],ArrowDown:[0,-46]}
   if(steps[e.key])pan(...steps[e.key])
   else if(['+','='].includes(e.key))step(1.25)
   else if(e.key==='-')step(.8)
   else if(e.key==='0')fit()
   else return
   e.preventDefault()
  }
  frame.onfocusin=e=>{
   if(!e.target.matches('.mapNode:focus-visible'))return
   const i=Number(e.target.dataset.do.split(':')[1])
   if(!trace)return center(i)
   const node=graph.positions.get(i)
   view={...view,x:node.x+graph.w/2,y:node.y+graph.h/2,fitted:false}
   draw()
  }
 }
 function unmount(){
  if(!frame)return
  unbind?.();observer?.disconnect()
  frame=world=observer=unbind=null
 }
 function step(factor){
  if(large&&view.k<.65)factor*=factor
  zoom(factor)
 }
 return {selection:()=>selected,start,html,mount,unmount,find,center,fit,step,actual:()=>zoom(1/view.k),toggle,manage,mine,relationship,traceTo,endTrace,all:()=>change(null)}
})()
