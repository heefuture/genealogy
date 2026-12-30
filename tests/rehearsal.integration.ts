import test from 'node:test'
import assert from 'node:assert/strict'
import {startCluster} from '../server/dist/integration/cluster.js'
import {buildApi} from '../server/dist/integration/test-api.js'
import {readMigrations,migrate} from '../server/dist/src/schema.js'
import {seedRehearsal} from '../server/dist/integration/rehearsal.js'
import {Atlas} from '../miniprogram/graph/engine'
import * as user from '../miniprogram/core/session'

test('9.4 三角色切谱、三百人布局、文字失败重试及举报处理',{timeout:120000},async t=>{
  const {host,admin,runtime}=await startCluster(t)
  const migrations=readMigrations()
  const api=buildApi(runtime,migrations,{appId:'demo-photos',exchange:async(code:string)=>code})
  try {
    await migrate(admin,migrations,'genealogy_api')
    const [owner,editor,member]=await seedRehearsal(admin)
    const origin=await api.listen({host,port:0})
    let identity='temporary-demo-user',definition:any,url='',confirm=true
    Object.assign(globalThis,{
      Page:(p:any)=>{definition=p},getCurrentPages:()=>[],
      wx:{
        getAccountInfoSync:()=>({miniProgram:{envVersion:'develop'}}),getDeviceInfo:()=>({platform:'devtools'}),
        login:(p:any)=>p.success({code:identity}),navigateTo:(p:any)=>{url=p.url},
        showModal:(p:any)=>p.success({confirm}),showToast:()=>{},reLaunch:(p:any)=>{url=p.url},
        request:async(p:any)=>{
          const dest=new URL(p.url)
          assert.equal(dest.origin,'http://127.0.0.1:3000')
          const res=await fetch(origin+dest.pathname,{method:p.method,headers:{'Content-Type':'application/json',...p.header},
            body:JSON.stringify(p.data)})
          const data=res.status===204?undefined:await res.json()
          p.success({statusCode:res.status,data})
        }
      }
    })
    const registry=new Map<string,any>()
    async function page(name:string,params:object={}){
      if(!registry.has(name)){
        require('../miniprogram/pages/'+name+'/index.ts')
        registry.set(name,definition)
      }
      const p:any={}
      for(const [k,v] of Object.entries(registry.get(name)))p[k]=typeof v==='function'?v:structuredClone(v)
      p.setData=(data:object)=>Object.assign(p.data,data)
      p.onLoad?.(params)
      await p.onShow()
      return p
    }
    const tap=(dataset:object)=>({currentTarget:{dataset}})
    await user.signIn()
    assert.deepEqual((await user.listFamilies()).map(f=>f.count),[12,300,300])
    const f=await user.openFamily(owner)
    assert.equal(f.me,299)
    const atlas=new Atlas(f,375,640)
    assert.ok(atlas.mine)
    assert.equal(atlas.graph.nodes.length,7)
    atlas.scope(false)
    assert.equal(atlas.graph.nodes.length,300)
    atlas.toggle(1)
    assert.ok(atlas.graph.nodes.length<300)
    atlas.toggle(1)
    atlas.locate(164)
    assert.equal(atlas.select(164),'trace')
    assert.ok(atlas.trace!.path.ids.length>=10)
    assert.ok(atlas.restore())
    const wide=await user.openFamily(editor)
    assert.equal(wide.role,'editor')
    const w=new Atlas(wide,375,640)
    assert.equal(w.graph.nodes.length,300)
    w.toggle(0)
    assert.equal(w.graph.nodes.length,1)
    w.locate(299)
    assert.equal(w.graph.nodes.length,300)
    await user.openFamily(member)
    const reports=await page('reports',{family:member,subject:'person',no:'1'})
    assert.equal(reports.data.owner,false)
    reports.select(tap({value:'资料有误'}))
    await reports.submit()
    assert.equal(reports.data.rows.length,1)
    const id=reports.data.rows[0].id
    reports.onHide()
    assert.equal(reports.data.rows.length,0)
    await user.signOut()
    identity='second-demo-user'
    await user.signIn()
    await user.openFamily(member)
    const inbox=await page('reports')
    await inbox.browse(tap({tab:'admin'}))
    assert.equal(inbox.data.rows[0].id,id)
    inbox.view(tap({id}))
    assert.equal(url,'/pages/person/index?id=0')
    await inbox.resolve(tap({id,result:'复核后保留'}))
    assert.equal(inbox.data.rows[0].result,'复核后保留')
    await user.signOut()
    identity='temporary-demo-user'
    await user.signIn()
    await user.openFamily(member)
    assert.equal((await page('reports')).data.rows[0].result,'复核后保留')
    await user.openFamily(owner)
    const me=await page('me')
    me.rename()
    me.input({detail:{value:'测试拒绝'}})
    await me.save()
    assert.equal(me.data.editing,true)
    assert.equal(user.current()!.name,f.name)
    me.input({detail:{value:'测试新谱名'}})
    await me.save()
    assert.equal(user.current()!.name,'测试新谱名')
    await user.signOut()
  }finally{await api.close();await admin.end();await runtime.end()}
})
