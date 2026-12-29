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
  fs.copyFileSync(path.join(root,'prototype','lu-family.js'),path.join(mini,'assets','lu-family.js'))
  const glyphs = [
    '<rect x="9" y="2" width="6" height="6" rx="1"/><path d="M12 8v4m-7 4v-4h14v4M12 12v4"/><rect x="2.5" y="16" width="5" height="5" rx="1"/><rect x="9.5" y="16" width="5" height="5" rx="1"/><rect x="16.5" y="16" width="5" height="5" rx="1"/>',
    '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M2 7h4M2 12h4M2 17h4M10 8h6m-6 4h6m-6 4h4"/>',
    '<circle cx="12" cy="7.5" r="4.5"/><path d="M4 21a8 7 0 0 1 16 0Z"/>'
  ]
  for(const [theme,colors] of Object.entries(require('../miniprogram/core/colors.js'))) {
    for (const [index,glyph] of glyphs.entries()) {
      for (const on of [true,false]) {
        const stroke=on ? colors.selectedColor : colors.color
        const svg='<svg xmlns="http://www.w3.org/2000/svg" width="81" height="81" viewBox="0 0 24 24" fill="none" stroke="'+stroke+'" stroke-width="'+(on?2.1:1.5)+'" stroke-linecap="round" stroke-linejoin="round">'+glyph+'</svg>'
        await sharp(Buffer.from(svg)).png().toFile(path.join(mini,'assets','tab-'+theme+'-'+index+(on?'-on':'')+'.png'))
      }
    }
  }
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
