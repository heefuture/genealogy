// Adapted from prototype/kin-title.js for the mini program JS runtime.
'use strict'

// Each edge describes the NEXT person relative to the preceding one.
function kinStep(step,sex){
 const labels={up:['父亲','母亲','家长'],down:['儿子','女儿','子女'],mate:['丈夫','妻子','配偶']}
 return labels[step][sex==='男'?0:sex==='女'?1:2]
}

// No birth order in this prototype. Do not assign an older/younger title.
function kinTitle(people,path){
 if(!path)return ''
 const {ids,steps}=path
 const sex=ids.map(id=>people[id].sex)
 const choose=(value,m,f,other)=>value==='男'?m:value==='女'?f:other
 const target=sex[sex.length-1]
 const asTarget=(m,f,other)=>choose(target,m,f,other)
 const sibling=asTarget('兄弟','姐妹','兄弟姐妹')
 const code=steps.map(s=>({up:'U',down:'D',mate:'M'})[s]).join('')
 const words=steps.map((s,i)=>kinStep(s,sex[i+1]))
 if(!code)return '我本人'
 if(code.length===1)return words[0]
 if(code==='UD')return sibling
 if(code==='DU')return words[0]+'的另一位家长'
 if(code==='UU'){
  if(sex[1]==='男')return asTarget('祖父','祖母','祖辈')
  if(sex[1]==='女')return asTarget('外祖父','外祖母','外祖辈')
  return '祖辈'
 }
 if(code==='DD'){
  if(sex[1]==='男')return asTarget('孙子','孙女','孙辈')
  if(sex[1]==='女')return asTarget('外孙','外孙女','外孙辈')
  return '孙辈'
 }
 if(/^U+$/.test(code)){
  if(code.length===3||code.length===4){
   const prefix=code.length===3?'曾':'高'
   if(sex.slice(1,-1).every(s=>s==='男'))return prefix+asTarget('祖父','祖母','祖辈')
   return prefix+'祖辈'
  }
  return '上溯'+code.length+'代的祖先'
 }
 if(/^D+$/.test(code)){
  if(code.length===3)return '曾孙辈'
  if(code.length===4)return '玄孙辈'
  return '下传'+code.length+'代的后人'
 }
 if(code==='UUD'){
  if(sex[1]==='男')return asTarget('伯父或叔父','姑母','父亲的兄弟姐妹')
  if(sex[1]==='女')return asTarget('舅父','姨母','母亲的兄弟姐妹')
  return '父母的'+sibling
 }
 if(code==='UDD'){
  if(sex[2]==='男')return asTarget('侄子','侄女','兄弟的子女')
  if(sex[2]==='女')return asTarget('外甥','外甥女','姐妹的子女')
  return '兄弟姐妹的'+words[2]
 }
 if(code==='UUDD'){
  if(sex[1]==='男'&&sex[3]==='男')return '堂'+sibling
  if(sex[1]==='女'||sex[3]==='女')return '表'+sibling
  return '堂表'+sibling
 }
 if(code==='DM'){
  if(sex[1]==='男'&&target==='女')return '儿媳'
  if(sex[1]==='女'&&target==='男')return '女婿'
 }
 if(code==='MU'){
  if(sex[1]==='男')return asTarget('公公','婆婆','丈夫的家长')
  if(sex[1]==='女')return asTarget('岳父','岳母','妻子的家长')
 }
 if(code==='UUDM'){
  if(sex[1]==='男'&&sex[3]==='男'&&target==='女')return '伯母或婶母'
  if(sex[1]==='男'&&sex[3]==='女'&&target==='男')return '姑父'
  if(sex[1]==='女'&&sex[3]==='男'&&target==='女')return '舅母'
  if(sex[1]==='女'&&sex[3]==='女'&&target==='男')return '姨父'
 }
 if(/^U+D+$/.test(code)){
  const up=code.indexOf('D'),down=code.length-up
  if(up===down)return '同辈旁亲'
  if(up===down+1)return '上一辈旁亲'
  if(down===up+1)return '下一辈旁亲'
  return up>down?'旁系长辈':'旁系晚辈'
 }
 // For relations by marriage, describe the known chain without inferring parentage.
 if(code.endsWith('M')){
  const relative=kinTitle(people,{ids:ids.slice(0,-1),steps:steps.slice(0,-1)})
  if(relative.length<10)return relative+'的'+words[words.length-1]
 }
 if(code.startsWith('M')&&code.length<=5){
  return words[0]+'的'+kinTitle(people,{ids:ids.slice(1),steps:steps.slice(1)})
 }
 return words.length<=4?words.join('的'):'经亲属相连的家人'
}
module.exports={kinTitle,kinStep}
