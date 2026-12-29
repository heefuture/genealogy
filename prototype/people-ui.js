'use strict'
// One transient form per viewer. Only confirmed operations reach the family.
const PeopleUI=(()=>{
 const types={parents:'家长',mates:'配偶',children:'子女'}
 const fields={name:'姓名或称呼',alias:'别名',sex:'性别',gen:'世次',bio:'个人简介',birth:'出生年',death:'去世年',branch:'支系',source:'资料来源'}
 const sexList=['未注明','男','女']
 let form
 const value=id=>$('#'+id)?.value.trim()||''
 const codeFor=id=>'成员 '+String(id+1).padStart(3,'0')
 const identified=(p,i)=>p.name===codeFor(i)?p.name:p.name+' · '+no(i)
 const shortName=(p,i)=>p.name===codeFor(i)?p.name:p.name+'（'+String(i+1).padStart(3,'0')+'）'
 const label=i=>identified(data()[i],i)
 const active=()=>form&&f===form.family&&form.account===f.account
 const start=(mode,i)=>{form={family:f,account:f.account,mode,from:i,old:null,q:'',limit:12}}
 const suggesting=()=>form.mode==='suggest'
 const hook=()=>{if(typeof graphChanged==='function')graphChanged()}
 const visible=x=>edit()||(x.author===f.account&&(x.key!=='birth'||canReadBirth(data()[x.id])))
 const badge=()=>f.issues.filter(x=>!x.done&&visible(x)).length
 const hint=i=>{
  const p=data()[i],parents=p.parents.map(j=>data()[j].name)
  return [p.alias?'又名 '+p.alias:'',p.branch,parents.length?'家长 '+parents.join('、'):''].filter(Boolean).join(' · ')
 }
 function show(title,html){
  sheet(esc(title),'<div class="prBody">'+html+'</div>')
  if(form.evidence)dirtySheet=true
 }
 const note=s=>'<p class="prNote">'+esc(s)+'</p>'
 const sub=s=>'<small class="sub">'+esc(s)+'</small>'
 const tip=s=>'<div class="prNotice">'+s+'</div>'
 const pair=(html,actions)=>'<div class="prPair">'+html+actions+'</div>'
 const choice=(id,items,val)=>'<select id="'+id+'">'+items.map(x=>'<option'+(val===x?' selected':'')+'>'+esc(x)+'</option>').join('')+'</select>'
 const target=i=>'<div class="prTarget">'+ava(data()[i],43)+'<div class="flex"><b>'+esc(data()[i].name)+'</b>'+sub(no(i)+' · '+(hint(i)||generation(data()[i])))+'</div></div>'
 function validate(k,v){
  if(k==='sex'&&!sexList.includes(v))return '请选择性别'
  if(k==='gen'&&v&&!/^[1-9]\d{0,2}$/.test(v))return '世次请填写 1 到 999 之间的整数'
  if((k==='birth'||k==='death')&&!validateDate(v))return '年份可填写 1930、约1930 或待考'
  if(k==='name'&&!v)return '请填写姓名或称呼'
 }
 const validDates=p=>{
  if(!p.birth||!p.death)return true
  const year=s=>Number(s?.replace('约',''))
  return !(year(p.birth)>year(p.death))
 }
 const validateDate=year=>!year||year==='待考'||/^约?[1-9]\d{0,3}$/.test(year)
 const canReadBirth=p=>p.life==='已故'||edit()||p.birthScope==='本谱成员'
 const birthText=p=>p.birth?(p.birth==='待考'?p.birth:p.birth+' 年'+(p.month?' '+p.month+' 月':'')):''
 const cleanName=(p,i)=>p.name===codeFor(i)?'':p.name
 function editor(draft){
  const editMode=form.mode==='edit',self=form.mode==='me'
  const i=editMode?form.from:data().length,p=draft||(editMode?data()[i]:{})
  const life=p.life||'在世'
  const months=['不详',...Array.from({length:12},(_,j)=>(j+1)+' 月')]
  const named=cleanName(p,i)
  const more=Boolean(p.birth||p.death||p.branch||p.source||p.bio)
  const input=(key,label,text,placeholder,max=16)=>'<label for="'+key+'">'+label+'</label><input autocomplete="off" id="'+key+'" maxlength="'+max+'" placeholder="'+esc(placeholder)+'" value="'+esc(text)+'">'
  const mainName=input('name',self?'我的姓名或称呼':'姓名或称呼',named,'例如，林建国或二伯')
  const alias=input('alias','别名 / 曾用名（选填）',p.alias,'家人常用的叫法，如建国叔')
  let html='<div class="prTop"><span>'+no(i)+'</span><small>'+(self?'同时设为「我」 · 书签仅自己可见':'仅本谱成员可见')+'</small></div>'
  html+='<div id="prNames">'+mainName+alias+'</div>'
  if(!self)html+='<label for="life">人物状态</label>'+choice('life',['在世','已故','待考','未成年或无法确认成年'],life)+
   '<div id="prUnder" hidden>'+tip('暂不为未成年人或无法确认成年的人建档。可以先留空，稍后再补。')+'</div>'+
   '<div id="prUnknown" hidden>'+note('在世状态待考时只保留代号和已核实的关系，确认状态后可补录姓名。')+'</div>'
  html+='<div id="prRest">'+pair('<div><label for="sex">性别</label>'+choice('sex',sexList,p.sex)+'</div>',fieldWrap('世次（选填）','gen',p.gen,3))+
   '<details class="prExtra"'+(more?' open':'')+'><summary>更多资料<small>出生年月、支系、简介</small>'+ic('down',15)+'</summary>'+
   pair('<div>'+input('birth','出生年',p.birth,'如 1965',5)+'</div>','<div><label for="month">出生月</label>'+choice('month',months,p.month?p.month+' 月':'不详')+'</div>')+
   '<div id="prBirthScope"><label for="birthScope">出生年月可见范围</label>'+choice('birthScope',['仅管理员和修谱人','本谱成员'],p.birthScope)+'</div>'+
   '<div id="prDeceased" hidden>'+input('death','去世年',p.death,'年份也可填约1930或待考',5)+'</div>'+
   input('branch','所属支系',p.branch,'例如，长房')+input('source','资料来源',p.source,'例如，长辈口述',60)+
   '<label for="bio">个人简介</label><textarea id="bio" rows="2" maxlength="150" placeholder="简短介绍这位家人，不填写联系方式">'+esc(p.bio)+'</textarea></details>'+
   '<label class="prAgree"><input id="adult" type="checkbox"'+(draft?' checked':'')+'><span>'+(self?'本人已成年，同意在本谱展示所填资料。':'已确认成年，并有权在本谱录入和展示资料。')+'<small>原型仅用虚构资料。姓名和别名都可留空。</small></span></label>'+
   primary('prSave',editMode?'保存修改':form.kind?'下一步 · 核对关系':self?'创建本人卡片':'保存人物')+'</div>'
  show(editMode?'编辑个人资料':self?'从我开始':form.kind?'新增'+types[form.kind]:form.mode==='first'?'添加第一位家人':'添加独立人物',html)
  if(draft)dirtySheet=true
  const sync=()=>{
   const status=value('life')||'在世',skip=status.startsWith('未成年'),unknown=status==='待考'
   if(!self){
    $('#prUnder').hidden=!skip
    $('#prUnknown').hidden=!unknown
   }
   $('#prRest').hidden=skip
   $('#prNames').hidden=skip||unknown
   $('.prExtra').hidden=skip||unknown
   $('#prBirthScope').hidden=status!=='在世'
   $('#prDeceased').hidden=status!=='已故'
   if(status==='已故')$('.prExtra').open=true
  }
  if(!self)$('#life').onchange=sync
  sync()
 }
 function fieldWrap(...args){return '<div>'+field(...args)+'</div>'}
 function touch(ids){
  for(const j of new Set(ids))if(j!=null&&data()[j])data()[j].prRev=(data()[j].prRev||0)+1
  hook()
 }
 function save(){
  const editing=form.mode==='edit',i=editing?form.from:data().length
  const life=value('life')||'在世'
  if(!['在世','待考','已故'].includes(life)||!$('#adult').checked)return toast('请先确认成年和录入依据')
  const known=life!=='待考'
  const alias=known?value('alias'):'',name=known?value('name'):''
  const values={name:name||alias||codeFor(i),alias:name&&alias!==name?alias:'',sex:value('sex'),gen:value('gen'),life}
  for(const key of ['birth','branch','source','bio'])values[key]=known?value(key):''
  values.month=known?$('#month').selectedIndex||null:null
  values.death=life==='已故'?value('death'):''
  values.birthScope=life==='在世'?value('birthScope'):''
  if(values.month&&(!values.birth||values.birth==='待考')){
   $('.prExtra').open=true
   return toast('选择出生月后请补充出生年，或将月份改为不详')
  }
  for(const [k,v] of Object.entries(values)){
   const err=validate(k,v)
   if(err)return toast(err)
  }
  if(!validDates(values))return toast('去世年不能早于出生年')
  form.draft=values
  const checkName=values.name!==codeFor(i)&&(!editing||data()[i].name!==values.name)
  const twins=checkName?data().flatMap((p,j)=>i!==j&&values.name===p.name?[j]:[]):[]
  if(twins.length){
   show('本谱已有同名人物',note('请核对谱号和亲属。确认是不同的人后可以分别保留。')+
    panel(twins.map(j=>form.kind?candidate(j):'<div class="pad">'+target(j)+'</div>').join(''))+
    pair(btn('prEditAgain','返回修改','soft'),btn('prKeep',editing?'保留同名':'仍然新建','primary')))
   dirtySheet=true
   return
  }
  keep()
 }
 function keep(confirmed=false){
  const p=form.draft
  if(form.mode==='edit'){
   const original=data()[form.from], changed=(original.life||'在世')!==p.life
   if(changed&&!confirmed){
    const losses=[]
    if(p.life==='待考')losses.push('将恢复系统代号，清除姓名、别名、出生年月、去世年、支系、来源和简介。')
    else if(original.life==='已故'&&original.death)losses.push('将清除去世年，保留姓名和其他资料。')
    else if(p.life==='已故'&&original.birth&&original.birthScope!=='本谱成员')losses.push('出生年月将随已故人物资料在本谱展示。')
    if(original.photos.length||original.consent)losses.push('将清除现有照片、头像和展示授权。')
    if(losses.length){
     show('确认更改人物状态',target(form.from)+compare(original.life,p.life)+tip(losses.join(''))+
      note('人物与亲属关系会保留。')+pair(btn('prEditAgain','返回修改','soft'),btn('prConfirmLife','确认更改','primary')))
     dirtySheet=true
     return
    }
   }
   Object.assign(original,p)
   if(changed&&typeof personLifeChanged==='function')personLifeChanged(original)
   touch([form.from])
   closeSheet();render();toast('资料已更新')
  }else if(form.kind){
   form.next=data().length
   form.creating=true
   preview()
  }else{
   const j=data().push({...person(p.name),...p})-1
   if(!j)f.initial=0
   if(form.mode==='me')f.me=j
   touch([j])
   closeSheet();focus(j)
   toast(j?'已加入名录，可随时补充关系':'已录入第一位家人')
  }
 }
 function info(i){
  const p=data()[i]
  const details=[p.life,p.sex==='未注明'?'':p.sex,p.branch].filter(Boolean)
  const rows=[details.map(esc).join(' · '),p.alias?'别名　'+esc(p.alias):'',
   canReadBirth(p)&&p.birth?'出生　'+esc(birthText(p)):'',
   p.life==='已故'&&p.death?'去世　'+esc(p.death)+(p.death==='待考'?'':' 年'):'',
   p.bio?esc(p.bio):'',p.source?'来源　'+esc(p.source):''].filter(Boolean)
  const links=Object.values(kin(i)).some(v=>v.length)
  return !rows.length&&(!edit()||!links)?'':panel((rows.length?'<div class="prMeta">'+rows.map(s=>'<p>'+s+'</p>').join('')+'</div>':'')+
   (edit()&&links?row('prManage:'+i,'管理亲属关系','tree','<small>更换或解除</small>'):''))
 }
 function chooseType(){
  show('添加亲属',target(form.from)+note('请先选这位家人的亲属类型。')+panel(Object.entries(types).map(([key,t])=>row('prKind:'+key,'添加'+(key==='parents'?'父母':t),key==='mates'?'people':'tree')).join('')))
 }
 function manage(){
  const groups=Object.entries(kin(form.from)).flatMap(([k,ids])=>ids.map(j=>
   btn('prOld:'+k+':'+j,ava(data()[j],36)+'<span class="flex">'+esc(data()[j].name)+sub(no(j))+'</span><small>'+term(k,j)+'</small>'+arrow,'row')))
  show(suggesting()?'选择接错的关系':'管理亲属关系',target(form.from)+note('请选择需要调整的一条关系。')+panel(groups.join('')))
 }
 function oldActions(){
  const t=types[form.kind]
  show('调整'+t+'关系',target(form.from)+tip('当前'+t+'　'+esc(label(form.old)))+
   panel(row('prChoose','更换'+t,'people')+row('prRemove','解除这条关系','minus'))+note('仅调整选中的连线，保留两个人的资料和其他亲属关系。'))
 }
 function candidate(i){
  const p=data()[i]
  return btn('prPick:'+i,ava(p,38)+'<span class="flex"><b>'+esc(p.name)+'</b>'+sub(no(i)+' · '+generation(p))+(hint(i)?sub(hint(i)):'')+'</span>'+arrow,'row')
 }
 function picker(){
  const draw=()=>{
   const q=value('prSearch')
   form.q=q
   const linked=kin(form.from)[form.kind]
   const ids=data().flatMap((p,j)=>j!==form.from&&!linked.includes(j)&&matchesPerson(j,q)?[j]:[])
   $('#prResults').innerHTML=ids.slice(0,form.limit).map(candidate).join('')+
    (ids.length>form.limit?btn('prMore','再看一批 · 还有 '+(ids.length-form.limit)+' 人','prMore red'):'')||
    note('没有匹配的其他成员')
  }
  form.creating=false
  show((form.old==null?'添加':'更换')+types[form.kind],target(form.from)+
   '<div class="search">'+ic('find')+'<input type="search" id="prSearch" aria-label="搜索本谱成员" placeholder="搜索姓名、别名或谱号" value="'+esc(form.q)+'"></div>'+
   '<div class="prList panel" id="prResults"></div>'+
   (suggesting()?note('仅可从本谱内选择，已关联的人物已排除。'):btn('prNew',ic('plus')+'新增一位家人','soft full')))
  $('#prSearch').oninput=()=>{form.limit=12;draw();$('#prResults').scrollTop=0}
  $('#prSearch').oninputMore=draw
  draw()
 }

 function relationProposal(){
  const {from,kind,old,next}=form
  return {id:from,op:{from,kind,old,next},type:'亲属接错'}
 }
 function apply(x,dry=true){
  if(x.op)return Records.change(data(),x.op,dry)
  const p=data()[x.id]
  if(!p||!allowedKeys(p).includes(x.key))return '资料范围已变，请重新提交'
  if((p[x.key]||'')===x.value)return '当前资料已与建议相同'
  const err=validate(x.key,x.value)
  if(err)return err
  if(!validDates({...p,[x.key]:x.value}))return '去世年不能早于出生年'
  if(!dry){
   p[x.key]=x.value
   if(x.key==='birth'&&(!x.value||x.value==='待考'))p.month=null
  }
  return ''
 }
 function preview(){
  const {from,kind,old,next,creating,draft}=form
  const op=relationProposal()
  const personNext=creating?{...person(draft.name),...draft}:data()[next]
  const check=creating?Records.change([...data(),personNext],op.op,true):apply(op)
  if(check)return toast(check)
  const nextText=next==null?'解除关系':creating?identified(draft,next):label(next)
  const change=old!=null?compare(label(old),nextText):''
  const personLabel=shortName(data()[from],from)
  const relation=next==null?types[kind]:kind==='mates'?'配偶':kind==='parents'?
   ({男:'父亲',女:'母亲'}[personNext.sex]||'家长'):({男:'儿子',女:'女儿'}[personNext.sex]||'子女')
  const sentence=next==null?'解除'+shortName(data()[old],old)+'与'+personLabel+'的'+relation+'关系':
   '将'+shortName(personNext,next)+'记为'+personLabel+'的'+relation
  let actions
  if(suggesting()){
   actions=evidence()
  }else{
   actions=primary('prConfirm',next==null?'确认解除':old!=null?'确认更换':creating?'确认新增并关联':'确认关联')
  }
  const illustration=next!=null&&old==null?'<div class="prBridge"><div>'+ava(data()[from],45)+'<b>'+esc(data()[from].name)+'</b>'+sub(no(from))+'</div>'+
    '<span>'+esc(relation)+'</span><div>'+ava(personNext,45)+'<b>'+esc(personNext.name)+'</b>'+sub(no(next))+'</div></div>':''
  show(suggesting()?'提交亲属更正':'核对亲属关系',illustration+tip(esc(sentence))+change+
   note(old!=null?'仅调整这条连线，人物资料及其他关系保留。':kind==='mates'?'只登记配偶，不会自动添加亲子关系。':'仅建立亲子关系，不会同时登记配偶。')+
   actions+btn(creating?'prEditAgain':next==null?'prOldActions':'prChoose',creating?'返回修改':'重新选择','red prMore'))
  if(creating)dirtySheet=true
 }
 function confirm(){
  const x=relationProposal()
  if(form.creating){
   if(form.next!==data().length)return toast('本谱有更新，请重新选择')
   data().push({...person(form.draft.name),...form.draft})
  }
  const err=apply(x,false)
  if(err){
   if(form.creating)data().pop()
   return toast(err)
  }
  touch([form.from,form.next,form.old])
  closeSheet()
  if(page==='profile')render()
  else focus(form.from)
  toast(form.next==null?'已解除这条关系':form.old!=null?'已更换'+types[form.kind]:'已添加'+types[form.kind])
 }
 function compare(before,after){
  return '<div class="prCompare"><div><small>原记录</small><p>'+esc(before)+'</p></div>'+ic('next',16)+'<div><small>变更后</small><p>'+esc(after)+'</p></div></div>'
 }
 const allowedKeys=p=>Object.keys(fields).filter(k=>{
  if(p.life==='待考')return k==='sex'||k==='gen'
  if(k==='birth')return canReadBirth(p)
  return k!=='death'||p.life==='已故'
 })
 const fieldLabel=(k,v)=>!v?'待考':k==='gen'?'第 '+v+' 世':v
 function evidence(){
  return '<label for="note">核对依据</label><textarea id="note" maxlength="100" rows="2" placeholder="例如，已向两位长辈核实">'+esc(form.evidence)+'</textarea>'+
   note('由修谱人核实后生效。可在「我的」查看结果。')+primary('prSend','提交建议')
 }
 function issue(){
  start('suggest',pid)
  const links=Object.values(kin(pid)).some(v=>v.length)
  show('提交纠错建议',target(pid)+panel(row('prField','资料有误','edit')+(links?row('prRelation','亲属接错','tree'):''))+
   note(links?'请选择要更正的内容。':'当前还没有亲属关系，可以先建议更正个人资料。'))
 }
 function fieldIssue(){
  const p=data()[form.from],keys=allowedKeys(p)
  show('建议更正资料',target(form.from)+'<label for="prKey">需要修改的项目</label><select id="prKey">'+
   keys.map(k=>'<option value="'+k+'">'+fields[k]+'</option>').join('')+'</select><div id="prValues"></div>'+evidence())
  const sync=()=>{
   const k=value('prKey')
   $('#prValues').innerHTML=pair('<div><label>原记录</label><div class="prBefore">'+esc(fieldLabel(k,p[k]))+'</div></div>',
    '<div><label for="prValue">建议改为</label>'+(k==='sex'?choice('prValue',sexList,p[k]):
     '<input id="prValue" value="'+esc(p[k])+'" maxlength="'+({gen:3,birth:5,death:5,source:60,bio:150}[k]||16)+'">')+'</div>')
  }
  $('#prKey').onchange=sync
  sync()
 }
 function version(x){
  const ids=x.op?[x.id,x.op.old,x.op.next]:[x.id]
  return ids.filter(i=>i!=null).map(i=>data()[i]?.prRev||0).join(',')
 }
 function send(){
  const p=data()[form.from],key=value('prKey'),why=value('note')
  if(!why)return toast('请填写核对依据')
  if(key==='name'&&data().some((other,j)=>j!==form.from&&other.name===value('prValue'))&&!$('#prTwin')){
   $('#prValues').insertAdjacentHTML('beforeend','<label class="prAgree"><input type="checkbox" id="prTwin">本谱有同名家人，请核对后确认保留两人。</label>');return
  }
  if($('#prTwin')&&!$('#prTwin').checked)return toast('请核对同名人物')
  const x=key?{type:'资料有误',id:form.from,key,value:value('prValue')}:relationProposal()
  const err=apply(x)
  if(err)return toast(err)
  x.before=key?fieldLabel(key,p[key]):label(x.op.old)
  x.after=key?fieldLabel(key,x.value):x.op.next==null?'解除关系':label(x.op.next)
  x.note=why
  x.author=f.account
  x.version=version(x)
  x.serial=String(f.issues.length+1).padStart(3,'0')
  f.issues.push(x)
  form=null
  closeSheet();render();toast('建议已提交，可在「我的」查看')
 }
 function heading(x){
  const p=data()[x.id]
  return '<div class="prTarget">'+ava(p,38)+'<div class="flex"><b>'+esc(p.name)+'</b>'+sub(no(x.id)+' · '+(x.op?types[x.op.kind]+'关系':fields[x.key])+'更正')+'</div><span class="tag">'+esc(x.done||'待处理')+'</span></div>'
 }
 function issues(){
  const cards=f.issues.map((x,j)=>{
   if(!visible(x))return ''
   const footer=x.done?'<div class="prReceipt">'+esc('处理回执 · '+x.serial+'　'+Members.name(x.reviewer))+(x.reason?'<p>驳回原因　'+esc(x.reason)+'</p>':'')+'</div>'+
    btn('profile:'+x.id,'核对当前资料'+arrow,'prMore red'):
    edit()?btn('prReview:'+j,'核对与处理','soft full'):''
   return panel('<div class="prRequest">'+heading(x)+compare(x.before,x.after)+
    '<div class="prEvidence">'+esc(x.note)+'</div>'+sub((x.author===f.account?'我':Members.name(x.author))+' 提交 · 建议 '+x.serial)+footer+'</div>')
  }).reverse().join('')
  return '<div class="prBody">'+(cards?note(edit()?'本谱共有 '+badge()+' 条待处理建议。':'仅显示我在本谱提交的建议。')+cards:
   panel('<div class="empty">'+ic('edit',35)+'<h3>暂无建议</h3><p>从人物资料页提交纠错建议，<br>核对进度与结果会显示在这里。</p>'+primary('dir','去名录找人')+'</div>'))+'</div>'
 }
 function review(j){
  start('review',j)
  const x=f.issues[j]
  if(!x||x.done)return
  form.version=version(x)
  const stale=x.version!==form.version,err=apply(x)
  let warning=''
  if(stale){
   const now=x.op?kin(x.id)[x.op.kind].map(label).join('、')||'暂无':fieldLabel(x.key,data()[x.id][x.key])
   warning=tip('记录已变化，请重新核对。<br>当前'+(x.op?types[x.op.kind]:fields[x.key])+'　'+esc(now))
  }
  show('核对建议 '+x.serial,heading(x)+compare(x.before,x.after)+note('核对依据　'+x.note)+warning+
   (err?note(err+'。请驳回并说明原因。'):stale?'<label class="prAgree"><input id="prRecheck" type="checkbox">我已重新核对当前记录</label>':note('采纳后立即更新本谱，并向提交人显示处理结果。'))+
   pair(btn('prDecline','驳回','soft'),err?'':btn('prAccept','确认采纳','primary')))
 }
 function decide(accepted){
  const x=f.issues[form.from]
  if(!x||x.done)return toast('这条建议已处理')
  if(accepted){
   if(form.version!==version(x))return review(form.from)
   if(x.version!==form.version&&!$('#prRecheck')?.checked)return toast('请先重新核对记录')
   const err=apply(x,false)
   if(err)return toast(err)
   touch([x.id,x.op?.old,x.op?.next])
  }else{
   x.reason=value('prReason')
   if(!x.reason)return toast('请填写驳回原因')
  }
  x.done=accepted?'已采纳':'已驳回'
  x.reviewer=f.account
  form=null
  closeSheet();render();toast(accepted?'已采纳，本谱已更新':'已驳回并反馈原因')
 }
 function dispatch(action,arg,other){
  const i=Number(arg)
  switch(action){
   case 'issue':return issue()
   case 'first':if(!data().length){start(arg==='me'?'me':'first');editor()}return
   case 'edit':start('edit',pid);return editor()
   case 'standalone':start('single');return editor()
   case 'add':start('add',i);return chooseType()
   case 'prManage':start('manage',i);return manage()
   case 'prReview':return review(i)
  }
  if(!active())return toast('已切换家谱或身份，请重新打开')
  if(suggesting()&&$('#note')&&['prChoose','prOldActions'].includes(action))form.evidence=value('note')
  switch(action){
   case 'prKind':
    form.kind=arg
    if(arg==='parents'&&data()[form.from].parents.length>=2)return toast('已有两位家长，可在资料页更换')
    return data().length===1?editor():picker()
   case 'prOld':form.kind=arg;form.old=Number(other);return oldActions()
   case 'prOldActions':return oldActions()
   case 'prChoose':return picker()
   case 'prRemove':form.next=null;return preview()
   case 'prMore':form.limit+=12;return $('#prSearch').oninputMore()
   case 'prNew':return editor()
   case 'prSave':return save()
   case 'prKeep':return keep()
   case 'prConfirmLife':return keep(true)
   case 'prEditAgain':return editor(form.draft)
   case 'prPick':form.creating=false;form.next=i;return preview()
   case 'prConfirm':return confirm()
   case 'prField':return fieldIssue()
   case 'prRelation':return manage()
   case 'prSend':return send()
   case 'prAccept':return decide(true)
   case 'prDecline':return show('说明驳回原因',heading(f.issues[form.from])+'<label for="prReason">提交人将看到这条说明</label><textarea id="prReason" rows="3" maxlength="100"></textarea>'+primary('prReject','确认驳回'))
   case 'prReject':return decide(false)
  }
 }
 function act(code){
  const [action,...args]=code.split(':')
  if(!['first','add','edit','issue','standalone'].includes(action)&&!/^pr[A-Z]/.test(action))return false
  const viaMember=active()&&suggesting()&&['prField','prRelation','prOld','prOldActions','prChoose','prMore','prPick','prRemove','prSend'].includes(action)
  if(edit()||action==='issue'||viaMember)dispatch(action,...args)
  else toast('请由本谱修谱人或管理员操作')
  return true
 }
 return {act,issues,badge,info,hint}
})()
