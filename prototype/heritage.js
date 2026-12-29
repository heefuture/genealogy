'use strict'

// All reads, including navigation history and confirmation dialogs, address
// one edition in one family. An item changing its list position is harmless.
const Heritage=(()=>{
 const types=['家训','字辈','大事记']
 const key=(g,s)=>[g.sampleId||g.sessionId,s.id,s.version].join('.')
 const token=s=>key(f,s)
 const canSee=s=>!s.draft||owner()||(edit()&&s.author===f.account)
 const lookup=id=>f.stories.find(s=>token(s)===id&&canSee(s))
 const passed=s=>s.check==='passed'&&s.checked===s.version
 let editing=null,searchText=''

 function init(g){
  g.stories??=[]
  g.storyReports??=[]
  g.storySeq??=0
  if(g.sampleId==='sample-lin'&&g.stories.some(s=>!s.id)){
   g.stories.push(
    {type:'大事记',title:'重抄家谱',year:'1986',text:'正月里，几家人围坐在老屋的八仙桌旁，把散落各家的旧谱页一一抄在新册上。',source:'旧谱扉页题记'},
    {type:'大事记',title:'院里的桂花树',text:'长辈说，当初从山脚移来的桂花树只有一人高。如今枝叶已越过东墙，最初栽种的年月还有待查证。',source:'家人口述'})
  }
  for(const s of g.stories){
   if(s.id)continue
   s.id=++g.storySeq
   s.version=1
   s.author='visitor'
   if(s.type==='字辈'){
    const parts=s.text.split('\n\n')
    s.text=parts[0].replace(/\s/g,'')
    s.note=parts[1]||''
    s.start=g.sampleId==='sample-lu'?'1':'16'
    s.branch=g.sampleId==='sample-lu'?'陆氏三支':'歙县本支'
   }
   if(s.title==='老宅修缮落成')s.year='2019'
  }
 }

 function preview(){
  const s=f.stories.find(x=>!x.draft)
  const title=s?s.type+' · '+s.title:edit()?'记下第一句家训':'家族记忆暂未收录'
  return btn('memory','<span class="book">'+ic('book',25)+'</span><span class="flex"><b>家族记忆</b><small>'+esc(title)+'</small></span>'+arrow,'panel memory')
 }

 const status=s=>!s.draft?'本谱可见':passed(s)?'待管理员确认':
  ({timeout:'检查超时',failed:'检查未通过',withdrawn:'已撤下'})[s.check]||'草稿'
 const chars=s=>Array.from(s.text.replace(/[\s、，,。；;]/g,''))
 function lettering(s,short){
  const letters=chars(s)
  const group=short?letters.slice(0,7):letters
  return '<span class="hrLetters">'+group.map((v,i)=>'<span><b>'+esc(v)+'</b>'+
   (s.start?'<small>'+esc(+s.start+i)+' 世</small>':'')+'</span>').join('')+
   (short&&letters.length>7?'<span>…</span>':'')+'</span>'
 }
 function card(s){
  const heading=s.draft?s.type+' · '+status(s):s.type
  let body='<span class="hrKicker">'+esc(heading)+'</span><strong>'+esc(s.title)+'</strong>'
  if(s.type==='字辈')body+=lettering(s,true)
  else body+='<span class="hrExcerpt">'+esc(s.text)+'</span>'
  const meta=s.type==='字辈'?s.branch||'支系待考':s.source
  if(meta)body+='<small>'+esc(meta)+'</small>'
  return btn('article:'+token(s),'<span class="flex">'+body+'</span>'+arrow,'panel hrCard')
 }

 function timeline(events){
  const dated=events.filter(s=>s.year).sort((a,b)=>+a.year-+b.year)
  const pending=events.filter(s=>!s.year)
  const entry=s=>btn('article:'+token(s),'<span class="flex">'+(s.year?'<small>'+esc(s.year)+' 年</small>':'')+
   '<strong>'+esc(s.title)+'</strong><span class="hrExcerpt">'+esc(s.text)+'</span></span>'+arrow,'hrEvent')
  return '<div class="panel hrTimeline"><div class="hrKicker">大事记</div>'+dated.map(entry).join('')+
   (pending.length?'<div class="hrUndated">年代待考</div>'+pending.map(entry).join(''):'')+'</div>'
 }

 function results(){
  const q=searchText.trim()
  const pool=f.stories.filter(s=>canSee(s)&&(filter==='草稿'?s.draft:!s.draft&&(filter==='全部'||filter===s.type)))
  const found=pool.filter(s=>[s.title,s.text,s.note,s.branch,s.source,s.year].some(v=>(v||'').includes(q)))
  if(!found.length){
   const message=q?'未找到相关记录':filter==='草稿'?'还没有草稿':edit()?'家里常说的第一句家训是什么？':'暂时没有收录内容'
   return panel('<div class="empty">'+ic('book',32)+'<p>'+message+'</p></div>')
  }
  if(filter==='草稿')return found.map(card).join('')
  const events=found.filter(s=>s.type==='大事记')
  return found.filter(s=>s.type!=='大事记').map(card).join('')+(events.length?timeline(events):'')
 }

 function memory(){
  if(!edit()&&filter==='草稿')filter='全部'
  const drafts=f.stories.filter(s=>s.draft&&canSee(s))
  const tabs=['全部',...types]
  if(edit())tabs.push('草稿')
  const reports=f.storyReports.filter(r=>!r.closed)
  return '<div class="hrPage"><div class="hrBar"><div class="search">'+ic('find',17)+
   '<input type="search" id="hrFind" aria-label="搜索当前栏目" placeholder="搜索当前栏目" value="'+esc(searchText)+'"></div>'+
   (edit()?btn('write',ic('edit',17)+'记一段','primary'):'')+'</div>'+
   '<div class="tabs">'+tabs.map(t=>btn('filter:'+t,t+(t==='草稿'&&drafts.length?' '+drafts.length:''),filter===t?'active':'')).join('')+'</div>'+
   (owner()&&reports.length?btn('hrInbox',ic('list',18)+'有 '+reports.length+' 条纠正或举报待看'+arrow,'hrInbox'):'')+
   (filter==='草稿'?'<p class="hint">草稿仅作者和管理员可见。检查通过后由管理员确认展示。</p>':'')+
   '<div id="hrResults">'+results()+'</div></div>'
 }
 document.addEventListener('input',e=>{
  if(e.target.id!=='hrFind')return
  searchText=e.target.value
  $('#hrResults').innerHTML=results()
 })

 function article(){
  const s=lookup(selectedStory)
  if(!s)return panel('<div class="empty">这篇内容已更新、撤下或不可见。'+primary('memory','查看家族记忆')+'</div>')
  let body='<div class="hrPage"><article class="panel hrPaper"><div class="hrKicker">'+s.type+' · '+status(s)+'</div>'
  if(s.type==='大事记')body+='<div class="hrYear">'+(s.year?esc(s.year)+' 年':'年代待考')+'</div>'
  body+='<h1>'+esc(s.title)+'</h1>'
  if(s.type==='字辈'){
   body+='<small>'+esc(s.branch||'支系待考')+' · '+(s.start?'第 '+esc(s.start)+' 世起':'起始世次待考')+'</small>'+
    lettering(s,false)+'<div class="article">'+esc(s.note)+'</div>'
  }else if(s.text){
   body+='<div class="article">'+esc(s.text)+'</div>'
  }
  if(s.source)body+='<footer>'+esc(s.source)+'</footer>'
  body+='</article>'
  if(s.draft){
   const note=passed(s)?(owner()?'本次检查已通过，可确认在本谱展示。':'已交管理员确认，修改后需要重新检查。'):
    s.check==='timeout'?'检查超时，草稿已保留，可再次提交。':s.check==='failed'?'本次检查未通过，请核对资料范围后重试。':'仅作者与管理员可见。'
   body+='<p class="hint">'+(s.replaces?'本次修订确认前，成员仍可阅读原文。':'')+note+'</p>'
   const submit=passed(s)?(owner()?btn('hrPublish','确认展示','primary'):''):
    btn('hrCheck',s.check&&s.check!=='withdrawn'?'重新检查':'提交检查','primary')
   body+='<div class="hrActions">'+btn('hrEdit','继续编辑','soft')+submit+'</div>'
  }else{
   if(edit()){
    const hasRevision=f.stories.some(r=>r.replaces===selectedStory&&canSee(r))
    body+='<div class="hrActions">'+btn('hrEdit',hasRevision?'继续修订':'修订内容','soft')+
     (owner()?btn('hrWithdraw','撤下这篇内容','soft'):'')+'</div>'
   }
   body+=btn('hrReport','纠正或举报','hrReport')
  }
  return body+'</div>'
 }

 function editor(s){
  if(!edit())return
  const revision=s&&!s.draft&&f.stories.find(r=>r.replaces===token(s)&&canSee(r))
  if(revision)s=revision
  editing={family:f,account:f.account,id:s?token(s):null}
  const type=s?.type||(types.includes(filter)?filter:'家训')
  const typeSelect=s?'<span class="hrKicker">'+type+'</span>':'<label for="type">类别</label><select id="type">'+
   types.map(t=>'<option'+(type===t?' selected':'')+'>'+t+'</option>').join('')+'</select>'
  sheet(s?s.draft?'继续编辑':'修订内容':'记录家族记忆',
   '<div class="hrForm">'+typeSelect+field('标题','title',s?.title,40)+
   '<div id="hrEvents">'+field('年份（留空为年代待考）','hrYear',s?.year,4)+'</div>'+
   '<div id="hrZibei">'+field('适用支系（可选）','hrBranch',s?.branch,24)+field('起始世次（可选）','hrStart',s?.start,3)+'</div>'+
   '<label id="hrTextLabel" for="text"></label><textarea id="text" rows="3" maxlength="600">'+esc(s?.text)+'</textarea>'+
   '<div id="hrNotes">'+field('补充说明（可选）','hrNote',s?.note,100)+'</div>'+
   field('来源或整理人（可选）','source',s?.source,40)+
   '<p class="hint">请使用虚构资料，不公开未经授权的姓名、出生年月或联系方式。</p>'+
   primary('hrSave','保存草稿')+'</div>')
  const update=()=>{
   const t=$('#type')?.value||type
   $('#hrEvents').hidden=t!=='大事记'
   $('#hrZibei').hidden=$('#hrNotes').hidden=t!=='字辈'
   $('#hrTextLabel').textContent=({'家训':'含义或来历（可选）','字辈':'字序（按辈分依次填写）','大事记':'简短叙述'})[t]
   $('#title').previousElementSibling.textContent=t==='家训'?'家训原文':'标题'
   $('#text').placeholder=t==='字辈'?'例如  守 建 知 礼 承':''
  }
  $('#hrYear').inputMode=$('#hrStart').inputMode='numeric'
  if(!s)$('#type').onchange=update
  update()
 }
 const value=id=>$('#'+id).value.trim()
 function save(){
  if(!edit()||!editing||editing.family!==f||editing.account!==f.account||!$('.hrForm'))return
  const prior=lookup(editing.id)
  if(editing.id&&!prior)return changed()
  const type=prior?.type||value('type')
  const fields={type,title:value('title'),text:value('text'),source:value('source')}
  if(!fields.title)return toast(type==='家训'?'请填写家训原文':'请填写标题')
  if(type==='字辈'){
   fields.start=value('hrStart')
   fields.branch=value('hrBranch')
   fields.note=value('hrNote')
   if(fields.start&&!/^[1-9]\d{0,2}$/.test(fields.start))return toast('起始世次请填正整数')
   if(!chars(fields).length)return toast('请按顺序填写字辈')
  }
  if(type==='大事记'){
   fields.year=value('hrYear')
   if(fields.year&&!/^[1-9]\d{0,3}$/.test(fields.year))return toast('请填写有效年份或留空')
   if(!fields.text)return toast('请简单写下这件事')
  }
  let draft
  if(prior?.draft){
   draft=prior
   draft.version++
  }else{
   draft={id:++f.storySeq,version:1,draft:true,author:f.account,replaces:editing.id}
   f.stories.unshift(draft)
  }
  Object.assign(draft,fields,{check:null,checked:null})
  editing=null
  closeSheet()
  if(page==='article')selectedStory=token(draft)
  else{filter='草稿';searchText=''}
  if(page==='home')go('memory')
  else render()
  toast('草稿已保存')
 }

 function changed(){
  closeSheet()
  render()
  toast('内容已变化，请重新核对')
 }
 function refresh(message){
  closeSheet()
  render()
  toast(message)
 }
 function updateCheck(s,result){
  s.check=result
  s.checked=s.version
  refresh(passed(s)?owner()?'检查通过，请确认展示':'已提交管理员确认':'未展示，草稿已保留')
 }
 function publish(s){
  if(!s.draft||!passed(s)||!owner())return changed()
  if(s.replaces){
   const previous=lookup(s.replaces)
   if(!previous||previous.draft)return changed()
   f.stories.splice(f.stories.indexOf(previous),1)
  }
  s.draft=false
  s.approvedBy=f.account
  delete s.replaces
  filter='全部'
  refresh('本谱成员现在可以阅读')
 }
 function withdraw(s){
  if(s.draft||!owner())return changed()
  const id=token(s)
  for(const item of f.stories){
   if(item.replaces===id)delete item.replaces
  }
  Object.assign(s,{draft:true,check:'withdrawn',checked:null,version:s.version+1})
  delete s.approvedBy
  selectedStory=token(s)
  refresh('已撤下，保留在草稿中')
 }
 function inbox(){
  if(!owner())return
  const items=f.storyReports.map((r,i)=>{
   if(r.closed)return ''
   const s=lookup(r.target)
   return panel('<div class="pad"><b>'+esc(s?.title||'原文已更新或撤下')+'</b><p class="hint">'+esc(r.kind)+' · '+esc(r.note)+'</p>'+
    '<div class="hrActions">'+(s?btn('article:'+token(s),'核对原文','soft'):'')+btn('hrDone:'+i,'已核实','soft')+'</div></div>')
  })
  sheet('纠正与举报',items.join(''))
 }
 function act(code){
  const [a,v]=code.split(':')
  if(a==='memory'){searchText='';filter='全部';go('memory');return true}
  if(a==='filter'){searchText='';filter=v;render();return true}
  if(a==='write'){editor();return true}
  if(a==='article'){
   if(!lookup(v))changed()
   else{selectedStory=v;go('article')}
   return true
  }
  if(!a.startsWith('hr'))return false
  if(a==='hrSave'){save();return true}
  if(a==='hrInbox'){inbox();return true}
  if(a==='hrDone'){
   if(owner()&&f.storyReports[v]){
    f.storyReports[v].closed=true
    refresh('已完成核实')
   }
   return true
  }
  const s=lookup(selectedStory)
  if(!s||page!=='article'||(v&&v!==selectedStory)){changed();return true}
  const name='《'+esc(s.title)+'》'
  if(a==='hrEdit')editor(s)
  if(a==='hrReport'&&!s.draft)sheet('纠正或举报','<p class="hint">'+name+'</p><select id="hrKind" aria-label="反馈类型"><option>内容有误</option><option>涉及隐私</option><option>其他举报</option></select><label for="hrReason">请说明原因或更正依据</label><textarea id="hrReason" rows="3" maxlength="160"></textarea>'+primary('hrSend:'+selectedStory,'提交给本谱管理员'))
  if(a==='hrSend'&&!s.draft&&$('#hrReason')){
   if(!value('hrReason'))toast('请说明原因')
   else{
    f.storyReports.push({kind:value('hrKind'),target:selectedStory,note:value('hrReason'),author:f.account})
    refresh('已提交管理员核实')
   }
  }
  if(s.draft&&edit()&&!passed(s)){
   if(a==='hrCheck')sheet('提交内容检查','<p class="hint">'+name+'<br>仅模拟本次草稿的检查结果，不上传文字。</p>'+
    primary('hrPass:'+selectedStory,'模拟检查通过')+'<div class="hrActions">'+btn('hrFail:'+selectedStory,'模拟未通过','soft')+btn('hrTimeout:'+selectedStory,'模拟超时','soft')+'</div>')
   if(a==='hrPass')updateCheck(s,'passed')
   if(a==='hrFail')updateCheck(s,'failed')
   if(a==='hrTimeout')updateCheck(s,'timeout')
  }
  if(owner()){
   if(a==='hrPublish'&&passed(s)&&s.draft)sheet('确认在本谱展示','<p class="hint">'+name+'<br>'+esc(f.name)+'的成员都可以阅读。'+(s.replaces?'本次修订将替换原文。':'')+'</p>'+primary('hrConfirm:'+selectedStory,'确认展示'))
   if(a==='hrConfirm')publish(s)
   if(a==='hrWithdraw'&&!s.draft)sheet('撤下这篇内容','<p class="hint">'+name+'<br>撤下后将从本谱隐藏，原文会转为草稿。</p>'+primary('hrRemove:'+selectedStory,'确认撤下'))
   if(a==='hrRemove')withdraw(s)
  }
  return true
 }
 return {init,preview,memory,article,act}
})()
