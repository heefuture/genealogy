import { Pool } from 'pg'
import { memoryReviewer } from './memory-review.js'
import { photoOptions } from './photos.js'
import { buildApi } from './api.js'
import { wechat } from './wechat.js'
import { connectionOptions, listenOptions } from './config.js'
import { readMigrations } from './schema.js'

import {textReviewer} from './text-review.js'

async function start() {
  const address = listenOptions(process.env)
  const migrations = readMigrations()
  const pool = new Pool(connectionOptions(process.env, 'api'))
  pool.on('error', () => console.warn('Database connection lost'))
  const app = buildApi(pool, migrations, wechat(process.env), photoOptions(process.env,address.host),
    memoryReviewer(process.env,address.host),textReviewer(process.env,address.host))
  app.addHook('onClose', async () => pool.end())
  try {
    const url = await app.listen(address)
    console.info('Genealogy API listening on ' + url)
  } catch (error) {
    await app.close()
    throw error
  }
  const stop = () => {
    void app.close().catch(() => { process.exitCode = 1 })
  }
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
}

start().catch(() => {
  console.error('API failed to start. Check port, WeChat and database settings and migration files.')
  process.exitCode = 1
})
