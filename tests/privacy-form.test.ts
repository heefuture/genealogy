import test from 'node:test'
import assert from 'node:assert/strict'
import {privacyError,privacyKinds} from '../miniprogram/core/privacy-form'

test('三种隐私申请、字数和联系方式拦截',()=>{
  assert.deepEqual(Object.keys(privacyKinds),['hide','delete','appeal'])
  for(const text of ['  ','测'.repeat(101),'１２３-４５６７８９０１','a@example.invalid'])
    assert.ok(privacyError(text))
  assert.equal(privacyError('请核对谱号'),'')
})
