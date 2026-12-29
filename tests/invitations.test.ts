import test from 'node:test'
import assert from 'node:assert/strict'
import {inviteRow,shareCard,validInvite} from '../miniprogram/core/invitations'

test('分享卡只带加入路径和单次邀请码，不使用当前页面截图',()=>{
  const token='aB9_'.repeat(8)
  const future='2099-08-01T00:00:00Z'
  assert.equal(validInvite('invalid'),false)
  assert.deepEqual(shareCard(token,future),{title:'邀请你加入私有家谱',
    path:'/pages/join/index?invite='+token,imageUrl:'/assets/land.jpg'})
  assert.equal(shareCard(token,'2000-01-01T00:00:00Z').path,'/pages/start/index')
  assert.equal(shareCard(token+'&id=2',future).path,'/pages/start/index')
  const row=inviteRow({id:'2',expiresAt:'2000-01-01T00:00:00Z',status:'pending'})
  assert.equal(row.canRevoke,false)
  assert.equal(row.status,'expired')
  assert.equal(inviteRow({id:'2',expiresAt:'2000-01-01T00:00:00Z',status:'approved'}).label,'已通过')
})
