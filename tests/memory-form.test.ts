import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyMemory, validateMemory } from '../miniprogram/core/memory-form';
import { generationLetters } from '../miniprogram/core/memory-view';
const ok = (f: Parameters<typeof validateMemory>[0]) => assert.equal(validateMemory(f), '');
const no = (f: Parameters<typeof validateMemory>[0]) => assert.notEqual(validateMemory(f), '');
test('家训只需标题且标题上限40字', () => {
  const f = { ...emptyMemory('家训'), title: '静以修身' };
  ok(f);
  no({ ...f, title: '' });
  no({ ...f, title: '字'.repeat(41) });
});
test('字辈校验text与start范围', () => {
  const f = { ...emptyMemory('字辈'), title: '测试', text: '德泽' };
  ok(f);
  ok({ ...f, start: '' });
  ok({ ...f, start: '999' });
  no({ ...f, start: '0' });
  no({ ...f, start: '1000' });
  no({ ...f, text: ' ，。 ' });
});
test('大事记校验text与year范围', () => {
  const f = { ...emptyMemory('大事记'), title: '测试', text: '迁居' };
  ok(f);
  ok({ ...f, year: '' });
  ok({ ...f, year: '9999' });
  no({ ...f, year: '0' });
  no({ ...f, year: '10000' });
  no({ ...f, text: ' ' });
});
test('字辈去标点兼容生僻字且世次留空为空串', () => {
  assert.deepEqual(generationLetters('德 泽，𠀀。', '16'), [{ letter: '德', generation: '16 世' },
    { letter: '泽', generation: '17 世' }, { letter: '𠀀', generation: '18 世' }]);
  assert.deepEqual(generationLetters('德', ''), [{ letter: '德', generation: '' }]);
});
