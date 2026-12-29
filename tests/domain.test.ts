import assert from 'node:assert/strict'
import test from 'node:test'
import { applyCommand as apply, createFamily, themeOf, visibleFamily } from '../miniprogram/core/domain'
import { matchesPerson, type PersonInput, type Family, type RelationOp } from '../miniprogram/core/model'
import { localRepository } from '../miniprogram/core/store'

function input(name:string):PersonInput{
  return {name,adult:true,alias:'',gen:'',sex:'未注明',life:'在世',birth:'',month:null,death:'',branch:'',
    birthScope:'仅管理员和修谱人',bio:'',source:''}
}
const empty = createFamily('a','  林氏  ')
function sample(){
  return ['林和','林欣','林远','林平'].reduce((f,name)=>apply(f,{type:'add',input:input(name)}),empty)
}
function link(f:Family,from:number,kind:RelationOp['kind'],next:number|null,old:number|null=null){
  return apply(f,{type:'relation',op:{from,kind,old,next}})
}
test('空谱从本人或其他家人开始，姓名、别名、代号和谱号可查',()=>{
  assert.equal(empty.name,'林氏')
  const self=apply(empty,{type:'add',self:true,input:{...input('林和'),alias:'大伯'}})
  assert.equal(self.me,0)
  assert.equal(self.initial,0)
  assert.equal(self.people[0].gen,'')
  assert.ok(['林和','大伯','谱号001','001'].every(q=>matchesPerson(self,0,q)))
  assert.equal(apply(empty,{type:'add',input:{...input(''),alias:'舅舅'}}).people[0].name,'舅舅')
  assert.equal(sample().me,null)
  assert.equal(empty.people.length,0)
  assert.throws(()=>apply(self,{type:'add',input:input('林和')}),/同名/)
  assert.equal(apply(self,{type:'add',input:input('林和'),allowDuplicate:true}).people.length,2)
})
test('待考清除资料，受限年月不下发给普通成员，成人与年份校验',()=>{
  const record={...input('林和'),alias:'安平',birth:'约1989',month:4,branch:'东支'}
  const f=apply(empty,{type:'add',input:record})
  const member=visibleFamily({...f,role:'member'}).people[0]
  assert.deepEqual([member.name,member.birth,member.month],['林和','',null])
  const p=apply(f,{type:'edit',id:0,input:{...record,life:'待考'}})
  assert.ok(matchesPerson(p,0,'成员001'))
  assert.ok(!matchesPerson(p,0,'安平'))
  assert.equal(p.people[0].birth,'')
  assert.equal(f.people[0].month,4)
  for(const patch of [{adult:false},{birth:String(new Date().getFullYear()-10)},{month:13},{gen:'0'}]){
    assert.throws(()=>apply(empty,{type:'add',input:{...record,...patch}}))
  }
})
test('局部更换、解除关系不删除人物，不推断夫妻关系，失败不污染原图',()=>{
  const f=link(link(sample(),0,'parents',1),2,'children',0)
  assert.deepEqual(f.people[0].parents,[1,2])
  assert.deepEqual(f.people[1].mates,[])
  assert.throws(()=>link(f,0,'parents',3),/两位/)
  assert.throws(()=>link(f,0,'parents',2,1),/已存在/)
  assert.deepEqual(f.people[0].parents,[1,2])
  const changed=link(f,0,'parents',3,1)
  assert.deepEqual(changed.people[0].parents,[2,3])
  assert.deepEqual(link(changed,2,'children',null,0).people[0].parents,[3])
  assert.equal(changed.people.length,4)
})
test('禁止直系通婚、成环和跨范围 ID，双向解除配偶',()=>{
  const f=link(link(sample(),0,'parents',1),1,'parents',2)
  assert.throws(()=>link(f,2,'parents',0),/循环/)
  assert.throws(()=>link(f,2,'mates',0),/直系/)
  assert.throws(()=>link(f,2,'mates',99),/本谱/)
  const pair=link(f,0,'mates',3)
  assert.deepEqual(pair.people[3].mates,[0])
  assert.throws(()=>link(pair,2,'parents',3),/直系/)
  const single=link(pair,3,'mates',null,0)
  assert.deepEqual(single.people[0].mates,[])
  assert.deepEqual(single.people[3].mates,[])
})
test('主题和书签是个人设置，只有管理员可修改家族默认主题',()=>{
  const f=apply(sample(),{type:'defaultTheme',value:'gold'})
  const reader: Family={...f,role:'member'}
  const custom=apply(reader,{type:'theme',value:'jade'})
  assert.equal(themeOf(custom),'jade')
  assert.equal(themeOf(apply(custom,{type:'theme',value:null})),'gold')
  assert.equal(apply(custom,{type:'bookmark',id:0}).version,f.version)
  assert.throws(()=>apply(reader,{type:'rename',name:'X'}))
  assert.throws(()=>apply({...reader,role:'editor'},{type:'defaultTheme',value:'night'}))
  assert.throws(()=>apply(reader,{type:'add',input:input('林安')}))
})
test('同请求重试只建一谱，同名谱独立，旧版本或存储失败保留原档',async()=>{
  let raw='',full=false
  const db=localRepository({read:()=>raw,write:s=>{if(full)throw Error();raw=s}})
  const x=await db.create('林家','a')
  assert.deepEqual(await db.create('林家','a'),x)
  const y=await db.create('林家','b')
  assert.equal((await db.list()).length,2)
  const cmd={type:'add' as const,input:input('林安')}
  const z=await db.save(x.id,1,cmd,'first')
  assert.equal((await db.read(y.id)).people.length,0)
  await assert.rejects(db.save(x.id,1,cmd,'late'),/已更新/)
  full=true
  await assert.rejects(db.save(x.id,z.version,{type:'rename',name:'新谱'},'retry'),/保存失败/)
  assert.deepEqual(await db.read(x.id),z)
  full=false
  raw='{'
  await assert.rejects(db.create('林家','c'),/无法读取/)
  assert.equal(raw,'{')
})
