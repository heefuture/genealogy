import {registerPhotos, photoOptions, type PhotoOptions} from './photos.js'
import type { Pool } from 'pg'
import { registerSuccession } from './succession.js'
import { registerReview } from './review.js'
import { registerSuggestions } from './suggestions.js'
import { registerApplications } from './applications.js'
import { registerInvites } from './invites.js'
import { createApp } from './app.js'
import { registerAuth } from './auth.js'
import { registerFamilies } from './families.js'
import { graph } from './graph.js'
import { ready, type Migration } from './schema.js'
import type { IdentityProvider } from './wechat.js'

export function buildApi(pool: Pool, migrations: Migration[], provider: IdentityProvider | null,
  photos: PhotoOptions = photoOptions({},'127.0.0.1')) {
  const app = createApp(() => ready(pool,migrations))
  const authenticate = registerAuth(app,pool,provider)
  registerPhotos(app,pool,authenticate,photos)
  registerFamilies(app,pool,authenticate,graph)
  registerInvites(app,pool,authenticate)
  registerApplications(app,pool,authenticate)
  registerSuggestions(app,pool,authenticate)
  registerReview(app,pool,authenticate)
  registerSuccession(app,pool,authenticate)
  return app
}
