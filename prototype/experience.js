'use strict'

// Synthetic rehearsal data stays within this browser and entry point. Never persist object URLs.
const workspaceKey='yunpu:rehearsal:v3:'+location.pathname
let dirtySheet=false,disabledSave=false,discardAction=null,resetting=false
function persist(){
 if(disabledSave||resetting)return
 try{
  const doc={families,active:page==='welcome'?null:f.sessionId,pending:Members.pending()}
  localStorage.setItem(workspaceKey,JSON.stringify(doc,(key,value)=>{
   if(key==='photos'&&Array.isArray(value))return value.filter(Number.isInteger)
   if(key==='avatar'&&!Number.isInteger(value))return null
   return value
  }))
 }catch{
  disabledSave=true
  toast('无法保存至本机，本次修改仅在页面内有效')
 }
}
function restoreWorkspace(){
 let active
 try{
  const doc=JSON.parse(localStorage.getItem(workspaceKey))
  if(doc){
   for(const item of doc.families){
    const builtIn=item.sampleId&&families.find(g=>g.sampleId===item.sampleId)
    if(builtIn)Object.assign(builtIn,item)
    else families.push(item)
   }
   Members.restore(doc.pending)
   active=families.find(g=>g.sessionId===doc.active)
  }
 }catch{disabledSave=true}
 for(const g of families){Members.init(g);Heritage.init(g)}
 if(!showLu&&!$('#themePicker')){
  const sample=new URLSearchParams(location.search).get('demo')
  if(sample==='lin')f=demo
  else if(active)f=active
  else page='welcome'
 }
 pid=f.focus
}
function resetAll(){
 resetting=true
 try{localStorage.removeItem(workspaceKey)}catch{}
 Appearance.reset()
 location.reload()
}
function removeFamily(g){
 if(!g||g.sampleId)return
 const index=families.indexOf(g)
 if(index===-1)return
 for(const p of g.people)p.photos.forEach(PhotoBox.release)
 families.splice(index,1)
 f=demo
 showWelcome()
}
function familyLabel(g){
 return g===demo?'林氏示例':g===lu?'陆氏示例':g===other?'周氏示例':'家谱 '+esc(g.sessionId.split('-')[1].slice(-6))
}
function activePerson(){
 if(page==='fullTree')return FamilyMap.selection()
 return page==='profile'||page==='photos'?pid:f.focus
}
function matchesPerson(i,query){
 const p=data()[i],needle=query.trim().toLocaleLowerCase()
 return !needle||[p.name,p.alias,p.branch,no(i)].some(text=>text&&text.toLocaleLowerCase().includes(needle))
}
function personContext(i){
 const text=PeopleUI.hint(i)
 return text?'<small class="sub context">'+esc(text)+'</small>':''
}
function graphChanged(){
 childPage=childBatch=0
 if(stack.some(([key])=>key==='fullTree'))FamilyMap.start()
}
function renderTools(){
 const start=page==='welcome'
 const entries=start?
  [['welcome','初次建谱','home'],['family:0','林氏示例','book'],['sampleLu','七代百人谱','tree'],['switch','我的家谱','people']]:
  [['home','家谱首页','tree'],['quick','人物资料','user'],['memory','家族记忆','book'],['appearance','主题换肤','paint'],['me','我的','people'],['welcome','建谱入口','plus']]
 $('#tools').innerHTML='<div class="brand"><span class="seal">谱</span><div><strong>云谱</strong><small>微信小程序原型</small></div></div>'+
  entries.map(([a,label,icon])=>btn(a,ic(icon,19)+label,page===a||a==='quick'&&['photos','profile'].includes(page)?'active':'')).join('')+'<hr>'+btn('reset',ic('reset',16)+'重置体验','reset')
}
function showWelcome(){
 closeSheet();stack=[];historyFocus=[];page='welcome';render()
}
function welcome(){
 main.className='welcome'
 document.documentElement.dataset.theme='paper'
 const saved=families.filter(g=>!g.sampleId)
 main.innerHTML='<header><div class="capsule">'+btn('about',ic('more',21),'','关于原型')+'<i></i>'+btn('switch',ic('ring',21),'','我的家谱')+'</div></header>'+
  '<div class="scroll welcomeBody"><div class="inscription"><h1>云谱<span>家传</span></h1><p>从一位家人，写起一部家史</p></div>'+
  '<div class="landScene"></div><div class="startActions">'+
  primary('create',ic('plus',19)+'创建我的家谱')+btn('join',ic('people',19)+(Members.pending()?'查看加入申请':'受邀加入'),'soft full')+
  (saved.length?btn('switch','继续我的家谱 · '+saved.length+' 份'+arrow,'resume red'):'')+
  '<div class="sampleLinks">'+btn('family:0','浏览林氏示例')+'<i></i>'+btn('sampleLu','七代百人谱'+ic('next',14))+'</div>'+
  '<small>'+(disabledSave?'本次体验无法在本机保存':'本机交互原型 · 请使用虚构资料')+'</small></div></div>'
 renderTools()
}
function journey(){
 if(f.sampleId||!edit()||f.dismissed||!data().length)return ''
 const linked=data().some(p=>p.parents.length||p.mates.length)
 const invited=f.invitations?.length||f.members?.length>1
 const next=!linked?['add:'+f.focus,'为这位家人添加亲属','02']:
  owner()&&!invited?['invite','邀请一位家人来核对','03']:
  !f.stories.length?['write','记下第一句家训','04']:null
 if(!next)return ''
 return '<div class="journey panel">'+btn(next[0],'<small>建谱指引 · '+next[2]+' / 04</small><b>'+next[1]+ic('next',15)+'</b>')+btn('dismiss','跳过','')+'</div>'
}
function tryClose(after){
 if(staging)cancelPhoto()
 if(!dirtySheet){closeSheet();if(after)after();return}
 if($('#discardPrompt'))return
 discardAction=after
 overlay.insertAdjacentHTML('beforeend','<div id="discardPrompt"><div role="alertdialog" aria-label="放弃填写"><h3>还有内容没有保存</h3><p class="hint">现在离开会丢失刚才填写的内容。</p><div>'+btn('discard','放弃修改','soft')+btn('continue','继续编辑','primary')+'</div></div></div>')
 $('.sheet').inert=true
}
function bindExperience(){
 overlay.addEventListener('input',e=>{
  if(!e.target.matches('input[type=search],#mapSearch,#branchQuery,#prSearch'))dirtySheet=true
 })
 document.addEventListener('click',e=>{
  if($('#viewer'))return
  if(e.target.classList.contains('sheetBg'))return tryClose()
  const el=e.target.closest('[data-do]')
  if(!el)return
  const code=el.dataset.do
  const run=()=>{
   act(code)
   if(!/^map|^childPage|^moreDir|^moreRel/.test(code))persist()
  }
  if(overlay.firstChild&&!overlay.contains(el))return tryClose(run)
  run()
 })
 document.addEventListener('keydown',e=>{
  if($('dialog[open]')){e.stopImmediatePropagation();return}
  if(e.key==='Escape'&&!$('#viewer')){
   if($('#discardPrompt'))act('continue')
   else if(overlay.innerHTML)tryClose()
   else if(stack.length)back()
  }
 })
 window.addEventListener('beforeunload',e=>{
  if(dirtySheet&&!resetting){e.preventDefault();e.returnValue=true}
 })
}
function extraAction(code){
 const [a,v]=code.split(':')
 switch(a){
  case 'continue':$('#discardPrompt').remove();$('.sheet').inert=false;discardAction=null;break
  case 'discard':{const after=discardAction;discardAction=null;closeSheet();after?.();break}
  case 'welcome':showWelcome();break
  case 'sampleLu':switchFamily(lu);act('fullTree');break
  case 'center':focus(Number(v));break
  case 'childPage':{
   const [batch,pos]=v.split(',').map(Number)
   childBatch=batch;childPage=pos
   const y=$('.scroll').scrollTop
   render();$('.scroll').scrollTop=y;break
  }
  case 'dismiss':f.dismissed=true;render();break
  case 'unbookmark':f.me=null;graphChanged();render();toast('已取消本谱私人书签');break
  case 'moreDir':dirLimit+=20;$('#results').innerHTML=results();break
  case 'moreRel':{const top=$('.scroll').scrollTop;relativeLimit+=20;render();$('.scroll').scrollTop=top;break}
  case 'photoPermit':permissionSheet();break
  case 'photoAccept':authorizePhoto(v==='pick');break
  case 'photoRetry':checkPhoto();break
  case 'photoFail':checkPhoto(true);break
  case 'photoCancel':cancelPhoto();break
  case 'photoScope':permissionSheet();break
  case 'photoWithdraw':sheet('撤回照片授权','<p class="hint">撤回后将清除 '+esc(current().name)+' 的全部照片和头像，保留人物资料及关系。</p>'+primary('photoRevoke','确认撤回并清除')+btn('close','取消','soft full'));break
  case 'photoRevoke':if(edit()){personLifeChanged(current());closeSheet();render();toast('已撤回，照片与头像已清除')}break
  default:return false
 }
 return true
}

let staging
function personLifeChanged(p){
 p.photos.forEach(PhotoBox.release)
 p.photos=[];p.avatar=null;p.consent=null
}
function photoVisible(p){
 return p.life!=='待考'&&(edit()||p.consent?.scope!=='仅管理员和修谱人')
}
function photoSettings(p){
 if(!edit())return ''
 if(p.life==='待考')return '<p class="hint">人物状态待考，暂不展示照片。</p>'
 const can=!!p.consent||p.photos.length
 return panel('<div class="pad"><div class="between"><b>照片授权</b><small>'+(p.consent?'已确认 · 仅本谱可见':can?'虚构示例':'未确认')+'</small></div>'+
 (p.consent?'<small class="sub">来源 · '+esc(p.consent.source)+'</small>':'')+'</div>'+
 (can?row('photoScope','照片可见范围','people','<small>'+esc(p.consent?.scope||'本谱成员')+'</small>')+row('photoWithdraw','撤回照片授权','minus'):row('photoPermit','确认照片展示授权','check')))
}
function permissionSheet(upload=false){
 if(!edit())return
 if(current().life==='待考')return toast('请先核实人物状态，再添加照片')
 sheet('确认照片展示授权','<p class="hint">照片用于 '+esc(current().name)+' 的资料与头像。可在「个人照片」调整可见范围或撤回。</p>'+
 '<label for="photoSource">照片来源</label><select id="photoSource"><option>本人提供</option><option>家人提供</option><option>家族留存</option></select>'+
 '<label for="photoScope">照片及头像可见范围</label><select id="photoScope"><option>本谱成员</option><option>仅管理员和修谱人</option></select>'+
 '<label class="photoConsent"><input type="checkbox" id="photoConsent">已核实展示依据和出镜人授权，仅用虚构素材体验。</label>'+
 primary('photoAccept'+(upload?':pick':''),upload?'确认并选择照片':'确认授权'))
 if(current().consent){
  $('#photoSource').value=current().consent.source
  $('#photoScope').value=current().consent.scope||'本谱成员'
 }
}
function authorizePhoto(upload){
 if(!$('#photoConsent')?.checked||!edit())return toast('请先确认照片授权')
 current().consent={source:$('#photoSource').value,scope:$('#photoScope').value}
 closeSheet();render()
 if(upload)pick()
}
function cancelPhoto(){
 if(!staging)return
 staging.values.forEach(PhotoBox.release);staging=null
 closeSheet();toast('已取消添加')
}
function checkPhoto(fail=false){
 if(!staging)return
 const {p,account,fam,values}=staging
 if(p!==current()||fam!==f||account!==f.account||!edit()||!p.consent||p.photos.length+values.length>9)return cancelPhoto()
 if(fail)return sheet('检查超时','<p class="hint">照片暂未展示。可以重新检查，也可以取消这次添加。</p>'+primary('photoRetry','重试检查')+btn('photoCancel','取消添加','full soft'))
 activePhotoBatch(p,values)
}
function activePhotoBatch(p,values){
 p.photos.push(...values)
 if(p.avatar==null)p.avatar=values[0]
 staging=null;closeSheet();render();toast('已添加 '+values.length+' 张，仅本次预览')
}
async function pick(){
 const p=current(),fam=f,account=f.account
 if(!edit()||p.photos.length>=9)return
 if(!p.consent)return permissionSheet(true)
 try{
  const values=await PhotoBox.pick(9-p.photos.length)
  if(!values.length)return
  if(f!==fam||current()!==p||account!==f.account||!edit()||!p.consent||p.photos.length+values.length>9||!['photos','profile'].includes(page)){values.forEach(PhotoBox.release);return}
  staging={p,fam,account,values}
  sheet('添加到'+esc(p.name)+'的照片','<div class="photoStaging">'+values.map(v=>'<div>'+PhotoBox.image(v)+'</div>').join('')+'</div><p class="hint">已选 '+values.length+' 张，仅本机模拟检查。通过后在本次体验内展示，刷新即清空。</p>'+primary('photoRetry','模拟检查通过并添加')+btn('photoFail','模拟检查超时','red pageMore'))
 }catch(e){toast(e.message)}
}
