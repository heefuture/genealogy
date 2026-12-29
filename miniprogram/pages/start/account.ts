import { accountId, isOnline, notifyError, signIn, signOut } from '../../core/session'
import { ask } from '../person/helpers'

// Recreate the entire page stack so no previous account's search, drafts or graph survive.
export async function switchMode() {
  if (isOnline()) {
    if (accountId() && !await ask('退出在线家谱','退出当前登录并返回本机练习。在线家谱仍保存在服务器。','确认退出')) return
    const result = signOut()
    wx.reLaunch({url:'/pages/start/index?local=1'})
    await result.catch(notifyError)
  } else {
    if (!await ask('微信登录','使用微信身份访问在线家谱。练习谱不会上传，退出后可继续本机练习。联调期间请仅使用虚构资料。','登录')) return
    await signIn()
    wx.reLaunch({url:'/pages/start/index'})
  }
}
