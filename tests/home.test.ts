import assert from 'node:assert/strict'
import test from 'node:test'
import { createFamily } from '../miniprogram/core/domain'
import type { Person } from '../miniprogram/core/model'
import {
  atPerson, card, chart, chartBudget, directoryRows, focusedPerson,
  markLocation, pageSize, relativeRows, relatives, takeLocation,
} from '../miniprogram/core/home'

function person(name: string, fields: Partial<Person> = {}): Person {
  return {
    name, alias: '', branch: '', gen: '', sex: '未注明', life: '在世',
    birth: '', month: null, death: '', source: '', bio: '',
    birthScope: '仅管理员和修谱人', parents: [], mates: [], version: 1, ...fields,
  }
}

function fixture(...people: Person[]) {
  return { ...createFamily('first', '测试谱'), people }
}

test('空谱不虚构人物，优先恢复本谱上次查看的人，书签和起始人物索引 0 均有效', () => {
  const f = fixture()
  assert.equal(focusedPerson(f), null)
  f.people.push(person('陆一'), person('陆二'), person('陆三'))
  assert.equal(focusedPerson({ ...f, initial: 0, me: 4, focus: 3 }), 0)
  assert.equal(focusedPerson({ ...f, initial: 1, me: 0 }), 0)
  assert.equal(focusedPerson({ ...f, initial: 1, me: 0, focus: 2 }), 2)
  assert.equal(focusedPerson({ ...f, initial: 1, me: 1, focus: 0 }), 0)
  assert.deepEqual(relatives(f, 0), { parents: [], mates: [], children: [] })
  const first = chart(f, atPerson(0))
  assert.equal(first.spouse, null)
  assert.equal(first.next, null)
})

test('明确定位只生效一次，切谱不得残留', () => {
  markLocation('first', 0)
  assert.equal(takeLocation('first', 0), true)
  assert.equal(takeLocation('first', 0), false)
  markLocation('first', 1)
  assert.equal(takeLocation('second', 1), false)
  assert.equal(takeLocation('first', 1), false)
})

test('两位家长未登记配偶时分别指向子女，称谓只依录入性别显示', () => {
  const f = fixture(
    person('陆甲', { sex: '女' }),
    person('李乙'),
    person('陆丙', { parents: [0, 1] }),
  )
  const child = chart(f, atPerson(2))
  assert.equal(child.paired, false)
  assert.deepEqual(child.parents.map(p => p.label), ['母亲', '家长'])
  assert.equal(chart(f, atPerson(0)).spouse, null)
  assert.equal(chart(f, atPerson(0)).joint, false)
  f.people[0].mates = [1]
  f.people[1].mates = [0]
  assert.equal(chart(f, atPerson(2)).paired, true)
  assert.equal(chart(f, atPerson(0)).joint, true)
})

test('共同子女和单方子女分组，另一方独有的子女不可混入，其他配偶可在列表查看', () => {
  const f = fixture(
    person('陆甲', { mates: [1, 2] }),
    person('林乙', { mates: [0] }),
    person('陈丙', { mates: [0] }),
    person('陆丁', { parents: [0] }),
    person('陆戊', { parents: [0, 1] }),
    person('陆己', { parents: [1] }),
    person('陆庚', { parents: [0, 2] }),
  )
  const view = atPerson(0)
  const page1 = chart(f, view)
  assert.equal(page1.otherMates, 1)
  assert.equal(page1.otherChildren, 2)
  assert.equal(page1.joint, true)
  assert.deepEqual(page1.children.map(p => p.id), [4])
  assert.ok(page1.next)
  const page2 = chart(f, { ...view, ...page1.next })
  assert.equal(page2.joint, false)
  assert.equal(page2.next, null)
  assert.deepEqual(page2.children.map(p => p.id), [3, 6])
  assert.deepEqual(relativeRows(f, view).rows.map(p => p.id), [1, 2, 3, 4, 6])
})

test('300 人宽谱能逐组前后翻阅，局部图同屏子女最多 2 人、每批总计最多 15 人', () => {
  const f = fixture(
    person('陆甲', { mates: [1], parents: [2, 3] }),
    person('李乙', { mates: [0] }),
    person('陆丙'),
    person('刘丁'),
    ...Array.from({ length: 296 }, (_, i) => person('家人' + i, { parents: i % 2 ? [0] : [1, 0] })),
  )
  let view = atPerson(0)
  const pages: number[][] = []
  const seen = new Set<number>()
  let batch = 0
  let cards = 4
  for (;;) {
    const page = chart(f, view)
    assert.ok(page.children.length > 0 && page.children.length <= 2)
    if (view.batch !== batch) {
      batch = view.batch
      cards = 4
    }
    cards += page.children.length
    assert.ok(cards <= chartBudget)
    pages.push(page.children.map(p => p.id))
    for (const child of page.children) {
      assert.equal(seen.has(child.id), false)
      seen.add(child.id)
      assert.equal(page.joint, f.people[child.id].parents.includes(1))
    }
    if (!page.next) break
    view = { ...view, ...page.next }
  }
  assert.equal(seen.size, 296)
  for (;;) {
    const page = chart(f, view)
    assert.deepEqual(page.children.map(p => p.id), pages.pop())
    if (!page.prev) break
    view = { ...view, ...page.prev }
  }
  assert.equal(pages.length, 0)
  assert.equal(relativeRows(f, view).rows.length, pageSize)
  assert.equal(relativeRows(f, view).remaining, 279)
  assert.equal(relativeRows(f, { ...view, limit: 300 }).rows.length, 299)
})

test('名录每页 20 人，搜索覆盖已加载范围之外的姓名、支系、别名与谱号，重名显示父母', () => {
  const f = fixture(
    person('陆同名', { branch: '东支' }), person('成员 002'),
    ...Array.from({ length: 297 }, (_, i) => person('家人' + i)),
    person('陆同名', { alias: '子澄', branch: '南支', gen: '6', parents: [1] }),
  )
  const all = directoryRows(f, '', pageSize)
  assert.equal(all.total, 300)
  assert.equal(all.remaining, 280)
  assert.equal(all.rows.length, 20)
  assert.equal(directoryRows(f, '', 300).rows.length, 300)
  assert.equal(card(f, 1).initial, '002')
  assert.equal(directoryRows(f, '成员002', 20).rows[0].id, 1)
  assert.deepEqual(directoryRows(f, '同名', 20).rows.map(p => p.id), [0, 299])
  for (const query of ['南支', ' 子澄 ', '谱号 300', '谱号300', '300']) {
    const result = directoryRows(f, query, 20)
    assert.equal(result.total, 1)
    assert.equal(result.rows[0].id, 299)
    assert.equal(result.rows[0].gen, '第 6 世')
    assert.equal(result.rows[0].hint, '又名 子澄 · 南支 · 家长 成员 002')
  }
})
