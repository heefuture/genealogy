import { Pool } from 'pg'
import { connectionOptions } from './config.js'
import { migrate, readMigrations } from './schema.js'

async function run() {
  const apiUser = process.env.PGUSER
  if (!apiUser || apiUser === process.env.MIGRATION_USER) throw new Error('Expected separate roles')
  const migrations = readMigrations()
  const pool = new Pool(connectionOptions(process.env, 'migrate'))
  try {
    const applied = await migrate(pool, migrations, apiUser)
    console.info(applied.length ? 'Applied: ' + applied.join(', ') : 'Database is current')
  } finally {
    await pool.end()
  }
}

run().catch((error: unknown) => {
  const code = (error as {code?:string}).code
  console.error('Migration failed. Check configuration, database permissions and migration history.',
    typeof code === 'string' && /^[A-Z0-9_]+$/.test(code) ? code : '')
  process.exitCode = 1
})
