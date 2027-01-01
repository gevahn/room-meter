'use strict'
const $=id=>document.getElementById(id),all=q=>Array.from(document.querySelectorAll(q))
const {bands,names,paths,solve,defaults}=Room,labels=['Left','Center','Right','Mic']
const materials=['Unknown','Painted wall','Wood','Glass','Curtain','Carpet','Concrete','Acoustic panel','Tile','Fabric','Drywall']
const blank=()=>({g:structuredClone(defaults),colors:['#9bb3b6','#9bb3b6','#81989d','#8d9f9c','#c3ac90','#dee8e5'],materials:[0,0,0,0,0,0],takes:[],cal:[],calName:'',custom:false})
let state=JSON.parse(localStorage.getItem('room-v1')||'null')||blank(),samples=null,selected=0,band=3,angle=-.58,busy=false
const notice=t=>{$('notice').textContent=t;$('notice').hidden=!t}
if(state.colors.length===6){state.colors.push(...state.colors.slice(0,4));state.materials.push(0,0,0,0)}
function updateSlope(i,value){
 const g=state.g,slopes=Room.offsets(g).slice();slopes[i]=value
 const error=Room.checkSlopes({...g,slopes})
 if(error){notice(error);return}
 g.slopes=slopes;selected=value?6+i:i;notice('')
}
function slopeFields(){
 const g=state.g,v=Room.offsets(g)
 $('slopes').replaceChildren();$('slopeCount').textContent=v.filter(Boolean).length+' enabled'
 v.forEach((s,i)=>{
 const row=document.createElement('div');row.className='slope'
 const l=document.createElement('label');l.className='check'
 const c=document.createElement('input');c.type='checkbox';c.checked=!!s
 l.append(c,names[i]);row.append(l)
 c.onchange=()=>{
 const free=g.size[i>>1]-(v[i^1]?.[0]||0)
 updateSlope(i,c.checked?[Math.min(.6,Math.floor(50*free)/100),Math.min(.45,g.size[2]/3)]:null)
 persist();geometry()
 }
 const scan=document.createElement('button');scan.textContent='Scan in AR';scan.setAttribute('aria-label','Scan '+names[i]+' slope in AR')
 scan.onclick=()=>startAR(i);row.append(scan)
 if(s){
 const b=document.createElement('b');b.textContent=(Math.atan2(s[1],s[0])*180/Math.PI).toFixed(1)+'°';l.append(b)
 const inputs=document.createElement('div');inputs.className='three'
 for(let k=0;k<2;k++){
 const box=document.createElement('label');box.textContent=k?'Vertical drop (m)':'Horizontal run (m)'
 editNumber(box,s[k],names[i]+' '+box.textContent,n=>updateSlope(i,k?[s[0],n]:[n,s[1]]),25,.01)
 inputs.append(box)
 }
 row.append(inputs)
 }
 $('slopes').append(row)
 })
}
function persist(){return ProjectStore.save()}
function tab(id){
 if(busy)return notice('Finish or cancel the current capture first.')
 if(id!=='measure')release()
 all('section').forEach(s=>s.hidden=s.id!==id)
 all('nav button').forEach(b=>b.classList.toggle('on',b.dataset.tab===id))
 if(id==='study')Study.show()
 if(id==='measure')Study.target()
 if(id==='results'){inspected=null;compare()}
 window.scrollTo(0,0)
}
all('[data-tab]').forEach(b=>b.onclick=()=>tab(b.dataset.tab))
function options(el,items){el.replaceChildren(...items.map((t,i)=>new Option(t,i)))}
function editNumber(parent,value,label,change,max=25,min=.05){
 const x=document.createElement('input');x.type='number';x.step='.01';x.min=min;x.max=max;x.value=+value.toFixed(2)
 x.setAttribute('aria-label',label)
 x.onchange=()=>{
 if(!x.value||!Number.isFinite(+x.value)||+x.value<min||+x.value>max){notice(label+' must be between '+min+' and '+max+' m.');x.value=value;return}
 const saved=structuredClone(state.g)
 try{notice('');change(+x.value);const error=Room.checkSlopes(state.g);if(error)throw Error(error);state.custom=true;persist()}
 catch(e){state.g=saved;notice(e.message)}
 geometry()
 }
 parent.append(x)
}
function enterFeet(size,apply){
 const dialog=$('feet'),form=$('feetForm'),row=form.querySelector('.three')
 row.replaceChildren()
 const inputs=size.map((v,i)=>{
 const label=document.createElement('label'),input=document.createElement('input')
 label.textContent=['Width (ft)','Depth (ft)','Height (ft)'][i]
 input.type='number';input.step='any';input.inputMode='decimal';input.required=true
 input.value=(v/.3048).toFixed(2)
 label.append(input);row.append(label);return input
 })
 function convert(){
 const meters=inputs.map(x=>Math.round(x.valueAsNumber*30.48)/100)
 const ok=meters.every(v=>v>=1&&v<=25)
 $('feetNote').textContent=ok?meters.join(' × ')+' m · Positions and slopes scale with the room.':'Each dimension must convert to 1–25 m.'
 return ok?meters:null
 }
 form.oninput=convert;convert()
 form.onsubmit=e=>{
 e.preventDefault()
 const meters=convert()
 if(!meters)return
 try{apply(meters);dialog.close()}catch(err){$('feetNote').textContent=err.message}
 }
 $('feetCancel').onclick=()=>dialog.close()
 dialog.onclose=()=>{form.onsubmit=form.oninput=dialog.onclose=null}
 dialog.showModal()
}
$('roomFeet').onclick=()=>enterFeet(state.g.size,size=>{resize(size);state.custom=true;geometry();persist()})
function resize(size,measured=[]){
 const g=state.g
 const points=g.points.map(p=>p.map((x,i)=>Math.min(size[i]-.05,Math.max(.05,x*size[i]/g.size[i]))))
 const slopes=Room.offsets(g).map((s,i)=>measured[i]||s&&s.map((v,k)=>{
 const axis=k?2:i>>1
 return Math.round(v*size[axis]/g.size[axis]*100)/100
 }))
 const error=Room.checkSlopes({...g,size,points,slopes})
 if(error)throw Error(error)
 g.points=points;g.size=size;g.slopes=slopes
}
function geometry(){
 const g=state.g
 $('boxDims').textContent=g.size.join(' × ')+' m'
 $('dimtip').textContent=state.custom?'Dimensions in meters. Resizing scales the positions below. Check them before recording.':'Example room. Replace dimensions or scan three floor corners in Android Chrome. Use a slope scan for height or enter it manually.'
 $('volume').textContent=Room.mesh(g).volume.toFixed(1)+' m³'
 $('sizes').replaceChildren()
 g.size.forEach((v,i)=>{
 const l=document.createElement('label');l.textContent=['Width (m)','Depth (m)','Height (m)'][i]
 editNumber(l,v,l.textContent,n=>resize(g.size.map((x,k)=>k===i?n:x)),25,1);$('sizes').append(l)
 })
 $('positions').innerHTML='<div class="coords"><b></b><span>Left</span><span>Front</span><span>Height</span></div>'
 g.points.forEach((p,i)=>{
 const div=document.createElement('div');div.className='coords';div.innerHTML='<b>'+labels[i]+'</b>'
 p.forEach((v,j)=>editNumber(div,v,labels[i]+' '+['X','Y','Z'][j],n=>p[j]=n,+((g.size[j]-.05).toFixed(2))))
 $('positions').append(div)
 })
 slopeFields();surfaces();draw()
}
function surfaces(){
 $('surfaces').replaceChildren()
 const faces=Room.planes(state.g)
 if(!faces.some(p=>p.id===selected))selected=0
 faces.forEach(({name,id:i})=>{
 const div=document.createElement('div');div.className='surface'
 const button=document.createElement('button');button.textContent=name;button.className=selected===i?'chosen':''
 button.onclick=()=>{selected=i;surfaces();draw()}
 const color=document.createElement('input');color.type='color';color.value=state.colors[i];color.setAttribute('aria-label',name+' color')
 color.oninput=()=>{state.colors[i]=color.value;persist();draw()}
 const mat=document.createElement('select');options(mat,materials);mat.value=state.materials[i];mat.setAttribute('aria-label',name+' material')
 mat.onchange=()=>{state.materials[i]=+mat.value;persist();draw()}
 div.append(button,color,mat);$('surfaces').append(div)
 })
 $('photoTip').textContent='Tap a color for '+faces.find(p=>p.id===selected).name+'. Choose the material or reuse an existing color match.'
}
function draw(){
 const g=state.g,[w,d,h]=g.size,src=$('source').selectedIndex,ray=paths(g,src).find(p=>p.id===selected),ctx=$('view').getContext('2d')
 const cos=Math.cos(angle),sin=Math.sin(angle),span=Math.abs(cos)*w+Math.abs(sin)*d
 const scale=Math.min(860/span,490/((Math.abs(sin)*w+Math.abs(cos)*d)*.49+h*.87))
 function project([x,y,z]){x-=w/2;y-=d/2;return [495+scale*(x*cos-y*sin),310+scale*((x*sin+y*cos)*.49-(z-h/2)*.87)]}
 function poly(pts,color,weight,fill){
 ctx.beginPath();pts.forEach(p=>ctx.lineTo(...project(p)))
 if(fill){ctx.closePath();ctx.fillStyle=fill;ctx.fill()}
 ctx.strokeStyle=color;ctx.lineWidth=weight;ctx.stroke()
 }
 TapeUI.bind($('view'),g,project,$('roomTape'))
 ctx.clearRect(0,0,990,620)
 Room.mesh(g).faces.forEach(({pts,id:i})=>poly(pts,i===selected?'#79ecd8':'#658289',i===selected?3:1.7,state.colors[i]+(i===selected?'65':'20')))
 for(let x=1;x<w;x++)poly([[x,0,0],[x,d,0]],'#72959865',1.3)
 for(let y=1;y<d;y++)poly([[0,y,0],[w,y,0]],'#72959865',1.3)
 const cloud=Room.scatter(g)
 ctx.fillStyle='#98cdfa96'
 for(const p of cloud){const [x,y]=project(p);ctx.fillRect(x-2,y-2,4,4)}
 const lineH=(h-(g.slopes?.[2]?.[1]||0))*.64
 const inset=i=>Math.max(.23*w,g.slopes?.[i]?.[0]||0)
 if(inset(0)+inset(1)<w)poly([[inset(0),0,lineH],[w-inset(1),0,lineH]],'#e7f3f3',7)
 const m=g.points[3],s=g.points[src]
 ctx.setLineDash([8,7]);poly([s,m],'#ccddd9',2);ctx.setLineDash([])
 if(ray.valid)poly([s,ray.point,m],'#ffd087',5)
 function spot(p,c,r,label){
 const [x,y]=project(p)
 ctx.beginPath();ctx.arc(x,y,r,0,7);ctx.fillStyle=c;ctx.fill();ctx.strokeStyle='#102c33';ctx.lineWidth=4;ctx.stroke()
 ctx.fillStyle='#102c33';ctx.font='bold 23px system-ui';ctx.textAlign='center';ctx.fillText(label,x,y+8)
 }
 if(ray.obstacle)spot(ray.obstacle,'#ff8766',15,'!')
 if(ray.valid)spot(ray.point,'#ffd087',13,'')
 g.points.forEach((p,i)=>{poly([p,[p[0],p[1],0]],'#a3bfc1',2);spot(p,i===3?'#ffffff':src===i?'#72ebcd':'#a5c4c8',22,labels[i][0])})
 $('path').innerHTML=!ray.valid?'<b>'+ray.name+'</b><p>No first reflection for this speaker and mic. The predicted point falls beyond this surface.</p>':'<b>'+ray.name+' · +'+ray.delay.toFixed(2)+' ms</b> &nbsp; '+materials[state.materials[selected]]+'<p>Reflection point in meters · '+ray.point.map(n=>n.toFixed(2)).join(' / ')+' from left, front and floor</p>'
 if(cloud.length)$('path').append(document.createTextNode(cloud.length.toLocaleString()+' interior cells in blue. '+(ray.obstacle?'Possible obstruction on the gold path. Excluded from fits at 2 kHz and up.':'Depth gaps can hide obstacles.')))
}
$('roomTape').onclick=i=>TapeUI.open(state.g,next=>{
 state.g=next;state.custom=true;geometry();persist()
 notice('Calibration applied. Check the scaled speaker and mic positions.')
},i)
let lastX
$('view').onpointerdown=e=>{lastX=e.clientX;$('view').setPointerCapture(e.pointerId)}
$('view').onpointermove=e=>{if($('view').hasPointerCapture(e.pointerId)){angle+=(e.clientX-lastX)*.01;lastX=e.clientX;draw()}}
$('reset').onclick=()=>{angle=-.58;draw()}
$('source').onchange=draw
$('discard').onclick=()=>{$('swatch').width=0;$('sample').hidden=true;$('photo').value=''}
$('photo').onchange=async e=>{
 const file=e.target.files[0];if(!file)return
 try{const bmp=await createImageBitmap(file),c=$('swatch')
 c.width=640;c.height=Math.round(640*bmp.height/bmp.width)
 c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);bmp.close();$('sample').hidden=false
 }catch{notice('Could not open this photo. Try a JPEG.')}
}
$('swatch').onclick=e=>{
 const c=$('swatch'),r=c.getBoundingClientRect(),p=c.getContext('2d').getImageData((e.clientX-r.left)*c.width/r.width,(e.clientY-r.top)*c.height/r.height,1,1).data
 const i=state.colors.findIndex((hex,i)=>i!==selected&&Room.planes(state.g).some(p=>p.id===i)&&state.materials[i]&&Math.hypot(...[0,1,2].map(k=>parseInt(hex.slice(1+k*2,3+k*2),16)-p[k]))<32)
 state.colors[selected]='#'+Array.from(p.slice(0,3),n=>n.toString(16).padStart(2,'0')).join('')
 if(i>=0&&confirm('Reuse '+materials[state.materials[i]]+' from '+Room.planes(state.g).find(p=>p.id===i).name+'?'))state.materials[selected]=state.materials[i]
 $('discard').click();surfaces();draw();persist()
}
function validGeometry(g){return !Room.checkSlopes(g)&&g.size.length===3&&g.size.every(n=>Number.isFinite(n)&&n>=1&&n<=25)&&g.points.length===4&&g.points.every(p=>p.length===3&&p.every((n,j)=>Number.isFinite(n)&&n>0&&n<g.size[j]))}
$('open').onchange=async e=>{
 const f=e.target.files[0];if(!f)return
 try{
 const s=await FullExport.unpack(f)
 if(!validGeometry(s.g)||![6,10].includes(s.colors.length)||!s.colors.every(c=>/^#[a-f0-9]{6}$/i.test(c))||s.materials.length!==s.colors.length||!s.materials.every(n=>Number.isInteger(n)&&materials[n])||!Array.isArray(s.cal)||typeof s.calName!=='string'||!s.takes.every(t=>validGeometry(t.g)&&typeof t.name==='string'&&t.channels.length===3&&t.channels.every(c=>c.length===7&&c.every(b=>b.e.length===400&&b.e.every(Number.isFinite)&&Number.isFinite(b.level)&&Number.isFinite(b.late)&&Number.isFinite(b.tail)))&&Array.isArray(t.snr)&&Number.isFinite(t.ppm)))throw Error()
 for(const t of s.takes)if(t.impulses){
 if(!Array.isArray(t.impulses)||t.impulses.length!==3||!Array.isArray(t.snr)||t.snr.length!==3||!t.snr.every(Number.isFinite)||!Number.isFinite(t.residual)||!Number.isFinite(t.peak))throw Error()
 t.impulses.forEach(Inverse.unpack)
 }
 if(!Array.isArray(s.studyOrigin)||s.studyOrigin.length!==3||!s.studyOrigin.every(Number.isFinite))delete s.studyOrigin
 const scan=s.fullExport?.scan
 if(scan&&(!Array.isArray(scan.cloud)||scan.cloud.length>250000||!scan.cloud.every(p=>Array.isArray(p)&&p.length===5&&p.every(Number.isFinite))))throw Error()
 delete s.fullExport
 if(confirm('Replace this local project with the selected project?')){
 state=s
 const saved=await FullExport.retain(scan)
 const stored=await persist()
 if(saved&&stored)location.reload()
 else notice('Full scan available for this session only. Keep the original file.')
 }
 }catch{notice('Invalid RoomMeter project.')}
 e.target.value=''
}
async function saveTake(t){
 state.studySettings=$('avrSettings').value.trim();state.takes.push({...t,setup:state.studySettings,series:$('captureSeries').value.trim()||'Baseline',date:new Date().toISOString(),g:structuredClone(state.g),materials:state.materials.slice(),cal:JSON.stringify(state.cal),name:$('take').value.trim()||'Take '+(state.takes.length+1)})
 $('take').value='';samples=null;$('demo').textContent='Explore demo';list();tab('results');return await persist()
}
function list(){
 $('takes').replaceChildren()
 if(!state.takes.length)$('takes').textContent='No recordings saved yet.'
 state.takes.forEach((t,i)=>{
 const d=document.createElement('div'),b=document.createElement('button'),x=document.createElement('span')
 d.className='line';x.textContent=(t.series?t.series+' · ':'')+t.name;b.textContent='Remove'
 b.onclick=()=>{if(confirm('Remove this take?')){state.takes.splice(i,1);persist();list()}}
 d.append(x,b);$('takes').append(d)
 })
 const names=(samples||state.takes).map(t=>(t.series?t.series+' · ':'')+t.name)
 options($('before'),names);options($('after'),['No comparison',...names])
 $('after').selectedIndex=names.length>1?names.length:0
 $('take').placeholder=state.takes.length?'After treatment':'Before treatment'
}
$('demo').onclick=async()=>{
 if(busy)return
 if(samples)samples=null
 else try{samples=await Promise.all(['before','after'].map(async (key,i)=>({...await (await fetch(key+'.json')).json(),name:i?'Demo · Left panel':'Demo · Bare',g:defaults})))}
 catch{return notice('Demo did not load. Reload the page and try again.')}
 $('demo').textContent=samples?'Exit demo':'Explore demo';list();tab('results')
}



$('showQR').onclick=()=>$('phoneQR').showModal()
