// Run with node prototype/build.js to refresh the standalone demos.
const fs=require('node:fs')
const path=require('node:path')
const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8')
const image=name=>'data:image/png;base64,'+fs.readFileSync(path.join(__dirname,name)).toString('base64')
for(const [entry,out] of [['index','交互原型'],['compare','风格对比']]){
 const html=read(entry+'.html')
  .replace(/<link rel="stylesheet" href="([\w-]+\.css)">/g,(_,file)=>{
   const css=read(file)
    .replace(/url\(([\w-]+\.png)\)/g,(_,name)=>'url('+image(name)+')')
   return '<style>'+css+'</style>'
  })
  .replace('src="compare.png"',()=>'src="'+image('compare.png')+'"')
  .replace(/<script src="([\w-]+\.js)"><\/script>/g,(_,file)=>'<script>'+read(file)+'</script>')
 fs.writeFileSync(path.join(__dirname,'..','云谱-'+out+'.html'),html)
 if(entry==='index'){
  const direct=html.replace('<body>','<body data-preview="lu">').replace('家谱小程序体验','陆氏家谱 · 七代百人')
  fs.writeFileSync(path.join(__dirname,'..','云谱-七代百人家谱.html'),direct)
 }
}
