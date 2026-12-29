import type { Pool } from 'pg'
import { createApp } from './app.js'
import { registerAuth } from './auth.js'
import { ready, type Migration } from './schema.js'
import type { IdentityProvider } from './wechat.js'

export function buildApi(pool: Pool, migrations: Migration[], provider: IdentityProvider | null) {
  const app = createApp(() => ready(pool,migrations))
  registerAuth(app,pool,provider)
  return app
}
