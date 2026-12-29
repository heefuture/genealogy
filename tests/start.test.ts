import test from 'node:test'
import assert from 'node:assert/strict'
import { current, lastId, openFamily, themeOf } from '../miniprogram/core/session'

test('从欢迎页创建，预览与取消家族默认，个人偏好即时生效，写失败回滚，切谱恢复', async () => {
  const storage = new Map<string,string>()
  let url='', full=false, toast='', color=''
  const pages: any[]=[]
  Object.assign(globalThis,{
    wx:{
      getWindowInfo:()=>({windowHeight:812,statusBarHeight:44}),
      getStorageSync:(key:string)=>storage.get(key),
      setStorageSync:(key:string,value:string)=>{if(full)throw Error(); storage.set(key,value)},
      setNavigationBarColor:(options:{backgroundColor:string})=>{color=options.backgroundColor},
      reLaunch:(options:{url:string})=>{url=options.url},navigateBack(){},
      showToast:(options:{title:string})=>{toast=options.title}
    },
    Page:(page:any)=>{ page.setData=(patch:object)=>Object.assign(page.data,patch);pages.push(page) }
  })
  require('../miniprogram/pages/start/index')
  require('../miniprogram/pages/appearance/index')
  const [start,appearance]=pages
  const choose=(id:string)=>appearance.choose({currentTarget:{dataset:{id}}})
  await start.refresh()
  assert.equal(start.data.families.length,0)
  start.showForm()
  assert.equal(start.data.creating,true)
  assert.equal(start.data.title,'我的家谱')
  start.input({detail:{value:'   '}})
  assert.equal(start.data.valid,false)
  await start.save()
  assert.equal(lastId(),'')
  start.keyboardChanged({detail:{height:318}})
  assert.equal(start.data.keyboard,318)
  start.onResize({size:{windowHeight:494}})
  assert.equal(start.data.keyboard,0)
  start.onResize({size:{windowHeight:612}})
  assert.equal(start.data.keyboard,118)
  start.cancel()
  assert.equal(start.data.creating,false)
  start.keyboardChanged({detail:{height:318}})
  assert.equal(start.data.keyboard,0)
  await start.save()
  assert.equal(lastId(),'')
  start.showForm()
  assert.equal(start.data.valid,true)
  assert.equal(start.data.title,'我的家谱')
  start.input({detail:{value:' 林家 '}})
  full=true
  await start.save()
  assert.match(toast,/保存失败/)
  assert.equal(start.data.creating,true)
  assert.equal(start.data.title,' 林家 ')
  assert.equal(start.data.busy,false)
  full=false
  await Promise.all([start.save(),start.save()])
  assert.equal(start.data.creating,false)
  assert.equal(current()?.name,'林家')
  assert.equal(url,'/pages/home/index')
  const id=lastId()
  assert.ok(id)
  appearance.onShow()
  assert.equal(appearance.data.saved,'follow')
  await choose('jade')
  assert.equal(current()?.themeOverride,'jade')
  assert.equal(color,'#e5e9df')
  appearance.defaults()
  await choose('gold')
  assert.equal(current()?.defaultTheme,'paper')
  appearance.defaults()
  assert.equal(appearance.data.preview,'')
  await choose('gold')
  await appearance.confirm()
  assert.equal(current()?.defaultTheme,'gold')
  assert.equal(themeOf(current()!),'jade')
  appearance.personal()
  full=true
  await choose('night')
  assert.match(toast,/保存失败/)
  assert.equal(appearance.data.saved,'jade')
  full=false
  await choose('follow')
  assert.equal(themeOf(current()!),'gold')
  start.showForm()
  await start.save()
  assert.notEqual(lastId(),id)
  assert.equal(themeOf(current()!),'paper')
  await openFamily(id)
  assert.equal(themeOf(current()!),'gold')
  start.data.choosing=true
  await start.refresh()
  assert.equal(start.data.families.length,2)
  await start.example()
  assert.equal(current()?.people.length,100)
  assert.equal(current()?.people[current()!.me!].name,'陆知远')
  await start.example()
  await start.refresh()
  assert.equal(start.data.hasExample,true)
  assert.equal(start.data.families.length,3)
  await openFamily(id)
  assert.equal(current()?.people.length,0)
  assert.equal(themeOf(current()!),'gold')
})
