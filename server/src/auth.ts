import { createHash, randomBytes } from 'node:crypto'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Pool } from 'pg'
import { ApiError } from './errors.js'
import type { IdentityProvider } from './wechat.js'

const expired = () => new ApiError(401, 'SESSION_EXPIRED', '登录已失效，请重新登录')
const disabled = () => new ApiError(503, 'AUTH_UNAVAILABLE', '服务端尚未配置微信登录')
const digest = (token:string) => createHash('sha256').update(token).digest()
type Row = { account_id:string; expires_at:Date }

function credential(request: FastifyRequest) {
  const match = /^Bearer ([a-zA-Z0-9_-]{43})$/.exec(request.headers.authorization || '')
  if (!match) throw expired()
  return digest(match[1]!)
}

// Bound both requests per source and memory. Do not trust forwarded addresses.
function loginLimiter() {
  const attempts = new Map<string, number>()
  let windowEnd = 0
  return (ip: string) => {
    const now = Date.now()
    if (now >= windowEnd) { attempts.clear(); windowEnd = now + 60000 }
    const count = attempts.get(ip) ?? 0
    if (count >= 30 || (!count && attempts.size >= 4096)) {
      throw new ApiError(429,'LOGIN_LIMIT','登录过于频繁，请稍后再试')
    }
    attempts.set(ip,count+1)
  }
}

export function registerAuth(app: FastifyInstance, pool: Pool, provider: IdentityProvider | null) {
  const limit = loginLimiter()
  app.post('/v1/auth/wechat', async request => {
    if (!provider) throw disabled()
    limit(request.ip)
    const body = request.body as {code?: unknown} | null
    if (!body || typeof body.code !== 'string' || !/^[\x21-\x7e]{1,256}$/.test(body.code)
        || Object.keys(body).length !== 1) {
      throw new ApiError(400, 'INVALID_CODE', '请使用微信登录凭证')
    }
    const openId = await provider.exchange(body.code)
    const token = randomBytes(32).toString('base64url')
    // Upsert and session issuance are atomic, including concurrent first logins.
    const result = await pool.query<Row>(
      `WITH account AS (
         INSERT INTO users (app_id, open_id, last_login_at) VALUES ($1, $2, now())
         ON CONFLICT (app_id, open_id) DO UPDATE SET last_login_at = now()
         RETURNING id
       ), expired AS (
         DELETE FROM sessions WHERE token_hash IN (
           SELECT token_hash FROM sessions WHERE expires_at <= now() ORDER BY expires_at LIMIT 100
         )
       )
       INSERT INTO sessions (account_id, token_hash, expires_at)
       SELECT id, $3, now() + interval '8 hours' FROM account
       RETURNING account_id, expires_at`, [provider.appId,openId,digest(token)])
    const row = result.rows[0]!
    return {accountId:row.account_id, token, expiresAt:row.expires_at.toISOString()}
  })

  async function session(request: FastifyRequest) {
    if (!provider) throw disabled()
    const result = await pool.query<Row>(
      `SELECT s.account_id, s.expires_at FROM sessions s JOIN users u ON u.id=s.account_id
       WHERE s.token_hash=$1 AND s.expires_at > now() AND u.app_id=$2`,
      [credential(request),provider.appId])
    const row = result.rows[0]
    if (!row) throw expired()
    return {accountId:row.account_id, expiresAt:row.expires_at.toISOString()}
  }
  app.get('/v1/auth/session', session)
  app.post('/v1/auth/logout', async (request,reply) => {
    if (!provider) throw disabled()
    await pool.query(
      `DELETE FROM sessions s USING users u
       WHERE s.token_hash=$1 AND s.account_id=u.id AND u.app_id=$2`,
      [credential(request),provider.appId])
    return reply.code(204).send()
  })
  return async (request: FastifyRequest) => (await session(request)).accountId
}
