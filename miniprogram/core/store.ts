import { Family, Command } from './model'
import { applyCommand, createFamily } from './domain'

export type Summary = Pick<Family, 'id' | 'name' | 'role'> & { count: number }
export interface Repository {
  list(): Promise<Summary[]>
  read(id: string): Promise<Family>
  create(name: string, requestId: string): Promise<Family>
  save(id: string, version: number, cmd: Command, requestId: string, memberVersion?: number): Promise<Family>
}
export interface Storage {
  read(): string
  write(value: string): void
}
interface Workspace { format: 1; families: Family[] }

// One storage write commits the whole local command, including its updated relationship graph.
export function localRepository(storage: Storage): Repository & { example(sample: Family): Promise<Family> } {
  function load(): Workspace {
    const raw = storage.read()
    if (!raw) return { format: 1, families: [] }
    try {
      const db = JSON.parse(raw) as Workspace
      if (db.format === 1 && Array.isArray(db.families)) return db
    } catch { /* Preserve the existing value on any decoding failure. */ }
    throw new Error('本机存档无法读取，已停止写入')
  }
  function commit(db: Workspace) {
    try { storage.write(JSON.stringify(db)) }
    catch { throw new Error('本机保存失败，请检查存储空间后重试') }
  }
  function lookup(db: Workspace,id: string) {
    const f = db.families.find(g => g.id === id)
    if (!f) throw new Error('家谱不存在或访问权限已改变')
    return f
  }
  return {
    async list() {
      return load().families.map(({id,name,role,people}) => ({id,name,role,count:people.length}))
    },
    async read(id) { return lookup(load(),id) },
    async example(sample) {
      const db = load()
      const existing = db.families.find(f => f.id === sample.id)
      if (existing) return existing
      db.families.unshift(sample)
      commit(db)
      return sample
    },
    async create(name,requestId) {
      const db = load()
      const id = 'local-' + requestId
      const existing = db.families.find(f => f.id === id)
      if (existing) return existing
      const f = createFamily(id,name)
      db.families.unshift(f)
      commit(db)
      return f
    },
    async save(id,version,cmd) {
      const db = load()
      const old = lookup(db,id)
      const next = applyCommand(old,cmd,version)
      db.families[db.families.indexOf(old)] = next
      commit(db)
      return next
    }
  }
}
