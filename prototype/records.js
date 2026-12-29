'use strict'

// Only commit the exact edge that was reviewed. Indices remain stable within a family.
const Records=(()=>{
 function change(people,op,dryRun=false){
  const {from,kind,old=null,next=null}=op||{}
  const valid=i=>Number.isInteger(i)&&i>=0&&Array.isArray(people?.[i]?.parents)&&Array.isArray(people[i].mates)
  if(!['parents','children','mates'].includes(kind)||!valid(from)||[old,next].some(i=>i!=null&&!valid(i)))return '请选择本谱中的家人'
  if(from===old||from===next)return '不能关联自己'
  if(old===next)return '请选择不同的家人'
  const changes=new Map()
  const record=i=>changes.get(i)||people[i]
  function update(i,field,values){
   changes.set(i,{...record(i),[field]:values})
  }
  const has=(i,k,j)=>record(i)[k].includes(j)
  function ancestor(child,parent){
   const queue=[child],seen=new Set()
   while(queue.length){
    const id=queue.pop()
    if(id===parent)return true
    if(!seen.has(id)){
     seen.add(id)
     queue.push(...(record(id)?.parents||[]))
    }
   }
   return false
  }
  const ends=i=>kind==='children'?[i,from]:[from,i]
  if(old!=null){
   const [a,b]=ends(old),mate=kind==='mates',k=mate?'mates':'parents'
   if(!has(a,k,b)||(mate&&!has(b,k,a)))return '原关系已变化，请重新核对'
   update(a,k,record(a)[k].filter(i=>i!==b))
   if(mate)update(b,k,record(b)[k].filter(i=>i!==a))
  }
  if(next!=null){
   const [a,b]=ends(next)
   if(has(a,'mates',b)||has(b,'mates',a))return '双方已登记为配偶'
   if(kind==='mates'){
    if(ancestor(a,b)||ancestor(b,a))return '直系亲属不能同时登记为配偶'
    for(const [i,j] of [[a,b],[b,a]])update(i,'mates',[...record(i).mates,j])
   }else{
    if(has(a,'parents',b))return '已有关联，无需重复添加'
    if(record(a).parents.length>=2)return '已有两位家长，请先核对原关系'
    if(ancestor(b,a))return '亲子关系会形成循环，请核对方向'
    update(a,'parents',[...record(a).parents,b])
    for(const [i,p] of people.entries()){
     if(p.mates.some(j=>ancestor(i,j)))return '这条关系会让配偶成为直系亲属'
    }
   }
  }
  if(!dryRun)for(const [id,p] of changes)Object.assign(people[id],{parents:p.parents,mates:p.mates})
  return ''
 }
 return {change}
})()
if(typeof window!=='undefined')window.Records=Records
if(typeof module!=='undefined')module.exports=Records
