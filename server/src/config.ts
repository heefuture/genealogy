import type { PoolConfig } from 'pg'

type Env = NodeJS.ProcessEnv

function required(env: Env, key: string) {
  const value = env[key]
  if (!value?.trim()) throw new Error('Missing ' + key)
  return value
}

function port(input: string | undefined, fallback: number) {
  if (input === undefined) return fallback
  if (!/^[1-9][0-9]{0,4}$/.test(input) || Number(input) > 65535) throw new Error('Invalid port')
  return Number(input)
}

export function listenOptions(env: Env) {
  return {host: env.HOST?.trim() || '127.0.0.1', port: port(env.PORT, 3000)}
}

export function connectionOptions(env: Env, role: 'api' | 'migrate'): PoolConfig {
  const api = role === 'api'
  return {
    host: env.PGHOST?.trim() || '127.0.0.1',
    port: port(env.PGPORT, 5432),
    database: required(env, 'PGDATABASE'),
    user: required(env, api ? 'PGUSER' : 'MIGRATION_USER'),
    password: required(env, api ? 'PGPASSWORD' : 'MIGRATION_PASSWORD'),
    application_name: 'genealogy-' + role,
    max: api ? 5 : 1,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 2500,
    statement_timeout: api ? 2000 : 60000,
    query_timeout: api ? 3000 : 65000
  }
}
