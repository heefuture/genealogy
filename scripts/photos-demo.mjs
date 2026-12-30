// Local developer harness. Neither the harness nor the integration cluster ships with the API.
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {seedRehearsal} from '../server/dist/integration/rehearsal.js'
import {startCluster} from '../server/dist/integration/cluster.js'
import {buildApi} from '../server/dist/src/api.js'
import {textReviewer} from '../server/dist/src/text-review.js'
import {memoryReviewer} from '../server/dist/src/memory-review.js'
import {photoOptions} from '../server/dist/src/photos.js'
import {migrate,readMigrations} from '../server/dist/src/schema.js'

if(process.env.NODE_ENV==='production') throw Error('Development only')
const cleanups=[]
const shutdown=Promise.withResolvers()
for (const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>shutdown.resolve())
const smoke=process.argv.includes('--check')
const rehearsal=process.argv.includes('--rehearse')
try {
  const {admin,runtime,host}=await startCluster({after:fn=>cleanups.push(fn)})
  cleanups.push(()=>Promise.all([admin.end(),runtime.end()]))
  const dir=await mkdtemp(join(tmpdir(),'genealogy-demo-'))
  cleanups.push(()=>rm(dir,{recursive:true,force:true}))
  const migrations=readMigrations()
  await migrate(admin,migrations,'genealogy_api')
  if(rehearsal)await seedRehearsal(admin)
  const app=buildApi(runtime,migrations,{appId:'demo-photos',exchange:async()=> 'temporary-demo-user'},
    photoOptions({PHOTO_DIR:dir,PHOTO_REVIEW:'local-fixtures'},host), memoryReviewer({MEMORY_REVIEW:'local-fixtures'},host),
    textReviewer({TEXT_REVIEW:'local-fixtures'},host))
  cleanups.push(()=>app.close())
  const origin=await app.listen({host,port:smoke?0:3000})
  if (smoke) {
    const reply=await fetch(origin+'/v1/auth/wechat',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({code:'fixture'})})
    const session=await reply.json()
    if (reply.status!==200 || !session.accountId) throw Error('Demo failed')
    if(rehearsal){
      const list=await fetch(origin+'/v1/families',{headers:{Authorization:'Bearer '+session.token}})
      const rows=await list.json()
      if(rows.length!==3||!rows.some(f=>f.role==='owner'&&f.count===300)||!rows.some(f=>f.role==='editor'&&f.count===300)||
        !rows.some(f=>f.role==='member'&&f.count===12))throw Error('Missing sample')
      console.log('七代谱、极宽谱和小谱共 612 张虚构人物卡，三种权限检查通过')
    }
    console.log('本机临时登录检查通过')
  } else {
    if(rehearsal)console.log('切换三份测试谱体验不同权限。文字含“测试拒绝”时模拟拦截。')
    console.log('本机隐私申请、家族记忆与照片联调 · '+origin+' · 仅用虚构资料')
    console.log('所有登录共用一个临时测试账号，模拟内容检查。按 Ctrl+C 后清理临时库和照片。')
    await shutdown.promise
  }
} finally {
  for (const release of cleanups.reverse()) {
    try { await release() } catch { console.error('临时资源清理失败，请检查进程与临时目录');process.exitCode=1 }
  }
}
