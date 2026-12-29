import { Command, Family, Person, PersonInput, RelationOp, themes, Theme, personNo } from './model'

function ensure(ok: unknown, reason: string): asserts ok {
  if (!ok) throw new Error(reason)
}
function text(value: unknown, max: number, field: string): string {
  ensure(typeof value === 'string' && value.trim().length <= max, field + '最多 ' + max + ' 个字')
  return value.trim()
}
function validName(raw: string): string {
  const name = text(raw, 12, '谱名')
  ensure(name, '请填写家谱名称')
  return name
}
export function createFamily(id: string, raw: string): Family {
  return { id, name: validName(raw), version: 1, role: 'owner', people: [], me: null,
    focus: null, initial: null, defaultTheme: 'paper', themeOverride: null }
}
export function themeOf(f: Family): Theme {
  if (f.themeOverride && themes.includes(f.themeOverride)) return f.themeOverride
  return themes.includes(f.defaultTheme) ? f.defaultTheme : 'paper'
}
function personAt(f: Family, id: number): Person {
  ensure(Number.isInteger(id) && id >= 0 && id < f.people.length, '请选择本谱已有的人物')
  return f.people[id]
}
function personFields(input: PersonInput, i: number): PersonInput {
  ensure(input && input.adult === true, '请先确认成年和资料依据')
  ensure(['在世','已故','待考'].includes(input.life), '仅可为已确认成年的人建档')
  ensure(['男','女','未注明'].includes(input.sex), '请选择性别或未注明')
  const gen = text(input.gen, 3, '世次')
  ensure(!gen || /^[1-9]\d{0,2}$/.test(gen), '世次应为 1 到 999')
  const unknown = input.life === '待考'
  const field = (s: string, n: number, title: string) => unknown ? '' : text(s, n, title)
  const name = field(input.name,16,'姓名')
  const alias = field(input.alias,16,'别名')
  const birth = field(input.birth,5,'出生年')
  const death = input.life === '已故' ? field(input.death,5,'去世年') : ''
  const month = unknown ? null : input.month
  for (const year of [birth,death]) {
    ensure(!year || year === '待考' || /^约?[1-9]\d{0,3}$/.test(year), '年份请填写数字、约年或待考')
  }
  const now = new Date()
  const by = Number(birth.replace('约',''))
  const dy = Number(death.replace('约',''))
  ensure(!dy || dy <= now.getFullYear(), '去世年不能晚于今年')
  ensure(!by || !dy || by <= dy, '去世年不能早于出生年')
  ensure(month === null || (birth && birth !== '待考' && Number.isInteger(month) && month >= 1 && month <= 12), '请核对出生年月')
  const age = (dy || now.getFullYear()) - by
  ensure(!by || age > 18 || (age === 18 && (dy || !month || month <= now.getMonth()+1)), '仅可记录已确认成年的家人，请核对年份')
  return { name: name || alias || personNo(i).replace('谱号','成员'), alias: name && alias !== name ? alias : '',
    adult: true, gen, sex: input.sex, life: input.life, birth, month, death,
    branch: field(input.branch,16,'支系'), source: field(input.source,60,'来源'), bio: field(input.bio,150,'简介'),
    birthScope: input.life === '已故' || (!unknown && input.birthScope === '本谱成员') ? '本谱成员' : '仅管理员和修谱人' }
}
function ancestor(f: Family, child: number, parent: number): boolean {
  const seen = new Set<number>()
  const todo = [child]
  while (todo.length) {
    const id = todo.pop()!
    if (id === parent) return true
    if (seen.has(id)) continue
    seen.add(id)
    todo.push(...personAt(f,id).parents)
  }
  return false
}

// All writes are made on a private draft. Invalid replacements cannot remove the original edge.
function changeRelation(f: Family, op: RelationOp) {
  const { from, kind, old, next } = op
  ensure(['parents','children','mates'].includes(kind), '只支持亲子与配偶关系')
  personAt(f,from)
  ensure(old !== next, '请选择不同的人物')
  const touched = new Set([from])
  for (const end of [old,next]) {
    if (end === null) continue
    ensure(end !== from, '不能关联自己')
    touched.add(end)
    const a = personAt(f,kind === 'children' ? end : from)
    const b = personAt(f,kind === 'children' ? from : end)
    const parent = kind === 'children' ? from : end
    const child = kind === 'children' ? end : from
    if (end === old) {
      if (kind === 'mates') {
        ensure(a.mates.includes(end) && b.mates.includes(from), '原配偶关系已变更')
        a.mates = a.mates.filter(id => id !== end)
        b.mates = b.mates.filter(id => id !== from)
      } else {
        ensure(a.parents.includes(parent), '原亲子关系已变更')
        a.parents = a.parents.filter(id => id !== parent)
      }
    } else if (kind === 'mates') {
      ensure(!a.mates.includes(end) && !b.mates.includes(from), '配偶关系已存在')
      ensure(!ancestor(f,from,end) && !ancestor(f,end,from), '直系亲属不能登记为配偶')
      a.mates.push(end)
      b.mates.push(from)
    } else {
      ensure(!a.parents.includes(parent), '亲子关系已存在')
      ensure(a.parents.length < 2, '已有两位家长，请先更换或解除')
      ensure(!ancestor(f,parent,child), '亲子关系会形成循环')
      a.parents.push(parent)
      f.people.forEach((p,i) => ensure(!p.mates.some(j => ancestor(f,i,j)), '不能将配偶变为直系亲属'))
    }
  }
  touched.forEach(i => f.people[i].version++)
}

export function applyCommand(source: Family, cmd: Command, version = source.version): Family {
  ensure(['owner','editor','member'].includes(source.role), '没有本谱权限')
  ensure(version === source.version, '家谱已更新，请刷新后重新核对')
  const f: Family = { ...source }
  if (cmd.type === 'focus' || cmd.type === 'bookmark') {
    if (cmd.id !== null) personAt(f,cmd.id)
    if (cmd.type === 'focus') {
      ensure(cmd.id !== null,'请选择中心人物')
      f.focus = cmd.id
    } else f.me = cmd.id
    return f
  }
  if (cmd.type === 'theme') {
    ensure(cmd.value === null || themes.includes(cmd.value),'不支持的主题')
    f.themeOverride = cmd.value
    return f
  }
  ensure(f.role !== 'member','需要修谱权限')
  f.version++
  if (cmd.type === 'rename' || cmd.type === 'defaultTheme') {
    ensure(f.role === 'owner','仅本谱管理员可操作')
    if (cmd.type === 'rename') f.name = validName(cmd.name)
    else {
      ensure(themes.includes(cmd.value),'不支持的主题')
      f.defaultTheme = cmd.value
    }
    return f
  }
  f.people = source.people.map(p => ({...p, parents: p.parents.slice(), mates: p.mates.slice()}))
  if (cmd.type === 'relation') changeRelation(f,cmd.op)
  else if (cmd.type === 'add' || cmd.type === 'edit') {
    const adding = cmd.type === 'add'
    const id = adding ? f.people.length : cmd.id
    const { adult, ...fields } = personFields(cmd.input,id)
    const original = adding ? null : personAt(f,id)
    if (fields.name !== original?.name && !cmd.allowDuplicate) {
      ensure(!f.people.some(p => p.name === fields.name), '谱中已有同名家人，请核对后确认')
    }
    if (cmd.type === 'add') {
      ensure(!cmd.self || (id === 0 && fields.life === '在世'), '只能从本人开始时自动设置书签')
      if (cmd.link) personAt(f,cmd.link.from)
      f.people.push({...fields, version: 1, parents: [], mates: []})
      if (cmd.link) changeRelation(f,{...cmd.link,next:id})
      if (id === 0) f.initial = id
      if (cmd.self) f.me = id
      f.focus = cmd.link?.from ?? id
    } else {
      Object.assign(f.people[id],fields,{version: f.people[id].version + 1})
    }
  } else throw new Error('未知操作')
  return f
}

export function visibleFamily(f: Family): Family {
  if (f.role === 'owner' || f.role === 'editor') return f
  ensure(f.role === 'member','没有本谱权限')
  return {...f, people:f.people.map(p => p.birthScope === '本谱成员' ? p : {...p,birth:'',month:null})}
}
