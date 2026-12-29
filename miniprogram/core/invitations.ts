export type Invite = {id:string;status:string;expiresAt:string}
const labels:Record<string,string> = {
  open:'待使用', pending:'待审批', approved:'已通过', rejected:'未通过',
  expired:'已过期', revoked:'已撤回', removed:'已失效'
}
export const validInvite=(token:string)=>/^[A-Za-z0-9_-]{32}$/.test(token)
export function dateLabel(iso:string) {
  const d=new Date(iso)
  const two=(n:number)=>String(n).padStart(2,'0')
  return (d.getMonth()+1)+' 月 '+d.getDate()+' 日 '+two(d.getHours())+':'+two(d.getMinutes())
}
export function inviteRow<T extends Invite>(row:T) {
  const expired=Date.parse(row.expiresAt)<=Date.now()
  const live=row.status==='open'||row.status==='pending'
  const status=expired && live?'expired':row.status
  return {...row,status,label:labels[status]||'已失效',until:dateLabel(row.expiresAt),canRevoke:live&&!expired}
}
export function shareCard(token='',expiresAt='') {
  const allowed=validInvite(token)&&Date.parse(expiresAt)>Date.now()
  return {title:allowed?'邀请你加入私有家谱':'一树家人 · 从一位家人写起',
    imageUrl:'/assets/land.jpg',path:allowed?'/pages/join/index?invite='+token:'/pages/start/index'}
}
