export const themes = ['paper', 'jade', 'song', 'gold', 'night'] as const
export type Theme = typeof themes[number]
export type Role = 'owner' | 'editor' | 'member'
export interface Person {
  deleted?: boolean
  hidden?: boolean
  avatar?: string
  name: string
  alias: string
  gen: string
  sex: '男' | '女' | '未注明'
  life: '在世' | '待考' | '已故'
  branch: string
  birth: string
  month: number | null
  death: string
  source: string
  bio: string
  birthScope: '本谱成员' | '仅管理员和修谱人'
  parents: number[]
  mates: number[]
  version: number
}
export type PersonInput = Omit<Person, 'parents' | 'mates' | 'version' | 'avatar' | 'hidden' | 'deleted'> & { adult: boolean }
export interface Family {
  id: string
  name: string
  version: number
  role: Role
  memberVersion?: number
  people: Person[]
  initial: number | null
  me: number | null
  focus: number | null
  defaultTheme: Theme
  themeOverride: Theme | null
}
export type RelationKind = 'parents' | 'children' | 'mates'
export interface RelationOp { from: number; kind: RelationKind; old: number | null; next: number | null }
export type Command =
  | { type: 'bookmark'; id: number | null }
  | { type: 'focus'; id: number }
  | { type: 'add'; input: PersonInput; self?: boolean; link?: Omit<RelationOp, 'next'>; allowDuplicate?: boolean }
  | { type: 'edit'; id: number; input: PersonInput; allowDuplicate?: boolean; confirmPhotoLoss?: boolean }
  | { type: 'relation'; op: RelationOp }
  | { type: 'rename'; name: string }
  | { type: 'theme'; value: Theme | null }
  | { type: 'defaultTheme'; value: Theme }

export function personNo(i: number): string {
  return '谱号 ' + String(i + 1).padStart(3, '0')
}
export function matchesPerson(f: Family, i: number, q: string): boolean {
  const p = f.people[i]
  if (!p || p.deleted) return false
  const compact = (s:string) => s.replace(/\s+/g,'').toLowerCase()
  const query = compact(q)
  return !query || [p.name, p.alias, p.branch, personNo(i)].some(text => compact(text).includes(query))
}
export function personHint(f: Family, i: number): string {
  const p = f.people[i]
  const parents = p.parents.map(id => f.people[id].name)
  return [p.alias && '又名 ' + p.alias, p.branch, parents.length ? '家长 ' + parents.join('、') : ''].filter(Boolean).join(' · ')
}
