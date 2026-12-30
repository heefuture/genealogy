import {invalid,object} from './families.js'

export type MemoryText={
  kind:'家训'|'字辈'|'大事记';title:string;text:string;branch:string;start:string;note:string;source:string;year:string
}
export type Reviewer=(fields:MemoryText,signal:AbortSignal)=>Promise<boolean>

export function content(value:unknown,max:number,required=false) {
  if (typeof value!=='string' || /[\u0000-\u0008\u000b-\u001f\u007f]/.test(value) ||
    value.trim().length>max || (required && !value.trim())) invalid('请核对必填项及字数限制')
  return value.trim()
}
export function fields(raw:unknown):MemoryText {
  const f=object(raw,['kind','title','text','branch','start','note','source','year'])
  const kind=f.kind
  if(kind!=='家训' && kind!=='字辈' && kind!=='大事记') invalid('请选择家族记忆类型')
  const text=content(f.text,600,kind!=='家训')
  const year=content(f.year,4),start=content(f.start,3)
  const branch=content(f.branch,24),note=content(f.note,100)
  if (year && (kind!=='大事记'||!/^[1-9]\d{0,3}$/.test(year))) invalid('年份请填写正整数或留空')
  if (start && !/^[1-9]\d{0,2}$/.test(start)) invalid('请核对起始世次')
  if (kind!=='字辈' && (branch||note||start)) invalid('请核对字辈字段')
  if (kind==='字辈' && !text.replace(/[\s、，,。；;]/g,'')) invalid('请填写字序')
  return {kind,title:content(f.title,40,true),text,branch,start,note,source:content(f.source,40),year}
}

export function memoryReviewer(env:NodeJS.ProcessEnv,host:string):Reviewer|undefined {
  const mode=env.MEMORY_REVIEW || 'disabled'
  if (mode==='disabled') return undefined
  if (mode==='local-fixtures' && host==='127.0.0.1' && env.NODE_ENV!=='production')
    return async()=>true
  if (mode!=='service') throw Error('Invalid memory review settings')
  const url=new URL(env.MEMORY_REVIEW_URL || '')
  const key=env.MEMORY_REVIEW_TOKEN
  if ((url.protocol!=='https:' && !(url.protocol==='http:' && url.hostname==='127.0.0.1')) ||
      url.username || url.password || url.search || url.hash || !key || !/^[!-~]{16,512}$/.test(key))
    throw Error('Invalid memory review service')
  return async (input,signal)=>{
    const res=await fetch(url,{method:'POST',redirect:'error',signal,
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+key,'Cache-Control':'no-store'},
      body:JSON.stringify(input)})
    await res.body?.cancel()
    const result=res.headers.get('Memory-Verdict')
    if (res.status!==204 || (result!=='allow' && result!=='reject')) throw Error('Invalid verdict')
    return result==='allow'
  }
}

export async function assess(input:MemoryText,review?:Reviewer,ms=7000) {
  const compact=Object.values(input).join('').normalize('NFKC').replace(/[\s.()-]/g,'')
  if (/\d{11}|\d{17}[xX]|[\w.+-]+@[\w-]+|身份证|手机号|微信号|家庭住址|出生年月/.test(compact)) return 'failed'
  if (!review) return 'unavailable'
  const control=new AbortController()
  let timer:NodeJS.Timeout|undefined
  try {
    const limit=new Promise<never>((_,reject)=>{
      timer=setTimeout(()=>{control.abort();reject(Error('timeout'))},ms)
    })
    return await Promise.race([review(input,control.signal),limit])===true ? 'passed' : 'failed'
  } catch { return 'timeout' }
  finally { clearTimeout(timer) }
}
