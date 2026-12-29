// This developer-only probe never imports the family store or an authentication client.
export const localOrigin = 'http://127.0.0.1:3000'
export const descriptions = {
  ready:'API 与数据库均已就绪。练习谱仍只保存在本机。',
  not_ready:'API 已连接，数据库尚未就绪。请检查数据库连接和迁移结果。',
  invalid:'请填写带协议的 IPv4 地址或 HTTPS 域名，端口可选。不要填写路径、参数或账号密码。',
  lan:'真机调试请使用同一局域网内另一台设备的私网 IP，或已配置的 HTTPS 域名。',
  unsupported:'仅开发版可检查连接。',
  unreachable:'连接失败，请核对后端地址、端口转发和微信域名校验设置。',
  timeout:'请求超时，请检查网络和服务状态后重试。',
  protocol:'健康检查响应不匹配，请核对服务地址和 API 版本。'
}
type Result = keyof typeof descriptions

export function developmentTarget() {
  try {
    if (wx.getAccountInfoSync().miniProgram.envVersion !== 'develop') return null
    return wx.getDeviceInfo().platform === 'devtools' ? 'devtools' : 'device'
  } catch { return null }
}

function ipv4(host:string) {
  if (typeof host !== 'string') return null
  const parts = host.split('.')
  return parts.length === 4 && parts.every(p => /^(0|[1-9]\d{0,2})$/.test(p) && Number(p) < 256)
    ? parts.map(Number) : null
}

// No URL or DOM globals are required by the mini program runtime.
export function parseOrigin(value:string) {
  const match = /^(https?):\/\/([a-z0-9.-]+)(?::([1-9]\d{0,4}))?\/?$/.exec(value.trim().toLowerCase())
  if (!match) return null
  const [,scheme,host,port] = match
  if (host.length > 253 || Number(port) > 65535) return null
  const ip = ipv4(host)
  if (ip) {
    const [a,b] = ip
    if (a === 0 || a >= 224 || (a === 127 && host !== '127.0.0.1') || (a === 169 && b === 254)) return null
  } else {
    if (scheme !== 'https' || !/\.[a-z]{2,63}$/.test(host)) return null
    if (!host.split('.').every(s => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(s))) return null
  }
  return { origin:scheme+'://'+host+(port ? ':'+port : ''), ip }
}

// Compare locally only. Never include the device address or mask in a request or storage.
function otherLanDevice(ip:number[], localip:string, netmask:string) {
  const local = ipv4(localip), mask = ipv4(netmask)
  if (!local || !mask || !mask.some(Boolean)) return false
  if (!ip.some((n,i) => n !== local[i])) return false
  return ip.every((n,i) => (n & mask[i]) === (local[i] & mask[i]))
}

function decode(status:number, body:unknown): Result {
  if (!body || typeof body !== 'object') return 'protocol'
  const data = body as {version?: number; service?: string; status?: string}
  if (data.service !== 'genealogy' || data.version !== 1) return 'protocol'
  if (status === 200 && data.status === 'ready') return 'ready'
  if (status === 503 && data.status === 'not_ready') return 'not_ready'
  return 'protocol'
}

export function probeServer(value:string, timeout = 10000): Promise<Result> {
  const target = developmentTarget()
  if (!target) return Promise.resolve('unsupported')
  const address = parseOrigin(value)
  if (!address) return Promise.resolve('invalid')
  const {origin, ip} = address

  return new Promise<Result>(resolve => {
    let settled = false
    let request: WechatMiniprogram.RequestTask | undefined
    const finish = (result:Result) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(result)
    }
    const timer = setTimeout(() => {
      finish('timeout')
      request?.abort()
    }, timeout)
    function send() {
      if (settled) return
      try {
        request = wx.request({
          url: origin+'/health/ready', method:'GET', dataType:'json',
          redirect:'manual', enableCache:false, timeout,
          success: res => finish(decode(res.statusCode,res.data)),
          fail: err => finish(/timeout/i.test(err.errMsg) ? 'timeout' : 'unreachable'),
          complete: () => finish('protocol')
        })
      } catch { finish('unreachable') }
    }
    if (target === 'device' && ip) {
      const [a,b] = ip
      if (!(a === 10 || a === 192 && b === 168 || a === 172 && b >= 16 && b <= 31)) return finish('lan')
      try {
        wx.getLocalIPAddress({
          success: res => otherLanDevice(ip,res.localip,res.netmask) ? send() : finish('lan'),
          fail: () => finish('lan')
        })
      } catch { finish('lan') }
    } else send()
  })
}
