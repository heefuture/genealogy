const maxBytes=8*1024*1024
type Picked={tempFilePath:string;size:number}

function pick(count:number) {
  return new Promise<Picked[]>((resolve,reject)=>{
    wx.chooseMedia({
      mediaType:['image'],sourceType:['album','camera'],sizeType:['original'],count,
      success:res=>resolve(res.tempFiles),
      fail:e=>/cancel/i.test(e.errMsg) ? resolve([]) : reject(new Error('无法选择照片，请检查相册或相机权限'))
    })
  })
}

async function prepare(file:Picked) {
  const src=file.tempFilePath
  const info=await new Promise<WechatMiniprogram.GetImageInfoSuccessCallbackResult>((resolve,reject)=>{
    wx.getImageInfo({src,success:resolve,fail:()=>reject(new Error('无法识别照片，请重新选择'))})
  })
  const type=info.type?.toLowerCase()
  if (!['jpg','jpeg','png','webp'].includes(type)) throw new Error('仅支持 JPEG、PNG、WebP 照片')
  if (!(info.width>0 && info.height>0) || Math.max(info.width,info.height)>8192 || info.width*info.height>25_000_000)
    throw new Error('单张照片最多 2500 万像素，最长边不能超过 8192 像素')
  // Keep small originals and transparency intact. The server normalizes every accepted image.
  if (file.size<=1024*1024 || type==='png' || type==='webp') return src
  return new Promise<string>((resolve,reject)=>{
    wx.compressImage({src,quality:85,success:r=>resolve(r.tempFilePath),
      fail:()=>reject(new Error('照片压缩失败，请换一张重试'))})
  })
}

export async function choosePhotos(remaining:number) {
  const count=Math.min(9,remaining)
  if (!Number.isInteger(count) || count<1) throw new Error('每人最多 9 张照片')
  const selected=await pick(count)
  if (selected.length>count) throw new Error('还可添加 '+count+' 张照片')
  for (const f of selected) {
    if (!f.tempFilePath || !Number.isSafeInteger(f.size) || f.size<1) throw new Error('无法读取照片')
    if (f.size>maxBytes) throw new Error('单张照片不能超过 8 MB')
  }
  const paths:string[]=[]
  for (const file of selected) paths.push(await prepare(file))
  return paths
}
