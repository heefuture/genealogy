const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const compiler = require('miniprogram-compiler')
const root = path.resolve(__dirname,'..','miniprogram')
const read = file => fs.readFileSync(path.join(root,file),'utf8')
const json = file => JSON.parse(read(file+'.json'))
const app = json('app')
const templates = new Set()
const tabs = (app.tabBar?.list || []).map(entry=>entry.pagePath)
for (const entry of app.tabBar?.list || []) {
  read(entry.iconPath)
  read(entry.selectedIconPath)
}
for (const tab of tabs) assert(app.pages.includes(tab), '未注册的 tab '+tab)
function inspect(stem,page) {
  const file = stem + '.wxml'
  if(templates.has(file))return
  templates.add(file)
  const template = read(file)
  const config = json(stem)
  const source = read(stem + (page ? '.ts' : '.js'))
  read(stem + '.wxss')
  for(const target of Object.values(config.usingComponents || {})){
    const base=target.startsWith('/') ? target.slice(1) : path.posix.join(path.posix.dirname(stem),target)
    inspect(base,false)
  }
  if(!page)return
  for(const [,event] of template.matchAll(/\b(?:bind|catch):?\w+\s*=\s*["'](\w+)["']/g)) {
    assert(new RegExp('\\b'+event+'\\s*\\(').test(source), file+' 缺少事件处理 '+event)
  }
  for(const [,route] of source.matchAll(/['"]\/(pages\/[\w-]+\/index)/g)){
    assert(app.pages.includes(route),stem+' 未注册跳转目标 '+route)
  }
  for(const [,asset] of template.matchAll(/src="\/(assets\/[^"{]+)"/g)) read(asset)
}
for(const route of app.pages)inspect(route,true)
const wxml = compiler.wxmlToJs(root,{wxmlList:[...templates],maxBuffer:8*1024*1024})
// WXSS includes utility stylesheets that have no matching page or component JSON.
const wxss = compiler.wxssToJs(root,{maxBuffer:8*1024*1024})
assert(wxml.includes('$gwx') && wxss.includes('wxssMap'))
console.log('已检查 '+app.pages.length+' 个页面，WXML 和 WXSS 离线编译通过')
