import assert from 'node:assert/strict'
import test from 'node:test'
import { createFamily } from '../miniprogram/core/domain'
import { openFamily } from '../miniprogram/core/session'
import type { Family, Person } from '../miniprogram/core/model'
import { Atlas, Gesture } from '../miniprogram/graph/engine'

function person(name: string, fields: Partial<Person> = {}): Person {
  return {
    name, sex: '未注明', gen: '', life: '在世', birth: '', month: null, death: '', bio: '', source: '',
    version: 1, branch: '', alias: '', parents: [], mates: [], birthScope: '仅管理员和修谱人', ...fields
  }
}

function family(me: number | null = 70): Family {
  const people = require('../prototype/lu-family')(
    (name: string, _: unknown, gen: number, sex: Person['sex']) => person(name, { gen: String(gen), sex })
  )
  return { ...createFamily('lu', '陆氏家谱'), people, focus: 48, initial: 0, me }
}

test('完整家谱按书签筛选父母双方、配偶和后代，未设置时全谱可用', () => {
  const a = new Atlas(family(), 390, 520)
  assert.equal(a.mine, true)
  assert.equal(a.graph.nodes.length, 14)
  assert.equal(a.selected, 70)
  assert.equal(a.select(28), 'trace')
  assert.equal(a.details().title, '外祖母')
  assert.deepEqual(a.details().steps.map(s => s.via), ['我', '陆知远的母亲', '陆景昕的母亲'])
  assert.equal(a.select(28), 'details')
  assert.equal(a.restore(), true)
  assert.equal(a.locate(99), true)
  assert.equal(a.mine, false)
  assert.equal(a.selected, 99)
  const all = new Atlas(family(null), 390, 520)
  assert.equal(all.mine, false)
  assert.equal(all.graph.nodes.length, 100)
  assert.equal(all.select(0), 'details')
  assert.equal(all.details().title, '未设置「我」')
  assert.equal(all.details().no, '谱号 001')
  const missing = new Atlas({ ...family(999), focus: 888 }, 390, 520)
  assert.equal(missing.mine, false)
  assert.equal(missing.selected, 0)
  assert.equal(missing.details().title, '未设置「我」')
})

test('折叠保留下层选择，找人只打开必要分支，未定位时不传无关个人资料', () => {
  const a = new Atlas(family(null), 390, 520)
  a.toggle(2)
  assert.equal(a.graph.nodes.length, 69)
  a.toggle(6)
  assert.equal(a.graph.nodes.length, 43)
  a.toggle(0)
  assert.equal(a.graph.nodes.length, 2)
  a.toggle(0)
  assert.equal(a.graph.nodes.length, 43)
  assert.deepEqual(a.results(false, '陆安宇').map(r => r.id), [99])
  assert.deepEqual(a.results(true, '谱号 003').map(r => r.id), [2])
  a.locate(99)
  assert.equal(a.graph.nodes.length, 69)
  assert.deepEqual([...a.branches.folded], [2])
  a.scope(false)
  assert.equal(a.graph.nodes.length, 100)
  const full = a.frame()
  assert.ok('cards' in full)
  assert.equal(full.cards.length, 100)
  assert.equal(full.vertical, true)
  assert.ok(full.cards.find(c => c.id === 0)?.label.includes('男'))
  assert.ok(full.cards.find(c => c.id === 1)?.label.includes('女'))
  assert.ok(full.cards.every(c => !('bio' in c) && !('birth' in c)))
})

test('跨支高亮只临时展开路径，连续切换后精确还原视野、选中和折叠状态', () => {
  const a = new Atlas(family(), 390, 520)
  a.scope(false)
  a.toggle(2)
  a.toggle(4)
  a.locate(99)
  a.move({ x: 20, y: 50 }, { x: 120, y: 100 }, 1.5)
  const before = { ...a.camera }
  const nodes = a.graph
  assert.equal(a.graph.positions.has(70), false)
  assert.equal(a.select(99), 'trace')
  assert.equal(a.graph.positions.has(70), true)
  assert.equal(a.graph.positions.has(2), true)
  assert.equal(a.graph.positions.has(8), false)
  assert.equal(a.details().ancestor, '陆守德')
  assert.equal(a.details().steps.length, 12)
  const full = a.frame()
  assert.ok('cards' in full)
  assert.equal(full.cards.filter(c => c.color.includes(' on')).length, 12)
  assert.ok(full.rails.some(s => s.type.includes(' on')))
  assert.ok(full.rails.some(s => !s.type.includes(' on')))
  assert.equal(full.markers.length, 0)
  assert.equal(a.select(0), 'trace')
  assert.equal(a.trace?.path.ids[0], 70)
  a.zoom(1.25)
  a.restore()
  assert.equal(a.graph, nodes)
  assert.equal(a.selected, 99)
  assert.deepEqual(a.camera, before)
  assert.deepEqual([...a.branches.folded], [2, 4])
})

test('不推断配偶为另一位家长，断开的家人和本人有独立提示', () => {
  const f = family(0)
  f.people = [
    person('甲', { mates: [1] }), person('乙', { mates: [0] }),
    person('丙', { parents: [1] }), person('成员 004')
  ]
  f.focus = 0
  const a = new Atlas(f, 390, 520)
  assert.equal(a.graph.nodes.length, 2)
  a.scope(false)
  assert.equal(a.select(2), 'trace')
  assert.deepEqual(a.trace?.path.steps, ['mate', 'down'])
  assert.equal(a.details().title, '配偶的子女')
  assert.equal(a.select(3), 'details')
  assert.equal(a.details().title, '路径未连通')
  assert.equal(a.select(0), 'details')
  assert.equal(a.details().title, '我本人')
})

test('两指缩放锚点不跳跃，抬起一指后可继续拖动，本次手势不触发点选', () => {
  const a = new Atlas(family(null), 390, 520)
  const g = new Gesture()
  const point = (identifier: number, x: number, y: number) => ({ identifier, x, y })
  const beforeX = a.camera.x + (180 - 195) / a.camera.k
  const beforeY = a.camera.y + (225 - 260) / a.vertical
  const beforeK = a.camera.k
  g.reset([point(7, 130, 225), point(2, 230, 225)])
  assert.equal(g.update([point(2, 300, 240), point(7, 100, 240)], a), true)
  assert.equal(a.camera.k, beforeK * 2)
  assert.ok(Math.abs(a.camera.x + (200 - 195) / a.camera.k - beforeX) < .001)
  assert.ok(Math.abs(a.camera.y + (240 - 260) / a.vertical - beforeY) < .001)
  g.reset([point(7, 100, 240)])
  assert.equal(g.update([point(7, 112, 251)], a), true)
  g.reset([])
  assert.equal(g.moved, true)
  g.reset([point(2, 100, 240)])
  assert.equal(g.update([point(2, 102, 241)], a), false)
  assert.equal(g.moved, false)
})

test('极宽家谱先点名签放大，清晰状态裁去屏外人物，小幅拖动只更新变换', () => {
  const f = family(0)
  f.people = Array.from({ length: 300 }, (_, i) => person(String(i), { parents: i ? [0] : [] }))
  const a = new Atlas(f, 390, 520)
  assert.ok(a.frame().tiny)
  a.zoomArea({ x: 100, y: 350 })
  assert.ok(!a.frame().tiny)
  a.fit()
  assert.equal(a.select(150), 'zoom')
  const region = a.frame()
  assert.ok('cards' in region && region.cards.length < 30)
  a.move({ x: 125, y: 205 }, { x: 121, y: 199 })
  assert.equal('cards' in a.frame(), false)
  assert.equal(a.select(150), 'trace')
  assert.equal(a.details().title, '子女')
})

test('原生页面依序关闭弹层与高亮，资料返回保持视图，重新设置书签会清空旧路径', async () => {
  type NativePage = {
    data: { cards: object[]; rows: object[]; tracing: boolean; guard: boolean; sheet: string; count: number }
    setData: (patch: object, callback?: () => void) => void
    atlas: Atlas
  } & Record<string, (e?: object) => void>
  const f = family()
  const pages: NativePage[] = []
  let route = ''
  const query = {
    in() { return this }, select() { return this }, boundingClientRect() { return this },
    exec(done: (rect: object[]) => void) { done([{ width: 390, height: 520, left: 0, top: 94 }]) }
  }
  Object.assign(globalThis, {
    wx: {
      getStorageSync: () => JSON.stringify({ format: 1, families: [f] }),
      setStorageSync() {}, createSelectorQuery: () => query,
      navigateTo: ({ url }: { url: string }) => { route = url }
    },
    Page(page: NativePage) {
      page.setData = (patch, callback) => {
        assert.deepEqual(JSON.parse(JSON.stringify(patch)), patch)
        Object.assign(page.data, patch)
        callback?.()
      }
      pages.push(page)
    }
  })
  require('../miniprogram/pages/map/index')
  const page = pages[0]
  const tap = (id: number) => ({ currentTarget: { dataset: { id } } })
  await openFamily(f.id)
  page.onShow()
  assert.equal(page.data.cards.length, 14)
  page.select(tap(28))
  page.details()
  page.onBack()
  assert.equal(page.data.sheet, '')
  assert.equal(page.data.tracing && page.data.guard, true)
  page.profile()
  assert.equal(route, '/pages/person/index?id=28')
  const previous = { ...page.atlas.camera }
  page.onShow()
  assert.deepEqual(page.atlas.camera, previous)
  page.onBack()
  assert.equal(page.data.tracing || page.data.guard, false)
  page.useAll()
  page.toggle(tap(2))
  assert.equal(page.data.count, 69)
  page.find()
  page.input({ detail: { value: '陆安宇' } })
  assert.equal(page.data.rows.length, 1)
  page.choose(tap(99))
  page.select(tap(99))
  assert.equal(page.atlas.details().steps.length, 12)
  f.me = null
  await openFamily(f.id)
  page.onShow()
  assert.equal(page.data.tracing, false)
  assert.equal(page.data.count, 100)
  page.useMine()
  assert.equal(page.data.sheet, 'bookmark')
})
