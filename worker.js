importScripts('./walk.js')
const home=[51.12825,71.43045]
async function download([lat,lon],r){
 const near='(around:'+r+','+lat+','+lon+')'
 const q='[out:json][timeout:28];(way[highway~"^(path|pedestrian|steps|footway|living_street|residential|service|track|unclassified|tertiary|secondary|primary|cycleway|bridleway)$"]'+near+';way[leisure~"^(park|garden)$"]'+near+';way[natural=water]'+near+';way[waterway=river]'+near+';node[tourism~"^(viewpoint|artwork|attraction)$"]'+near+';node[historic=monument]'+near+';);out geom qt;'
 const ctrl=new AbortController()
 const get=async (host,delay)=>{
 if(delay)await new Promise(ok=>setTimeout(ok,delay))
 if(ctrl.signal.aborted)throw Error()
 const res=await fetch('https://'+host+'/api/interpreter?data='+encodeURIComponent(q),{signal:AbortSignal.any([ctrl.signal,AbortSignal.timeout(33000)])})
 if(!res.ok)throw Error(String(res.status))
 const data=await res.json()
 if(data.remark||!data.elements.length)throw Error(data.remark||'empty')
 return data.elements
 }
 try{return await Promise.any([get('overpass-api.de',0),get('maps.mail.ru/osm/tools/overpass',4000)])}finally{ctrl.abort()}
}

const cache=[],pending=new Map()
async function roads(p,m){
 const r=Math.min(6500,Math.max(1150,Math.ceil(m*37.5+220)))
 if(!cache.some(c=>c.p===home)&&distance(p,home)+r<=2750&&self.DecompressionStream){
  try{
   const res=await fetch('./astana.gz')
   const bytes=new Uint8Array(await res.arrayBuffer())
   const blob=new Blob([bytes])
   const stream=bytes[0]===31?blob.stream().pipeThrough(new DecompressionStream('gzip')):blob.stream()
   cache.push({p:home,r:2750,g:graph(await new Response(stream).json(),home)})
  }catch{}
 }
 const hit=cache.find(c=>distance(c.p,p)+Math.min(r-120,m*35+80)<c.r)
 if(hit)return hit.g
 const key=p.join()+r
 if(!pending.has(key))pending.set(key,download(p,r).then(data=>{
  const g=graph(data,p)
  cache.unshift({p,r,g})
  if(cache.length>2)cache.pop()
  return g
 }).finally(()=>pending.delete(key)))
 return pending.get(key)
}
const files={'/':'index.html','/style.css':'style.css','/app.js':'app.js','/leaflet.js':'package/dist/leaflet.js','/leaflet.css':'package/dist/leaflet.css'}
let last=0

self.onmessage=async ({data:{id,p,m}})=>{
 try{
  const routes=plan(await roads(p,m),p,m)
  postMessage({id,routes,error:routes.length?'':'Кольцо не найдено. Смените время или старт рядом с пешеходными улицами.'})
 }catch{
  postMessage({id,error:'Не удалось загрузить пути. Проверьте интернет или повторите позже.'})
 }
}