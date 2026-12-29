import { resumeSession } from './core/session'

App({
  onShow() { void resumeSession() }
})
