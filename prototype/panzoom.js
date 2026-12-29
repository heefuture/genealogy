'use strict'

window.bindTreeGestures=function(el,{pan,zoom}){
 const points=new Map(),listeners=new AbortController()
 let moved=false
 const on=(type,fn,options={})=>el.addEventListener(type,fn,{...options,signal:listeners.signal})
 function at(e){
  const r=el.getBoundingClientRect()
  return {x:(e.clientX-r.left)*el.clientWidth/r.width,y:(e.clientY-r.top)*el.clientHeight/r.height}
 }
 const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
 on('pointerdown',e=>{
  if(e.button!==0)return
  moved=points.size>0
  points.set(e.pointerId,at(e))
  // Retain the button as the native click target for taps.
  const target=e.target.closest('button')||el
  target.setPointerCapture(e.pointerId)
 })
 on('pointermove',e=>{
  const a=points.get(e.pointerId)
  if(!a)return
  const b=at(e)
  if(!moved&&distance(a,b)<5)return
  moved=true
  points.set(e.pointerId,b)
  if(points.size===1)return pan(b.x-a.x,b.y-a.y)
  if(points.size!==2)return
  // Process each moving finger against the latest position of the other.
  const [first,second]=points.values(),other=first===b?second:first
  const before=distance(a,other),after=distance(b,other)
  if(before>1&&after>1)zoom(after/before,(a.x+other.x)/2,(a.y+other.y)/2)
  pan((b.x-a.x)/2,(b.y-a.y)/2)
 })
 for(const name of ['pointerup','pointercancel','lostpointercapture']){
  on(name,e=>points.delete(e.pointerId))
 }
 on('click',e=>{
  if(!moved||!e.detail)return
  e.preventDefault()
  e.stopImmediatePropagation()
 },{capture:true})
 on('wheel',e=>{
  e.preventDefault()
  const {x,y}=at(e)
  const pixels=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?el.clientHeight:1)
  zoom(Math.exp(Math.max(-.6,Math.min(.6,-pixels*.002))),x,y)
 },{passive:false})
 return ()=>listeners.abort()
}
