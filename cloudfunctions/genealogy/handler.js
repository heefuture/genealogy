'use strict'

// This probe has no data access. Business actions must check account and family
// membership separately before touching any collection.
const version = 1
const fail = code => ({ version, ok: false, code })

function createHandler(getContext) {
  return async function main(event) {
    if (!event || event.version !== version || event.action !== 'health') {
      return fail('UNSUPPORTED_REQUEST')
    }
    try {
      // Never trust event.userInfo, OPENID or a claimed role in the payload.
      const { OPENID, APPID } = getContext() || {}
      if (typeof APPID !== 'string' || !APPID.trim() || typeof OPENID !== 'string' || !OPENID.trim()) {
        return fail('MISSING_WX_CONTEXT')
      }
      return { version, ok: true, data: { service: 'genealogy', status: 'ready' } }
    } catch {
      // Avoid reflecting credentials, stack traces and request bodies.
      return fail('CONTEXT_ERROR')
    }
  }
}

module.exports = { createHandler }
