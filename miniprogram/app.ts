import { clearPreviews } from './core/photos'
import { resumeSession } from './core/session'

App({
  onLaunch() { clearPreviews() },
  onShow() { void resumeSession() }
})
