import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const manual={
  category:'账号类目与平台核验',privacy:'隐私指引、告知与独立投诉渠道',network:'备案、HTTPS 与微信域名配置',
  wechat:'真实微信登录、分享及多设备撤权',moderation:'文字、家族记忆及照片审核实测',
  restore:'目标环境备份、私有照片卷、清理及隔离恢复',server:'Ubuntu 部署、持久化与重启',
  accessibility:'小屏、大字、读屏、手势及五主题',alerts:'容量和费用告警'
}
const devices=['android','iphone']
const shapes=['regular','wide']
const valid=n=>Number.isFinite(n)&&n>=0

// Quantities and prices must come from the same monthly estimate. Do not invent
// a provider rate, or equate a missing measurement with a free service.
export function estimate(c){
  if(!c||typeof c!=='object'||Array.isArray(c))return null
  const keys=['fixed','trafficGB','includedGB','trafficRate','storageGB','storageRate','backupGB',
    'backupRate','textCalls','textPerThousand','photoCalls','photoPerThousand','budget']
  if(keys.some(k=>!Object.hasOwn(c,k)||!valid(c[k]))||!Number.isInteger(c.textCalls)||
    !Number.isInteger(c.photoCalls)||!c.budget)return null
  const total=c.fixed+Math.max(0,c.trafficGB-c.includedGB)*c.trafficRate+c.storageGB*c.storageRate+
    c.backupGB*c.backupRate+(c.textCalls*c.textPerThousand+c.photoCalls*c.photoPerThousand)/1000
  if(!Number.isSafeInteger(Math.round(total*100)))return null
  return {monthly:Math.round(total*100)/100,over:total>c.budget}
}

export function inspect(evidence,origin){
  const pending=[]
  // Only use the literal value bundled into the client. Never echo a configured URL or a secret.
  if(!/^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}(?::[1-9]\d{0,4})?\/?$/i.test(origin)||
    /\.(?:invalid|test|example|local)(?=[:/]|$)/i.test(origin)||Number(origin.match(/:(\d+)\/?$/)?.[1]||443)>65535)
    pending.push('正式小程序 HTTPS 地址')
  for(const [key,label] of Object.entries(manual))if(evidence?.checks?.[key]!==true)pending.push(label)
  const performance=[]
  for(const device of devices)for(const shape of shapes){
    const data=evidence?.[device]?.[shape]
    const values=data?.hotMs
    const measured=Array.isArray(values)&&values.length===30&&values.every(n=>valid(n)&&n>0)
    const fast=measured?values.filter(ms=>ms<1000).length:null
    const cold=valid(data?.coldMs)&&data.coldMs>0?data.coldMs:null
    const sample=device+' '+shape
    if(!cold||fast===null||fast<29)pending.push(sample+' 冷启动及 30 次热切换')
    performance.push({sample,cold,fast})
  }
  const cost=estimate(evidence?.monthlyCny)
  if(!cost||cost.over)pending.push(cost?'估算超出月预算':'月用量、单价与预算')
  return {performance,cost,pending}
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const args=process.argv.slice(2)
    const strict=args.includes('--strict')
    const files=args.filter(a=>a!=='--strict')
    if(files.length>1)throw Error()
    const file=files[0]||new URL('../docs/上线验收.example.json',import.meta.url)
    const evidence=JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''))
    const config=readFileSync(new URL('../miniprogram/core/api-config.ts',import.meta.url),'utf8')
    const origin=config.match(/^export const API_ORIGIN(?:\s*:\s*string)?\s*=\s*['"]([^'"]*)['"]\s*;?\s*$/m)?.[1]||''
    const result=inspect(evidence,origin)
    console.log('本地验收清单 · 人工记录仅用于复核，不连接平台')
    for(const {sample,cold,fast} of result.performance)console.log(sample,'冷启动',cold===null?'待测':cold+' ms',
      '热切换低于一秒',fast===null?'待测':fast+'/30')
    console.log('月费用估算',result.cost?result.cost.monthly.toFixed(2)+' 元':'缺少用量或单价')
    for(const item of result.pending)console.log('待核对 · '+item)
    console.log(result.pending.length?'未满足项 '+result.pending.length:'记录齐全，仍需人工决定是否发布')
    if(strict&&result.pending.length)process.exitCode=2
  }catch{
    console.error('无法读取验收记录或客户端配置，请使用合成模板格式')
    process.exitCode=1
  }
}
