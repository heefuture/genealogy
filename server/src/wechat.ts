import { ApiError } from './errors.js'

export interface IdentityProvider {
  appId: string
  exchange(code: string): Promise<string>
}

const unavailable = () => new ApiError(502, 'WECHAT_UNAVAILABLE', '微信登录暂不可用，请稍后重试')

// The production entry point always uses the official HTTPS endpoint.
// A test can inject a transport, never an identity from the request body.
export function wechat(env: NodeJS.ProcessEnv, send = fetch): IdentityProvider | null {
  const appId = env.WECHAT_APP_ID?.trim()
  const secret = env.WECHAT_APP_SECRET?.trim()
  if (!appId && !secret) return null
  if (!appId || !/^wx[a-z0-9]{16}$/.test(appId) || !secret) {
    throw new Error('Incomplete WeChat configuration')
  }
  return {
    appId,
    async exchange(code) {
      const url = new URL('https://api.weixin.qq.com/sns/jscode2session')
      url.search = new URLSearchParams({appid:appId, secret, js_code:code, grant_type:'authorization_code'}).toString()
      let data: unknown
      try {
        const result = await send(url, {redirect:'error', signal:AbortSignal.timeout(5000)})
        if (!result.ok) throw unavailable()
        data = await result.json()
      } catch {
        // Transport errors can include the entire URL with the application secret.
        throw unavailable()
      }
      if (!data || typeof data !== 'object') throw unavailable()
      const {errcode, openid, session_key} = data as Record<string,unknown>
      if (errcode === 40029 || errcode === 40163 || errcode === 40226) {
        throw new ApiError(401, 'LOGIN_REJECTED', '登录凭证无效，请重新发起微信登录')
      }
      if (errcode === 45011) throw new ApiError(429, 'LOGIN_LIMIT', '登录过于频繁，请稍后再试')
      if ((errcode !== undefined && errcode !== 0) ||
          typeof openid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(openid) ||
          typeof session_key !== 'string' || !session_key) throw unavailable()
      return openid
    }
  }
}
