import {constants} from 'node:fs'
import {lstat, mkdir, open, rm} from 'node:fs/promises'
import {join, parse, resolve} from 'node:path'
import sharp from 'sharp'
import {ApiError} from './errors.js'

export const MAX_PHOTO_BYTES = 8 * 1024 * 1024
const MAX_PIXELS = 25_000_000
const MAX_EDGE = 8192
const png = Buffer.from('89504e470d0a1a0a', 'hex')
const variants = ['preview', 'thumb'] as const
type Size = typeof variants[number]
type Images = Record<Size, Buffer>

function invalid(): never {
  throw new ApiError(400, 'INVALID_PHOTO', '请选择完整的静态 JPEG、PNG 或 WebP 照片')
}

function unavailable(): never {
  throw new ApiError(404, 'PHOTO_UNAVAILABLE', '照片已不可用')
}

// Restrict decoder selection before libvips sees the bytes. Its PNG loader
// reports only the still frame of an APNG, so also check the chunk boundaries.
function formatOf(bytes: Buffer) {
  if (bytes.length < 12) invalid()
  if (bytes.readUIntBE(0, 3) === 0xffd8ff && bytes.readUInt16BE(bytes.length - 2) === 0xffd9) {
    if (bytes.includes(Buffer.from('MPF\0'))) invalid()
    return 'jpeg'
  }
  if (bytes.subarray(0, 8).equals(png)) {
    for (let i = 8; i + 12 <= bytes.length;) {
      const length = bytes.readUInt32BE(i)
      const type = bytes.toString('latin1', i + 4, i + 8)
      i += 12 + length
      if (type === 'acTL' || type === 'fcTL' || type === 'fdAT') invalid()
      if (type === 'IEND' && length === 0 && i === bytes.length) return 'png'
    }
    invalid()
  }
  if (bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.readUInt32LE(4) + 8 === bytes.length &&
      bytes.toString('latin1', 8, 12) === 'WEBP') return 'webp'
  invalid()
}

export class PhotoStorage {
  private readonly root: string

  constructor(root: string) {
    this.root = resolve(root)
    if (!root.trim() || this.root === parse(this.root).root) throw new Error('Invalid photo directory')
  }

  // Keep the untrusted original in memory only. The caller reviews the
  // normalized image before publishing either derivative in the database.
  async prepare(bytes: Buffer): Promise<Images> {
    if (bytes.length > MAX_PHOTO_BYTES) throw new ApiError(413, 'PHOTO_TOO_LARGE', '单张照片不能超过 8 MB')
    const format = formatOf(bytes)
    try {
      const source = sharp(bytes, {failOn:'warning', limitInputPixels:MAX_PIXELS})
      const meta = await source.metadata()
      if (meta.format !== format || (meta.pages ?? 1) !== 1 || meta.delay?.length) invalid()
      if (meta.width > MAX_EDGE || meta.height > MAX_EDGE || meta.width * meta.height > MAX_PIXELS) {
        throw new ApiError(400, 'PHOTO_DIMENSIONS', '照片不能超过 2500 万像素，最长边不能超过 8192 像素')
      }
      const preview = await source.autoOrient().flatten({background:'#ffffff'})
        .resize(1600, 1600, {fit:'inside', withoutEnlargement:true})
        .jpeg({quality:85}).timeout({seconds:8}).toBuffer()
      const thumb = await sharp(preview).resize(240, 240, {fit:'inside', withoutEnlargement:true})
        .jpeg({quality:80}).timeout({seconds:4}).toBuffer()
      return {preview, thumb}
    } catch (error) {
      if (error instanceof ApiError) throw error
      throw new ApiError(400, 'INVALID_PHOTO', '照片无法解码或超出 2500 万像素，请缩小或重新选择')
    }
  }

  private path(key: string, size: Size) {
    if (typeof key !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(key) ||
        !variants.includes(size)) unavailable()
    return join(this.root, key + '.' + size + '.jpg')
  }

  private async directory() {
    try {
      if (!(await lstat(this.root)).isDirectory()) throw new Error('Invalid photo directory')
      return true
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
      throw error
    }
  }

  async put(key: string, images: Images): Promise<void> {
    const files = variants.map(size => ({path:this.path(key, size), bytes:images[size]}))
    await mkdir(this.root, {recursive:true, mode:0o700})
    if (!await this.directory()) throw new Error('Missing photo directory')
    const created: string[] = []
    try {
      for (const file of files) {
        const handle = await open(file.path, 'wx', 0o600)
        created.push(file.path)
        try {
          await handle.writeFile(file.bytes)
        } finally {
          await handle.close()
        }
      }
    } catch (error) {
      // Never delete the conflicting file owned by another operation.
      await Promise.all(created.map(path => rm(path, {force:true})))
      throw error
    }
  }

  async read(key: string, size: Size): Promise<Buffer> {
    const path = this.path(key, size)
    if (!await this.directory()) unavailable()
    try {
      if (!(await lstat(path)).isFile()) unavailable()
      const handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
      try {
        const stat = await handle.stat()
        if (!stat.isFile() || stat.nlink !== 1) unavailable()
        return await handle.readFile()
      } finally {
        await handle.close()
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') unavailable()
      throw error
    }
  }

  async remove(key: string): Promise<void> {
    const files = variants.map(size => this.path(key, size))
    if (await this.directory()) await Promise.all(files.map(path => rm(path, {force:true})))
  }
}
