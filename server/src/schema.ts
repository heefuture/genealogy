import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { escapeIdentifier, type Pool } from 'pg'

const tables = ['users','sessions','content_reports','privacy_requests','privacy_codes','memory_editions','memory_feedback','invitations','issues','issue_revisions','ownership_transfers','families','family_members','persons','photo_batches','person_photos','photo_scope_events','relations','operation_logs','request_records']

export type Migration = { version: string; checksum: string; sql: string }
type Applied = Pick<Migration, 'version' | 'checksum'>

export function readMigrations(dir = fileURLToPath(new URL('../../migrations/', import.meta.url))) {
  const names = readdirSync(dir).filter(n => n.endsWith('.sql')).sort()
  if (!names.length) throw new Error('No migrations')
  return names.map((name, i): Migration => {
    const sequence = String(i + 1).padStart(3, '0')
    if (!/^\d{3}_[a-z0-9_]+\.sql$/.test(name) || !name.startsWith(sequence + '_')) {
      throw new Error('Invalid migration sequence: ' + name)
    }
    const sql = readFileSync(join(dir, name), 'utf8').replace(/\r\n/g, '\n')
    if (!sql.trim()) throw new Error('Empty migration')
    return {version:name, sql, checksum:createHash('sha256').update(sql).digest('hex')}
  })
}

export function pending(migrations: Migration[], history: Applied[]) {
  for (const [i, applied] of history.entries()) {
    const expected = migrations[i]
    if (!expected || expected.version !== applied.version || expected.checksum !== applied.checksum) {
      throw new Error('Migration history mismatch')
    }
  }
  return migrations.slice(history.length)
}

const historySql = 'SELECT version, checksum FROM public.schema_migrations ORDER BY version'

// All SQL files run in a single PostgreSQL transaction. Concurrent starts serialize
// on the same transaction-scoped lock before checking the migration ledger.
export async function migrate(pool: Pool, migrations: Migration[], apiUser: string) {
  const db = await pool.connect()
  try {
    await db.query('BEGIN')
    await db.query('SELECT pg_advisory_xact_lock(72318, 41)')
    await db.query(`CREATE TABLE IF NOT EXISTS public.schema_migrations (
      version text PRIMARY KEY,
      checksum text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`)
    const todo = pending(migrations, (await db.query<Applied>(historySql)).rows)
    for (const step of todo) {
      await db.query(step.sql)
      await db.query('INSERT INTO public.schema_migrations (version, checksum) VALUES ($1, $2)',
        [step.version, step.checksum])
    }
    // Data privileges are granted separately in each migration.
    await db.query('GRANT SELECT ON public.schema_migrations TO ' + escapeIdentifier(apiUser))
    await db.query('COMMIT')
    return todo.map(step => step.version)
  } catch (error) {
    await db.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    db.release()
  }
}

export async function ready(pool: Pool, migrations: Migration[]) {
  const result = await pool.query<Applied & { complete:boolean }>(
    `SELECT version, checksum,
      (SELECT count(*) FROM pg_catalog.pg_tables
       WHERE schemaname = 'public' AND tablename = ANY($1::text[])) = $2 AS complete
     FROM public.schema_migrations ORDER BY version`, [tables, tables.length])
  return result.rows[0]?.complete === true && pending(migrations, result.rows).length === 0
}
