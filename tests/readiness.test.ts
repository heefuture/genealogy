import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {inspect,estimate} from '../scripts/readiness.mjs'

const template=()=>JSON.parse(readFileSync('docs/上线验收.example.json','utf8'))
const pricing={fixed:100,trafficGB:50,includedGB:30,trafficRate:1,storageGB:20,storageRate:.2,backupGB:10,
  backupRate:.1,textCalls:2000,textPerThousand:2,photoCalls:500,photoPerThousand:4,budget:131}
test('空验收模板没有隐式通过，缺失单价不显示免费',()=>{
  const result=inspect(template(),'')
  assert.equal(result.pending.length,15)
  assert.equal(result.cost,null)
  assert.equal(estimate({...pricing,storageRate:null}),null)
  assert.equal(estimate({...pricing,trafficGB:-1}),null)
})
test('按实际单位计算超额流量、存储、备份、审核和预算',()=>{
  assert.deepEqual(estimate(pricing),{monthly:131,over:false})
  assert.deepEqual(estimate({...pricing,trafficGB:10,budget:100}),{monthly:111,over:true})
})
test('两台设备分别验证常规及宽谱，1000 毫秒不算低于一秒',()=>{
  const data=template(),origin='https://service.sample.cn'
  data.monthlyCny=pricing
  for(const key in data.checks)data.checks[key]=true
  for(const device of [data.android,data.iphone])for(const shape of [device.wide,device.regular]){
    shape.coldMs=1200
    shape.hotMs=[...Array(29).fill(999),1000]
  }
  assert.deepEqual(inspect(data,origin).pending,[])
  for(const bad of ['http://127.0.0.1:3000','https://127.0.0.1','https://demo.invalid','https://service.sample.cn:99999'])
    assert.equal(inspect(data,bad).pending.length,1)
  data.android.wide.hotMs[1]=1000
  data.iphone.regular.hotMs.pop()
  assert.equal(inspect(data,origin).pending.length,2)
})
