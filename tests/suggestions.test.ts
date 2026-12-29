import test from 'node:test'
import assert from 'node:assert/strict'
import { applyCommand, createFamily } from '../miniprogram/core/domain'
import { openFamily, signIn, signOut } from '../miniprogram/core/session'
import type { PersonInput } from '../miniprogram/core/model'

const input:PersonInput = {name:'小林',alias:'',gen:'',branch:'',birth:'1987',month:null,death:'',
  source:'',bio:'',life:'在世',sex:'女',birthScope:'仅管理员和修谱人',adult:true}
function fixture() {
  let f=applyCommand(createFamily('10','林家谱'),{type:'add',input})
  f=applyCommand(f,{type:'add',input:{...input,name:'长辈',branch:'东支'},link:{from:0,kind:'parents',old:null}})
  f=applyCommand(f,{type:'add',input:{...input,name:'长辈',branch:'西支'},allowDuplicate:true})
  return {...f,role:'member' as const,memberVersion:1}
}
const tap=(dataset:object)=>({currentTarget:{dataset}})
const text=(value:string)=>({detail:{value}})
let definition:any
function host() {
  const state = {
    family:fixture(),confirm:true,forms:[] as any[],notices:[] as string[],routes:[] as string[],
    response:(p:any)=>p.success({statusCode:200,data:{id:'42'}})
  }
  Object.assign(globalThis,{
    Page:(p:any)=>{definition=p},
    wx:{
      getDeviceInfo:()=>({platform:'devtools'}),getAccountInfoSync:()=>({miniProgram:{envVersion:'develop'}}),
      login:(p:any)=>p.success({code:'mock'}),setNavigationBarTitle(){},
      showToast:(p:any)=>state.notices.push(p.title),
      showModal:(p:any)=>p.success({confirm:state.confirm}),
      redirectTo:(p:any)=>state.routes.push(p.url),navigateTo:(p:any)=>state.routes.push(p.url),
      request:(p:any)=>{
        const answer=(data:unknown)=>p.success({statusCode:200,data})
        if (p.url.endsWith('/auth/wechat')) return answer({accountId:'3',token:'a'.repeat(43),expiresAt:'2099-01-01'})
        if (p.url.endsWith('/auth/logout')) return answer({})
        if (p.url.endsWith('/families/10')) return answer(structuredClone(state.family))
        assert.ok(p.url.endsWith('/families/10/suggestions'))
        if (p.data) state.forms.push(p.data)
        return state.response(p)
      }
    }
  })
  require('../miniprogram/pages/suggestions/index')
  return state
}
async function open(query:object) {
  await signIn()
  await openFamily('10')
  const page={...definition,data:structuredClone(definition.data),setData(value:object){Object.assign(this.data,value)}}
  page.onLoad(query)
  await page.onShow()
  return page
}
test.afterEach(async()=>{await signOut()})

test('建议只显示有权查阅的字段，同名人物二次核对，网络重试沿用同一请求',async()=>{
  const s=host()
  const p=await open({id:'0'})
  assert.equal(p.data.keys.includes('birth'),false)
  assert.equal(p.data.keys.includes('death'),false)
  p.input(text('长辈'))
  assert.equal(p.data.duplicates.length,2)
  assert.match(p.data.duplicates[1].hint,/西支/)
  await p.send()
  assert.match(s.notices.at(-1)!,/核对依据/)
  p.evidence(text('家人确认'))
  s.confirm=false
  await p.send()
  assert.equal(s.forms.length,0)
  s.confirm=true
  s.response=r=>r.fail({errMsg:'offline'})
  await p.send()
  s.response=r=>r.success({statusCode:200,data:{}})
  await Promise.all([p.send(),p.send()])
  assert.equal(s.forms.length,2)
  assert.deepEqual(s.forms[0],s.forms[1])
  assert.equal(s.forms[0].person,0)
  assert.equal(s.forms[0].allowDuplicate,true)
  assert.deepEqual(s.routes,['/pages/suggestions/index'])
})

test('亲属更正按本谱人物筛选，旧关系变化后保留核对依据但清除替换目标',async()=>{
  const s=host()
  const p=await open({id:'0'})
  p.chooseMode(tap({kind:'relation'}))
  p.filter(text('西支'))
  assert.deepEqual(p.data.candidates.map((x:any)=>x.id),[2])
  p.replace(tap({id:1}))
  assert.equal(p.data.next,-1)
  p.replace(tap({id:2}))
  p.evidence(text('核对旧谱'))
  s.family.version++
  s.response=r=>r.success({statusCode:409,data:{code:'VERSION_CONFLICT'}})
  await p.send()
  assert.deepEqual(s.forms[0].op,{from:0,kind:'parents',old:1,next:2})
  assert.equal(p.data.next,-1)
  assert.equal(p.data.evidence,'核对旧谱')
  assert.match(p.data.notice,/重新核对/)
  s.response=r=>r.success({statusCode:200,data:{}})
  p.remove()
  await p.send()
  assert.equal(s.forms[1].op.next,null)
  assert.equal(s.forms[1].version,s.family.version)
})

test('回执页仅展示本人建议，核对当前人物使用稳定谱号，离开后不回写延迟响应',async()=>{
  const s=host()
  const row={id:'4',authorId:'3',status:'rejected',kind:'profile',person:0,field:'alias',
    createdAt:'2026-01-01',receipt:'R4',reason:'依据不足',version:s.family.version}
  s.response=r=>r.success({statusCode:200,data:[row,{...row,id:'3',authorId:'5'}]})
  const p=await open({})
  assert.equal(p.data.items.length,1)
  assert.equal(p.data.items[0].receipt,'R4')
  assert.equal(p.data.items[0].reason,'依据不足')
  p.view(tap({index:0}))
  assert.deepEqual(s.routes,['/pages/person/index?id=0'])
  let done!:()=>void
  s.response=r=>{done=()=>r.success({statusCode:200,data:[row]})}
  const loading=p.load()
  p.onUnload()
  done()
  await loading
  assert.deepEqual(p.data.items,[])
})
