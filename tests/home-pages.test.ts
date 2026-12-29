import assert from 'node:assert/strict'
import test from 'node:test'
import type { PersonInput } from '../miniprogram/core/model'
import { apply, newFamily } from '../miniprogram/core/session'
import type { chart, directoryRows, relativeRows } from '../miniprogram/core/home'

// 用真实 Page 生命周期和本地数据层，只替换微信宿主。
type PageStub = {
  data: {
    tree: ReturnType<typeof chart> | null
    relatives: ReturnType<typeof relativeRows> | null
    matches: ReturnType<typeof directoryRows>
    query: string
    top: number
    canBack: boolean
    away: boolean
    atMe: boolean
    theme: string
    busy: boolean
  }
  setData: (values: object) => void
} & Record<string, (event?: object) => void | Promise<void>>

const tap = (dataset: object) => ({ currentTarget: { dataset } })
const input: PersonInput = {
  name: '', adult: true, gen: '', life: '在世', sex: '未注明',
  branch: '南支', alias: '', birth: '', month: null, death: '',
  bio: '', source: '', birthScope: '仅管理员和修谱人',
}

test('从空谱到回退和跨页定位，全程 setData 保留全部字段，名录仅在同谱保留筛选和位置', async () => {
  const storage = new Map<string, string>()
  const pages: PageStub[] = []
  let url = ''
  const visit = (option: { url: string }) => { url = option.url }
  Object.assign(globalThis, {
    wx: {
      getStorageSync: (key: string) => storage.get(key),
      setStorageSync: (key: string, val: string) => storage.set(key, val),
      navigateTo: visit, reLaunch: visit, switchTab: visit,
      showToast: ({ title }: { title: string }) => assert.fail(title),
    },
    Page(page: PageStub) {
      page.setData = values => {
        assert.deepEqual(JSON.parse(JSON.stringify(values)), values)
        Object.assign(page.data, values)
      }
      pages.push(page)
    },
  })
  require('../miniprogram/pages/home/index')
  require('../miniprogram/pages/directory/index')
  const [home, directory] = pages
  const tree = () => home.data.tree
  const list = () => home.data.relatives
  home.onShow()
  assert.equal(url, '/pages/start/index')
  await newFamily('试录谱', 'one')
  home.onShow()
  assert.equal(tree(), null)
  home.begin(tap({ mode: 'self' }))
  assert.equal(url, '/pages/edit/index?mode=self')

  await apply({ type: 'add', input: { ...input, name: '陆甲' } })
  for (let i = 1; i <= 23; i++) {
    await apply({
      type: 'add', input: { ...input, name: '陆' + i },
      link: { from: 0, kind: 'children', old: null },
    })
  }
  await apply({ type: 'bookmark', id: 1 })
  home.onShow()
  home.flip(tap({ direction: 'next' }))
  const visible = tree()?.children.map(p => p.id)
  assert.deepEqual(visible, [3, 4])
  await home.selectPerson(tap({ id: 3 }))
  assert.equal(tree()?.focus.id, 3)
  await home.selectPerson(tap({ id: 3 }))
  assert.equal(url, '/pages/person/index?id=3')
  await home.prior()
  assert.deepEqual(tree()?.children.map(p => p.id), visible)
  await home.mine()
  assert.equal(home.data.atMe && home.data.away, true)
  await home.mine()
  assert.equal(tree()?.focus.id, 0)
  assert.equal(home.data.canBack, false)

  home.toggle(tap({ mode: 'list' }))
  assert.equal(list()?.remaining, 3)
  home.more()
  assert.equal(list()?.rows.length, 23)
  directory.onShow()
  directory.search({ detail: { value: '南支' } })
  assert.equal(directory.data.matches.rows.length, 20)
  directory.more()
  directory.scrolled({ detail: { scrollTop: 184 } })
  // 即使定位同一人物，也应从列表切回世系图。
  await directory.locate(tap({ id: 0 }))
  assert.equal(url, '/pages/home/index')
  home.onShow()
  assert.equal(tree()?.focus.id, 0)
  assert.equal(list(), null)
  await home.prior()
  assert.equal(list()?.rows.length, 23)
  directory.onShow()
  assert.equal(directory.data.query, '南支')
  assert.equal(directory.data.top, 184)
  assert.equal(directory.data.matches.rows.length, 24)
  await directory.locate(tap({ id: 23 }))
  await apply({ type: 'theme', value: 'night' })
  home.onShow()
  assert.equal(tree()?.focus.id, 23)
  assert.equal(home.data.theme, 'night')
  assert.equal(home.data.busy || directory.data.busy, false)

  await newFamily('另一本谱', 'two')
  home.onShow()
  directory.onShow()
  assert.equal(tree(), null)
  assert.equal(home.data.canBack, false)
  assert.equal(directory.data.matches.total, 0)
  assert.equal(directory.data.query, '')
  assert.equal(directory.data.top, 0)
})
