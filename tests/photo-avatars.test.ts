import test from 'node:test'
import assert from 'node:assert/strict'
import { createFamily } from '../miniprogram/core/domain'
import { atPerson, chart, directoryRows, relativeRows } from '../miniprogram/core/home'
import type { Family, Person } from '../miniprogram/core/model'
import { AvatarSlot, avatarRef } from '../miniprogram/core/photo-avatars'
import { openFamily, signIn, signOut } from '../miniprogram/core/session'
import { Atlas } from '../miniprogram/graph/engine'

function family(id = '1', count = 3): Family {
  const people: Person[] = Array.from({ length: count }, (_, i) => ({
    name: '陆' + i, alias: '', branch: '', gen: '', sex: '未注明', life: '在世',
    birth: '', month: null, death: '', source: '', bio: '', avatar: String(i + 30),
    birthScope: '仅管理员和修谱人', parents: i ? [0] : [], mates: [], version: 1,
  }))
  return { ...createFamily(id, '演示'), memberVersion: 1, people, initial: 0 }
}

async function online(f: Family) {
  Object.assign(globalThis, {
    wx: {
      getAccountInfoSync: () => ({ miniProgram: { envVersion: 'develop' } }),
      getDeviceInfo: () => ({ platform: 'devtools' }),
      login: (p: any) => p.success({ code: 'temporary-code' }),
      request(p: any) {
        const auth = { token: 't'.repeat(43), accountId: '9', expiresAt: '2099-01-01T00:00:00Z' }
        const snapshot = p.url.endsWith('/families/2') ? family('2') : f
        p.success({ statusCode: 200, data: p.url.endsWith('/auth/wechat') ? auth : snapshot })
      },
    },
  })
  await signIn()
  return openFamily(f.id)
}

const tick = () => new Promise(resolve => setImmediate(resolve))

test('同一头像按人物同步到名录、亲属列表、世系图和完整家谱，待考与撤回时保留字样', () => {
  const f = family()
  const expected = { familyId: '1', index: 0, photoId: '30' }
  assert.deepEqual(chart(f, atPerson(0)).focus.avatar, expected)
  assert.deepEqual(relativeRows(f, atPerson(1)).rows[0].avatar, expected)
  assert.deepEqual(directoryRows(f, '陆0', 20).rows[0].avatar, expected)
  const atlas = new Atlas(f, 390, 520)
  const frame = atlas.frame()
  assert.ok('cards' in frame)
  assert.deepEqual(frame.cards.find(p => p.id === 0)?.avatar, expected)
  assert.deepEqual(atlas.results(false, '陆0')[0].avatar, expected)
  f.people[0].life = '待考'
  assert.equal(chart(f, atPerson(0)).focus.avatar, null)
  delete f.people[1].avatar
  const child = directoryRows(f, '陆1', 20).rows[0]
  assert.equal(child.avatar, null)
  assert.equal(child.initial, '陆')
})

test('百人图总览保留名签，定位后只渲染当前区域的头像，缩放不传输图片数据', () => {
  const atlas = new Atlas(family('1', 100), 390, 520)
  const full = atlas.frame()
  assert.equal(full.portraits, false)
  atlas.locate(47)
  const enlarged = atlas.frame()
  assert.equal(enlarged.portraits, true)
  assert.ok('cards' in enlarged && enlarged.cards.length < 30)
  assert.deepEqual(enlarged.cards.find(c => c.id === 47)?.avatar, { familyId: '1', index: 47, photoId: '77' })
  atlas.zoom(1.05)
  assert.ok(!('cards' in atlas.frame()))
})

test('头像只读可见缩略图，离屏和后台立即清空，忽略旧图、切谱和撤回后的迟到结果', async t => {
  const f = await online(family())
  t.after(signOut)
  let image = ''
  const requests: Array<{ id: string; resolve: (s: string) => void }> = []
  const slot = new AvatarSlot(src => { image = src }, (familyId, index, id, size) => {
    assert.deepEqual([familyId, index, size], ['1', 0, 'thumb'])
    return new Promise(resolve => requests.push({ id, resolve }))
  })
  slot.bind(avatarRef(f, 0))
  assert.equal(requests.length, 0)
  slot.viewport(true)
  slot.bind(avatarRef(f, 0))
  f.people[0].avatar = '31'
  slot.bind(avatarRef(f, 0))
  assert.deepEqual(requests.map(r => r.id), ['30', '31'])
  requests[1].resolve('新头像')
  requests[0].resolve('旧头像')
  await tick()
  assert.equal(image, '新头像')
  slot.viewport(false)
  assert.equal(image, '')
  slot.viewport(true)
  slot.page(false)
  requests[2].resolve('后台')
  await tick()
  assert.equal(image, '')
  slot.page(true)
  requests[3].resolve('重新鉴权')
  await tick()
  assert.equal(image, '重新鉴权')
  slot.page(false)
  assert.equal(image, '')
  slot.page(true)
  delete f.people[0].avatar
  requests[4].resolve('已撤回')
  await tick()
  assert.equal(image, '')
  slot.bind({ familyId: '2', index: 0, photoId: '31' })
  assert.equal(requests.length, 5)
  f.people[0].avatar = '32'
  slot.bind(avatarRef(f, 0))
  const second = await openFamily('2')
  requests[5].resolve('切谱前')
  await tick()
  assert.equal(image, '')
  assert.equal(second.people[0].avatar, '30')
})

test('名录快速滚动时最多同时取 3 张，移出视野的排队任务不发送，读取失败显示原字样', async t => {
  const f = await online(family('1', 20))
  t.after(signOut)
  const calls: number[] = []
  const displayed: number[] = []
  const pending: Array<() => void> = []
  const slots = f.people.map((_, i) => {
    const slot = new AvatarSlot(src => { if (src) displayed.push(i) }, (_, index) => {
      calls.push(index)
      return new Promise((resolve, reject) => {
        pending.push(() => index === 2 ? reject(new Error('不可见')) : resolve('头像'))
      })
    })
    slot.bind(avatarRef(f, i))
    slot.viewport(true)
    return slot
  })
  assert.deepEqual(calls, [0, 1, 2])
  for (const slot of slots.slice(3, 19)) slot.viewport(false)
  pending.splice(0).forEach(finish => finish())
  await tick()
  assert.deepEqual(calls, [0, 1, 2, 19])
  pending[0]()
  await tick()
  assert.deepEqual(displayed, [0, 1, 19])
})
