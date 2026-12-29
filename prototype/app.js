'use strict'
const $=s=>document.querySelector(s), main=$('#main'), overlay=$('#overlay'), phone=$('#phone')
const paths={
 expand:'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5M4 4l5 5m11-5-5 5M4 20l5-5m11 5-5-5',
 fit:'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5M9 9h6v6H9z',
 minus:'M5 12h14',
 paint:'M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1-3.7q-2-2 1-3h2a5 5 0 0 0 4-6Q19 3 12 3ZM7 11h.5M9 7.5h.5M13.5 6.5h.5M17 9h.5',
 tree:'M9 3h6v5H9zM12 8v4M5 16v-4h14v4M2 16h6v5H2zM16 16h6v5h-6z',
 book:'M12 6C9 3 5 3 2 4v15q5-2 10 1 5-3 10-1V4q-5-2-10 2v14',
 list:'M8 6h13M8 12h13M8 18h13M3 6h.1M3 12h.1M3 18h.1',
 user:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0',
 people:'M14 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M3 20a7 6 0 0 1 14 0M17 5q6 3 0 7m1 3q4 1 4 5',
 plus:'M12 5v14M5 12h14', close:'M6 6l12 12M6 18L18 6',back:'M15 4l-8 8 8 8',next:'M9 5l7 7-7 7',down:'M5 9l7 7 7-7',
 camera:'M8 6l2-3h4l2 3h4q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V8q0-2 2-2zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
 image:'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2M3 17l5-5 4 4 5-6 4 5M10 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0',
 home:'M3 11l9-8 9 8M5 10v11h5v-6h4v6h5V10',
 target:'M12 2v4m0 12v4M2 12h4m12 0h4M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 reset:'M4 5v6h6M4 11a8.5 8.5 0 1 1 2 7',
 find:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
 edit:'M13 5H5q-2 0-2 2v12q0 2 2 2h12q2 0 2-2v-7M10 11l9-9 3 3-9 9-4 1z',
 check:'M4 12l5 5L20 6', more:'M5 12h.2M12 12h.2M19 12h.2',ring:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
}
const ic=(key,size=20)=>`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${key==='more'?4:1.8}" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[key]}"/></svg>`
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;")
const btn=(a,html,cls='',title='')=>`<button type="button" data-do="${a}" class="${cls}" aria-label="${esc(title||html.replace(/<[^>]+>/g,''))}">${html}</button>`
const arrow=`<span class="arrow">${ic('next',16)}</span>`
const row=(a,t,icon='',end='')=>btn(a,(icon?ic(icon):'')+`<span class="flex">${t}</span>${end}${arrow}`,'row')
const panel=s=>`<section class="panel">${s}</section>`
const primary=(a,s)=>btn(a,s,'primary full')
const field=(title,name,val='',max=16)=>`<label for="${name}">${title}</label><input id="${name}" maxlength="${max}" autocomplete="off" value="${esc(val)}">`
const person=(name,avatar=null,gen='',sex='未注明')=>({name,avatar,gen,sex,photos:avatar==null?[]:[avatar],parents:[],mates:[]})
let familySequence=0
function family(name,sampleId=null){return {name,sampleId,sessionId:'local-'+Date.now()+'-'+(++familySequence),people:[],me:null,focus:0,initial:0,stories:[],issues:[],role:'管理员',invited:false}}
let demo=family('林氏家谱','sample-lin')
demo.people=['林守仁','沈玉兰','林建国','周静宜','林知远','林知夏','林建华','方文清','周明德','程桂英','林知行','林知秋'].map((n,i)=>person(n,i,[16,16,17,17,18,18,17,17,16,16,18,18][i],i%2?'女':'男'))
const P=demo.people
for(let i of [0,2,6,8]){P[i].mates=[i+1];P[i+1].mates=[i]}
for(let [a,b,c] of [[2,0,1],[6,0,1],[3,8,9],[4,2,3],[5,2,3],[10,6,7],[11,6,7]])P[a].parents=[b,c]
P[2].photos=[12,13,14,15];P[0].photos.push(15,14);P[3].photos.push(13);P[4].photos.push(14)
demo.focus=2;demo.initial=2;demo.me=4
demo.stories=[
 {type:'家训',title:'一粥一饭，当思来处不易',text:'家中长辈常说，一粥一饭，当思来处不易。\n\n从前每到收稻的时节，祖父会领着孩子们走过田埂，把落在地里的稻穗一支支拾起。如今，每年家宴，家人依然会把这段往事讲给晚辈听。',source:'林守仁口述 · 林建国整理'},
 {type:'字辈',title:'林氏字辈 · 第十六世起',text:'守　建　知　礼　承\n文　德　泽　世　长\n\n本支始于「守」字，按谱记为第十六世。字辈供查阅，取名不作强制。',source:'本支家谱摘录'},
 {type:'大事记',title:'老宅修缮落成',text:'二〇一九年秋，老宅南侧的木窗和屋瓦修缮一新。家人从各地赶来，在院子里摆了两桌，拍下了一张难得的合影。',source:'林知远整理 · 2019 年'}]
let other=family('周氏家谱','sample-zhou')
other.people=[person('周明德',8,13,'男'),person('周静宜',3,14,'女')]
other.people[1].parents=[0];other.role='普通成员'
const lu=family('陆氏家谱','sample-lu')
lu.people=createLuPeople(person)
lu.me=lu.people.findIndex(p=>p.name==='陆知远')
lu.initial=lu.focus=lu.people[lu.me].parents[0]
lu.stories=[{type:'字辈',title:'陆氏七代字辈',text:'守　文　启　承　景　知　安\n\n本谱从第一世开始，第二世分为三支。按字辈查找，例如在完整家谱中搜索「陆知」，可以定位到第六世的家人。',source:'陆氏示例谱 · 虚构资料'}]
const families=[demo,other,lu]
const showLu=document.body.dataset.preview==='lu'||new URLSearchParams(location.search).get('demo')==='lu'
let f=showLu?lu:demo,page='home',pid=f.focus,stack=[],list=false,query='',filter='全部',selectedStory='',historyFocus=[],toastTimer
let dirLimit=20,relativeLimit=20,childPage=0,childBatch=0,dirTop=0
const data=()=>f.people, current=()=>data()[pid], edit=()=>f.role!=='普通成员', owner=()=>f.role==='管理员'
const ava=(p,size=46)=>`<span class="ava" style="--a:${size}px">${p.avatar==null||!photoVisible(p)?(/^成员 \d+$/.test(p.name)?ic('user',Math.round(size*.56)):esc(p.name[0])):PhotoBox.image(p.avatar)}</span>`
const no=i=>'谱号 '+String(i+1).padStart(3,'0')
const generation=p=>p.gen?'第 '+esc(p.gen)+' 世':'世次待考'
function kin(i){
 const p=data()[i]
 return {parents:p.parents,mates:p.mates,children:data().flatMap((x,j)=>x.parents.includes(i)?[j]:[])}
}
function term(k,i){
 const s=data()[i].sex
 return {parents:s==='男'?'父亲':s==='女'?'母亲':'家长',mates:'配偶',children:s==='男'?'儿子':s==='女'?'女儿':'子女'}[k]
}
function peopleRow(i,desc='',extended=false){
 const p=data()[i]
 return btn('profile:'+i,ava(p)+`<span class="flex"><b>${esc(p.name)}</b>${i===f.me?'<span class="tag">我</span>':''}<span class="sub">${generation(p)}　·　${no(i)}</span>${extended?personContext(i):''}</span><small>${esc(desc)}</small>${arrow}`,'row')
}
function relatives(i){
 const ids=Object.entries(kin(i)).flatMap(([k,v])=>v.map(j=>[j,term(k,j)]))
 const limit=relativeLimit
 return ids.slice(0,limit).map(([j,t])=>peopleRow(j,t)).join('')+
  (ids.length>limit?btn('moreRel','再看 '+Math.min(20,ids.length-limit)+' 位 · 余 '+(ids.length-limit)+' 位','red pageMore'):'')||'<p class="hint pad">尚未添加亲属</p>'
}
function node(i,label,active=false){
 const p=data()[i]
 return btn((active?'profile:':'center:')+i,ava(p)+'<b>'+esc(p.name)+'</b><small>'+label+'</small>','node'+(active?' focus':''),p.name+' · '+label+(active?'，查看资料':'，以此人为中心'))
}
function chart(i){
 const {parents,mates,children}=kin(i)
 const partner=mates[0],x=partner==null?0:-68.5
 const pair=parents.length===2&&data()[parents[0]].mates.includes(parents[1])
 const group=ids=>ids.map((j,n)=>ids.length===1?0:(n?68.5:-68.5))
 const stem=(points,end,invert=false)=>'<svg aria-hidden="true" class="localLines" viewBox="-120 0 240 24">'+points.map(pt=>'<path d="M '+pt+' '+(invert?24:0)+' V 12 H '+end+' V '+(invert?0:24)+'"/>').join('')+'</svg>'
 const upper=parents.length?'<div class="nodes '+(pair?'pair up':'')+'">'+parents.map(j=>node(j,term('parents',j))).join('')+'</div>'+stem(pair?[0]:group(parents),x):''
 const cap=15-1-parents.length-Number(partner!=null)
 const visible=children.slice(childBatch*cap,(childBatch+1)*cap)
 const groups=[]
 // Use a separate page for children whose other parent is not recorded as this spouse.
 for(const joint of [true,false]){
  const ids=visible.filter(j=>(partner!=null&&data()[j].parents.includes(partner))===joint)
  for(let j=0;j<ids.length;j+=2)groups.push({joint,ids:ids.slice(j,j+2)})
 }
 const pos=Math.max(0,Math.min(childPage,groups.length-1))
 const lower=groups.map(({ids,joint},n)=>'<div class="childRow" '+(n===pos?'':'hidden')+'>'+stem(group(ids),joint?0:x,true)+'<div class="nodes">'+ids.map(j=>node(j,term('children',j))).join('')+'</div></div>').join('')
 const others=children.length-(groups[pos]?.ids.length||0)
 const prev=pos>0||childBatch>0,next=pos+1<groups.length||(childBatch+1)*cap<children.length
 const turn=(forward)=>btn('childPage:'+(forward?(pos+1<groups.length?childBatch+','+(pos+1):(childBatch+1)+',0'):(pos>0?childBatch+','+(pos-1):(childBatch-1)+',99')),ic(forward?'next':'back',16),'soft',forward?'下一组子女':'上一组子女')
 const paging=others?'<div class="childNav">'+(prev?turn(false):'<i></i>')+btn('list','还有 '+others+' 位子女 · 查看列表','red')+(next?turn(true):'<i></i>')+'</div>':''
 const center=node(i,i===f.me?'我':generation(data()[i]),true)
 return '<div class="tree">'+upper+'<div class="nodes '+(partner!=null?'pair ':'')+(groups[pos]?.joint?'up':'')+'">'+center+(partner!=null?node(partner,'配偶'):'')+'</div>'+lower+paging+
 (mates.length>1?btn('list','其余 '+(mates.length-1)+' 位配偶 · 查看列表','full red'):'')+'</div>'
}
function home(){
 if(!data().length)return panel('<div class="empty firstEntry">'+ic('tree',40)+'<h3>从第一位家人开始</h3><p>'+(edit()?'不必先找始祖。先记下自己或熟悉的长辈，之后随时补全亲属。':'家谱已建好，等待修谱人录入第一位家人。')+'</p>'+(edit()?primary('first:me','从我开始')+btn('first:kin','从一位家人开始','soft full'):'')+'</div>')+journey()
 const away=f.focus!==f.initial,atMe=f.focus===f.me
 const initialLink=away&&!atMe?btn('initial',ic('reset',15)+'返回初始图','initialLink red'):''
 return panel(`<div class="head"><h2>${list?'亲属列表':'世系图'}</h2>${initialLink}<div class="switch">${btn('chart',ic('tree',17),list?'':'on','世系图')+btn('list',ic('list',17),list?'on':'','亲属列表')}</div></div>
 ${list?peopleRow(f.focus,'当前人物')+relatives(f.focus):chart(f.focus)}
 <div class="actions">${away&&atMe?btn('initial',ic('reset',18)+'返回初始图','soft'):btn('mine',ic('target',18)+'回到我','soft')}${edit()?btn('add:'+f.focus,ic('plus',19)+'添加亲属','primary'):btn('profile:'+f.focus,'查看资料','primary')}</div>`)+journey()+Heritage.preview()
}
function results(){
 const rows=data().map((p,i)=>i).filter(i=>matchesPerson(i,query))
 const count=$('#dirCount')
 if(count)count.textContent=query.trim()?'找到 '+rows.length+' 人':'共 '+rows.length+' 人'
 return rows.slice(0,dirLimit).map(i=>peopleRow(i,'',true)).join('')+
  (rows.length>dirLimit?btn('moreDir','加载更多 · 余 '+(rows.length-dirLimit)+' 人','red pageMore'):'')||'<div class="empty">未找到相关人物</div>'
}
function directory(){
 return `<div class="search">${ic('find')}<input type="search" placeholder="搜索姓名、别名、支系或谱号" id="search" value="${esc(query)}"></div>
 <div class="between dirHeader"><small>${esc(f.name)} · <span id="dirCount">${query.trim()?'找到 '+data().filter((p,i)=>matchesPerson(i,query)).length+' 人':'共 '+data().length+' 人'}</span></small>${edit()?btn(data().length?'standalone':'first:kin',ic('plus',16)+'新增人物','red'):''}</div>
 <section id="results" class="panel">${results()}</section>`
}
function canAddPhotos(p){return edit()&&p.life!=='待考'&&p.photos.length<9}
function profile(){
 let p=current()
 const photos=(photoVisible(p)?p.photos:[]).slice(0,4).map((v,i)=>btn('photo:'+i,PhotoBox.image(v),'thumb','查看照片 '+(i+1))).join('')
 return `<div class="profile">${ava(p,82)}<div class="flex"><strong>${esc(p.name)}</strong>${pid===f.me?'<span class="tag">我</span>':''}<span class="sub">${generation(p)} · ${no(pid)}</span></div>${edit()?btn('edit',ic('edit',18)+'编辑','red'):''}</div>`
 +panel(`<div class="row"><div class="photosLabel">${btn('photos','照片')}${canAddPhotos(p)?btn('pick','＋ 上传','red'):''}</div><div class="thumbs">${photos}${p.photos.length<4&&canAddPhotos(p)?btn('pick',ic('plus'),'plus','上传照片'):''}</div>${btn('photos',arrow,'','管理照片')}</div>`+row('locate','在谱中查看','tree',`<small>${esc(f.name)}</small>`))
 +PeopleUI.info(pid)
 +`<div class="group between">直系亲属与配偶 ${edit()?btn('add:'+pid,'＋ 添加亲属','red'):''}</div>`+panel(relatives(pid))
 +panel((f.me===pid?row('unbookmark','取消「我」书签','target'):row('bookmark','设为我','target'))+row('issue','提交纠错建议','edit'))
}
function gallery(){
 let p=current()
 if(!photoVisible(p))return panel('<div class="empty">'+ic('image',38)+'<h3>暂无可查看的照片</h3></div>')
 return `<div class="between" style="padding:18px 0">${ava(p,48)}<h3 class="flex">${esc(p.name)}</h3><small>${p.photos.length} / 9 张</small></div>
 <div class="gallery">${p.photos.map((v,i)=>btn('photo:'+i,PhotoBox.image(v)+(v===p.avatar?'<i>头像</i>':''),'','预览照片 '+(i+1))).join('')}${canAddPhotos(p)?btn('pick',ic('plus',32),'plus','选择照片'):''}</div>
 ${canAddPhotos(p)?primary('pick',ic('camera')+'上传照片'):''}
 ${photoSettings(p)}
 <p class="hint">${edit()?'点击照片可设为头像或删除。仅选择有权使用的照片，每张不超过 8 MB。':'仅供本谱成员查看。'}<br>原型仅在当前页面预览，刷新后清除，不会上传服务器。</p>`
}
function appearance(){
 const {names,draft}=Appearance
 const pref=Appearance.read(f), personal=draft.scope==='personal'
 const title=personal?'个人主题':'家族默认'
 const choice=(id,label)=>{
  const follow=id==='follow',selected=pref[draft.scope]===(follow?null:id)
  const preview=!personal&&!selected&&draft.value===id
  const desc=follow?'当前为'+names[pref.family]:!personal&&selected?'当前默认':''
  return `<button class="skin${preview?' previewing':''}" type="button" data-do="skin:${id}" aria-pressed="${selected}">
   <span aria-hidden="true" class="swatch" data-art="${follow?pref.family:id}"></span>
   <span class="flex"><b>${label}</b>${desc?`<small>${desc}</small>`:''}</span>
   ${preview?'<span class="previewLabel">预览中</span>':`<span class="radio">${selected?ic('check',15):''}</span>`}</button>`
 }
 const follow=personal?choice('follow','跟随家族'):''
 const cards=Object.entries(names).map(([id,name])=>choice(id,name)).join('')
 const info=personal?'点选即生效，仅改变你在本谱中的显示。':
  '点选预览，确认后仅影响跟随家族的成员。'+(pref.personal?'你仍使用'+names[pref.personal]+'。':'')
 return `<div class="appearance">
  <div class="between"><h2>${esc(f.name)}</h2><small>${f.role}</small></div>
  ${owner()?`<div class="scope">${['个人主题','家族默认'].map((t,i)=>btn('scope:'+(i?'family':'personal'),t,title===t?'on':'')).join('')}</div>`:''}
  <p class="hint">${info}</p>
  <div class="skins">${follow+cards}</div></div>`
}
function themeFooter(){
 const {scope,value}=Appearance.draft
 if(scope!=='family'||!owner()||value===Appearance.read(f).family)return ''
 return '<div class="themeFooter">'+btn('cancelPreview','取消','soft')+btn('applyTheme','设为家族默认','primary')+'</div>'
}
function refreshAppearance(){
 const top=$('.scroll').scrollTop,active=document.activeElement?.dataset.do
 render()
 const scroll=$('.scroll')
 scroll.scrollTop=top
 if(active)Array.from(scroll.querySelectorAll('button')).find(x=>x.dataset.do===active)?.focus({preventScroll:true})
 scroll.querySelector('.previewing')?.scrollIntoView({block:'nearest'})
}
function render(){
 FamilyMap.unmount()
 phone.scrollTop=0
 if(page==='welcome')return welcome()
 if(page!=='appearance')Appearance.applyFamily(f)
 const titles={home:'我的家谱',fullTree:'完整家谱',appearance:'主题换肤',dir:'族人名录',profile:'个人资料',photos:'个人照片',me:'我的',memory:'家族记忆',article:'家族记忆',issues:'修谱建议'}
 const tabs=[['home','家谱','tree'],['dir','名录','book'],['me','我的','user']]
 const root=tabs.some(([k])=>page===k)
 const onHome=page==='home',i=f.focus
 main.className=onHome?'cover':page==='fullTree'?'mapPage':''
 main.innerHTML=`<header>${root?'':btn('back',ic('back',22),'left','返回')}${titles[page]}<div class="capsule">${btn('menu',ic('more',21),'','更多')}<i></i>${btn('exit',ic('ring',21),'','结束体验')}</div></header>
 ${onHome?`<div class="hero">${btn('switch','<span>'+esc(f.name)+'</span>'+ic('down',19))}<div class="familyMeta"><p>${f===demo?'安徽 · 歙县　｜　':''}共 ${data().length} 人</p>${data().length?btn('fullTree',ic('expand',15)+'完整家谱','openTree'):''}</div></div>`:''}
 <div class="scroll">${{home,fullTree:FamilyMap.html,dir:directory,profile,photos:gallery,me:Members.me,memory:Heritage.memory,article:Heritage.article,issues:PeopleUI.issues,appearance}[page]()}</div>
 ${page==='appearance'?themeFooter():''}
 ${root?'<nav>'+tabs.map(([k,t,icon])=>btn(k,ic(icon,24)+t,k===page?'active':'')).join('')+'</nav>':''}`
 renderTools()
 if($('#search')){
  $('#search').oninput=e=>{query=e.target.value;dirLimit=20;$('#results').innerHTML=results()}
  $('.scroll').scrollTop=dirTop
 }
 if(onHome&&historyFocus.length) $('header').insertAdjacentHTML('afterbegin',btn('prior',ic('back'),'left','上一位'))
 if(page==='fullTree')FamilyMap.mount()
}
function go(key,i){
 closeSheet()
 if(page==='dir'&&$('#search'))dirTop=$('.scroll').scrollTop
 if(['home','dir','me'].includes(key)){stack=[];if(key!=='home')historyFocus=[]}
 else if(page!=='appearance'&&(page!==key||pid!==i))stack.push([page,pid,$('.scroll')?.scrollTop||0,selectedStory,filter,relativeLimit])
 page=key;if(i!=null)pid=i;if(key==='profile')relativeLimit=20;render()
}
function back(){
 if(page==='fullTree'&&FamilyMap.endTrace())return
 const [key,i,top,story,tab,limit]=stack.pop()||['home',f.focus,0]
 page=key;pid=i;selectedStory=story;filter=tab||'全部';relativeLimit=limit||20;render();$('.scroll').scrollTop=top
}
function closeSheet(){overlay.innerHTML='';dirtySheet=false;phone.scrollTop=0;main.inert=false}
function sheet(title,html){
 clearTimeout(toastTimer);$('#toast').style.display='none'
 dirtySheet=false;main.inert=true
 overlay.innerHTML=`<div class="sheetBg"><section class="sheet" role="dialog" aria-label="${esc(title)}"><div class="head"><h2>${esc(title)}</h2>${btn('close',ic('close'),'','关闭')}</div>${html}</section></div>`
}
function toast(s){
 let t=$('#toast');t.textContent=s;t.style.display='block';clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.style.display='none',2300)
}
function switchFamily(g){
 Members.init(g);Heritage.init(g);page='home';f=g;query='';list=false;dirTop=childPage=childBatch=0;dirLimit=relativeLimit=20;selectedStory='';filter='全部';historyFocus=[];pid=f.focus;go('home')
}
const focus=i=>{
 const prev={focus:f.focus,list,childPage,childBatch,relativeLimit}
 if(i!==f.focus||list!==false){
  const last=historyFocus.at(-1)
  if(!last||last.focus!==prev.focus||last.list!==prev.list)historyFocus.push(prev)
 }
 childPage=childBatch=0;relativeLimit=20;f.focus=i;list=false;go('home')
}
function familySheet(){
 sheet('我的家谱',panel(families.map((g,j)=>btn('family:'+j,ic('book')+`<span class="flex">${esc(g.name)}${g===lu?'<span class="tag">七代示例</span>':''}<small class="sub">${g.role} · ${g.people.length} 人 · ${familyLabel(g)}</small></span>${f===g?ic('check'):''}`,'row')).join(''))+primary('create','创建新家谱')+btn('join','受邀加入','full soft'))
}
function act(code){
 if(PeopleUI.act(code)||Heritage.act(code)||Members.act(code))return
 if(extraAction(code))return
 let [a,v]=code.split(':'),n=Number(v)
 switch(a){
 case 'close':return tryClose()
 case 'back':return back()
 case 'fullTree':FamilyMap.start();return go('fullTree')
 case 'mapKin':return FamilyMap.traceTo(n)
 case 'mapDetails':return FamilyMap.relationship(n)
 case 'mapEndTrace':return FamilyMap.endTrace()
 case 'mapAll':return FamilyMap.all()
 case 'mapLine':return FamilyMap.mine()
 case 'mapBranches':return FamilyMap.manage()
 case 'mapFold':return FamilyMap.toggle(n)
 case 'mapFind':return FamilyMap.find()
 case 'mapPick':closeSheet();return FamilyMap.center(n)
 case 'mapMe':return FamilyMap.center(f.me)
 case 'mapFit':return FamilyMap.fit()
 case 'mapZoom':return FamilyMap.step(n)
 case 'mapActual':return FamilyMap.actual()
 case 'appearance':
  if(page==='appearance')return closeSheet()
  Appearance.begin();return go('appearance')
 case 'scope':
  if(page!=='appearance'||!owner()||!['personal','family'].includes(v)||Appearance.draft.scope===v)return
  Appearance.begin(v);return refreshAppearance()
 case 'skin':
  if(page!=='appearance')return
  if(!Appearance.choose(v))return toast('主题切换失败，请重试')
  return refreshAppearance()
 case 'cancelPreview':
  if(page!=='appearance'||!owner()||Appearance.draft.scope!=='family')return
  Appearance.begin('family');return refreshAppearance()
 case 'applyTheme':{
  if(page!=='appearance'||!owner()||Appearance.draft.scope!=='family')return
  if(!Appearance.commit())return toast('无法修改此主题设置')
  back()
  return toast('已更新本谱默认主题')
 }
 case 'home':case 'dir':case 'me':case 'photos':case 'issues':return go(a)
 case 'profile':return go(a,n)
 case 'quick':closeSheet();if(!data().length)return toast('请先添加第一人');return go('profile',activePerson())
 case 'switch':return familySheet()
 case 'family':return switchFamily(families[n])
 case 'prior':{
  const prev=historyFocus.pop()
  if(!prev)return
  f.focus=prev.focus;list=!!prev.list;childBatch=prev.childBatch;childPage=prev.childPage;relativeLimit=prev.relativeLimit;return render()
 }
 case 'initial':childBatch=childPage=0;historyFocus=[];f.focus=f.initial;list=false;pid=f.initial;return go('home')
 case 'locate':return focus(pid)
 case 'list':case 'chart':list=a==='list';return render()
 case 'mine':return f.me!=null?focus(f.me):sheet('还没有设置「我」','<p class="hint">从名录进入自己的资料页，点击「设为我」。仅本人可见。</p>'+primary('dir','打开名录'))
 case 'bookmark':f.me=pid;graphChanged();render();return toast('已设置私人书签')
 case 'menu':return sheet('更多',panel(row('switch','切换家谱','book')+row('appearance','主题换肤','paint')+(data().length?row('quick','查看'+esc(data()[activePerson()].name)+'的资料','user'):'')+row('memory','家族记忆','book')+row('about','关于此原型','ring')+row('reset','重置体验','reset')))
 case 'about':return sheet('云谱 · 交互原型','<p class="hint">人物、照片和谱系均为虚构示例。本机保存练习谱与模拟记录，照片刷新清空。请勿填写真实信息。未连接微信和云端，邀请与审批仅作流程演示。</p>'+primary('close','知道了'))
 case 'exit':return sheet('结束体验',primary('home','返回家谱首页')+btn('welcome','回到欢迎页','soft full')+btn('reset','清空本次操作并重置','soft full'))
 case 'reset':return sheet('重置体验','<p class="hint">将清除这个入口保存的全部练习谱、人物、模拟申请与照片，所有主题恢复为暖宣纸。</p>'+primary('restart','确认重置'))
 case 'restart':return resetAll()
 case 'create':return sheet('创建家谱',field('家谱名称','familyName','我的家谱',12)+'<p class="hint">仅受邀并通过审批的家人可见。仅使用虚构资料。练习谱自动保存在当前浏览器，照片除外。</p>'+primary('new','创建私有家谱'))
 case 'new':{const name=$('#familyName').value.trim();if(!name)return toast('请输入家谱名称');families.push(family(name));return switchFamily(families.at(-1))}
 case 'pick':return pick()
 case 'photo':if(!photoVisible(current()))return;return PhotoBox.open({host:phone,person:current(),index:n,editable:edit(),onChange:render,onClose:render})
 }}
bindExperience()
function resize(){document.documentElement.style.setProperty('--scale',Math.min(1.12,(innerHeight-32)/868,(innerWidth-10)/414))}
window.addEventListener('resize',resize);resize();restoreWorkspace();render()
if(showLu)act('fullTree')
