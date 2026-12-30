import {current,photoChannel,refreshFamily} from './session'
import type {PhotoTransfer} from './remote'
export {choosePhotos} from './photo-select'

export type Scope='members'|'editors'
export type Source='self'|'family'|'archive'
type Consent={source:Source;scope:Scope;confirmed:boolean}
export type Album={version:number;photos:{id:string;scope:Scope;avatar:boolean;source?:Source}[]}
type Action={type:'avatar'|'delete';id:string}|{type:'scope';id:string;scope:Scope;confirmed?:boolean}|
  {type:'order';ids:string[]}|{type:'revoke'}

function path(familyId:string,index:number,write=false) {
  const f=current()
  if (!f || f.id!==familyId || !Number.isInteger(index) || !f.people[index] || f.people[index].life==='待考' ||
    (write && f.role==='member')) throw new Error('请重新核对人物和修谱权限')
  return '/people/'+index+'/photos'
}

function valid(album:Album) {
  if (!album || !Number.isSafeInteger(album.version) || !Array.isArray(album.photos) || album.photos.length>9 ||
    album.photos.some(p=>!p || !/^[1-9]\d{0,18}$/.test(p.id) || typeof p.avatar!=='boolean' ||
      (p.scope!=='editors' && p.scope!=='members'))) throw new Error('照片列表异常，请重试')
  return album
}

export async function getAlbum(familyId:string,index:number) {
  return valid(await photoChannel(familyId).request<Album>(path(familyId,index)))
}

export async function managePhotos(familyId:string,index:number,version:number,action:Action) {
  const channel=photoChannel(familyId)
  const result=valid(await channel.request<Album>(path(familyId,index,true)+'/manage',{version,action}))
  await refreshFamily(familyId).catch(()=>{})
  return result
}

type Ticket={batch:string;complete:boolean}
export function uploadPhotos(familyId:string,index:number,version:number,paths:string[],consent:Consent,
  progress:(percent:number)=>void,retryId:string) {
  const channel=photoChannel(familyId)
  const base=path(familyId,index,true)+'/batches'
  const profile=current()!.people[index].version
  const files=paths.slice()
  let transfer:PhotoTransfer|undefined, cancelled=false, batch='', committing=false
  let cancellation:Promise<unknown>|undefined
  function cancelBatch() {
    if (batch && !committing) cancellation ??= channel.request(batch+'/cancel',{}).catch(()=>{})
    return cancellation
  }
  const check=()=>{
    if (cancelled) throw new Error('已停止上传')
    path(familyId,index,true)
  }
  const run=async()=>{
    if (!consent.confirmed || !files.length || files.length>9) throw new Error('请核对照片数量和授权')
    const data={...consent,version,profile,quantity:files.length,requestId:retryId}
    const ticket=await channel.request<Ticket>(base,data)
    if (!ticket || !/^[a-f0-9-]{36}$/.test(ticket.batch) || typeof ticket.complete!=='boolean')
      throw new Error('上传凭据无效，请重试')
    batch=base+'/'+ticket.batch
    try {
      if (!ticket.complete) {
        for (const [i,file] of files.entries()) {
          check()
          const task:PhotoTransfer={progress:value=>{
            if (!cancelled && transfer===task) progress(Math.floor((i+Math.min(100,Math.max(value,0))/100)*100/files.length))
          }}
          transfer=task
          await channel.upload(batch+'/'+i,file,task)
          transfer=undefined
        }
      }
      check()
      committing=true
      const result=valid(await channel.request<Album>(batch+'/finish',{}))
      // A lost acknowledgement is recovered by replaying the same ticket on retry.
      await refreshFamily(familyId).catch(()=>{})
      return result
    } finally {
      transfer=undefined
      if (cancelled) await cancelBatch()
    }
  }
  return {promise:run(),cancel:()=>{
    cancelled=true
    transfer?.abort?.()
    void cancelBatch()
  }}
}

// Only the current full-size preview needs a local file. Thumbnails live in page memory.
const temporary=new Set<string>()
let seq=0
const filename=/^yp-preview-[0-9]+-[0-9]+\.jpg$/
export function clearPreviews() {
  try {
    const fs=wx.getFileSystemManager(),root=wx.env.USER_DATA_PATH
    for (const name of fs.readdirSync(root)) {
      if (filename.test(name)) {
        try { fs.unlinkSync(root+'/'+name) } catch { /* retry on cold start */ }
      }
    }
    temporary.clear()
  } catch { /* no filesystem available */ }
}
export function releasePhoto(file:string) {
  if (!temporary.delete(file)) return
  try { wx.getFileSystemManager().unlinkSync(file) } catch { /* retry on cold start */ }
}

export async function photoImage(familyId:string,index:number,id:string,size:'thumb'|'preview') {
  const url=path(familyId,index)+'/'+id+'/'+size
  const bytes=await photoChannel(familyId).image(url)
  if (size==='thumb') return 'data:image/jpeg;base64,'+wx.arrayBufferToBase64(bytes)
  const file=wx.env.USER_DATA_PATH+'/yp-preview-'+Date.now()+'-'+(++seq)+'.jpg'
  temporary.add(file)
  try { wx.getFileSystemManager().writeFileSync(file,bytes);return file }
  catch { releasePhoto(file);throw new Error('无法打开照片，请检查设备可用空间') }
}
