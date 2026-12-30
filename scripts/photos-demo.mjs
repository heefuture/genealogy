// Local developer harness. Neither the harness nor the integration cluster ships with the API.
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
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
try {
  const {admin,runtime,host}=await startCluster({after:fn=>cleanups.push(fn)})
  cleanups.push(()=>Promise.all([admin.end(),runtime.end()]))
  const dir=await mkdtemp(join(tmpdir(),'genealogy-demo-'))
  cleanups.push(()=>rm(dir,{recursive:true,force:true}))
  const migrations=readMigrations()
  await migrate(admin,migrations,'genealogy_api')
  const app=buildApi(runtime,migrations,{appId:'demo-photos',exchange:async()=> 'temporary-demo-user'},
    photoOptions({PHOTO_DIR:dir,PHOTO_REVIEW:'local-fixtures'},host), memoryReviewer({MEMORY_REVIEW:'local-fixtures'},host),
    textReviewer({TEXT_REVIEW:'local-fixtures'},host))
  cleanups.push(()=>app.close())
  const origin=await app.listen({host,port:smoke?0:3000})
  if (smoke) {
    const reply=await fetch(origin+'/v1/auth/wechat',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({code:'fixture'})})
    if (reply.status!==200 || !(await reply.json()).accountId) throw Error('Demo failed')
    console.log('本机临时登录检查通过')
  } else {
    console.log('本机隐私申请、家族记忆与照片联调 · '+origin+' · 仅用虚构资料')
    console.log('所有登录共用一个临时测试账号，模拟内容检查。按 Ctrl+C 后清理临时库和照片。')
    await shutdown.promise
  }
} finally {
  for (const release of cleanups.reverse()) {
    try { await release() } catch { console.error('临时资源清理失败，请检查进程与临时目录');process.exitCode=1 }
  }
}
