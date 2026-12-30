import test from 'node:test'
import assert from 'node:assert/strict'
import { applyCommand, createFamily } from '../miniprogram/core/domain'
import { current, openFamily, signIn, signOut } from '../miniprogram/core/session'
import type { Album, uploadPhotos, managePhotos } from '../miniprogram/core/photos'

// Exercise real Page handlers and session guards with a deterministic private media service.
// The local HTTP/PostgreSQL test covers the actual service separately.
const tap = (dataset:object) => ({currentTarget:{dataset}})
const consent = {detail:{value:['yes']}}
const turn = () => new Promise<void>(resolve => setImmediate(resolve))
type Command = Parameters<typeof managePhotos>[3]
type Upload = Parameters<typeof uploadPhotos>
const pg = {} as Record<string,any>
const person = {name:'林小东',alias:'',gen:'',branch:'',birth:'',month:null,death:'',
  source:'',bio:'',life:'在世',sex:'未注明',birthScope:'仅管理员和修谱人',adult:true} as const

function fixture() {
  return {
    album: { version:3, photos:Array.from({length:6},(_,i) =>
      ({id:String(i+1), scope:'editors', source:'archive', avatar:i===5})) } as Album,
    reads:0, paths:[] as string[], uploads:[] as Upload[], commands:[] as Command[],
    routes:[] as string[], prompts:[] as string[], notices:[] as string[], released:[] as string[],
    accept:true, cancelled:false,
    read:async (id:string, size:string) => size+'-'+id,
    pick:async (count:number) => ['selected-'+count],
    upload:async ():Promise<Album> => state.album
  }
}
let state:ReturnType<typeof fixture>

const media = {
  async getAlbum() { ++state.reads; return structuredClone(state.album) },
  async photoImage(_family:string,_person:number,id:string,size:string) {
    state.paths.push(size+'-'+id)
    return state.read(id,size)
  },
  releasePhoto(path:string) { state.released.push(path) },
  choosePhotos(count:number) { return state.pick(count) },
  uploadPhotos(...args:Upload) {
    state.uploads.push(args)
    args[5](65)
    return { promise:state.upload(), cancel(){ state.cancelled=true } }
  },
  async managePhotos(_family:string,_person:number,version:number,action:Command) {
    assert.equal(version,state.album.version)
    state.commands.push(action)
    const rows=state.album.photos
    if (action.type==='avatar') rows.forEach(p=>{p.avatar=p.id===action.id})
    if (action.type==='scope') rows.find(p=>p.id===action.id)!.scope=action.scope
    if (action.type==='order') state.album.photos=action.ids.map(id=>rows.find(p=>p.id===id)!)
    if (action.type==='delete') state.album.photos=rows.filter(p=>p.id!==action.id)
    if (action.type==='revoke') state.album.photos=[]
    ++state.album.version
    return structuredClone(state.album)
  }
}
test.before(() => {
  Object.assign(globalThis,{wx:{
    getDeviceInfo:()=>({platform:'devtools'}),getAccountInfoSync:()=>({miniProgram:{envVersion:'develop'}}),
    login:(r:any)=>r.success({code:'mock'}),showToast:(r:any)=>state.notices.push(r.title),
    showModal:(r:any)=>{state.prompts.push(r.content);r.success({confirm:state.accept})},
    navigateTo:(r:any)=>state.routes.push(r.url),
    request:(r:any)=>{
      const answer=(data:unknown)=>r.success({statusCode:200,data})
      if (r.url.endsWith('/auth/wechat')) return answer({accountId:'1',token:'a'.repeat(43),expiresAt:'2099-01-01'})
      if (r.url.endsWith('/auth/logout')) return answer({})
      const id=r.url.split('/').at(-1)
      return answer({...applyCommand(createFamily(id,'示例家谱'),{type:'add',input:person}),memberVersion:1})
    }
  }})
  const key=require.resolve('../miniprogram/core/photos')
  const real=require(key)
  try {
    require.cache[key]!.exports=media
    for (const name of ['person','photos']) {
      Object.assign(globalThis,{Page:(definition:any)=>{pg[name]=definition}})
      require('../miniprogram/pages/'+name+'/index')
    }
  } finally { require.cache[key]!.exports=real }
})
test.beforeEach(async()=>{
  state=fixture()
  await signIn()
  await openFamily('10')
})
test.afterEach(async()=>{await signOut()})

async function open(name='photos',extra={}) {
  const page={...pg[name],data:structuredClone(pg[name].data),setData(update:Record<string,unknown>){
    for (const [key,value] of Object.entries(update)) {
      const match=/^(\w+)\[(\d+)\]\.(\w+)$/.exec(key)
      if (match) this.data[match[1]][Number(match[2])][match[3]]=value
      else this.data[key]=value
    }
  }}
  page.onLoad({id:'0',familyId:'10',...extra})
  await page.onShow()
  await turn()
  return page
}

test('横栏只取前四张及独立头像，直达指定大图，滑动和返回及时释放文件',async()=>{
  const p=await open('person')
  assert.deepEqual(p.data.strip.map((v:any)=>v.src),['thumb-1','thumb-2','thumb-3','thumb-4'])
  assert.equal(p.data.avatar,'thumb-6')
  assert.equal(state.paths.length,5)
  p.openPhotos(tap({photo:'2'}))
  assert.equal(state.routes[0],'/pages/photos/index?id=0&familyId=10&photo=2')
  p.onHide()
  assert.deepEqual(p.data.strip,[])
  assert.equal(p.data.avatar,'')
  const grid=await open('photos',{photo:'2'})
  assert.equal(grid.data.active,1)
  assert.equal(grid.data.large,'preview-2')
  grid.slide({detail:{current:2,source:'touch'}})
  await turn()
  assert.equal(grid.data.large,'preview-3')
  grid.onHide()
  assert.deepEqual(state.released,['preview-2','preview-3'])
  assert.deepEqual(grid.data.cards,[])
  await grid.onShow()
  assert.equal(grid.data.active,2)
})

test('取消删除与扩大范围不提交，移位保留当前照片，撤回清空全组',async()=>{
  const page=await open('photos',{photo:'2'})
  const act=(kind:string)=>page.manage(tap({kind}))
  await act('earlier')
  assert.equal(page.data.active,0)
  assert.equal(page.data.cards[0].id,'2')
  await act('avatar')
  assert.equal(page.data.cards[0].avatar,true)
  state.accept=false
  await act('delete')
  await act('scope')
  assert.equal(state.commands.length,2)
  assert.match(state.prompts[0],/头像/)
  assert.match(state.prompts[1],/出镜人/)
  state.accept=true
  await act('scope')
  assert.deepEqual(state.commands.at(-1),{type:'scope',id:'2',scope:'members',confirmed:true})
  await act('delete')
  assert.equal(page.data.cards.length,5)
  assert.ok(!page.data.cards.some((p:any)=>p.avatar))
  page.closeLarge()
  await act('revoke')
  assert.deepEqual(page.data.cards,[])
})

test('选择器返回后核实授权，改范围需重新确认，失败重试保持同一批次',async()=>{
  const page=await open()
  state.pick=async count=>{
    page.onHide()
    await page.onShow()
    return ['local-'+count,'local-b']
  }
  await page.choose()
  assert.deepEqual(page.data.pending,['local-3','local-b'])
  assert.equal(page.data.scope,'editors')
  await page.upload()
  assert.match(state.notices.pop()!,/授权/)
  page.select(tap({source:'family'}))
  page.confirm(consent)
  page.select(tap({scope:'members'}))
  await page.upload()
  assert.equal(state.uploads.length,0)
  page.confirm(consent)
  state.upload=async()=>{throw new Error('内容检查超时')}
  await page.upload()
  assert.equal(page.data.progress,65)
  assert.match(page.data.uploadIssue,/超时/)
  page.select(tap({scope:'editors'}))
  state.upload=async()=>state.album
  await Promise.all([page.upload(),page.upload()])
  assert.equal(state.uploads.length,2)
  assert.ok(state.uploads[0][6])
  assert.equal(state.uploads[0][6],state.uploads[1][6])
  assert.deepEqual(state.uploads[1][4],{source:'family',scope:'members',confirmed:true})
  assert.deepEqual(page.data.pending,[])
})

test('主动取消上传后忽略迟到响应，切谱不复用图片和旧请求',async()=>{
  const page=await open()
  await page.choose()
  page.select(tap({source:'archive'}))
  page.confirm(consent)
  let finish!:(a:Album)=>void
  state.upload=()=>new Promise(resolve=>{finish=resolve})
  const upload=page.upload()
  await page.cancel()
  assert.equal(state.cancelled,true)
  finish({version:42,photos:[]})
  await upload
  assert.equal(page.data.version,3)
  let receive!:(s:string)=>void
  state.read=()=>new Promise(resolve=>{receive=resolve})
  const load=page.preview(0)
  page.onHide()
  await openFamily('11')
  receive('late-image')
  await load
  await page.onShow()
  assert.ok(state.released.includes('late-image'))
  assert.deepEqual(page.data.cards,[])
  assert.equal(page.data.editable,false)
})

test('普通成员不可管理，待考、跨谱及已失效照片均不展示',async()=>{
  current()!.role='member'
  const member=await open('photos',{photo:'1'})
  assert.equal(member.data.editable,false)
  await member.manage(tap({kind:'delete'}))
  await member.choose()
  assert.deepEqual(state.commands,[])
  assert.deepEqual(member.data.pending,[])
  state.read=async()=>{throw Object.assign(new Error('已失效'),{status:404})}
  await member.preview(0)
  assert.deepEqual(member.data.cards,[])
  const reads=state.reads
  await open('photos',{familyId:'11'})
  current()!.people[0].life='待考'
  const unknown=await open('person')
  assert.equal(unknown.data.photosEnabled,false)
  await open()
  assert.equal(state.reads,reads)
})
