const { test } = require('node:test');
const assert = require('node:assert/strict');
const { names, create } = require('./preferences.js');

function createStorage() {
  const data = new Map();
  return {
    get length() {
      return data.size;
    },
    key(index) {
      return Array.from(data.keys())[index] ?? null;
    },
    getItem(key) {
      const name = String(key);
      return data.has(name) ? data.get(name) : null;
    },
    setItem(key, value) {
      data.set(String(key), String(value));
    },
    removeItem(key) {
      data.delete(String(key));
    },
    keys() {
      return Array.from(data.keys());
    }
  };
}

const DEFAULTS = { family: 'paper', personal: null, effective: 'paper' };

test('names 是冻结映射并保持主题顺序', () => {
  assert.equal(Object.isFrozen(names), true);
  assert.deepEqual(Object.keys(names), ['paper', 'jade', 'song', 'gold', 'night']);
  assert.deepEqual({ ...names }, {
    paper: '暖宣纸',
    jade: '青山黛',
    song: '宋韵雅白',
    gold: '朱砂鎏金',
    night: '水墨玄青'
  });
});

test('read 遵循个人偏好优先于家族默认', () => {
  const prefs = create(createStorage());
  assert.deepEqual(prefs.read('family-a', 'alice'), DEFAULTS);

  assert.equal(prefs.setFamily('family-a', 'owner', 'jade'), true);
  assert.deepEqual(prefs.read('family-a', 'alice'), {
    family: 'jade',
    personal: null,
    effective: 'jade'
  });

  assert.equal(prefs.setPersonal('family-a', 'alice', 'gold'), true);
  assert.deepEqual(prefs.read('family-a', 'alice'), {
    family: 'jade',
    personal: 'gold',
    effective: 'gold'
  });

  assert.equal(prefs.setFamily('family-a', 'owner', 'night'), true);
  assert.deepEqual(prefs.read('family-a', 'alice'), {
    family: 'night',
    personal: 'gold',
    effective: 'gold'
  });

  assert.equal(prefs.setPersonal('family-a', 'alice', null), true);
  assert.deepEqual(prefs.read('family-a', 'alice'), {
    family: 'night',
    personal: null,
    effective: 'night'
  });
});

test('显式选择当前默认主题不会退化为跟随', () => {
  const prefs = create(createStorage());
  assert.equal(prefs.setPersonal('f', 'u', 'paper'), true);
  assert.deepEqual(prefs.read('f', 'u'), {
    family: 'paper',
    personal: 'paper',
    effective: 'paper'
  });

  assert.equal(prefs.setFamily('f', 'owner', 'gold'), true);
  assert.deepEqual(prefs.read('f', 'u'), {
    family: 'gold',
    personal: 'paper',
    effective: 'paper'
  });

  assert.equal(prefs.setPersonal('f', 'u', null), true);
  assert.deepEqual(prefs.read('f', 'u'), {
    family: 'gold',
    personal: null,
    effective: 'gold'
  });
});

test('setFamily 仅允许 owner 修改家族默认', () => {
  const prefs = create(createStorage());
  assert.equal(prefs.setFamily('f', 'owner', 'jade'), true);

  for (const role of ['member', 'editor', 'admin', 'Owner', null, undefined, {}, ['owner']]) {
    assert.equal(prefs.setFamily('f', role, 'night'), false);
  }

  assert.equal(prefs.read('f', 'u').family, 'jade');
  assert.equal(prefs.setFamily('f', 'owner', 'original'), false);
  assert.equal(prefs.read('f', 'u').family, 'jade');
});

test('家族默认与个人偏好按谱和账号隔离且无组合键碰撞', () => {
  const prefs = create(createStorage());

  assert.equal(prefs.setFamily('family-a', 'owner', 'jade'), true);
  assert.equal(prefs.setFamily('family-b', 'owner', 'gold'), true);
  assert.equal(prefs.setPersonal('family-a', 'alice', 'night'), true);
  assert.equal(prefs.setPersonal('family-a', 'bob', 'song'), true);
  assert.equal(prefs.setPersonal('family-b', 'alice', 'jade'), true);

  assert.deepEqual(prefs.read('family-a', 'alice'), {
    family: 'jade',
    personal: 'night',
    effective: 'night'
  });
  assert.deepEqual(prefs.read('family-a', 'bob'), {
    family: 'jade',
    personal: 'song',
    effective: 'song'
  });
  assert.deepEqual(prefs.read('family-a', 'carol'), {
    family: 'jade',
    personal: null,
    effective: 'jade'
  });
  assert.deepEqual(prefs.read('family-b', 'alice'), {
    family: 'gold',
    personal: 'jade',
    effective: 'jade'
  });
  assert.deepEqual(prefs.read('family-b', 'bob'), {
    family: 'gold',
    personal: null,
    effective: 'gold'
  });

  assert.equal(prefs.setFamily('a:b', 'owner', 'gold'), true);
  assert.equal(prefs.setFamily('a', 'owner', 'jade'), true);
  assert.equal(prefs.setPersonal('a:b', 'c', 'night'), true);
  assert.equal(prefs.setPersonal('a', 'b:c', 'song'), true);
  assert.deepEqual(prefs.read('a:b', 'c'), {
    family: 'gold',
    personal: 'night',
    effective: 'night'
  });
  assert.deepEqual(prefs.read('a', 'b:c'), {
    family: 'jade',
    personal: 'song',
    effective: 'song'
  });
});

test('空 ID、非法主题与继承属性名被拒绝且不写入', () => {
  const storage = createStorage();
  const prefs = create(storage);

  for (const id of ['', '   ', null, undefined, 1, {}]) {
    assert.equal(prefs.setFamily(id, 'owner', 'jade'), false);
    assert.equal(prefs.setPersonal(id, 'account', 'jade'), false);
    assert.equal(prefs.setPersonal('family', id, 'jade'), false);
    assert.equal(prefs.setPersonal('family', id, null), false);
  }

  const invalidThemes = [
    '',
    'original',
    'toString',
    '__proto__',
    'constructor',
    'hasOwnProperty',
    'unknown',
    undefined,
    0,
    {},
    ['paper']
  ];
  for (const theme of invalidThemes) {
    assert.equal(prefs.setFamily('family', 'owner', theme), false);
    assert.equal(prefs.setPersonal('family', 'account', theme), false);
  }

  assert.equal(prefs.setFamily('family', 'owner', null), false);
  assert.equal(storage.keys().length, 0);
  assert.deepEqual(prefs.read('family', 'account'), DEFAULTS);
});

test('storage 为 null 或不可用时退化为内存', () => {
  const memoryOnly = create(null);
  assert.equal(memoryOnly.setFamily('f', 'owner', 'jade'), true);
  assert.equal(memoryOnly.setPersonal('f', 'u', 'gold'), true);
  assert.deepEqual(memoryOnly.read('f', 'u'), {
    family: 'jade',
    personal: 'gold',
    effective: 'gold'
  });
  assert.equal(memoryOnly.setPersonal('f', 'u', null), true);
  assert.deepEqual(memoryOnly.read('f', 'u'), {
    family: 'jade',
    personal: null,
    effective: 'jade'
  });
  memoryOnly.reset();
  assert.deepEqual(memoryOnly.read('f', 'u'), DEFAULTS);

  const broken = {
    get length() {
      throw new Error('blocked');
    },
    key() {
      throw new Error('blocked');
    },
    getItem() {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('blocked');
    },
    removeItem() {
      throw new Error('blocked');
    }
  };
  const fallback = create(broken);
  assert.equal(fallback.setFamily('f', 'owner', 'night'), true);
  assert.equal(fallback.setPersonal('f', 'u', 'song'), true);
  assert.deepEqual(fallback.read('f', 'u'), {
    family: 'night',
    personal: 'song',
    effective: 'song'
  });
  assert.equal(fallback.setPersonal('f', 'u', null), true);
  assert.deepEqual(fallback.read('f', 'u'), {
    family: 'night',
    personal: null,
    effective: 'night'
  });
  fallback.reset();
  assert.deepEqual(fallback.read('f', 'u'), DEFAULTS);
});

test('写入失败时合法 set 仍成功并使用内存', () => {
  const base = createStorage();
  const storage = {
    get length() {
      return base.length;
    },
    key(index) {
      return base.key(index);
    },
    getItem(key) {
      return base.getItem(key);
    },
    setItem() {
      throw new Error('quota');
    },
    removeItem(key) {
      return base.removeItem(key);
    }
  };
  const prefs = create(storage);

  assert.equal(prefs.setFamily('f', 'owner', 'gold'), true);
  assert.equal(prefs.setPersonal('f', 'u', 'jade'), true);
  assert.deepEqual(prefs.read('f', 'u'), {
    family: 'gold',
    personal: 'jade',
    effective: 'jade'
  });
  assert.equal(base.length, 0);

  assert.equal(prefs.setPersonal('f', 'u', null), true);
  assert.deepEqual(prefs.read('f', 'u'), {
    family: 'gold',
    personal: null,
    effective: 'gold'
  });
});

test('清除偏好或后续读取遇到存储异常时回退内存', () => {
  const storage = createStorage();
  const prefs = create(storage);
  assert.equal(prefs.setPersonal('f', 'u', 'jade'), true);

  storage.removeItem = () => {
    throw new Error('denied');
  };
  assert.equal(prefs.setPersonal('f', 'u', null), true);
  assert.deepEqual(prefs.read('f', 'u'), DEFAULTS);

  const mirroredStorage = createStorage();
  const mirrored = create(mirroredStorage);
  assert.equal(mirrored.setFamily('f', 'owner', 'jade'), true);
  assert.equal(mirrored.setPersonal('f', 'u', 'gold'), true);
  mirroredStorage.getItem = () => {
    throw new Error('blocked');
  };
  assert.deepEqual(mirrored.read('f', 'u'), {
    family: 'jade',
    personal: 'gold',
    effective: 'gold'
  });
});

test('非法缓存值按默认处理', () => {
  const familyStorage = createStorage();
  const familyWriter = create(familyStorage);
  assert.equal(familyWriter.setFamily('f', 'owner', 'gold'), true);
  familyStorage.setItem(familyStorage.keys()[0], 'toString');
  assert.deepEqual(create(familyStorage).read('f', 'u'), DEFAULTS);

  const personalStorage = createStorage();
  const personalWriter = create(personalStorage);
  assert.equal(personalWriter.setFamily('f', 'owner', 'gold'), true);
  const familyKey = personalStorage.keys()[0];
  assert.equal(personalWriter.setPersonal('f', 'u', 'night'), true);
  const personalKey = personalStorage.keys().find((key) => key !== familyKey);
  assert.ok(personalKey);
  personalStorage.setItem(personalKey, 'original');
  assert.deepEqual(create(personalStorage).read('f', 'u'), {
    family: 'gold',
    personal: null,
    effective: 'gold'
  });
});

test('新实例可从 Storage 重新加载偏好', () => {
  const storage = createStorage();
  const first = create(storage);
  assert.equal(first.setFamily('f', 'owner', 'gold'), true);
  assert.equal(first.setPersonal('f', 'alice', 'night'), true);

  const second = create(storage);
  assert.deepEqual(second.read('f', 'alice'), {
    family: 'gold',
    personal: 'night',
    effective: 'night'
  });
  assert.deepEqual(second.read('f', 'bob'), {
    family: 'gold',
    personal: null,
    effective: 'gold'
  });

  assert.equal(second.setPersonal('f', 'alice', null), true);
  const third = create(storage);
  assert.deepEqual(third.read('f', 'alice'), {
    family: 'gold',
    personal: null,
    effective: 'gold'
  });
});

test('reset 仅清空模块命名空间并保留其它存储', () => {
  const storage = createStorage();
  storage.setItem('unrelated', 'keep');

  const prefs = create(storage);
  assert.equal(prefs.setFamily('f1', 'owner', 'jade'), true);
  assert.equal(prefs.setFamily('f2', 'owner', 'night'), true);
  assert.equal(prefs.setPersonal('f1', 'alice', 'gold'), true);
  assert.equal(prefs.setPersonal('f2', 'bob', 'song'), true);

  const resetter = create(storage);
  resetter.reset();

  assert.deepEqual(storage.keys(), ['unrelated']);
  assert.equal(storage.getItem('unrelated'), 'keep');
  assert.deepEqual(create(storage).read('f1', 'alice'), DEFAULTS);
  assert.deepEqual(create(storage).read('f2', 'bob'), DEFAULTS);
  assert.deepEqual(prefs.read('f1', 'alice'), DEFAULTS);
});

// Exercise the same settings controller used by the standalone HTML pages.
function settings(storage, family) {
  const source = require('node:fs').readFileSync(require.resolve('./themes.js'), 'utf8');
  const appearance = require('node:vm').runInNewContext(source + '\nAppearance', {
    window: { ThemePrefs: { names, create }, localStorage: storage },
    document: { documentElement: { dataset: {} }, querySelector: () => null }
  });
  appearance.applyFamily(family);
  return appearance;
}

test('个人点选立即写入，返回不撤销，跟随选项清空固定偏好', () => {
  const storage = createStorage();
  const family = { sampleId: 'a', role: '普通成员' };
  const ui = settings(storage, family);
  ui.begin();
  for (const theme of ['paper', 'night', 'jade']) {
    assert.equal(ui.choose(theme), true);
    assert.equal(settings(storage, family).read(family).personal, theme);
  }
  assert.equal(ui.choose('unknown'), false);
  assert.equal(ui.draft.value, 'jade');
  ui.applyFamily(family);
  ui.begin();
  assert.equal(ui.draft.value, 'jade');
  assert.equal(ui.choose('follow'), true);
  assert.deepEqual(settings(storage, family).read(family), DEFAULTS);
});

test('家族预览可取消，确认后保留管理员自己的固定主题', () => {
  const family = { sampleId: 'b', role: '管理员' };
  const ui = settings(createStorage(), family);
  ui.begin();
  ui.choose('paper');
  assert.equal(ui.commit(), false);
  ui.begin('family');
  ui.choose('night');
  assert.equal(ui.read(family).family, 'paper');
  ui.begin('personal');
  ui.begin('family');
  assert.equal(ui.draft.value, 'paper');
  ui.choose('jade');
  assert.equal(ui.commit(), true);
  assert.deepEqual(ui.read(family), {family:'jade', personal:'paper', effective:'paper'});
});

test('普通成员和修谱人不能设置家族默认，预览中失去管理权也不能提交', () => {
  for (const role of ['普通成员', '修谱人']) {
    const family = { sampleId: 'c', role };
    const ui = settings(createStorage(), family);
    ui.begin('family');
    assert.equal(ui.draft, null);
    family.role = '管理员';
    ui.begin('family');
    ui.choose('song');
    family.role = role;
    assert.equal(ui.commit(), false);
    assert.equal(ui.read(family).family, 'paper');
    ui.begin('personal');
    assert.equal(ui.choose('gold'), true);
    assert.equal(ui.read(family).personal, 'gold');
  }
});
