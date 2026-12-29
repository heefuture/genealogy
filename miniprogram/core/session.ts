import { Command, Family } from './model'
import { localRepository } from './store'
import { luExample } from './example'
export { themeOf } from './domain'

const KEY = 'yunpu:local:v1'
const storage = localRepository({
  read: () => wx.getStorageSync(KEY) || '',
  write: value => wx.setStorageSync(KEY,value)
})
export const modeLabel = '本机练习 · 仅用虚构资料'
export const listFamilies = () => storage.list()
export const lastId = (): string => wx.getStorageSync(KEY + ':last') || ''
let active: Family | null = null
let generation = 0
let sequence = 0
let pending: Promise<void> = Promise.resolve()
export function current() { return active }
export function requestId() {
  return Date.now().toString(36) + '-' + (++sequence).toString(36) + '-' + Math.random().toString(36).slice(2,12)
}
async function select(fetch: () => Promise<Family>) {
  const ticket = ++generation
  const family = await fetch()
  if (ticket !== generation) throw new Error('已切换家谱')
  active = family
  try { wx.setStorageSync(KEY + ':last',family.id) } catch { /* family data was already committed */ }
  return family
}
export function openFamily(id: string) { return select(() => storage.read(id)) }
export function openExample() { return select(() => storage.example(luExample())) }
export function newFamily(name: string,id: string) { return select(() => storage.create(name,id)) }
export function apply(cmd: Command): Promise<Family> {
  const ticket = generation
  const cached = active
  const request = requestId()
  const task = pending.then(async () => {
    if (!cached || !active || ticket !== generation || cached.id !== active.id) throw new Error('家谱已切换，请重新打开')
    const next = await storage.save(cached.id,cached.version,cmd,request)
    if (ticket !== generation || next.id !== cached.id) throw new Error('家谱已切换')
    active = next
    return next
  })
  pending = task.then(() => {}, () => {})
  return task
}
export function notifyError(e: unknown) {
  wx.showToast({ title:e instanceof Error ? e.message : '操作失败，请稍后重试',icon:'none',duration:2500 })
}
