import {test} from 'node:test'
import assert from 'node:assert/strict'
import {checkEdge} from '../src/graph.js'

const parent = (from:number,to:number) => ({kind:'parent' as const,from_id:String(from),to_id:String(to)})
const spouse = (from:number,to:number) => ({kind:'spouse' as const,from_id:String(from),to_id:String(to)})

test('禁止循环、重复、第三位家长和直系通婚', () => {
  const edges = [parent(1,2),parent(2,3),parent(4,3),spouse(2,4)]
  assert.throws(()=>checkEdge(edges,parent(3,1)),/循环/)
  assert.throws(()=>checkEdge(edges,parent(1,2)),/已存在/)
  assert.throws(()=>checkEdge(edges,parent(5,3)),/两位家长/)
  assert.throws(()=>checkEdge(edges,spouse(1,3)),/直系/)
  assert.throws(()=>checkEdge(edges,spouse(2,2)),/自己/)
  assert.throws(()=>checkEdge(edges,spouse(2,4)),/已存在/)
  assert.doesNotThrow(()=>checkEdge(edges,parent(4,5)))
  assert.doesNotThrow(()=>checkEdge(edges,parent(1,4)))
})

test('补录一条亲子关系时同时检查双方远端的配偶关系', () => {
  const chain = Array.from({length:300},(_,i)=>parent(i+1,i+2))
  const split = chain.filter(e => e.from_id !== '150')
  assert.doesNotThrow(()=>checkEdge(split,parent(150,151)))
  assert.throws(()=>checkEdge([...split,spouse(1,301)],parent(150,151)),/直系/)
  assert.throws(()=>checkEdge([...split,spouse(301,1)],parent(150,151)),/直系/)
  assert.throws(()=>checkEdge(chain,parent(301,1)),/循环/)
})
