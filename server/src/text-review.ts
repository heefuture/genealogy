export type TextInput = { kind: 'family' | 'person' | 'suggestion'; fields: Record<string, string> }
export type TextReviewer = (input: TextInput, signal: AbortSignal) => Promise<boolean>
const err = () => new Error('Text review unavailable')
const local = (host: string) => host === '127.0.0.1'
function parseUrl(raw?: string): URL {
  if (!raw || /[\s\u0000-\u001F\u007F]/.test(raw) || /[?#]/.test(raw)) throw err()
  let u: URL
  try { u = new URL(raw) } catch { throw err() }
  const auth = /^[a-z]+:\/\/([^/\\]+)/i.exec(raw)?.[1]
  if (!auth || raw.includes('\\') || auth.includes('@') || u.username || u.password) throw err()
  if (u.protocol === 'https:' && u.hostname) return u
  if (u.protocol === 'http:' && u.hostname === '127.0.0.1' && /^127\.0\.0\.1(?::\d{1,5})?$/.test(auth)) return u
  throw err()
}
const token = (raw?: string) => {
  if (!raw || raw.length < 16 || raw.length > 512 || !/^[\x21-\x7E]+$/.test(raw)) throw err()
  return raw
}
function service(rawUrl?: string, rawToken?: string): TextReviewer {
  const url = parseUrl(rawUrl), tok = token(rawToken)
  return async (input, signal) => {
    let res: Awaited<ReturnType<typeof fetch>>
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tok}`, 'Cache-Control': 'no-store', 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
        redirect: 'error',
        signal,
      })
    } catch { throw err() }
    const ok = res.status === 204 ? res.headers.get('Text-Verdict') : null
    try { await res.body?.cancel() } catch {}
    if (ok === 'allow') return true
    if (ok === 'reject') return false
    throw err()
  }
}
export function textReviewer(env: NodeJS.ProcessEnv, host: string): TextReviewer | undefined {
  const mode = env.TEXT_REVIEW || 'disabled'
  if (mode === 'disabled') return undefined
  if (mode === 'local-fixtures') {
    if (env.NODE_ENV?.trim().toLowerCase() === 'production' || !local(host)) throw err()
    return async (input) => !Object.values(input.fields).some((v) => v.includes('测试拒绝'))
  }
  if (mode === 'service') return service(env.TEXT_REVIEW_URL, env.TEXT_REVIEW_TOKEN)
  throw err()
}
const zw = /[\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/gu
const sp = /\p{Zs}/gu
const strip = /[.()‐-―−-]/g
const ctrl = /[\p{Cc}\u2028\u2029]/u
const digits = /\p{Nd}{11,}/u
const email = /[\p{L}\p{N}!#$%&'*+/=?^_`{|}~-]+@[\p{L}\p{N}-]+/u
const blocked = (input: TextInput) => Object.values(input.fields).some((v) => {
  const s = v.normalize('NFKC').replace(zw, '').replace(sp, '').replace(strip, '')
  return ctrl.test(s.replace(/\r?\n/g, '')) || digits.test(s.replace(/\s/g, '')) || email.test(s.replace(/\s/g, ''))
})
export async function assessText(
  input: TextInput, review?: TextReviewer, ms = 5000,
): Promise<'passed' | 'failed' | 'timeout' | 'unavailable'> {
  if (blocked(input)) return 'failed'
  if (!review) return 'unavailable'
  const ac = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => { ac.abort(); resolve('timeout') }, ms)
  })
  try {
    const result = Promise.resolve().then(() => review(input, ac.signal))
      .then((ok): 'passed' | 'failed' => ok === true ? 'passed' : 'failed')
    const out: 'passed' | 'failed' | 'timeout' = await Promise.race([result, timeout])
    return out
  } catch {
    ac.abort()
    return 'timeout'
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}
