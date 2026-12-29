(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ThemePrefs = factory();
  }
}(typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  const names = Object.freeze({
    paper: '暖宣纸',
    jade: '青山黛',
    song: '宋韵雅白',
    gold: '朱砂鎏金',
    night: '水墨玄青'
  });

  const DEFAULT_THEME = 'paper';
  const KEY_PREFIX = 'wx-family-tree:theme-prefs:v1:';
  const FAMILY_PREFIX = KEY_PREFIX + 'family:';
  const PERSONAL_PREFIX = KEY_PREFIX + 'personal:';
  const VALID_THEMES = new Set(Object.keys(names));

  function isValidId(value) {
    return typeof value === 'string' && value.trim() !== '';
  }

  function isValidTheme(value) {
    return typeof value === 'string' && VALID_THEMES.has(value);
  }

  function familyKey(familyId) {
    return FAMILY_PREFIX + JSON.stringify(familyId);
  }

  function personalKey(familyId, accountId) {
    return PERSONAL_PREFIX + JSON.stringify([familyId, accountId]);
  }

  function isOwnKey(key) {
    return typeof key === 'string' && key.indexOf(KEY_PREFIX) === 0;
  }

  function create(storage) {
    const canUseStorage = storage !== null &&
      (typeof storage === 'object' || typeof storage === 'function');
    const memory = new Map();
    let storageUnavailable = !canUseStorage;

    function readRaw(key) {
      if (!storageUnavailable) {
        try {
          if (typeof storage.getItem === 'function') {
            const stored = storage.getItem(key);
            if (typeof stored === 'string') {
              memory.set(key, stored);
              return stored;
            }
            memory.delete(key);
            return undefined;
          }
          storageUnavailable = true;
        } catch (error) {
          storageUnavailable = true;
        }
      }
      return memory.get(key);
    }

    function writeRaw(key, value) {
      memory.set(key, value);
      if (storageUnavailable) {
        return;
      }
      try {
        if (typeof storage.setItem === 'function') {
          storage.setItem(key, value);
        } else {
          storageUnavailable = true;
        }
      } catch (error) {
        storageUnavailable = true;
      }
    }

    function removeRaw(key) {
      memory.delete(key);
      if (!canUseStorage) {
        return;
      }
      try {
        if (typeof storage.removeItem === 'function') {
          storage.removeItem(key);
        } else {
          storageUnavailable = true;
        }
      } catch (error) {
        storageUnavailable = true;
      }
    }

    function read(familyId, accountId) {
      const hasFamily = isValidId(familyId);
      let family = DEFAULT_THEME;
      if (hasFamily) {
        const storedFamily = readRaw(familyKey(familyId));
        if (isValidTheme(storedFamily)) {
          family = storedFamily;
        }
      }

      let personal = null;
      if (hasFamily && isValidId(accountId)) {
        const storedPersonal = readRaw(personalKey(familyId, accountId));
        if (isValidTheme(storedPersonal)) {
          personal = storedPersonal;
        }
      }

      return {
        family,
        personal,
        effective: personal === null ? family : personal
      };
    }

    function setFamily(familyId, role, theme) {
      if (role !== 'owner' || !isValidId(familyId) || !isValidTheme(theme)) {
        return false;
      }
      writeRaw(familyKey(familyId), theme);
      return true;
    }

    function setPersonal(familyId, accountId, theme) {
      if (!isValidId(familyId) || !isValidId(accountId)) {
        return false;
      }
      const key = personalKey(familyId, accountId);
      if (theme === null) {
        removeRaw(key);
        return true;
      }
      if (!isValidTheme(theme)) {
        return false;
      }
      writeRaw(key, theme);
      return true;
    }

    function collectStorageKeys(keys) {
      if (!canUseStorage) {
        return;
      }
      try {
        if (typeof storage.key === 'function') {
          const length = Number(storage.length);
          if (Number.isFinite(length) && length > 0) {
            for (let index = 0; index < length; index += 1) {
              const key = storage.key(index);
              if (isOwnKey(key)) {
                keys.add(key);
              }
            }
          }
        }
      } catch (error) {
        // 枚举失败时继续使用内存记录。
      }
      try {
        for (const key of Object.keys(storage)) {
          if (isOwnKey(key)) {
            keys.add(key);
          }
        }
      } catch (error) {
        // 忽略无法枚举的存储实现。
      }
    }

    function reset() {
      const keys = new Set(memory.keys());
      collectStorageKeys(keys);
      memory.clear();
      if (!canUseStorage) {
        return;
      }
      for (const key of keys) {
        if (!isOwnKey(key)) {
          continue;
        }
        try {
          if (typeof storage.removeItem === 'function') {
            storage.removeItem(key);
          } else {
            storageUnavailable = true;
          }
        } catch (error) {
          storageUnavailable = true;
        }
      }
    }

    return { read, setFamily, setPersonal, reset };
  }

  return { names, create };
}));
