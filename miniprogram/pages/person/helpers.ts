import { Family, Person, RelationKind, RelationOp, personHint, personNo } from '../../core/model'
import { card, relatives } from '../../core/home'
export { notifyError as report } from '../../core/session'

export const kinds: RelationKind[] = ['parents', 'mates', 'children']
export const titles = { parents: '家长', mates: '配偶', children: '子女' }

export function parseId(raw?: string): number {
  return raw && /^(0|[1-9]\d*)$/.test(raw) ? Number(raw) : -1
}

export function fallback(id: number) {
  return personNo(id).replace('谱号', '成员')
}

export function personRow(f: Family, id: number, kind?: RelationKind) {
  const { initial, name, no, gen, label } = card(f, id, kind)
  return { id, initial, name, term: label, meta: gen + ' · ' + no, hint: personHint(f, id) }
}

export function related(f: Family, id: number, kind: RelationKind) {
  return relatives(f, id)[kind]
}

function term(kind: RelationKind, sex: Person['sex']) {
  if (kind === 'parents') return sex === '男' ? '父亲' : sex === '女' ? '母亲' : '家长'
  if (kind === 'children') return sex === '男' ? '儿子' : sex === '女' ? '女儿' : '子女'
  return '配偶'
}

export function relativeRows(f: Family, id: number) {
  const rows: (ReturnType<typeof personRow> & { kind: RelationKind })[] = []
  const byKind = relatives(f, id)
  for (const kind of kinds) {
    for (const j of byKind[kind]) {
      rows.push({ ...personRow(f, j, kind), kind })
    }
  }
  return rows
}

export function ask(title: string, content: string, confirmText: string): Promise<boolean> {
  return new Promise(resolve => wx.showModal({
    title, content, confirmText, cancelText: '返回', confirmColor: '#9b3425',
    success: result => resolve(result.confirm), fail: () => resolve(false)
  }))
}

export function confirmRelation(f: Family, op: RelationOp, fresh?: Pick<Person, 'name' | 'sex'>) {
  const { from, old, next, kind } = op
  const target = (id: number, p = f.people[id]) => p.name + '（' + personNo(id) + '）'
  const subject = target(from)
  if (next === null && old !== null) {
    return ask('解除这条关系', '将' + target(old) + '从' + subject + '的' + titles[kind] +
      '中移除。保留双方资料和其他关系。', '确认解除')
  }
  const p = fresh || f.people[next!]
  const sentence = '将' + p.name + '（' + personNo(next!) + '）记为' + subject + '的' + term(kind, p.sex) + '。'
  const change = old === null
    ? kind === 'mates' ? '不自动添加亲子关系。' : '不自动登记配偶。'
    : '同时解除原' + titles[kind] + ' ' + target(old) + ' 与此人的这条关系，其余资料保留。'
  return ask('核对亲属关系', sentence + '\n' + change, old === null ? '确认关联' : '确认更换')
}
