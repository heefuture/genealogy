import assert from 'node:assert/strict'
import test from 'node:test'
import { takeLocation } from '../miniprogram/core/home'
import { current, newFamily } from '../miniprogram/core/session'

// Use the actual page handlers, session and local repository. Only the WeChat host is simulated.
const storage = new Map<string, string>()
const routes: string[] = []
const prompts: string[] = []
const notices: string[] = []
let confirm = true
type PageName = 'person' | 'edit' | 'relation'
interface PageData {
  valid: boolean
  rows: { id: number; term: string }[]
  duplicates: { id: number; hint: string }[]
}
type Handler = 'onLoad' | 'onShow' | 'locate' | 'bookmark' | 'chooseKind' | 'addNew' | 'change'
  | 'choose' | 'input' | 'select' | 'remove' | 'confirmAdult' | 'save' | 'useExisting' | 'life' | 'sex'
type Config = { data: PageData } & Record<Handler, (event?: unknown) => unknown>
const pages = {} as Record<PageName, Config>

Object.assign(globalThis, {
  getCurrentPages: () => [{}, {}, {}],
  wx: {
    getStorageSync: (key: string) => storage.get(key),
    setStorageSync: (key: string, value: string) => storage.set(key, value),
    showModal: (m: { content: string; success: (r: { confirm: boolean }) => void }) => {
      prompts.push(m.content)
      m.success({ confirm })
    },
    showToast: (r: { title: string }) => notices.push(r.title),
    navigateTo: (r: { url: string }) => routes.push(r.url),
    switchTab: (r: { url: string }) => routes.push(r.url),
    navigateBack: (r?: { delta: number }) => routes.push('back ' + (r?.delta ?? 1)),
    setNavigationBarTitle() {}, pageScrollTo() {},
    enableAlertBeforeUnload() {}, disableAlertBeforeUnload() {},
  }
})
for (const name of ['person', 'edit', 'relation'] as const) {
  Object.assign(globalThis, { Page: (config: Config) => { pages[name] = config } })
  require('../miniprogram/pages/' + name + '/index.ts')
}

function open(name: PageName, query: Record<string, string>) {
  const page = {
    ...pages[name], data: structuredClone(pages[name].data),
    setData(values: Partial<PageData>) { Object.assign(this.data, values) }
  }
  page.onLoad(query)
  page.onShow()
  assert.ok(page.data.valid)
  return page
}
const tap = (dataset: Record<string, string | number>) => ({ currentTarget: { dataset } })
const field = (name: string, value: string) => ({ ...tap({ field: name }), detail: { value } })
const adult = { detail: { value: ['adult'] } }

test('从在世本人开始，先确认成年，保存姓名及别名，定位和书签支持谱中第一人', async () => {
  const f = await newFamily('示例家谱', 'self')
  const edit = open('edit', { mode: 'self' })
  edit.input(field('name', '林小东'))
  edit.input(field('alias', '小东'))
  edit.input(field('birth', '1990'))
  await edit.save()
  assert.equal(current()!.people.length, 0)
  assert.match(notices.pop()!, /成年/)
  edit.confirmAdult(adult)
  await edit.save()
  const p = current()!.people[0]
  assert.equal(p.name, '林小东')
  assert.equal(p.alias, '小东')
  assert.equal(p.birthScope, '仅管理员和修谱人')
  assert.equal(current()!.me, 0)
  const person = open('person', { id: '0' })
  await person.locate()
  assert.ok(takeLocation(f.id, 0))
  await person.bookmark()
  assert.equal(current()!.me, null)
  await person.bookmark()
  assert.equal(current()!.me, 0)
})

test('新建父亲、按支系核对同名、更换或解除单条关系、复用已有家人', async () => {
  await newFamily('核对家谱', 'relations')
  const first = open('edit', { mode: 'first' })
  first.input(field('name', '林小东'))
  first.confirmAdult(adult)
  await first.save()
  const add = open('relation', { mode: 'add', id: '0' })
  add.chooseKind(tap({ kind: 'parents' }))
  add.addNew()
  assert.equal(routes.pop(), '/pages/edit/index?mode=link&from=0&kind=parents')
  const link = { mode: 'link', from: '0', kind: 'parents' }
  const father = open('edit', link)
  father.input(field('name', '林大东'))
  father.sex(tap({ value: '男' }))
  father.confirmAdult(adult)
  await father.save()
  assert.deepEqual(current()!.people[0].parents, [1])
  assert.equal(routes.pop(), 'back 2')
  assert.match(prompts.pop()!, /父亲/)
  assert.equal(open('person', { id: '0' }).data.rows[0].term, '父亲')

  const other = open('edit', { mode: 'new' })
  other.input(field('name', '林大东'))
  other.input(field('branch', '西房'))
  other.confirmAdult(adult)
  await other.save()
  assert.equal(other.data.duplicates[0].id, 1)
  assert.equal(current()!.people.length, 2)
  await other.save()
  assert.equal(current()!.people[2].branch, '西房')
  const change = open('relation', { mode: 'manage', id: '0' })
  change.change(tap({ index: 0 }))
  change.choose()
  change.input(field('', '西房'))
  assert.equal(change.data.rows[0].id, 2)
  confirm = false
  await change.select(tap({ id: 2 }))
  confirm = true
  assert.deepEqual(current()!.people[0].parents, [1])
  await change.select(tap({ id: 2 }))
  assert.deepEqual(current()!.people[0].parents, [2])
  const remove = open('relation', { mode: 'manage', id: '0' })
  remove.change(tap({ index: 0 }))
  await remove.remove()
  assert.deepEqual(current()!.people[0].parents, [])

  const reuse = open('edit', link)
  reuse.input(field('name', '林大东'))
  reuse.confirmAdult(adult)
  await reuse.save()
  assert.match(reuse.data.duplicates[1].hint, /西房/)
  await reuse.useExisting(tap({ id: 1 }))
  assert.equal(current()!.people.length, 3)
  assert.deepEqual(current()!.people[0].parents, [1])
})

test('不保存未成年资料，待考恢复代号，切谱后不提交旧表单', async () => {
  await newFamily('原谱', 'before')
  const edit = open('edit', { mode: 'first' })
  edit.input(field('name', '林大东'))
  edit.life(tap({ value: 'blocked' }))
  edit.confirmAdult(adult)
  await edit.save()
  assert.equal(current()!.people.length, 0)
  edit.life(tap({ value: '在世' }))
  edit.confirmAdult(adult)
  await edit.save()
  const update = open('edit', { mode: 'edit', id: '0' })
  update.life(tap({ value: '待考' }))
  update.confirmAdult(adult)
  await update.save()
  assert.match(prompts.pop()!, /清除姓名/)
  assert.equal(current()!.people[0].name, '成员 001')
  const stale = open('edit', { mode: 'new' })
  stale.confirmAdult(adult)
  await newFamily('新谱', 'after')
  await stale.save()
  assert.equal(current()!.people.length, 0)
  assert.equal(stale.data.valid, false)
})
