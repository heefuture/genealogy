import { API_ORIGIN } from './api-config'
import type { Family, Role } from './model'
import type { Repository, Summary } from './store'
import { developmentTarget, localOrigin, parseOrigin } from './server-check'

export type Member = { accountId: string; role: Role; name?: string }
export type MemberChange = 'editor' | 'member' | 'removed'
export interface PhotoTransfer {
  progress:(value:number)=>void
  abort?:()=>void
}
export interface OnlineRepository extends Repository {
  image(url:string):Promise<ArrayBuffer>
  upload(url:string,file:string,transfer:PhotoTransfer):Promise<void>
  readonly accountId: string
  collaboration<T>(path:string,data?:object): Promise<T>
  session(): Promise<void>
  logout(): Promise<void>
  members(id: string): Promise<Member[]>
  changeMember(id:string, accountId:string, role:MemberChange, version:number, requestId:string): Promise<Family>
}

export class ApiError extends Error {
  constructor(readonly status:number, readonly code:string, message:string) { super(message) }
}

export function businessOrigin() {
  const configured = API_ORIGIN && parseOrigin(API_ORIGIN)
  if (configured && !configured.ip) return configured.origin
  if ((!API_ORIGIN || API_ORIGIN === localOrigin) && developmentTarget() === 'devtools') return localOrigin
  return ''
}

const protocol = () => new Error('服务响应异常，请稍后重试')
const expired = () => new ApiError(401,'SESSION_EXPIRED','登录已失效，请重新登录')
const offline = () => new ApiError(0,'NETWORK','连接失败，请检查网络后重试')
function failure(status:number, body:unknown) {
  const data = body as {code?:string;message?:string} | null
  const code = typeof data?.code === 'string' ? data.code : ''
  if (status === 401) return expired()
  if (status === 403) return new ApiError(status,code,'家谱不存在或访问权限已改变')
  if ((status === 409 || status === 410) && typeof data?.message === 'string') {
    return new ApiError(status,code,data.message.slice(0,90))
  }
  if (status === 409) return new ApiError(status,code,'家谱已更新，请重新打开核对')
  if (status === 404) return new ApiError(status,code,'照片已不可用，请刷新后重试')
  if (status===503 && code==='TEXT_UNAVAILABLE') return new ApiError(status,code,'文字检查尚未配置，暂时无法保存')
  if (status===503 && code==='TEXT_TIMEOUT') return new ApiError(status,code,'文字检查未完成，请稍后重试')
  if (status === 413) return new ApiError(status,code,'单张照片不能超过 8 MB')
  if (status === 503 && code === 'REVIEW_UNAVAILABLE') return new ApiError(status,code,'照片检查未配置，暂不能上传')
  if (status === 503 && code === 'REVIEW_TIMEOUT') return new ApiError(status,code,'照片检查超时，请重试')
  if (status === 429) return new ApiError(status,code,'操作频繁，请稍后重试')
  if (status === 503 && code === 'AUTH_UNAVAILABLE') return new ApiError(status,code,'微信登录服务尚未就绪，请稍后再试')
  if ((status === 400 || status === 422) && typeof data?.message === 'string') {
    return new ApiError(status,code,data.message.slice(0,80))
  }
  return new ApiError(status,code,'服务暂不可用，请稍后重试')
}

function request(origin:string, path:string, token = '', data?:object):Promise<unknown> {
  return new Promise((resolve,reject) => {
    try {
      wx.request({
        url:origin+'/v1'+path, method:data ? 'POST' : 'GET',
        ...(data ? {data} : {}), header:token ? {Authorization:'Bearer '+token} : {},
        redirect:'manual', enableCache:false, timeout:12000, dataType:'json',
        success:res => {
          if (res.statusCode >= 200 && res.statusCode < 300) resolve(res.data)
          else reject(failure(res.statusCode,res.data))
        },
        fail:() => reject(offline())
      })
    } catch { reject(offline()) }
  })
}

export async function guestPrivacy<T>(data:object) {
  const origin=businessOrigin()
  if(!origin)throw new Error('在线服务尚未配置')
  return await request(origin,'/privacy/guest','',data) as T
}

function loginCode() {
  return new Promise<string>((resolve,reject) => {
    const fail = () => reject(new Error('获取微信登录凭证失败，请重试'))
    try {
      wx.login({timeout:10000,success:result => result.code ? resolve(result.code) : fail(),fail})
    } catch { fail() }
  })
}

function validId(id:unknown): id is string {
  return typeof id === 'string' && /^[1-9]\d{0,18}$/.test(id)
}
function validRole(role:Role) { return ['owner','editor','member'].includes(role) }
function path(id:string) {
  if (!validId(id)) throw protocol()
  return '/families/'+id
}
function family(value:unknown, id?:string) {
  const f = value as Family
  if (!f || !validId(f.id) || (id && f.id !== id) || !validRole(f.role) || typeof f.name !== 'string' ||
      !Array.isArray(f.people) || !Number.isSafeInteger(f.version) || !Number.isSafeInteger(f.memberVersion)) throw protocol()
  return f
}

// The bearer token stays in this closure, never in Page.data, query strings or wx storage.
export async function loginRepository():Promise<OnlineRepository> {
  const origin = businessOrigin()
  if (!origin) throw new Error('在线服务尚未配置，请先使用本机练习')
  const response = await request(origin,'/auth/wechat','',{code:await loginCode()}) as
    {token:string;accountId:string;expiresAt:string}
  if (!response || !validId(response.accountId) || typeof response.token !== 'string' ||
    !/^[a-zA-Z0-9_-]{43}$/.test(response.token) || !(Date.parse(response.expiresAt) > Date.now())) throw protocol()
  const accountId = response.accountId
  let token = response.token
  const expiry = Date.parse(response.expiresAt)
  const call = async (url:string, data?:object) => {
    if (!token || Date.now() >= expiry) throw expired()
    const result = await request(origin,url,token,data)
    if (!token) throw expired()
    return result
  }
  return {
    accountId,
    async image(url) {
      if (!token || Date.now()>=expiry) throw expired()
      if (!/^\/families\/[1-9]\d*\/people\/\d+\/photos\/[1-9]\d*\/(preview|thumb)$/.test(url)) throw protocol()
      return new Promise<ArrayBuffer>((resolve,reject)=>{
        wx.request({
          url:origin+'/v1'+url,method:'GET',header:{Authorization:'Bearer '+token},
          redirect:'manual',enableCache:false,timeout:12000,responseType:'arraybuffer',dataType:'other',
          success:res=>{
            if (!token) return reject(expired())
            if (res.statusCode!==200) return reject(failure(res.statusCode,null))
            if (!(res.data instanceof ArrayBuffer) || res.data.byteLength<4 || res.data.byteLength>8*1024*1024 ||
              new DataView(res.data).getUint16(0)!==0xffd8) return reject(protocol())
            resolve(res.data)
          },
          fail:()=>reject(offline())
        })
      })
    },
    async upload(url,file,transfer) {
      if (!token || Date.now()>=expiry) throw expired()
      if (!/^\/families\/[1-9]\d*\/people\/\d+\/photos\/batches\/[a-f0-9-]{36}\/[0-8]$/.test(url)) throw protocol()
      return new Promise<void>((resolve,reject)=>{
        const task=wx.uploadFile({
          url:origin+'/v1'+url,header:{Authorization:'Bearer '+token},timeout:45000,filePath:file,name:'photo',
          success:res=>{
            if (!token) return reject(expired())
            let data
            try { data=JSON.parse(res.data) } catch { /* non-JSON error from proxy */ }
            if (res.statusCode!==200) return reject(failure(res.statusCode,data))
            if (data?.checked!==true) return reject(protocol())
            resolve()
          },
          fail:()=>reject(offline())
        })
        transfer.abort=()=>task.abort()
        task.onProgressUpdate(({progress})=>transfer.progress(progress))
      })
    },
    async collaboration<T>(url:string,data?:object) {
      if (!/^\/(families\/[1-9]\d*|invitations|privacy)(\/[a-z0-9-]+)+$/.test(url)) throw protocol()
      return await call(url,data) as T
    },
    async session() {
      const result = await call('/auth/session') as {accountId:string;expiresAt:string}
      if (!result || result.accountId !== accountId || !(Date.parse(result.expiresAt) > Date.now())) throw expired()
    },
    async logout() {
      const previous = token
      token = ''
      if (previous) await request(origin,'/auth/logout',previous,{})
    },
    async list() {
      const list = await call('/families') as Summary[]
      if (!Array.isArray(list) || list.some(f=> !f || !validId(f.id) || !validRole(f.role) ||
          !Number.isSafeInteger(f.count) || typeof f.name !== 'string')) throw protocol()
      return list
    },
    async read(id) { return family(await call(path(id)),id) },
    async create(name,requestId) { return family(await call('/families',{name,requestId})) },
    async save(id,version,cmd,requestId,memberVersion) {
      return family(await call(path(id)+'/commands',{version,memberVersion,cmd,requestId}),id)
    },
    async members(id) {
      const rows = await call(path(id)+'/members') as Member[]
      if (!Array.isArray(rows) || rows.some(m=>!m || !validId(m.accountId) || !validRole(m.role))) throw protocol()
      return rows
    },
    async changeMember(id,accountId,role,version,requestId) {
      return family(await call(path(id)+'/members',{accountId,role,version,requestId}),id)
    }
  }
}
