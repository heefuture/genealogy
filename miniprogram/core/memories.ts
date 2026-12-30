import {familyRequest} from './session'
import {generationLetters} from './memory-view'
import type {MemoryFields} from './memory-form'
import type {Role} from './model'

export const kinds:MemoryFields['kind'][]=['家训','字辈','大事记']
export const labels={draft:'草稿',failed:'检查未通过',timeout:'检查超时',passed:'待管理员确认',
  published:'本谱可见',withdrawn:'已撤下'}
export type Ref={article:string;version:number}
export type Entry=MemoryFields & Ref & {state:keyof typeof labels;base:number|null}
export type Feedback=Ref & {id:string;reason:string;title:string;category:string;current:boolean}
export const target=({article,version}:Ref)=>({article,version})
export function pageUrl(family:string,r:Ref) {
  return '/pages/memory/index?family='+family+'&article='+r.article+'&version='+r.version
}
export const letters=(e:Entry)=>e.kind==='字辈'?generationLetters(e.text,e.start):[]
export function card(e:Entry){
  return {...e,key:e.article+'-'+e.version,label:labels[e.state],letters:letters(e).slice(0,7)}
}
export const memory=<T>(family:string,path:string,data?:object)=>
  familyRequest<T>(family,'/memories/'+path,data)
export const featured=(family:string)=>memory<{entry:Entry|null;role:Role}>(family,'featured')
export const readEntry=(family:string,r:Ref)=>memory<{entry:Entry;role:Role}>(family,'read',target(r))
export function search(family:string,kind:string,query:string,offset:number) {
  return memory<{items:Entry[];more:boolean;role:Role}>(family,'list',{kind,query,offset})
}
