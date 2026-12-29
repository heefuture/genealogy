const fs = require('node:fs')
const path = require('node:path')
const sharp = require('sharp')
const esbuild = require('esbuild')
const root = path.resolve(__dirname,'..')
const mini = path.join(root,'miniprogram')
const td = path.dirname(require.resolve('tdesign-miniprogram/package.json'))
const source = path.join(td,'miniprogram_dist')
const dest = path.join(mini,'miniprogram_npm','tdesign-miniprogram')
async function build() {
  fs.mkdirSync(path.join(mini,'assets'),{recursive:true})
  for(const name of ['land','landscapes']) {
    await sharp(path.join(root,'prototype',name+'.png')).resize({width:1080,withoutEnlargement:true})
      .jpeg({quality:85,mozjpeg:true}).toFile(path.join(mini,'assets',name+'.jpg'))
  }
  fs.mkdirSync(dest,{recursive:true})
  fs.copyFileSync(path.join(td,'LICENSE'),path.join(dest,'LICENSE'))
  // Only the component's runtime files and transitive imports are packaged.
  const copied = new Set()
  function copy(file) {
    if(copied.has(file)) return
    copied.add(file)
    const from=path.join(source,file), to=path.join(dest,file)
    if(!from.startsWith(source+path.sep)) throw Error('Unexpected component path')
    fs.mkdirSync(path.dirname(to),{recursive:true})
    fs.copyFileSync(from,to)
    const content=fs.readFileSync(from,'utf8')
    for(const match of content.matchAll(/(?:@import\s*|src=)["']([^"']+\.(?:wxs|wxml|wxss))["']/g)) {
      copy(path.join(path.dirname(file),match[1]))
    }
  }
  for(const name of ['loading']){
    const entry=path.join(name,name)
    for(const ext of ['.json','.wxml','.wxss'])copy(entry+ext)
    await esbuild.build({entryPoints:[path.join(source,entry+'.js')],bundle:true,format:'cjs',
      target:'es2017',platform:'neutral',mainFields:['module','main'],minify:true,outfile:path.join(dest,entry+'.js')})
  }
}
build().catch(e=>{console.error(e);process.exitCode=1})
