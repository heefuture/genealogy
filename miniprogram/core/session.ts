import { Command, Family } from './model'
import { localRepository, Repository } from './store'
import { ApiError, loginRepository, MemberChange, OnlineRepository, PhotoTransfer } from './remote'
import { luExample } from './example'
export { themeOf } from './domain'

const KEY = 'yunpu:local:v1'
const local = localRepository({
  read: () => wx.getStorageSync(KEY) || '',
  write: value => wx.setStorageSync(KEY,value)
})
let active: Family | null = null
let online: OnlineRepository | null = null
let needsLogin = false
let generation = 0
let sequence = 0
let refreshId = 0
let pending: Promise<void> = Promise.resolve()
let retry: {body:string;requestId:string} | null = null

export const isOnline = () => !!online || needsLogin
export const accountId = () => online?.accountId || ''
export const modeLabel = () => (isOnline() ? '在线家谱' : '本机练习') + ' · 仅用虚构资料'
export const lastId = (): string => isOnline() ? '' : wx.getStorageSync(KEY + ':last') || ''
export function current() { return active }
export function requestId() {
  return Date.now().toString(36) + '-' + (++sequence).toString(36) + '-' + Math.random().toString(36).slice(2,12)
}
function repository():Repository {
  if (needsLogin) throw new Error('请重新登录')
  return online || local
}
function invalidate() {
  ++generation
  active = null
  retry = null
  pending = Promise.resolve()
}
function stale() { return new Error('已切换家谱或账号，请重新打开') }

// Both successes and failures must belong to the current selection. In particular, a late
// 401 from the old account must not invalidate the newly signed-in account.
async function guarded<T>(ticket:number, action:()=>Promise<T>, recoverConflict=false) {
  if (ticket !== generation) throw stale()
  try {
    const value = await action()
    if (ticket !== generation) throw stale()
    return value
  } catch (error) {
    if (ticket !== generation) throw stale()
    if (online && error instanceof ApiError &&
      (error.status === 401 || error.status === 403 || (error.status === 409 && !recoverConflict))) {
      invalidate()
      if (error.status === 401) {
        online = null
        needsLogin = true
      }
      wx.disableAlertBeforeUnload?.({})
      wx.reLaunch({url:'/pages/start/index?reason='+error.status})
    }
    throw error
  }
}

export async function signIn() {
  if (online) return
  const ticket = ++generation
  const result = await loginRepository()
  if (ticket !== generation) {
    await result.logout().catch(()=>{})
    throw stale()
  }
  invalidate()
  online = result
  needsLogin = false
}
export async function signOut() {
  const previous = online
  invalidate()
  online = null
  needsLogin = false
  if (previous) {
    try { await previous.logout() }
    catch { throw new Error('本机已退出，服务端注销未确认') }
  }
}

export function listFamilies() { return guarded(generation,()=>repository().list()) }
async function select(fetch: () => Promise<Family>) {
  const ticket = ++generation
  const family = await guarded(ticket,fetch)
  if (ticket !== generation) throw stale()
  retry = null
  active = family
  if (!online) {
    try { wx.setStorageSync(KEY + ':last',family.id) } catch { /* data already committed */ }
  }
  return family
}
export function openFamily(id: string) { return select(() => repository().read(id)) }
export function openExample() {
  if (isOnline()) return Promise.reject(new Error('请先切换到本机练习'))
  return select(() => local.example(luExample()))
}
export function newFamily(name: string,id: string) { return select(() => repository().create(name,id)) }

type Action = Command | {type:'member';accountId:string;role:MemberChange}
function save(cmd:Action):Promise<Family> {
  const ticket = generation
  const cached = active
  const task = pending.then(async () => {
    if (!cached || !active || ticket !== generation || active.id !== cached.id) throw stale()
    if (cached.version !== active.version) throw new Error('家谱已更新，请重新核对')
    const {id,version,memberVersion} = active
    const body = JSON.stringify([id,version,memberVersion,cmd])
    const request = retry?.body === body ? retry.requestId : requestId()
    const result = await guarded(ticket,async () => {
      // Reuse the key if the server committed but its reply never arrived.
      retry = {body,requestId:request}
      if (cmd.type === 'member') {
        if (!online || active?.role !== 'owner') throw new Error('仅本谱管理员可操作')
        return online.changeMember(id,cmd.accountId,cmd.role,version,request)
      }
      return repository().save(id,version,cmd,request,memberVersion)
    })
    if (ticket !== generation || result.id !== id) throw stale()
    active = result
    retry = null
    return result
  })
  pending = task.then(() => {}, () => {})
  return task
}
export function apply(cmd:Command) { return save(cmd) }
export function listMembers() {
  return guarded(generation,async () => {
    if (!online || active?.role !== 'owner') throw new Error('仅本谱管理员可操作')
    return online.members(active.id)
  })
}
export function changeMember(accountId:string, role:MemberChange) {
  return save({type:'member',accountId,role})
}

// Collaboration uses the same account and selection guards as family commands.
// These pages can re-compare a stale proposal themselves after an HTTP 409.
export function familyRequest<T>(familyId:string,suffix:string,data?:object):Promise<T> {
  const client = online
  if (!client || !active || familyId !== active.id || !suffix.startsWith('/')) return Promise.reject(stale())
  return guarded(generation,()=>client.collaboration<T>('/families/'+familyId+suffix,data),true)
}

export function photoChannel(familyId:string) {
  const client=online, ticket=generation
  if (!client || !active || familyId!==active.id) throw stale()
  const root='/families/'+familyId
  return {
    request:<T>(path:string,body?:object)=>guarded(ticket,()=>client.collaboration<T>(root+path,body),true),
    image:(path:string)=>guarded(ticket,()=>client.image(root+path),true),
    upload:(path:string,file:string,transfer:PhotoTransfer)=>
      guarded(ticket,()=>client.upload(root+path,file,transfer),true)
  }
}

export function privacyReceipts<T>():Promise<T> {
  const client=online
  if(!client)return Promise.reject(new Error('请先微信登录'))
  return guarded(generation,()=>client.collaboration<T>('/privacy/mine'),true)
}

export function invitationRequest<T>(action:'preview'|'apply'|'mine',data?:object):Promise<T> {
  const client = online
  if (!client) return Promise.reject(new Error('请先微信登录'))
  return guarded(generation,()=>client.collaboration<T>('/invitations/'+action,data),true)
}

export async function refreshFamily(familyId:string) {
  const client = online
  if (!client || active?.id !== familyId) throw stale()
  const ticket = generation
  const refresh = ++refreshId
  await pending
  const snapshot = await guarded(ticket,()=>client.read(familyId))
  if (ticket !== generation || refreshId !== refresh || active?.id !== familyId) throw stale()
  if (snapshot.version < active.version ||
    (snapshot.version === active.version && (snapshot.memberVersion || 0) < (active.memberVersion || 0))) return active
  active = snapshot
  return snapshot
}

export function leaveFamily(familyId:string) {
  if (!online || !active || familyId !== active.id) return
  invalidate()
  wx.reLaunch({url:'/pages/start/index'})
}

// Refresh snapshots when the app re-enters the foreground. A concurrent write wins.
export async function resumeSession() {
  const client = online
  if (!client) return
  const refresh = ++refreshId
  const ticket = generation
  await pending
  if (ticket !== generation) return
  const family = active
  const checkpoint = pending
  try {
    if (!family) {
      await guarded(ticket,()=>client.session())
    } else {
      const snapshot = await guarded(ticket,()=>client.read(family.id))
      if (refresh !== refreshId || ticket !== generation || active !== family || checkpoint !== pending) return
      active = snapshot
      if (snapshot.role !== family.role) {
        wx.disableAlertBeforeUnload?.({})
        wx.reLaunch({url:'/pages/home/index'})
        return
      }
    }
    if (ticket !== generation || refresh !== refreshId) return
    const pages = getCurrentPages()
    const top = pages[pages.length-1]
    if (top?.route === 'pages/start/index') {
      const shelf = top as typeof top & {refresh:()=>void}
      if (!top.data.busy && !top.data.creating) shelf.refresh()
    } else top?.onShow?.()
  } catch (e) {
    if (ticket !== generation || refresh !== refreshId) return
    if (checkpoint === pending && family && active === family) {
      // Never retain a foreground snapshot whose membership could no longer be checked.
      invalidate()
      wx.disableAlertBeforeUnload?.({})
      wx.reLaunch({url:'/pages/start/index?reason=network'})
    }
    notifyError(e)
  }
}

export function notifyError(e: unknown) {
  wx.showToast({ title:e instanceof Error ? e.message : '操作失败，请稍后重试',icon:'none',duration:2500 })
}
