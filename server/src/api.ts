import type {TextReviewer} from './text-review.js'
import {registerReports} from './reports.js'
import {registerPrivacy} from './privacy.js'
import {registerMemories} from './memories.js'
import type {Reviewer} from './memory-review.js'
import {photoAction} from './photo-actions.js'
import {registerUploads,bumpAlbum} from './photo-upload.js'
import {albumPath,resolveOwner,stale,registerPhotos, photoOptions, type PhotoOptions} from './photos.js'
import type { Pool } from 'pg'
import { registerSuccession } from './succession.js'
import { registerReview } from './review.js'
import { registerSuggestions } from './suggestions.js'
import { registerApplications } from './applications.js'
import { registerInvites } from './invites.js'
import { createApp } from './app.js'
import { registerAuth } from './auth.js'
import { object,transaction,registerFamilies } from './families.js'
import { graph } from './graph.js'
import { ready, type Migration } from './schema.js'
import type { IdentityProvider } from './wechat.js'

export function buildApi(pool: Pool, migrations: Migration[], provider: IdentityProvider | null,
  photos: PhotoOptions = photoOptions({},'127.0.0.1'), reviewMemory?:Reviewer, reviewText?:TextReviewer) {
  const app = createApp(() => ready(pool,migrations))
  const authenticate = registerAuth(app,pool,provider)
  const sweep=registerPhotos(app,pool,authenticate,photos)
  registerUploads(app,pool,authenticate,photos,sweep)
  app.post(albumPath+'/manage',async request=>{
    const account=await authenticate(request)
    const {version,action}=object(request.body,['version','action'])
    const result=await transaction(pool,true,async db=>{
      const o=await resolveOwner(db,request,account,true)
      if (version!==o.version) stale()
      await photoAction(db,o.family,o.person,account,action)
      return bumpAlbum(db,o)
    })
    const type=object(action).type
    if (type==='delete' || type==='revoke') await sweep()
    return result
  })
  registerReports(app,pool,authenticate)
  registerPrivacy(app,pool,authenticate,sweep)
  registerMemories(app,pool,authenticate,reviewMemory)
  registerFamilies(app,pool,authenticate,graph,reviewText)
  registerInvites(app,pool,authenticate)
  registerApplications(app,pool,authenticate)
  registerSuggestions(app,pool,authenticate,reviewText)
  registerReview(app,pool,authenticate,reviewText)
  registerSuccession(app,pool,authenticate)
  return app
}
