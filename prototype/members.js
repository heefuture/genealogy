'use strict'

// Synthetic accounts share one family. Only explicit changes switch the active view.
const Members=(()=>{
 const OWNER='管理员', EDITOR='修谱人', READER='普通成员'
 const labels={ready:'可使用',waiting:'待审批',approved:'已通过',rejected:'已拒绝',revoked:'已撤回',expired:'已过期'}
 const member=(g,id)=>g.members.find(m=>m.id===id)
 const name=(id,g=f)=>member(g,id)?.name||'已离开成员'
 const tag=text=>`<span class="tag">${esc(text)}</span>`
 const note=text=>`<p class="hint">${text}</p>`
 const group=(label,content)=>`<div class="group">${label}</div>${panel(content)}`
 const count=n=>n?`<small class="mbCount">${n}</small>`:''
 const both=(left,right)=>`<div class="mbBtns">${left}${right}</div>`
 const pair=(back,action,text,alt='取消')=>both(btn(back,alt,'soft'),btn(action,text,'primary'))
 const line=(action,title,sub,end='')=>btn(action,`<span class="flex">${title}<small class="sub">${sub}</small></span>${end}${arrow}`,'row')
 const people=()=>f.members.filter(m=>m.id!==f.account)
 const pendingCount=()=>f.invitations.filter(x=>x.state==='waiting').length
 const actor=(id,name,role)=>({id,name,role,me:null,focus:null})
 function init(g){
  g.account ||= 'visitor'
  if(!g.members){
   const first=actor('visitor',g.sampleId==='sample-lin'?'小林':g.sampleId==='sample-lu'?'小陆':g.sampleId==='sample-zhou'?'小周':'体验者',g.role||OWNER)
   g.members=[first]
   if(g.sampleId||g.received){
    const lin=g.sampleId==='sample-lin'
    g.members.push(actor('editor',lin?'林建华':'整理人',EDITOR))
    g.members.push(first.role===OWNER?actor('member',lin?'小夏':'家人',READER):actor('owner','建谱人',OWNER))
   }
  }
  g.invitations ||= []
  g.requests ||= []
  const active=member(g,g.account)
  if(active)g.role=active.role
  return g
 }

 function switchUser(id){
  const previous=member(f,f.account), next=member(f,id)
  if(!next)return toast('该成员已离开本谱')
  if(previous)Object.assign(previous,{focus:f.focus,me:f.me})
  f.account=next.id
  f.role=next.role
  f.me=f.people[next.me]?next.me:null
  f.focus=f.people[next.focus]?next.focus:f.me??f.initial??0
  switchFamily(f)
 }
 function identities(){
  sheet('切换体验身份',note('这是本地模拟。不同身份共用本谱内容，各自保留「我」、查看位置和个人主题。')+
   panel(f.members.map(m=>btn('mbAs:'+m.id,
    `<span class="flex">${esc(m.name)}${m.id===f.account?tag('当前'):''}</span><small>${m.role}</small>${m.id===f.account?ic('check',18):arrow}`,'row')).join(''))+
   (f.members.length===1&&owner()?note('暂时只有你自己。邀请家人加入后，可以切换身份体验协作。')+primary('invite','邀请家人'):''))
 }

 function me(){
  const pref=Appearance.read(f)
  const caption=(pref.personal?'':'跟随家族 · ')+Appearance.names[pref.effective]
  const mine=f.people[f.me], n=PeopleUI.badge()
  const onDuty=f.transfer===f.account
  const title=mine?mine.name:name(f.account)
  const helper=mine?`${no(f.me)} · 查看资料`:(f.people.length?'在谱中找到我':'从第一位家人开始')
  const avatar=mine?ava(mine,56):`<span class="mbAvatar">${ic('user',30)}</span>`
  const identity=btn(mine?'profile:'+f.me:f.people.length?'dir':'home',
   avatar+`<span class="flex"><strong>${esc(title)}</strong>${tag(f.role)}<small class="sub">${helper}</small></span>`,'mbIdentity')
  const badge=btn('mbSwitch',ic('people',15)+'切换身份','mbSwitch','切换体验身份')
  const heading=`<div class="mbMast">${identity}${badge}</div>`
  const manage=owner()?group('家谱管理',
   row('invite','邀请家人','plus')+row('mbQueue','入谱申请','list',count(pendingCount()))+
   row('manage','成员管理','people',`<small>${f.members.length} 人</small>`)+
   row('mbSettings','家谱设置','edit',`<small>${f.transfer?'交接中':'改名与交接'}</small>`)):''
  return `<div class="mbRoot">`+heading+
   (onDuty?panel(row('mbAccept','确认接任管理员','people',tag('待确认'))):'')+
   panel(row('appearance','主题换肤','paint',`<small>${esc(caption)}</small>`))+
   group('我的家谱',row('switch',esc(f.name),'book','<small>切换家谱</small>')+
    `<div class="mbQuick">${btn('create',ic('plus',18)+'创建家谱')}${btn('join',ic('people',18)+'受邀加入')}</div>`)+
   group('修谱协作',row('issues',edit()?'修谱建议':'我的建议','edit',count(n))+row('memory','家族记忆','book'))+
   manage+group('其他',row('mbPrivacy','隐私与资料管理','user')+row('mbLeave','退出当前家谱','back')+
    row('about','关于此原型','ring')+row('reset','重置体验','reset'))+`</div>`
 }

 function card(g,who){
  return `<div class="mbCard"><span class="mbSeal" aria-hidden="true">邀</span>
   <small>家 人 邀 请 函</small><strong>${esc(g.name)}</strong>
   <small>${esc(who)} 邀你一起续写家谱</small></div>`
 }

 // Incoming demo requests remain separate from the list of readable families.
 let incoming=null
 function received(){
  const joined=families.find(g=>g.received)
  if(joined&&!member(joined,'visitor'))return sheet('邀请已失效',note('你已离开本谱。这份邀请已使用，请向管理员索取新的邀请。')+primary('close','知道了'))
  if(joined)return sheet('受邀加入',card(joined,'建谱人')+note('已经通过审批，可打开家谱。')+primary('mbOpen','进入家谱'))
  const state=incoming?.state
  let content=card({name:'沈氏家谱'},'建谱人')
  if(state==='waiting'){
   content+=note('已申请 · 等待审批。通过后以普通成员身份加入，在此之前无法查看本谱内容。')+
    primary('mbIncomingReview','模拟管理员审核')+btn('close','稍后再看','full soft')
  }else if(state==='rejected'){
   content+=note('申请未通过。这份邀请已失效，请向管理员索取新的邀请。')+primary('mbRetry','模拟收到新邀请')
  }else{
   content+=note('这是模拟收到的邀请。管理员确认后才能查阅和提交建议，不会发送真实消息。')+primary('mbSubmit','申请加入')
  }
  sheet('受邀加入',content)
 }
 function incomingAction(action){
  if(families.some(g=>g.received)){
   if(action==='mbOpen'){
    const g=families.find(g=>g.received&&member(g,'visitor'))
    if(!g)return received()
    if(g!==f)switchFamily(g)
    if(f.account!=='visitor')switchUser('visitor')
    else go('home')
    return
   }
   return received()
  }
  if(action==='mbRetry'&&incoming?.state==='rejected')incoming=null
  if(action==='mbSubmit'&&!incoming)incoming={state:'waiting'}
  if(incoming?.state==='waiting'){
   if(action==='mbIncomingReview')return sheet('模拟管理员审核',note('沈氏家谱收到了一位受邀家人的申请。通过后，对方将获得本谱普通成员权限。')+pair('mbIncomingNo','mbIncomingYes','通过申请','拒绝'))
   if(action==='mbIncomingNo')incoming.state='rejected'
   if(action==='mbIncomingYes'){
    const g=family('沈氏家谱')
    g.received=true
    g.role=READER
    g.people=[person('沈守诚',null,15,'男'),person('沈明远',null,16,'男')]
    g.people[1].parents=[0]
    init(g)
    g.invitations.push({id:1,state:'approved',name:'我',account:'visitor',by:'建谱人'})
    families.push(g)
    incoming=null
    switchFamily(g)
    return toast('申请已通过，已加入沈氏家谱')
   }
  }
  if(page==='welcome')render()
  received()
 }

 function invitations(){
  const entries=f.invitations.slice().reverse()
  sheet('邀请家人',note('一份邀请只供一位家人申请。审批通过后，对方默认是普通成员。')+
   primary('mbCreateInvite',ic('plus',18)+'生成邀请卡')+
   (entries.length?group('本谱邀请记录',entries.map(x=>line('mbInvite:'+x.id,esc(x.name),'邀请 '+String(x.id).padStart(3,'0'),tag(labels[x.state]))).join('')):'')+
   note('原型仅模拟邀请与审批，不会发送微信消息。'))
 }
 function addInvite(){
  const id=f.invitations.length+1
  const x={id,name:'受邀家人 '+String(id).padStart(2,'0'),account:'guest'+id,by:name(f.account),state:'ready'}
  f.invitations.push(x)
  invitation(x)
 }
 function queue(){
  const list=f.invitations.filter(x=>x.state==='waiting')
  sheet('入谱申请',(list.length?panel(list.map(x=>line('mbInvite:'+x.id,esc(x.name),'申请加入本谱',tag('待审批'))).join('')):
   note('暂无待审批申请。可在邀请记录中查看申请结果。'))+btn('invite','查看邀请记录','full soft'))
 }
 function invitation(x){
  if(!x)return invitations()
  let body=''
  if(x.state==='ready'){
   body=card(f,x.by)+note('邀请卡已生成。现在可以模拟受邀家人打开卡片，提交入谱申请。')+
    primary('mbPreview:'+x.id,'模拟家人打开邀请')
  }else if(x.state==='waiting'){
   body=group('受邀家人',`<div class="pad">${esc(x.name)}${tag('待审批')}<small class="sub">邀请 ${x.id} · ${esc(x.by)} 发出</small></div>`)+
    note(`请核实申请人身份。通过后，对方可查阅「${esc(f.name)}」并提交建议。`)+pair('mbReject:'+x.id,'mbApprove:'+x.id,'通过申请','拒绝')
  }else{
   body=note(`${esc(x.name)} · ${labels[x.state]}。此邀请不可再次使用。`)
   if(x.state==='approved')body+=member(f,x.account)?primary('mbAs:'+x.account,'以这位家人的身份查看')+btn('manage','成员管理','full soft'):note('该成员已离开本谱。')
  }
  if(['ready','waiting'].includes(x.state))body+=`<div class="mbQuick">${btn('mbRevoke:'+x.id,'撤回邀请')}${btn('mbExpire:'+x.id,'模拟过期')}</div>`
  sheet(x.state==='ready'?'邀请家人':x.state==='waiting'?'审核入谱申请':'邀请详情',body+btn('invite','返回邀请记录','full red'))
 }
 function review(action,x){
  if(!x)return invitations()
  if(action==='mbPreview'&&x.state==='ready')return sheet('受邀家人视角',card(f,x.by)+note(`你正在以「${esc(x.name)}」申请。获批之前无法查看本谱内容。`)+primary('mbApply:'+x.id,'申请加入'))
  if(action==='mbApply'&&x.state==='ready'){
   x.state='waiting'
   render()
   return sheet('已提交入谱申请',note('正在等待管理员审批，通过后将以普通成员身份加入。')+primary('mbInvite:'+x.id,'返回管理员审核')+btn('close','稍后处理','full soft'))
  }
  if(action==='mbRevoke'&&['ready','waiting'].includes(x.state)){
   return sheet('撤回邀请',note('撤回后，此邀请和关联的待审申请都将失效。')+pair('mbInvite:'+x.id,'mbRevokeYes:'+x.id,'确认撤回'))
  }
  if(action==='mbReject'&&x.state==='waiting'){
   return sheet('拒绝入谱申请',note(`拒绝后，「${esc(x.name)}」无法凭这份邀请加入本谱。`)+pair('mbInvite:'+x.id,'mbRejectYes:'+x.id,'确认拒绝'))
  }
  if(x.state==='waiting'&&action==='mbApprove'&&!member(f,x.account)){
   f.members.push(actor(x.account,x.name,READER))
   x.state='approved'
  }else if(x.state==='waiting'&&action==='mbRejectYes')x.state='rejected'
  else if(['ready','waiting'].includes(x.state)&&action==='mbRevokeYes')x.state='revoked'
  else if(['ready','waiting'].includes(x.state)&&action==='mbExpire')x.state='expired'
  render()
  invitation(x)
 }

 function manage(){
  sheet('成员管理',note('成员账号与谱中人物分开管理。移除成员不会删除人物。')+
   (pendingCount()?panel(row('mbQueue','入谱申请','people',count(pendingCount()))):'')+
   panel(f.members.map(m=>m.id===f.account?`<div class="row"><span class="flex">${esc(m.name)} · 当前身份</span><small>${m.role}</small></div>`:row('mbRole:'+m.id,esc(m.name),'user',`<small>${m.role}</small>`)).join(''))+
   primary('invite','邀请家人')+btn('mbTransfer',f.transfer?'查看交接进度':'转让管理权','full soft'))
 }
 function roles(m){
  if(!m||m.id===f.account)return manage()
  const option=(key,role,body)=>line('mbSet'+key+':'+m.id,role,body,m.role===role?ic('check',16):'')
  sheet('设置成员权限',note(`「${esc(m.name)}」在本谱的身份`)+
   panel(option('Reader',READER,'查阅家谱、提交建议')+option('Editor',EDITOR,'编辑人物和关系、核实建议、撰写草稿'))+
   btn('mbRemove:'+m.id,'移除成员','full soft')+btn('manage','返回成员管理','full red'))
 }
 function roleAction(action,id){
  const m=member(f,id)
  if(!m||m.id===f.account||m.role===OWNER)return manage()
  if(action==='mbRole')return roles(m)
  if(action==='mbRemove')return sheet('移除成员',note(`「${esc(m.name)}」将失去本谱访问权，谱中人物和修订记录仍保留。`)+pair('mbRole:'+id,'mbRemoveYes:'+id,'确认移除'))
  if(action==='mbRemoveYes')detach(id)
  else m.role=action==='mbSetEditor'?EDITOR:READER
  render()
  manage()
  toast(action==='mbRemoveYes'?'已移除成员':'权限已更新')
 }
 function detach(id){
  if(f.transfer===id)f.transfer=null
  f.members=f.members.filter(m=>m.id!==id)
 }
 function leave(){
  if(owner())return sheet('退出当前家谱',note('本谱需要一位管理员。请先交接管理权，待继任者确认后再退出。')+primary('mbTransfer','转让管理权'))
  sheet('退出当前家谱',note(`退出「${esc(f.name)}」后，该身份失去本谱访问权。人物记录仍保留。演示将切回本谱管理员身份。`)+pair('close','mbLeaveYes','确认退出'))
 }
 function settings(){
  sheet('家谱设置',panel(row('mbRename','家谱名称','edit',`<small class="mbCurrent">${esc(f.name)}</small>`)+
   row('mbTransfer','转让管理权','people',f.transfer?tag('交接中'):'')+row('mbPrivacy','隐私与资料管理','user'))+
   (f.sampleId?note('内置示例可通过「重置体验」恢复。'):btn('mbDissolve','解散家谱','full red')))
 }
 function transfer(){
  const successor=member(f,f.transfer)
  if(successor)return sheet('交接管理权',note(`等待「${esc(successor.name)}」确认。确认前你仍是本谱管理员。`)+
   primary('mbAs:'+successor.id,'以继任者身份确认')+btn('mbWithdraw','撤回交接','full soft'))
  sheet('选择继任者',people().length?note('继任者确认后，你将成为普通成员。')+
   panel(people().map(m=>row('mbOffer:'+m.id,esc(m.name),'user',`<small>${m.role}</small>`)).join('')):
   note('还没有其他成员，请先邀请一位家人。')+primary('invite','邀请家人'))
 }
 function accept(){
  sheet('接任管理员',note(`你即将接任「${esc(f.name)}」管理员，负责审批入谱、管理成员和确认家族记忆。确认后原管理员转为普通成员。`)+pair('mbDecline','mbReceive','确认接任','暂不接受'))
 }
 function privacy(){
  const descriptions=['申请删除本人资料','申诉或纠正','申请隐藏姓名或资料']
  const requests=f.requests.filter(r=>r.author===f.account||owner())
  sheet('隐私与资料管理',note('仅本谱获准成员可查阅谱内可见资料。「设为我」是私人定位书签，不代表资料或照片授权。退出本谱不会自动删除人物。')+
   panel(descriptions.map((desc,i)=>row('mbRequest:'+i,desc,'edit')).join(''))+
   (requests.length?group(owner()?'本谱申请':'我的申请',requests.slice().reverse().map(r=>`<div class="row"><span class="flex">${esc(r.title)} ${tag('待核实')}<small class="sub">${esc(name(r.author))} · ${esc(r.note)}</small></span></div>`).join('')):'')+
   note('原型仅记录模拟申请，不执行真实删除。请勿填写真实个人信息。'))
 }
 function request(action,id){
  const title=id==='0'?'申请删除本人资料':id==='2'?'申请隐藏姓名或资料':'申诉或纠正'
  if(action==='mbRequest')return sheet(title,field('谱号、涉及内容与说明（请使用虚构信息）','mbReason','',100)+
   note('将交本谱管理员核实。本次只演示申请，不直接修改资料。')+primary('mbSaveRequest:'+id,'提交申请'))
  const reason=$('#mbReason')?.value.trim()
  if(!reason)return toast('请填写需要核实的内容')
  f.requests.push({title,author:f.account,note:reason})
  privacy()
  toast('模拟申请已提交')
 }
 function dispatch(code){
  const [action,id]=code.split(':')
  if(action==='join')return received()
  if(['mbSubmit','mbIncomingReview','mbIncomingNo','mbIncomingYes','mbOpen','mbRetry'].includes(action))return incomingAction(action)
  if(!f||!f.members||!member(f,f.account))return
  switch(action){
   case 'mbSwitch':return identities()
   case 'mbAs':
    if(!member(f,id))return toast('该成员已离开本谱')
    switchUser(id)
    if(f.transfer===id)return accept()
    return toast('已切换至'+name(id)+' · '+f.role)
   case 'mbPrivacy':return privacy()
   case 'mbRequest':case 'mbSaveRequest':return request(action,id)
   case 'mbLeave':return leave()
   case 'mbLeaveYes':{
    if(owner())return leave()
    const admin=f.members.find(m=>m.role===OWNER)
    if(!admin)return toast('请先确认管理员')
    detach(f.account)
    switchUser(admin.id)
    return toast('已退出，切回管理员体验')
   }
   case 'mbAccept':case 'mbReceive':case 'mbDecline':{
    if(owner()||f.transfer!==f.account)return toast('交接已失效')
    if(action==='mbAccept')return accept()
    if(action==='mbReceive'){
     const previous=f.members.find(m=>m.role===OWNER)
     if(!previous)return toast('管理员已变更')
     previous.role=READER
     member(f,f.account).role=f.role=OWNER
    }
    f.transfer=null
    closeSheet()
    render()
    return toast(action==='mbReceive'?'管理权交接完成':'已婉拒交接')
   }
  }
  if(!owner()||member(f,f.account).role!==OWNER)return toast('仅本谱管理员可操作')
  switch(action){
   case 'mbSettings':return settings()
   case 'mbRename':return sheet('修改家谱名称',field('家谱名称','mbName',f.name,12)+primary('mbSaveName','保存名称'))
   case 'mbSaveName':{
    const next=$('#mbName')?.value.trim()
    if(!next)return toast('请输入家谱名称')
    f.name=next
    render()
    settings()
    return toast('家谱名称已更新')
   }
   case 'mbDissolve':
    if(f.sampleId)return
    return sheet('解散家谱',note(`将从本地演示中移除「${esc(f.name)}」以及其中的人物、关系和家族记忆，此操作无法恢复。`)+field('输入完整家谱名称以确认','mbConfirm','',12)+pair('mbSettings','mbDissolveYes','确认解散'))
   case 'mbDissolveYes':
    if(f.sampleId||$('#mbConfirm')?.value.trim()!==f.name)return toast('请填写完整家谱名称')
    closeSheet()
    return removeFamily(f)
   case 'mbTransfer':return transfer()
   case 'mbOffer':case 'mbSendOffer':
    if(id===f.account||!member(f,id)||f.transfer)return transfer()
    if(action==='mbOffer')return sheet('发起交接',note(`将邀请「${esc(name(id))}」接任本谱管理员，确认后你将转为普通成员。`)+pair('mbTransfer','mbSendOffer:'+id,'发起交接'))
    f.transfer=id
    render()
    return transfer()
   case 'mbWithdraw':
    f.transfer=null
    render()
    return settings()
   case 'manage':return manage()
   case 'mbRole':case 'mbSetReader':case 'mbSetEditor':case 'mbRemove':case 'mbRemoveYes':return roleAction(action,id)
   case 'invite':return invitations()
   case 'mbCreateInvite':return addInvite()
   case 'mbQueue':return queue()
   case 'mbInvite':return invitation(f.invitations.find(x=>x.id===Number(id)))
   case 'mbPreview':case 'mbApply':case 'mbRevoke':case 'mbRevokeYes':case 'mbExpire':case 'mbApprove':case 'mbReject':case 'mbRejectYes':
    return review(action,f.invitations.find(x=>x.id===Number(id)))
  }
 }
 function act(code){
  if(!code.startsWith('mb')&&!['invite','manage','join'].includes(code))return false
  dispatch(code)
  return true
 }
 return {init,me,act,name,pending:()=>incoming,restore:value=>{incoming=value||null}}
})()
