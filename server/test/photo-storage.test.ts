import {test, type TestContext} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdtemp, readFile, readdir, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import sharp from 'sharp'
import {MAX_PHOTO_BYTES, PhotoStorage} from '../src/photo-storage.js'

async function setup(t: TestContext) {
  const directory = await mkdtemp(join(tmpdir(), 'genealogy-photo-'))
  t.after(() => rm(directory, {recursive:true, force:true}))
  const root = join(directory, 'private')
  return {root, directory, storage:new PhotoStorage(root), key:randomUUID()}
}

const sample = (width = 20, height = 10) =>
  sharp({create:{width, height, channels:4, background:'#99221180'}})

test('JPEG 旋正后等比限长，两个版本都移除 EXIF、ICC、XMP，检查前不写盘', async t => {
  const {directory, storage} = await setup(t)
  const jpeg = await sample(2000, 1000).withMetadata({orientation:6}).jpeg().toBuffer()
  const xmp = Buffer.from('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta xmlns:x="adobe:ns:meta/">example-location</x:xmpmeta>')
  const source = Buffer.concat([jpeg.subarray(0, 2), Buffer.from([255, 225, 0, xmp.length + 2]), xmp, jpeg.subarray(2)])
  const meta = await sharp(source).metadata()
  assert.equal(meta.orientation, 6)
  assert.ok(meta.exif && meta.xmp && meta.icc)
  const {preview, thumb} = await storage.prepare(source)
  assert.deepEqual(await readdir(directory), [])
  for (const [image, edge] of [[preview, 1600], [thumb, 240]] as const) {
    const info = await sharp(image).metadata()
    assert.deepEqual([info.format, info.width, info.height], ['jpeg', edge / 2, edge])
    assert.ok(!info.exif && !info.orientation && !info.xmp && !info.icc)
  }
})

test('静态 PNG 和 WebP 均转 JPEG，透明背景铺白且小尺寸不放大', async t => {
  const {storage} = await setup(t)
  for (const image of [await sample().png().toBuffer(), await sample().webp().toBuffer()]) {
    const images = await storage.prepare(image)
    for (const result of Object.values(images)) {
      const meta = await sharp(result).metadata()
      assert.deepEqual([meta.format, meta.width, meta.height, meta.hasAlpha], ['jpeg', 20, 10, false])
      assert.ok((await sharp(result).raw().toBuffer())[2]! > 100)
    }
  }
})

test('拒绝伪造、截断、动画、超长边、超像素和超 8 MB 的文件', async t => {
  const {storage, directory} = await setup(t)
  // Two synthetic 1x1 frames (red, green) encoded as lossless animated WebP.
  const animation = Buffer.from('UklGRoQAAABXRUJQVlA4WAoAAAACAAAAAAAAAAAAQU5JTQYAAAD/////AABBTk1GKA' +
    'AAAAAAAAAAAAAAAAAAAGQAAAJWUDhMDwAAAC8AAAAABxD9j/4HIqL/AQBBTk1GKAAAAAAAAAAAAAAAAAAAAGQAAABWUDhMDwAAAC8AAAAAB9D/iP4HIqL/AQA=', 'base64')
  assert.equal((await sharp(animation).metadata()).pages, 2)
  const png = await sample().png().toBuffer()
  const apng = Buffer.concat([png.subarray(0, 33), Buffer.from('000000086163544c0000000200000000f38d9370', 'hex'), png.subarray(33)])
  const jpeg = await sample().jpeg().toBuffer()
  for (const image of [Buffer.alloc(0), Buffer.from('<svg></svg>'), await sample().gif().toBuffer(),
    animation, apng, jpeg.subarray(0, -8), png.subarray(0, -1), Buffer.from('ffd8ff00000000000000ffd9', 'hex')]) {
    await assert.rejects(storage.prepare(image), {statusCode:400, code:'INVALID_PHOTO'})
  }
  await assert.rejects(storage.prepare(await sample(8193, 1).png().toBuffer()), {code:'PHOTO_DIMENSIONS'})
  const huge = Buffer.from(jpeg)
  const marker = huge.indexOf(Buffer.from([255, 192]))
  assert.notEqual(marker, -1)
  huge.writeUInt16BE(5001, marker + 5)
  huge.writeUInt16BE(5001, marker + 7)
  await assert.rejects(storage.prepare(huge), {statusCode:400})
  await assert.rejects(storage.prepare(Buffer.alloc(MAX_PHOTO_BYTES + 1)), {statusCode:413, code:'PHOTO_TOO_LARGE'})
  assert.deepEqual(await readdir(directory), [])
})

test('对象只接受服务端 UUID 和已知尺寸，禁止覆盖，重复撤回不残留文件', async t => {
  const {storage, root, key} = await setup(t)
  const images = await storage.prepare(await sample().jpeg().toBuffer())
  await storage.remove(key)
  await storage.put(key, images)
  await assert.rejects(storage.put(key, {preview:Buffer.alloc(1), thumb:Buffer.alloc(1)}), {code:'EEXIST'})
  await assert.rejects(storage.read(key, '../preview' as 'preview'), {statusCode:404})
  for (const id of ['../' + key, '..\\' + key, key + '/foo', '', key + '\0']) {
    await assert.rejects(storage.put(id, images), {statusCode:404})
    await assert.rejects(storage.remove(id), {statusCode:404})
    await assert.rejects(storage.read(id, 'thumb'), {statusCode:404})
  }
  assert.deepEqual(await storage.read(key, 'preview'), images.preview)
  assert.deepEqual(await storage.read(key, 'thumb'), images.thumb)
  await storage.remove(key)
  await storage.remove(key)
  assert.deepEqual(await readdir(root), [])
  await assert.rejects(storage.read(key, 'preview'), {statusCode:404})
})

test('第二个文件写入冲突只清理本次新建的文件', async t => {
  const {storage, root, key} = await setup(t)
  const images = await storage.prepare(await sample().png().toBuffer())
  await storage.put(key, images)
  await storage.remove(key)
  const name = key + '.thumb.jpg'
  await writeFile(join(root, name), 'existing')
  await assert.rejects(storage.put(key, images), {code:'EEXIST'})
  assert.deepEqual(await readdir(root), [name])
  assert.equal(await readFile(join(root, name), 'utf8'), 'existing')
})
