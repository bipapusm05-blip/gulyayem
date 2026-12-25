const $=id=>document.getElementById(id)
const paths={search:'M16 16l5 5 M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0',close:'M6 6l12 12M6 18L18 6',gps:'M12 2v3m0 14v3M2 12h3m14 0h3M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0',loop:'M5 16C-2 6 10 1 13 8S24 20 21 10M6 20h8a3 3 0 0 0 0-6H9M17 7l4 3 1-5',info:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v5M12 7.5v.2',plus:'M5 12h14M12 5v14',minus:'M5 12h14',arrow:'M3 12h18m-7-7 7 7-7 7',refresh:'M4 10a8 8 0 0 1 14-4l2 3m0-6v6h-6M20 14a8 8 0 0 1-14 4l-2-3m0 6v-6h6'}
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[el.dataset.icon]+'"/></svg>')
let start=[51.12825,71.43045],routes=[],index=0,timer,request=0,searchId=0
const desktop=()=>innerWidth>=760
const map=L.map('map',{zoomControl:false,zoomSnap:1}).setView(start,16)
map.attributionControl.setPrefix(false).setPosition('bottomleft')
const layer=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map)
const marker=L.marker(start,{icon:L.divIcon({className:'',html:'<div class="pin"></div>',iconSize:[35,35],iconAnchor:[17,40]}),title:'Старт и финиш'}).addTo(map)
const lines=L.layerGroup().addTo(map)
function notify(s){clearTimeout(timer);$('toast').textContent=s;$('toast').hidden=false;timer=setTimeout(()=>$('toast').hidden=true,5500)}
let warned=false
layer.on('tileerror',()=>{if(!warned){warned=true;notify('Карта загружается не полностью. Проверьте подключение.')}})
function layout(){
 $('map').style.bottom=desktop()?'0':Math.max(0,$('panel').offsetHeight-22)+'px'
 map.invalidateSize({pan:false})
 map.attributionControl.getContainer().style.marginBottom=desktop()?'0':'24px'
}
function frame(){
 layout()
 const pad=desktop()?[419,90]:[28,108]
 const route=$('result').hidden?null:routes[index]
 if(route)map.fitBounds(route.path,{paddingTopLeft:pad,paddingBottomRight:[36,64],maxZoom:18,animate:false})
 else{map.setView(start,16,{animate:false});map.panBy([desktop()?-195:0,-25],{animate:false})}
}
window.addEventListener('resize',frame)
frame()
const normal=$('go').innerHTML
function reset(){
 request++;lines.clearLayers();marker.setLatLng(start)
 $('go').disabled=false;$('go').innerHTML=normal
 $('result').hidden=true;$('setup').hidden=false;layout()
}
function choose(p,label,move=true){
 start=p;reset();$('hint').textContent=label+' · '+p.map(x=>x.toFixed(4)).join(', ')
 $('matches').hidden=true;$('place').value='';$('clear').hidden=true
 if(move)frame()
}
map.on('click',e=>{
 if(!$('matches').hidden){$('matches').hidden=true;return}
 choose([e.latlng.lat,e.latlng.wrap().lng],'Старт',false)
 if(!desktop()&&e.containerPoint.y>map.getSize().y-75)frame()
})
$('hint').textContent='Астана, Байтерек · Сменить старт на карте'
$('info').onclick=()=>$('about').showModal()
$('gps').onclick=()=>{
 if(!navigator.geolocation||!isSecureContext)return notify('Геолокации нужен HTTPS. Укажите точку на карте.')
 reset()
 const active=request
 notify('Определяем местоположение…')
 navigator.geolocation.getCurrentPosition(({coords:c})=>{
 if(active!==request)return
 choose([c.latitude,c.longitude],'Вы здесь');$('toast').hidden=true
 },()=>notify('Не удалось определить место. Проверьте разрешение или коснитесь карты.'),{timeout:12000,enableHighAccuracy:true})
}
$('place').oninput=()=>{searchId++;$('clear').hidden=!$('place').value;$('matches').hidden=true}
$('clear').onclick=()=>{$('place').value='';$('place').oninput();$('place').focus()}
let worker,sequence=0,lastSearch=0
function calculate(p,m){
 if(!worker)worker=new Worker('./worker.js')
 const active=worker,id=++sequence
 return new Promise((resolve,reject)=>{
  const fail=()=>{active.terminate();if(worker===active)worker=null;finish(null,'Расчёт прерван. Попробуйте ещё раз.')}
  const receive=({data})=>{if(data.id===id)finish(data.routes,data.error)}
  const timer=setTimeout(fail,55000)
  function finish(routes,error){
   clearTimeout(timer)
   active.removeEventListener('message',receive)
   active.removeEventListener('error',fail)
   if(error)reject(Error(error));else resolve(routes)
  }
  active.addEventListener('message',receive)
  active.addEventListener('error',fail)
  active.postMessage({id,p,m})
 })
}
$('search').onsubmit=async e=>{
 e.preventDefault();const q=$('place').value.trim(),id=++searchId
 if(!q)return $('place').focus()
 $('place').blur()
 const el=$('matches');el.hidden=false;el.textContent='　Ищем…'
 try{
 if(Date.now()-lastSearch<1100){el.textContent='　Повторите через секунду';return}
 lastSearch=Date.now()
 const response=await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&accept-language=ru&q='+encodeURIComponent(q.slice(0,180)),{signal:AbortSignal.timeout(14000)})
 const found=(await response.json()).map(x=>({name:x.display_name,p:[+x.lat,+x.lon]}))
 if(id!==searchId)return
 el.replaceChildren()
 if(!found.length)el.textContent='　Ничего не найдено'
 for(const item of found){
 const b=document.createElement('button');b.type='button';b.textContent=item.name
 b.onclick=()=>choose(item.p,item.name.split(',')[0].slice(0,24));el.append(b)
 }
 }catch{el.hidden=true;notify('Поиск недоступен. Выберите место на карте.')}
}
const mins=$('mins')
function update(){
 mins.style.width=Math.max(2,mins.value.length+.3)+'ch'
 for(const b of $('presets').children)b.classList.toggle('on',+b.textContent===+mins.value)
}
mins.oninput=update;mins.onfocus=()=>mins.select()
function setMinutes(n){mins.value=Math.min(1440,Math.max(1,n));update()}
$('plus').onclick=()=>setMinutes(+mins.value+1)
$('minus').onclick=()=>setMinutes(+mins.value-1)
for(const b of $('presets').children)b.onclick=()=>setMinutes(+b.textContent)
update()
function show(){
 const r=routes[index]
 lines.clearLayers()
 for(const [color,weight] of [['white',9],['#693cdf',5]])L.polyline(r.path,{color,weight,smoothFactor:.3,interactive:false}).addTo(lines)
 marker.setLatLng(r.path[0])
 $('setup').hidden=true;$('result').hidden=false
 $('stats').textContent=(r.meters/1000).toFixed(2).replace('.',',')+' км · ≈ '+r.minutes+' мин'
 $('extra').textContent='Вариант '+(index+1)+' из '+routes.length+' · Повторы '+r.repeat+'%'
 $('desc').textContent=(r.features.join(' · ')||r.names.join(' · ')||'Кольцевая прогулка')+(r.snap>15?' · До старта '+r.snap+' м':'')
 $('next').disabled=routes.length<2
 frame()
}
$('go').onclick=async()=>{
 if(!mins.value||!mins.checkValidity())return notify('Введите целое число от 1 до 1440 минут.')
 const token=++request
 $('go').disabled=true;$('go').textContent='Подбираем маршрут…'
 try{
 const data=await calculate(start,+mins.value)
 if(token!==request)return
 routes=data;index=0;show()
 }catch(e){if(token===request){reset();notify(e.message.match(/[а-я]/i)?e.message:'Сервер недоступен. Повторите попытку.')}} 
}
$('next').onclick=()=>{index=(index+1)%routes.length;show()}
$('edit').onclick=()=>{reset();frame()}

