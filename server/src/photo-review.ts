// Optional, operator-provisioned service. There is no built-in third-party destination.
// Only a normalized JPEG leaves this process, never identifiers, raw files or EXIF.
export function reviewService(env:NodeJS.ProcessEnv) {
  const url=new URL(env.PHOTO_REVIEW_URL || '')
  const key=env.PHOTO_REVIEW_TOKEN
  const local=url.protocol==='http:' && url.hostname==='127.0.0.1'
  if ((!local && url.protocol!=='https:') || url.username || url.password || url.search || url.hash ||
    !key || !/^[!-~]{16,512}$/.test(key)) throw new Error('Invalid private reviewer configuration')
  return async (image:Buffer,signal:AbortSignal)=>{
    const result=await fetch(url,{method:'POST',redirect:'error',signal,
      headers:{Authorization:'Bearer '+key,'Content-Type':'image/jpeg','Cache-Control':'no-store'},
      body:new Uint8Array(image)})
    // A gateway's generic 2xx page must never count as approval.
    await result.body?.cancel()
    const verdict=result.headers.get('Photo-Verdict')
    if (result.status!==204 || (verdict!=='allow' && verdict!=='reject')) throw new Error('Invalid review response')
    return verdict==='allow'
  }
}
