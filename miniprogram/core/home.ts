import { avatarRef } from './photo-avatars'
import { matchesPerson, personHint, personNo } from './model'
import type { Family, Person, RelationKind } from './model'

export const pageSize = 20
export const chartBudget = 15

export interface HomeView {
  id: number
  list: boolean
  batch: number
  group: number
  limit: number
}

export function atPerson(id: number): HomeView {
  return { id, list: false, batch: 0, group: 0, limit: pageSize }
}

// switchTab 不能传查询参数。显式定位时，从同一个人的列表也要切回图。
let location: { familyId: string; id: number } | null = null

export function markLocation(familyId: string, id: number) {
  location = { familyId, id }
}

export function takeLocation(familyId: string, id: number): boolean {
  const pending = location
  location = null
  return pending !== null && pending.familyId === familyId && pending.id === id
}

// 0 是第一位家人的有效索引，不能用布尔值判断。
export function focusedPerson(f: Family): number | null {
  for (const id of [f.focus, f.me, f.initial]) {
    if (id !== null && f.people[id] && !f.people[id].deleted) return id
  }
  const first=f.people.findIndex(p=>!p.deleted)
  return first<0 ? null : first
}

export function card(f: Family, id: number, kind?: RelationKind) {
  const p = f.people[id]
  const gen = p.gen ? '第 ' + p.gen + ' 世' : '世次待考'
  const label = !kind ? (f.me === id ? '我' : gen) :
    kind === 'mates' ? '配偶' :
    kind === 'parents' ? bySex(p, '父亲', '母亲', '家长') :
    bySex(p, '儿子', '女儿', '子女')
  return {
    id, name: p.name, me: f.me === id, label, gen, no: personNo(id), avatar: avatarRef(f, id),
    initial: /^成员 \d+$/.test(p.name) ? p.name.slice(3) : Array.from(p.name)[0] || '家',
  }
}

function bySex(p: Person, male: string, female: string, neutral: string) {
  return p.sex === '男' ? male : p.sex === '女' ? female : neutral
}

export function relatives(f: Family, id: number) {
  const { parents, mates } = f.people[id]
  const children: number[] = []
  f.people.forEach((p, child) => {
    if (p.parents.includes(id)) children.push(child)
  })
  return { parents, mates, children }
}

export function chart(f: Family, view: HomeView) {
  const { id } = view
  const { parents, mates, children } = relatives(f, id)
  const spouse = mates[0]
  const hasSpouse = mates.length > 0
  const paired = parents.length === 2 && f.people[parents[0]].mates.includes(parents[1])
  const budget = chartBudget - 1 - parents.length - Number(hasSpouse)
  const lastBatch = Math.max(0, Math.ceil(children.length / budget) - 1)
  const batch = Math.max(0, Math.min(lastBatch, view.batch))
  const loaded = children.slice(batch * budget, (batch + 1) * budget)
  // 同一组的子女必须从同一位置引线。只有明确登记的共同子女才从配偶连线引出。
  const groups: { joint: boolean; ids: number[] }[] = []
  for (const joint of [true, false]) {
    const ids = loaded.filter(i => (hasSpouse && f.people[i].parents.includes(spouse)) === joint)
    for (let i = 0; i < ids.length; i += 2) groups.push({ joint, ids: ids.slice(i, i + 2) })
  }
  const group = Math.max(0, Math.min(groups.length - 1, view.group))
  const visible = groups[group] || { joint: false, ids: [] }
  const prev = group > 0 ? { batch, group: group - 1 } :
    batch > 0 ? { batch: batch - 1, group: chartBudget } : null
  const next = group + 1 < groups.length ? { batch, group: group + 1 } :
    batch < lastBatch ? { batch: batch + 1, group: 0 } : null
  return {
    parents: parents.map(i => card(f, i, 'parents')),
    focus: card(f, id),
    spouse: hasSpouse ? card(f, spouse, 'mates') : null,
    children: visible.ids.map(i => card(f, i, 'children')),
    paired, joint: visible.joint, prev, next,
    otherChildren: children.length - visible.ids.length,
    otherMates: Math.max(0, mates.length - 1)
  }
}

export function relativeRows(f: Family, view: HomeView) {
  const relativesByKind = relatives(f, view.id)
  const kinds: RelationKind[] = ['parents', 'mates', 'children']
  const rows: ReturnType<typeof card>[] = []
  let total = 0
  for (const kind of kinds) {
    const ids = relativesByKind[kind]
    total += ids.length
    for (const id of ids.slice(0, view.limit - rows.length)) rows.push(card(f, id, kind))
  }
  return { focus: card(f, view.id), rows, remaining: total - rows.length }
}

export function directoryRows(f: Family, query: string, limit: number) {
  const rows: (ReturnType<typeof card> & { hint: string })[] = []
  let total = 0
  f.people.forEach((_p, i) => {
    if (!matchesPerson(f, i, query)) return
    total++
    if (rows.length < limit) rows.push({ ...card(f, i), hint: personHint(f, i) })
  })
  return { rows, total, remaining: total - rows.length }
}
