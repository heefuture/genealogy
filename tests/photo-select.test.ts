import {test} from 'node:test'
import assert from 'node:assert/strict'
import {choosePhotos} from '../miniprogram/core/photo-select'

type Pick={tempFilePath:string;size:number}
const image=(name:string,size=100)=>({tempFilePath:'wxfile://tmp/'+name,size})
function mock(files:Pick[],format='jpeg',width=400,height=240) {
  const calls:string[]=[]
  const wx={
    chooseMedia(p:any) { calls.push('pick:'+p.count);assert.deepEqual(p.mediaType,['image']);p.success({tempFiles:files}) },
    getImageInfo(p:any) { p.success({type:format,width,height}) },
    compressImage(p:any) { calls.push(p.src);p.success({tempFilePath:p.src+'-compressed'}) }
  }
  Object.assign(globalThis,{wx})
  return {wx,calls}
}
test('选图按剩余额度限制，超限整批拒绝，原件 8 MiB 边界',async()=>{
  const limit=8*1024*1024
  const files=[image('first'),image('second',limit)]
  const {calls}=mock(files)
  await assert.rejects(choosePhotos(0),/9 张/)
  await assert.rejects(choosePhotos(1),/1 张/)
  assert.deepEqual(await choosePhotos(2),[files[0].tempFilePath,files[1].tempFilePath+'-compressed'])
  assert.deepEqual(calls,['pick:1','pick:2',files[1].tempFilePath])
  files.push(image('third',limit+1))
  await assert.rejects(choosePhotos(20),/8 MB/)
  assert.equal(calls.at(-1),'pick:9')
})
test('读取实际类型、像素和边长，PNG 与 WebP 交服务端规范化',async()=>{
  const files=[image('fake.jpg',2000000)]
  for (const type of ['png','webp']) {
    mock(files,type)
    assert.deepEqual(await choosePhotos(2),[files[0].tempFilePath])
  }
  mock(files,'gif')
  await assert.rejects(choosePhotos(2),/JPEG/)
  for (const width of [8193,5200]) {
    mock(files,'jpeg',width,width===5200?5000:100)
    await assert.rejects(choosePhotos(1),/2500/)
  }
})
test('主动取消与相机拒绝、压缩失败分别处理',async()=>{
  const {wx}=mock([image('big',3000000)])
  wx.compressImage=p=>p.fail()
  await assert.rejects(choosePhotos(1),/压缩/)
  wx.chooseMedia=p=>p.fail({errMsg:'chooseMedia:fail cancel'})
  assert.deepEqual(await choosePhotos(1),[])
  wx.chooseMedia=p=>p.fail({errMsg:'chooseMedia:fail deny'})
  await assert.rejects(choosePhotos(1),/权限/)
})
