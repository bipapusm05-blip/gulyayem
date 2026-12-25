const scale=lat=>111195*Math.cos(lat*Math.PI/180)
function distance(a,b){return Math.hypot((a[0]-b[0])*111195,(a[1]-b[1])*scale((a[0]+b[0])/2))}
function graph(data,center){
 const points=new Map(),land=new Map(),sx=scale(center[0])
 const grid=p=>[Math.floor(p.lat*111195/70),Math.floor(p.lon*sx/70)]
 const mark=(p,flag)=>{
  const [x,y]=grid(p)
  for(let i=x-1;i<=x+1;i++)for(let j=y-1;j<=y+1;j++){
   const k=i+','+j;land.set(k,(land.get(k)||0)|flag)
  }
 }
 for(const w of data){
  if(w.type==='node')mark(w,4)
  else if(!w.tags.highway)for(const p of w.geometry)mark(p,w.tags.leisure?1:2)
 }
 function vertex(id,p){
  if(!points.has(id))points.set(id,{p:[p.lat,p.lon],adj:[],flag:land.get(grid(p).join(','))||0})
  return points.get(id)
 }
 let id=0
 for(const w of data){
  const t=w.tags,h=t.highway
  if(!h||t.area==='yes'||t.indoor==='yes'||t.construction||t['oneway:foot']==='yes'||t['oneway:foot']==='-1'||t.conveying)continue
  const yes=['yes','designated','permissive'].includes(t.foot)
  if(!yes&&(t.foot||['cycleway','bridleway','primary','secondary'].includes(h)||['private','no','customers','destination','permit'].includes(t.access)||t.sidewalk==='no'||t.service==='driveway'))continue
  for(let i=1;i<w.nodes.length;i++){
   const a=vertex(w.nodes[i-1],w.geometry[i-1]),b=vertex(w.nodes[i],w.geometry[i])
   const len=distance(a.p,b.p)
   if(!len)continue
   const flag=a.flag|b.flag|(/набережн|embankment|quai/i.test(t.name)?2:0)
   const quality=(['path','pedestrian','footway'].includes(h)?.38:h==='steps'?.05:-.18)+(flag&1?.22:0)+(flag&2?.34:0)+(flag&4?.22:0)
   const e={id:id++,len,flag,quality,cost:len*(1-.32*quality),name:t.name}
   a.adj.push({...e,to:b});b.adj.push({...e,to:a})
  }
 }
 return [...points.values()]
}
// Dijkstra with an optional penalty on previously walked edges
function tree(root,max,avoid){
 const first={v:root,c:0,d:0,q:0},seen=new Map([[root,first]]),heap=[first]
 while(heap.length){
  const u=heap[0],tail=heap.pop()
  if(heap.length){
   let i=0
   while(2*i+1<heap.length){
    let j=i*2+1
    if(heap[j+1]?.c<heap[j].c)j++
    if(heap[j].c>=tail.c)break
    heap[i]=heap[j];i=j
   }
   heap[i]=tail
  }
  if(seen.get(u.v)!==u)continue
  for(const e of u.v.adj){
   const d=u.d+e.len,c=u.c+e.cost+(avoid?.has(e.id)?5*e.len:0)
   if(d>max||seen.get(e.to)?.c<=c)continue
   const item={v:e.to,c,d,q:u.q+e.quality*e.len,prev:u,e}
   seen.set(e.to,item)
   let i=heap.length
   while(i&&heap[(i-1)>>1].c>c){heap[i]=heap[(i-1)>>1];i=(i-1)>>1}
   heap[i]=item
  }
 }
 return seen
}
function chain(u){const a=[];while(u){a.push(u);u=u.prev}return a}
function plan(nodes,start,min){
 const goal=min*75, near=[]
 for(const v of nodes){const d=distance(v.p,start);if(d<155)near.push({v,d})}
 near.sort((a,b)=>a.d-b.d)
 let base,snap
 for(const n of near){
  if(base?.has(n.v))continue
  base=tree(n.v,goal*.66);snap=n.d
  if(base.size>=8&&[...base.values()].some(x=>x.d>goal*.28))break
 }
 if(!base)return []
 const sectors=new Map(),pool=[]
 for(const a of base.values()){
  if(a.d<goal*.19||a.d>goal*.46)continue
  const angle=Math.atan2((a.v.p[1]-start[1])*scale(start[0]),(a.v.p[0]-start[0])*111195)
  const key=Math.floor(angle*4)+'/'+(a.d>goal*.33)
  const rank=a.q/a.d*.13-Math.abs(a.d/goal-(a.d>goal*.33?.39:.27))
  if(!sectors.has(key)||sectors.get(key).rank<rank)sectors.set(key,{a,rank})
 }
 for(const {a} of sectors.values()){
  const out=chain(a).reverse(),taken=new Set(out.slice(1).map(i=>i.e.id))
  const candidates=[]
  for(const m of tree(a.v,goal*.61,taken).values()){
   const b=base.get(m.v)
   if(!b||b.d<goal*.13||m.d<goal*.1)continue
   const d=a.d+m.d+b.d,err=Math.abs(d/goal-1)
   if(err>.27)continue
   candidates.push({b,m,d,score:(a.q+m.q+b.q)/d-err*6})
  }
  candidates.sort((x,y)=>y.score-x.score)
  for(const {b,m,d,score} of candidates.slice(0,60)){
   const back=chain(b),mid=chain(m).reverse(),edges=[...out.slice(1),...mid.slice(1),...back.slice(0,-1)]
   const ids=new Set(),flags=[0,0,0],names=new Map()
   let repeat=0
   for(const {e} of edges){
    if(ids.has(e.id))repeat+=e.len
    ids.add(e.id)
    for(let i=0;i<3;i++)if(e.flag&(1<<i))flags[i]+=e.len
    if(e.name)names.set(e.name,(names.get(e.name)||0)+e.len)
   }
   if(repeat/d>.33)continue
   pool.push({score:score-repeat/d*8,ids,edges,d,repeat,flags,names,path:[...out,...mid.slice(1),...back.slice(1)].map(x=>x.v.p)})
  }
 }
 const result=[]
 while(pool.length&&result.length<7){
  pool.sort((a,b)=>b.score-a.score)
  const best=pool.shift()
  result.push({path:best.path,meters:Math.round(best.d),minutes:Math.round(best.d/75),snap:Math.round(snap),repeat:Math.round(best.repeat/best.d*100),features:['У парков','У воды','Достопримечательности'].filter((_,i)=>best.flags[i]>65),names:[...best.names].sort((a,b)=>b[1]-a[1]).slice(0,2).map(x=>x[0])})
  for(let i=pool.length-1;i>=0;i--){
   const t=pool[i],same=t.edges.reduce((s,{e})=>s+(best.ids.has(e.id)?e.len:0),0)/t.d
   if(same>.84)pool.splice(i,1)
   else t.score-=same*.48
  }
 }
 return result
}
