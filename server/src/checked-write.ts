import type {FastifyRequest} from 'fastify'
import {ApiError} from './errors.js'
import {assessText,type TextInput,type TextReviewer} from './text-review.js'

export type RequireText=(kind:TextInput['kind'],fields:Record<string,string|null>)=>void
class NeedsReview {
  constructor(readonly input:TextInput){}
}

// The first pass stops *before* the mutation. The transaction helper rolls back and
// releases its connection before a remote check. Re-run authorization, replay and
// version checks, accepting only the exact same normalized text in this request.
export async function checkedWrite<T>(request:FastifyRequest,account:string,
  authenticate:(request:FastifyRequest)=>Promise<string>,review:TextReviewer|undefined,
  operation:(check:RequireText)=>Promise<T>):Promise<T>{
  let approved:string|undefined
  const check:RequireText=(kind,fields)=>{
    const input:TextInput={kind,fields:{}}
    for(const [key,value] of Object.entries(fields))if(value)input.fields[key]=value
    if(!Object.keys(input.fields).length)return
    if(!approved)throw new NeedsReview(input)
    if(JSON.stringify(input)!==approved)throw new ApiError(409,'TEXT_CHANGED','内容已更新，请重新核对')
  }
  try{return await operation(check)}
  catch(error){
    if(!(error instanceof NeedsReview))throw error
    const expected=JSON.stringify(error.input)
    const verdict=await assessText(error.input,review)
    if(verdict==='failed')throw new ApiError(422,'TEXT_REJECTED','文字未通过检查，请修改内容并移除联系方式或证件号码')
    if(verdict==='unavailable')throw new ApiError(503,'TEXT_UNAVAILABLE','文字检查服务尚未配置')
    if(verdict!=='passed')throw new ApiError(503,'TEXT_TIMEOUT','文字检查暂时不可用，请稍后重试')
    if(await authenticate(request)!==account)throw new ApiError(401,'SESSION_EXPIRED','请重新登录')
    approved=expected
    return operation(check)
  }
}

export function proposedText(field:string|null,value:string|null) {
  return field && ['name','alias','branch','source','bio'].includes(field) ? {[field]:value} : {}
}
