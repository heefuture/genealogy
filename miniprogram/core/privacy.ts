import {Family,personNo} from './model'
import {privacyKinds} from './privacy-form'
import {accountId,current,familyRequest} from './session'

export const states={pending:'待核实',verified:'已核实',cleaning:'清理中',done:'已处理',rejected:'未通过',cancelled:'已撤回'}
export type Kind=keyof typeof privacyKinds
export type Receipt={id:string;kind:Kind;status:keyof typeof states;updatedAt:string;version:number}
export type Case=Receipt & {no:number;note:string;result:string;guest:boolean;applicant:string|null;
  method:string;stale:boolean;files:number}
export type List={items:Case[];more:boolean}
export type Preview={stamp:string;links:number;issues:number;photos:number;feedback:number;articles:string[]}
export function choices(f:Family){
  return f.people.map((p,i)=>({no:i+1,label:personNo(i)+'　'+(p.hidden?'资料已隐藏':p.name)})).filter(x=>!f.people[x.no-1].deleted)
}
export function describe(f:Family,no:number){
  const p=f.people[no-1]
  return personNo(no)+'　'+(!p||p.deleted?'资料已删除':p.hidden?'资料已隐藏':p.name)
}
export function checkFamily(id:string,account:string,owner=false){
  const f=current()
  if(!account||accountId()!==account||!f||f.id!==id||(owner&&f.role!=='owner'))throw new Error('请重新进入家谱核对权限')
  return f
}
export function post<T>(family:string,op:'code'|'submit'|'list'|'decide',data:object){
  return familyRequest<T>(family,'/privacy/'+op,data)
}
export function confirmAction(title:string,content:string,confirmText='确认'){
  return new Promise<boolean>(resolve=>wx.showModal({title,content,confirmText,success:r=>resolve(r.confirm),fail:()=>resolve(false)}))
}
export const warning=(error:unknown)=>error instanceof Error?error.message:'操作未完成，请刷新核对'
