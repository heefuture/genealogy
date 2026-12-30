import assert from 'node:assert/strict'
import type {TestContext} from 'node:test'
import {startCluster} from './cluster.js'
import type {TextReviewer} from '../src/text-review.js'
import type {Reviewer} from '../src/memory-review.js'
import type {PhotoOptions} from '../src/photos.js'
import {buildApi} from './test-api.js'
import {migrate,readMigrations} from '../src/schema.js'

export async function withCollaboration(t:TestContext,photos?:PhotoOptions,review?:Reviewer,text?:TextReviewer) {
  const {host,admin,runtime}=await startCluster(t)
  const migrations=readMigrations()
  const app=buildApi(runtime,migrations,{appId:'family-test',exchange:async code=>code},photos,review,text)
  t.after(async()=>{await app.close();await admin.end();await runtime.end()})
  await migrate(admin,migrations,'genealogy_api')
  const base=await app.listen({host,port:0})
  async function send(path:string,token:string,payload?:object) {
    const res=await fetch(base+'/v1/'+path,{method:payload?'POST':'GET',
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(payload)})
    return {status:res.status,data:await res.json()}
  }
  async function call(path:string,token:string,payload?:object,status=200){
    const res=await send(path,token,payload)
    assert.equal(res.status,status,path+' '+res.status+' '+(res.data?.code||''))
    return res.data
  }
  const login=(code:string)=>call('auth/wechat','',{code})
  const owner=await login('owner')
  const guest=await login('guest')
  const family=await call('families',owner.token,{name:'协作测试谱',requestId:'first'})
  const path='families/'+family.id
  const invites=path+'/invitations'
  let seq=0
  const issue=()=>call(invites,owner.token,{hours:72,requestId:'issue-'+(++seq)})
  return {base,admin,call,send,login,owner,guest,family,path,invites,issue}
}
