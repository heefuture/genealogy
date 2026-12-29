'use strict'
window.PhotoBox=(()=>{
 const blobs=new Set()
 function image(v){
  if(blobs.has(v))return `<img alt="" src="${v}" style="width:100%;height:100%;display:block;object-fit:cover">`
  if(!Number.isInteger(v)||v<0||v>15)return ''
  return `<span class="preset" style="background-position:${v%4*100/3}% ${Math.floor(v/4)*100/3}%"></span>`
 }
 function release(v){if(blobs.delete(v))URL.revokeObjectURL(v)}
 async function read(file){
  const bytes=new Uint8Array(await file.slice(0,12).arrayBuffer())
  const starts=(...nums)=>nums.every((n,i)=>bytes[i]===n)
  if(file.size>8*1024*1024)throw Error('单张照片不能超过 8 MB')
  if(!starts(255,216,255)&&!starts(137,80,78,71,13,10,26,10)&&!(starts(82,73,70,70)&&String.fromCharCode(...bytes.slice(8))==='WEBP'))throw Error('请选择 JPG、PNG 或 WebP 照片')
  const url=URL.createObjectURL(file),img=new Image()
  blobs.add(url);img.src=url
  try{await img.decode();return url}catch{release(url);throw Error('照片无法读取，请重新选择')}
 }
 function pick(max){
  return new Promise((resolve,reject)=>{
   const input=document.createElement('input')
   input.type='file';input.multiple=true;input.accept='image/jpeg,image/png,image/webp'
   input.oncancel=()=>resolve([])
   input.onchange=async()=>{
    const result=[]
    try{
     if(input.files.length>max)throw Error('还可以添加 '+max+' 张照片')
     for(const file of input.files)result.push(await read(file))
     resolve(result)
    }catch(e){result.forEach(release);reject(e)}
   }
   input.click()
  })
 }
 function open({host,person,index,editable,onChange,onClose}){
  const layer=document.createElement('section'),arr=person.photos
  let start,confirming=false
  layer.id='viewer'
  layer.innerHTML='<div class="between"><button aria-label="关闭预览" data-p="exit">×</button><span></span><b></b></div><div id="viewImage"></div><div id="viewActions"></div>'
  const display=layer.querySelector('#viewImage'),actions=layer.querySelector('#viewActions')
  function close(){document.removeEventListener('keydown',keys);layer.remove();host.querySelector("main").inert=false;onClose()}
  function show(){
   layer.querySelector('span').textContent=(index+1)+' / '+arr.length
   const v=arr[index]
   display.innerHTML=typeof v==='number'?'<div>'+image(v)+'</div>':image(v)
   actions.innerHTML=confirming?'<span>删除这张照片？</span><button data-p="cancel">取消</button><button data-p="yes">确认删除</button>':(arr.length>1?'<button data-p="prev" aria-label="上一张">‹</button>':'')+(editable?'<button data-p="avatar">'+(person.avatar===v?'当前头像':'设为头像')+'</button><button data-p="remove">删除</button>':'')+(arr.length>1?'<button data-p="next" aria-label="下一张">›</button>':'')
  }
  function move(d){if(confirming)return;index=(index+arr.length+d)%arr.length;show()}
  function keys(e){
   if(e.key==='Escape'){e.stopImmediatePropagation();close()}
   if(e.key==='ArrowLeft')move(-1)
   if(e.key==='ArrowRight')move(1)
  }
  display.onpointerdown=e=>{start=e.clientX;display.setPointerCapture(e.pointerId)}
  display.onpointerup=e=>{const d=e.clientX-start;const r=display.getBoundingClientRect();move(Math.abs(d)>24?(d>0?-1:1):(e.clientX<r.left+r.width/2?-1:1))}
  layer.onclick=e=>{
   const a=e.target.closest('button')?.dataset.p
   if(!a)return
   if(a==='exit')return close()
   if(a==='next'||a==='prev')return move(a==='prev'?-1:1)
   if(!editable)return
   if(a==='yes'&&confirming){
    const [v]=arr.splice(index,1)
    if(v===person.avatar)person.avatar=null
    release(v);onChange()
    if(!arr.length)return close()
    index=Math.min(index,arr.length-1)
   }
   if(a==='avatar'){person.avatar=arr[index];onChange()}
   confirming=a==='remove';show()
  }
  host.querySelector("main").inert=true;host.append(layer);document.addEventListener('keydown',keys);show()
 }
 return {image,release,pick,open}
})()
