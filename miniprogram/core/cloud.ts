// The diagnostic is opt-in. It never imports the family store or sends a business payload.
const service = 'genealogy'
const version = 1
const timeoutMs = 10000

export function isCloudDebugger() {
  try {
    return wx.getAccountInfoSync().miniProgram.envVersion === 'develop' &&
      wx.getDeviceInfo().platform === 'devtools'
  } catch { return false }
}

export type ProbeResult = 'ready' | 'invalid' | 'unsupported' | 'unreachable' | 'timeout' | 'context' | 'protocol'
export const descriptions: Record<ProbeResult,string> = {
  ready:'微信调用身份与云函数连接正常。练习谱仍只保存在本机。',
  invalid:'请输入环境 ID，不能使用环境名称、AppID 或网址。',
  unsupported:'当前环境无法使用云开发，请在微信开发者工具的开发版中检查。',
  unreachable:'调用失败。请核对网络、环境与小程序的关联，以及 genealogy 函数是否已部署。',
  timeout:'连接超时，请检查网络后重试。',
  context:'函数未取得微信调用身份。请检查开发者工具登录状态和小程序关联。',
  protocol:'云函数返回内容与当前版本不匹配，请核对部署版本。'
}

export function validEnv(env:string) {
  return /^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/.test(env) && !/^wx[a-z0-9]{16}$/.test(env)
}

function decode(result: unknown): ProbeResult {
  if (!result || typeof result !== 'object') return 'protocol'
  const {version: v, ok, data, code} = result as {
    version?: number; ok?: boolean; data?: { service?: string; status?: string }; code?: string
  }
  if (v !== version) return 'protocol'
  if (ok === false && (code === 'MISSING_WX_CONTEXT' || code === 'CONTEXT_ERROR')) return 'context'
  if (ok === true && data?.service === service && data.status === 'ready') return 'ready'
  return 'protocol'
}

export function createProbe(deadline = timeoutMs) {
  let initialized = false
  return async function check(env: string): Promise<ProbeResult> {
    if (!isCloudDebugger() || !wx.cloud?.init || !wx.cloud.callFunction) return 'unsupported'
    if (!validEnv(env)) return 'invalid'
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      if (!initialized) {
        wx.cloud.init({env, traceUser:false})
        initialized = true
      }
      // Always bind the specific request to the selected environment, even after a retry.
      const call = wx.cloud.callFunction({
        name: service, config:{env}, data:{version, action:'health'}
      }).then(response => decode(response.result))
      const timeout = new Promise<ProbeResult>(resolve => {
        timer = setTimeout(() => resolve('timeout'), deadline)
      })
      return await Promise.race([call, timeout])
    } catch {
      // Do not propagate SDK error strings or traces into the view.
      return 'unreachable'
    } finally {
      if (timer !== undefined) clearTimeout(timer)
    }
  }
}

export const probeCloud = createProbe()
