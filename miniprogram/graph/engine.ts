import { avatarRef } from '../core/photo-avatars'
import { Family, Person, matchesPerson, personHint, personNo } from '../core/model'

export interface Point { x: number; y: number }
type Card = Point & { i: number }
type Step = 'up' | 'down' | 'mate'
type Path = { ids: number[]; steps: Step[] }
type Link = { d: string; x?: number; y?: number; kind: 'child' | 'mate' }
type Layout = {
  nodes: Card[]; links: Link[]; positions: Map<number,Card>; linear: boolean
  w: number; h: number; width: number; height: number
}
type Branches = {
  groups: Map<number,{id: number; partner: number | null}>; folded: Set<number>; mine: number | null
  compute(path?: number[]): Layout; toggle(id: number): void; reset(id?: number | null): void
  below(id: number): Set<number>; reveal(id: number): void
}

// These modules are pure graph calculations shared with the HTML prototype.
// Only the compacted layout uses local indices. All UI operations use the original IDs.
const indexBranches: (people: Person[]) => unknown = require('./branches')
const layout: (people: Person[], linear?: boolean) => unknown = require('./tree-layout')
const branchView: (people: Person[], index: unknown, run: typeof layout, me: number | null) => Branches = require('./branch-view')
const findPath: (people: Person[], me: number | null, i: number) => Path | null = require('./kin-path')
const segments: (g: Layout, p: Path) => Link[] = require('./kin-segments')
const names: { kinTitle(people: Person[], path: Path): string; kinStep(step: Step, sex: string): string } = require('./kin-title')

type Camera = Point & { k: number; fitted: boolean }
type Box = { left: number; top: number; right: number; bottom: number }
type Stroke = Box & { type: string; active: boolean }
type Trace = {
  target: number; path: Path; lit: Set<number>; ancestor: number | null; title: string
  original: { graph: Layout; camera: Camera; selected: number }
}
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min,v))
const box = (x: number, y: number, x2: number, y2: number): Box =>
  ({ left: Math.min(x,x2), top: Math.min(y,y2), right: Math.max(x,x2), bottom: Math.max(y,y2) })
const hits = (a: Box,b: Box) => a.right >= b.left && a.left <= b.right && a.top <= b.bottom && a.bottom >= b.top

// Each layout link is an orthogonal polyline with one or more disjoint subpaths.
// Split it into native rectangles once at layout time, never inside touchmove.
function strokes(links: Link[], active: boolean): Stroke[] {
  const lines: Stroke[] = []
  for (const link of links) {
    let x=0,y=0
    const parts=link.d.match(/[MHVhv]|-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/g) || []
    for (let i=0; i<parts.length;) {
      const cmd=parts[i++], v=Number(parts[i++])
      if (cmd==='M') { x=v;y=Number(parts[i++]);continue }
      const horizontal=cmd==='H'||cmd==='h'
      const nx=horizontal?(cmd==='H'?v:x+v):x
      const ny=horizontal?y:(cmd==='V'?v:y+v)
      if (x!==nx || y!==ny) lines.push({...box(x,y,nx,ny),type:horizontal?'across':'down',active})
      x=nx; y=ny
    }
    if(link.x!==undefined && link.y!==undefined)lines.push({...box(link.x,link.y,link.x,link.y),type:'diamond',active})
  }
  return lines
}

function meta(p: Person) {
  return (p.gen?'第 '+p.gen+' 世':'世次待考')+((p.sex==='男'||p.sex==='女')?' · '+p.sex:'')
}
const gender = (p: Person) => p.sex==='男'?'male':p.sex==='女'?'female':''
const short = (s: string) => s.replace(/^成员 (\d{3,})$/, '$1')
export function visibleId(family: Family, id: number | null): number | null {
  return id !== null && Number.isInteger(id) && family.people[id] && !family.people[id].deleted ? id : null
}

export class Atlas {
  family: Family
  branches: Branches
  selected: number
  trace: Trace | null = null
  graph: Layout
  camera: Camera = {x:0,y:0,k:1,fitted:true}
  width=0
  height=0
  lines: Stroke[]=[]
  private minScale=1
  private fitX=1
  private fitY=1
  private window: Box | null = null

  constructor(family: Family, width: number, height: number) {
    this.family=family
    const people=family.people
    this.branches=branchView(people,indexBranches(people),layout,this.me)
    this.selected=this.defaultSelection()
    this.graph=this.branches.compute()
    this.width=width; this.height=height
    this.rebuild(this.graph)
  }
  private defaultSelection(){
    return this.branches.mine ?? visibleId(this.family,this.family.focus) ?? visibleId(this.family,this.family.initial) ?? this.family.people.findIndex(p=>!p.deleted)
  }
  get me(){return visibleId(this.family,this.family.me)}
  get mine(){return this.branches.mine!==null}
  get tall(){return !this.graph.linear&&(this.graph.width>850||this.graph.height>800)}
  get vertical(){
    const k=this.camera.k
    if(!this.tall||k>=.65)return k
    return k+Math.max(0,this.fitY-this.fitX)*clamp((.65-k)/(.65-this.fitX),0,1)
  }

  resize(width: number,height: number){
    if(this.width===width&&this.height===height)return
    this.width=width;this.height=height
    this.rebuild(this.graph)
    if(this.trace)this.trace.original.camera.fitted=true
  }

  private rebuild(graph: Layout) {
    this.graph=graph
    this.window=null
    this.lines=strokes(graph.links,false)
    const route=this.trace
    this.minScale=Math.min(1.15,Math.max(1,this.width-30)/Math.max(1,graph.width),Math.max(1,this.height-36)/Math.max(1,graph.height))
    this.fitX=this.minScale
    this.fitY=Math.min(.48,(this.height-36)/Math.max(1,graph.height))
    if(route){
      const active=strokes(segments(graph,route.path),true)
      this.lines=this.lines.concat(active)
      const bounds=this.routeBounds(active)
      const maxY=(this.height-52)/(bounds.bottom-bounds.top)
      this.fitX=Math.max(this.minScale, Math.min(1.2,(this.width-40)/(bounds.right-bounds.left),maxY))
      this.fitY=Math.min(.56,maxY)
    }
    this.fit()
  }

  private routeBounds(active: Stroke[]) {
    const g=this.graph
    const boxes: Box[]=active.slice()
    for(const n of g.nodes)if(this.trace?.lit.has(n.i))boxes.push(box(n.x,n.y,n.x+g.w,n.y+g.h))
    return {
      left:Math.min(...boxes.map(b=>b.left)),top:Math.min(...boxes.map(b=>b.top)),
      right:Math.max(...boxes.map(b=>b.right)),bottom:Math.max(...boxes.map(b=>b.bottom))
    }
  }
  fit() {
    const g=this.graph
    this.camera={k:this.fitX,x:g.width/2,y:g.height/2,fitted:true}
    if(this.trace){
      const b=this.routeBounds(this.lines.filter(s=>s.active))
      if(g.width*this.fitX>this.width-16)this.camera.x=(b.left+b.right)/2
      if(g.height*this.vertical>this.height-16)this.camera.y=(b.top+b.bottom)/2
    }
  }
  // Anchor the same world point under the moving midpoint through every pinch.
  move(from: Point, to: Point, ratio=1){
    const {k,x,y}=this.camera, prevY=this.vertical
    this.camera.k=clamp(k*ratio,Math.min(.35,this.minScale),3)
    this.camera.x=clamp(x+(from.x-this.width/2)/k-(to.x-this.width/2)/this.camera.k,0,this.graph.width)
    this.camera.y=clamp(y+(from.y-this.height/2)/prevY-(to.y-this.height/2)/this.vertical,0,this.graph.height)
    this.camera.fitted=false
  }
  zoom(ratio:number){
    const mid={x:this.width/2,y:this.height/2}
    this.move(mid,mid,this.tall&&this.camera.k<.65?ratio*ratio:ratio)
  }
  zoomArea(point: Point) {
    if (this.trace || this.camera.k >= .1) return
    this.move(point, { x: this.width / 2, y: this.height / 2 }, .35 / this.camera.k)
  }
  scope(mine:boolean){
    this.trace=null
    this.branches.reset(mine?this.me:null)
    this.selected=this.defaultSelection()
    this.rebuild(this.branches.compute())
  }
  toggle(id:number) {
    if(!this.branches.groups.has(id)||this.trace)return
    const {k,x,y,fitted}=this.camera
    const n=this.graph.positions.get(id)
    const dx=n?(n.x+this.graph.w/2-x)*k:0,dy=n?(n.y+this.graph.h/2-y)*this.vertical:0
    this.branches.toggle(id)
    this.rebuild(this.branches.compute())
    if(!this.graph.positions.has(this.selected))this.selected=id
    const after=this.graph.positions.get(id)
    if(!fitted&&n&&after&&Math.abs(dx)<this.width/2&&Math.abs(dy)<this.height/2){
      this.camera.k=k
      this.camera={x:after.x+this.graph.w/2-dx/k,y:after.y+this.graph.h/2-dy/this.vertical,k,fitted:false}
    }
  }
  locate(i:number){
    this.restore()
    const wasMine=this.mine
    if(!this.graph.positions.has(i)){
      this.branches.reveal(i)
      this.rebuild(this.branches.compute())
    }
    const n=this.graph.positions.get(i)
    if(n){
      this.selected=i
      this.window=null
      this.camera={x:n.x+this.graph.w/2,y:n.y+this.graph.h/2,k:Math.max(1.25,this.camera.k),fitted:false}
    }
    return wasMine&&!this.mine
  }
  select(i:number): 'zoom'|'trace'|'details'|'skip' {
    const {people}=this.family
    if(!this.graph.positions.has(i))return 'skip'
    if(!this.trace&&this.camera.k<.10){this.locate(i);return 'zoom'}
    if(this.trace?.target===i)return 'details'
    const path=findPath(people,this.me,i)
    if(!path?.steps.length){
      this.restore()
      if(!this.graph.positions.has(i))this.locate(i)
      this.selected=i
      this.window=null
      return 'details'
    }
    const original=this.trace?.original||{graph:this.graph,selected:this.selected,camera:{...this.camera}}
    const next=path.ids.every(id=>original.graph.positions.has(id))?original.graph:this.branches.compute(path.ids)
    const junction=path.steps.indexOf('down')
    const ancestor=junction>0&&path.steps.every((step,j)=>step===(j<junction?'up':'down'))?path.ids[junction]:null
    this.trace={target:i,path,ancestor,original,title:names.kinTitle(people,path),lit:new Set(path.ids)}
    this.selected=i
    this.rebuild(next)
    return 'trace'
  }
  restore(){
    const prior=this.trace?.original
    if(!prior)return false
    this.trace=null
    this.selected=prior.selected
    this.rebuild(prior.graph)
    if(!prior.camera.fitted)this.camera={...prior.camera}
    return true
  }
  details(){
    const {people}=this.family,me=this.me
    const t=this.trace
    const person=people[this.selected]
    const title=t?t.title:me===null?'未设置「我」':me===this.selected?'我本人':'路径未连通'
    const note=t?'':me===null?'请在名录中打开自己的资料并点「设为我」。':me===this.selected?'已定位本谱中的自己。':'当前可见记录还没有连通你们，暂时无法判断称谓。'
    const steps=t?t.path.ids.map((i,j)=>({
      id:i,name:people[i].name,no:personNo(i),common:t.ancestor===i,
      via:j?people[t.path.ids[j-1]].name+'的'+names.kinStep(t.path.steps[j-1],people[i].sex):'我'
    })):[]
    return {name:person.name,no:personNo(this.selected),meta:meta(person),title,note,steps,
      ancestor:t&&t.ancestor!==null?people[t.ancestor].name:''}
  }
  results(branches:boolean,query:string){
    const {people}=this.family
    if(!branches)return people.reduce((rows: {id:number; name:string; desc:string; action:string; initial:string; avatar:ReturnType<typeof avatarRef>}[],p,id)=>{
      if(matchesPerson(this.family,id,query)){
        const hint=personHint(this.family,id)
        rows.push({id,name:p.name,initial:Array.from(short(p.name))[0],avatar:avatarRef(this.family,id),
          desc:personNo(id)+' · '+meta(p)+(hint?' · '+hint:''),action:'定位'})
      }
      return rows
    },[])
    const rows=[]
    for(const {id,partner} of this.branches.groups.values()){
      if(!this.mine&&!this.graph.positions.has(id))continue
      if(!matchesPerson(this.family,id,query)&&(partner===null||!matchesPerson(this.family,partner,query)))continue
      const folded=this.branches.folded.has(id)
      rows.push({id,name:people[id].name+(partner!==null?' · '+people[partner].name:''),desc:personNo(id)+' · 下含 '+this.branches.below(id).size+' 人',action:folded?'展开':'折叠'})
    }
    return rows.sort((a,b)=>Number(this.branches.folded.has(b.id))-Number(this.branches.folded.has(a.id))||a.id-b.id)
  }
  // Only re-send geometry after a layout change or crossing the overscan margin.
  frame(){
    const {x,y,k}=this.camera,ky=this.vertical,g=this.graph
    const rx=this.width/2/k, ry=this.height/2/ky
    const viewport=box(x-rx,y-ry,x+rx,y+ry)
    const tx=this.width/2-x*k,ty=this.height/2-y*ky
    const compact=this.tall&&k<.65
    const shortLine=g.linear&&k<.78
    const size=Math.min(k*g.w*.83,ky*g.h*.27,16)
    const stroke=clamp(k*1.7,1.15,3)
    const style=[
      'transform:translate3d('+tx+'px,'+ty+'px,0) scale('+k+','+ky+')',
      '--tile-width:'+g.w+'px','--tile-height:'+g.h+'px',
      '--tx:'+(stroke/k)+'px','--ty:'+(stroke/ky)+'px',
      '--tag-scale:scale('+size/(32*k)+','+size/(32*ky)+')',
      '--pin-scale:scale('+1/k+','+1/ky+')'
    ].join(';')
    const mode=(compact?'vertical':shortLine?'mini':g.linear?'wide':'normal')+
      (k<.68?' sparse':'')+(this.trace?' tracing':'')
    const win=this.window
    const transform={style,mode,vertical:compact,condensed:compact||shortLine,portraits:k>=.55&&!compact&&!shortLine,
      percent:k<.01?'<1%':Math.round(k*100)+'%',tiny:k<.10&&!this.trace}
    if(win&&win.left<=viewport.left&&win.right>=viewport.right&&win.top<=viewport.top&&win.bottom>=viewport.bottom&&
       (win.right-win.left<rx*8||g.nodes.length<=100))return transform
    const pad=box(x-1.7*rx,y-1.7*ry,x+1.7*rx,y+1.7*ry)
    this.window=pad
    const cards=[]
    for(const n of g.nodes){
      if(!hits(pad,box(n.x,n.y,n.x+g.w,n.y+g.h)))continue
      const p=this.family.people[n.i],mine=this.family.me===n.i,lit=this.trace?.lit.has(n.i)
      const text=short(p.name)
      cards.push({
        id:n.i,x:n.x,y:n.y,name:p.name,meta:meta(p),initial:Array.from(text)[0],mine,
        avatar:avatarRef(this.family,n.i),tag:text,vertical:Array.from(text).slice(0,4).join('\n'),
        color:gender(p)+(lit?' on':'')+(this.selected===n.i?' selected':''),
        label:[p.name,personNo(n.i),meta(p),mine?'我':'',lit?'关系路径':''].filter(Boolean).join('，')
      })
    }
    const rails=[]
    for(const line of this.lines){
      if(!hits(pad,line))continue
      const {left,top,right,bottom}=line
      rails.push({
        id:rails.length,type:line.type+(line.active?' on':''),
        style:'left:'+left+'px;top:'+top+'px;'+(right>left?'width:'+(right-left)+'px;':'')+
          (bottom>top?'height:'+(bottom-top)+'px;':'')
      })
    }
    const markers=[]
    if(!this.mine&&!this.trace)for(const {id,partner} of this.branches.groups.values()){
      const n=g.positions.get(id)
      if(!n)continue
      const m=partner!==null?g.positions.get(partner):null
      const cx=(m&&m.y===n.y?(n.x+m.x)/2:n.x)+g.w/2, cy=n.y+g.h
      if(!hits(pad,box(cx,cy,cx,cy)))continue
      const parents=this.family.people[id].parents
      const major=parents.length>0&&parents.every(p=>!this.family.people[p].parents.length)
      const closed=this.branches.folded.has(id)
      markers.push({id,x:cx,y:cy,closed,major:closed||major,label:(closed?'展开':'收起')+this.family.people[id].name+'的分支'})
    }
    return {...transform,cards,rails,markers}
  }
}

type TouchPoint = Point & { identifier: number }
export class Gesture {
  private points: TouchPoint[]=[]
  moved=false

  // Reset the baseline whenever the set of fingers changes (including pinch → drag).
  reset(points: TouchPoint[]){
    if(this.points.length===0&&points.length===1)this.moved=false
    if(points.length>1)this.moved=true
    this.points=points
  }
  update(points:TouchPoint[], atlas:Atlas){
    const [a,b]=this.points
    const c=a&&points.find(p=>p.identifier===a.identifier)
    const d=b&&points.find(p=>p.identifier===b.identifier)
    if(!c||points.length!==this.points.length||b&&!d){this.reset(points);return false}
    const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y)
    if(!this.moved&&distance(a,c)<5)return false
    this.moved=true
    this.points=points
    if(b&&d){
      const mid=(u:Point,v:Point)=>({x:(u.x+v.x)/2,y:(u.y+v.y)/2})
      const start=distance(a,b),end=distance(c,d)
      atlas.move(mid(a,b),mid(c,d),start>2&&end>2?end/start:1)
    }else atlas.move(a,c)
    return true
  }
}
