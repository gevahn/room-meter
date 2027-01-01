'use strict'
;(()=>{
const el=id=>document.getElementById(id),video=el('preview'),canvas=el('overlay'),pen=canvas.getContext('2d')
const preview=document.createElement('canvas'),ctx=preview.getContext('2d',{willReadFrequently:true})
const small=document.createElement('canvas');small.width=64;small.height=40
const sc=small.getContext('2d',{willReadFrequently:true})
const say=t=>el('notice').textContent=t
let db,shots=[],stream,worker,busy=false,epoch=0,timer,frame=null,prev=null,steady=0,angle=null,lastSnap=0,zoom=1,devices=[]
const videoMode=new URLSearchParams(location.search).get('video')==='1'
el(videoMode?'movieLink':'stillsLink').setAttribute('aria-current','page')
const movie=videoMode?localMovie({el,video,say,refresh:controls,render}):null
if(movie){
 for(const item of document.querySelectorAll('[data-still],#strip'))item.hidden=true
 for(const id of ['moviePanel','movieHelp','videoActions'])el(id).hidden=false
 el('record').onclick=()=>movie.begin(stream,zoom)
 el('videoZip').onclick=movie.download
 el('videoClear').onclick=movie.clear
}
const first=()=>shots[0],last=()=>shots.at(-1)
function transact(mode,fn){
 return new Promise((resolve,reject)=>{
 const tx=db.transaction('shots',mode),q=fn(tx.objectStore('shots'))
 tx.oncomplete=()=>resolve(q?.result)
 tx.onabort=()=>reject(tx.error)
 })
}
function controls(){
 const live=!!stream,locked=!!shots.length
 el('settings').hidden=!live
 el('hud').hidden=el('guide').hidden=!live
 el('intro').hidden=live
 if(movie){movie.controls(live,busy);return}
 el('start').disabled=busy||!db||pending>0
 el('shutter').disabled=!live||busy||pending>=2||!frame||shots.length>=100
 el('camera').disabled=el('zoom').disabled=busy||locked
 el('locked').textContent=locked?'Lens and zoom locked for this set.':'Try each rear camera. Choose the widest preview.'
 el('stop').disabled=busy
 el('download').disabled=el('undo').disabled=el('reset').disabled=busy||!locked||pending>0
 el('automatic').disabled=busy||shots.length>=100
 el('count').textContent=shots.length+' / 100 photos'
 el('bytes').textContent=(shots.reduce((s,x)=>s+(x.blob?.size||0),0)/1e6).toFixed(1)+' MB local'
}
function render(){
 controls()
 const strip=el('strip');strip.replaceChildren()
 const readings=movie?movie.views:shots
 const counts=new Map()
 for(const shot of readings)for(const id of shot.ids)counts.set(id,(counts.get(id)||0)+1)
 for(const shot of shots.slice(-4)){
 const img=document.createElement('img');img.src=shot.thumb;img.alt='Photo '+(shots.indexOf(shot)+1);strip.append(img)
 }
 const bins=Array.from({length:3},()=>new Array(12).fill(0)),origin=readings.find(s=>s.angle)?.angle
 for(const {angle:a} of readings)if(a){
 const index=(Math.round((a[0]-origin[0])/30)+24)%12
 bins[a[1]>20?0:a[1]<-20?2:1][index]++
 }
 const map=el('coverage');map.replaceChildren()
 for(const [i,row] of bins.entries()){
 const label=document.createElement('div');label.textContent=['Up','Level','Down'][i];map.append(label)
 for(const n of row){
 const cell=document.createElement('span');cell.textContent=n||'·';cell.className=n>1?'good':n?'once':'';map.append(cell)
 }
 }
 el('angleNote').textContent=origin?'30° sectors clockwise from the first heading. Amber means one photo. Counts estimate direction only.':'No recorded headings yet. Use tag repeats to check coverage if orientation is unavailable.'
 el('summary').textContent=readings.length?[...counts.values()].filter(n=>n>=2).length+' repeated IDs · '+readings.length+(movie?' preview samples':' views'):'Visit each direction from more than one position.'
 el('tags').replaceChildren()
 for(const [id,n] of [...counts].sort((a,b)=>a[0]-b[0])){
 const badge=document.createElement('span');badge.textContent='#'+id+' × '+n;badge.className=n===1?'once':'good';el('tags').append(badge)
 }
 el('tagNote').textContent=counts.size?'One tag seen from different positions can set scale. Additional tags provide a cross-check. Preview counts are estimates.':'Get a few overlapping shots of a single fixed tag for scale. Other photos can be tag-free.'
}
function orientation(e){
 if(![e.alpha,e.beta,e.gamma].every(Number.isFinite))return
 const [a,b,g]=[e.alpha,e.beta,e.gamma].map(v=>v*Math.PI/180)
 const x=-Math.cos(a)*Math.sin(g)-Math.sin(a)*Math.sin(b)*Math.cos(g)
 const y=-Math.sin(a)*Math.sin(g)+Math.cos(a)*Math.sin(b)*Math.cos(g)
 angle=[Math.round(Math.atan2(x,y)*180/Math.PI),Math.round(Math.asin(-Math.cos(b)*Math.cos(g))*180/Math.PI)]
}
function stop(){
 movie?.hide()
 epoch++;clearInterval(timer);worker?.terminate();worker=null
 stream?.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null
 window.removeEventListener('deviceorientation',orientation)
 frame=prev=angle=null;steady=0;el('automatic').checked=false
 el('reading').textContent=el('linked').textContent=''
 for(const c of [preview,canvas])c.width=0
 sc.clearRect(0,0,64,40)
 controls()
}
function layout(){
 if(!video.videoWidth)return
 const v=el('viewer'),w=Math.min(v.clientWidth,v.clientHeight*video.videoWidth/video.videoHeight)
 el('frame').style.width=w+'px';el('frame').style.height=w*video.videoHeight/video.videoWidth+'px'
}
new ResizeObserver(layout).observe(el('viewer'))
function setupZoom(track){
 const cap=track.getCapabilities?.().zoom
 zoom=track.getSettings().zoom??1
 el('zoomBox').hidden=!cap||cap.max<=cap.min
 if(el('zoomBox').hidden)return
 const values=[...new Set([cap.min,zoom,1,1.5,2,3,cap.max].filter(n=>n>=cap.min&&n<=cap.max))].sort((a,b)=>a-b)
 el('zoom').replaceChildren(...values.map(n=>new Option(+n.toFixed(2)+'×'+(n===cap.min?' · widest':''),n)))
 el('zoom').value=zoom
}
async function open(id,retry=0){
 stop();busy=true;controls();say('Opening camera…')
 const generation=epoch
 try{
 const width=first()?.width||[3840,1920,1280][retry],height=first()?.height||[2160,1080,720][retry]
 const v={width:{ideal:width},height:{ideal:height},resizeMode:{ideal:'none'},...(id?{deviceId:{exact:id}}:{facingMode:{ideal:'environment'}})}
 if(!navigator.mediaDevices?.getUserMedia)throw Error('This browser does not offer camera access. Open in Chrome over HTTPS.')
 if(retry===0&&navigator.mediaDevices.getSupportedConstraints?.().zoom)v.zoom=true
 if(retry){await new Promise(resolve=>setTimeout(resolve,350));if(generation!==epoch)return}
 let media
 try{media=await navigator.mediaDevices.getUserMedia({video:v,audio:false})}
 catch(error){
 // Camera permission may be available even if pan/tilt/zoom is not.
 if(!v.zoom||error.name!=='NotAllowedError'||generation!==epoch)throw error
 const grant=await navigator.permissions?.query({name:'camera'}).catch(()=>null)
 if(grant?.state!=='granted')throw error
 delete v.zoom
 media=await navigator.mediaDevices.getUserMedia({video:v,audio:false})
 }
 if(generation!==epoch){media.getTracks().forEach(t=>t.stop());return}
 stream=media
 const track=stream.getVideoTracks()[0],settings=track.getSettings()
 if(first()&&first().camera!==settings.deviceId)throw Error('This set needs its original camera. Download the set before changing lens.')
 if(first()&&first().zoom!==(settings.zoom??1))await track.applyConstraints({advanced:[{zoom:first().zoom}]})
 if(generation!==epoch)return
 track.onended=()=>{
 if(generation!==epoch)return
 if(!frame&&!first()&&retry<2){open(id,retry+1);return}
 stop();say('Camera disconnected. Saved photos remain here.')
 }
 video.srcObject=stream
 await video.play()
 devices=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput'&&d.deviceId)
 if(generation!==epoch)return
 el('camera').replaceChildren(...devices.map((d,i)=>new Option(d.label||'Camera '+(i+1),d.deviceId)))
 el('camera').value=settings.deviceId
 setupZoom(track)
 if(first()&&Math.abs(first().zoom-zoom)>.01)throw Error('Could not restore the original zoom. Download this set first.')
 layout()
 window.addEventListener('deviceorientation',orientation)
 movie?.watch()
 say(movie?'Choose a lens and tap Record video.':shots.length?'Resumed local set. Match the last view.':'Choose your lens, then take the first shot facing the screen.')
 el('guide').textContent='Checking image…'
 beginAnalysis(generation)
 }catch(e){
 if(generation===epoch){
 if(!first()&&retry<2&&['NotFoundError','NotReadableError','OverconstrainedError','AbortError'].includes(e.name)){return open(id,retry+1)}
 stop()
 say(e.name==='NotAllowedError'?'Allow camera access in browser settings to use capture.':e.name==='OverconstrainedError'?'Original lens unavailable. Download this set before clearing it.':e.message)
 }
 }finally{if(generation===epoch||!stream){busy=false;controls()}}
}
el('start').onclick=()=>open(first()?.camera)
el('stop').onclick=()=>{stop();say('Camera off. Photos remain in this browser.')}
el('camera').onchange=e=>open(e.target.value)
el('zoom').onchange=async e=>{
 frame=null;steady=performance.now()
 const track=stream.getVideoTracks()[0],value=+e.target.value
 busy=true;controls()
 try{await track.applyConstraints({advanced:[{zoom:value}]});setupZoom(track);say(Math.abs(zoom-value)<.01?'Check framing before capture.':'Camera did not accept that zoom.')}
 catch{say('Zoom unavailable on this camera.');setupZoom(track)}
 finally{busy=false;controls()}
}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&(stream||busy)){stop();say('Paused while hidden. Reopen the camera to continue.')}})
window.addEventListener('pagehide',stop)
// A small translation search estimates framing overlap. Avoid reporting a
// percentage on blank, repetitive or widely separated views.
function compare(a,b){
 let best=Infinity,area=null
 for(let y=-14;y<=14;y+=2)for(let x=-28;x<=28;x+=2){
 let cost=0,n=0
 for(let v=Math.max(1,-y);v<Math.min(39,40-y);v+=2)
 for(let u=Math.max(1,-x);u<Math.min(63,64-x);u+=2){
 const i=v*64+u
 cost+=Math.min(65,Math.abs(a[i]-b[i+x+y*64]));n++
 }
 cost=cost/n+.12*(Math.abs(x)+Math.abs(y))
 if(cost<best){best=cost;area=Math.round(100*(64-Math.abs(x))*(40-Math.abs(y))/2560)}
 }
 return best<23?area:null
}
function diff(a,b){
 let sum=0
 for(let i=0;i<a.length;i++)sum+=Math.abs(a[i]-b[i])
 return sum/a.length
}
function beginAnalysis(generation){
 // Never wait for a detector result to update motion or release the shutter.
 let waiting=false,sent=0,seen=null
 const meter=document.createElement('canvas')
 meter.width=320;meter.height=200
 const mc=meter.getContext('2d',{willReadFrequently:true})
 try{
 worker=new Worker('tag-worker.js?v=1.48.0&photo=1')
 worker.onerror=()=>{worker?.terminate();worker=null;waiting=false;say('Tag preview unavailable. Capture still works.')}
 }catch{worker=null}
 function detect(w,h,gray,now){
 if(!worker||waiting||now-sent<320)return
 const k=Math.min(1,1600/Math.max(w,h)),width=Math.round(w*k),height=Math.round(h*k)
 if(preview.width!==width||preview.height!==height){
 preview.width=canvas.width=width;preview.height=canvas.height=height;layout()
 }
 ctx.drawImage(video,0,0,width,height)
 const data=ctx.getImageData(0,0,width,height).data,capturedZoom=zoom
 sent=now;waiting=true
 worker.onmessage=e=>{
 waiting=false
 if(generation!==epoch||zoom!==capturedZoom||!prev||diff(gray,prev)>8)return
 pen.clearRect(0,0,width,height)
 const ids=[],centers={}
 for(const {corners,id,reason} of e.data){
 if(reason&&reason!=='small edge')continue
 pen.strokeStyle=reason?'#ffca75':'#53ffcb';pen.lineWidth=4
 pen.beginPath();for(const {x,y} of corners)pen.lineTo(x,y)
 pen.closePath();pen.stroke()
 pen.font='bold 32px system-ui';pen.fillStyle='#061d24'
 const x=corners[0].x,y=Math.max(38,corners[0].y)
 pen.fillRect(x,y-38,76,38);pen.fillStyle=pen.strokeStyle;pen.fillText('#'+id,x+3,y-6)
 if(!reason&&!ids.includes(id)){
 ids.push(id)
 centers[id]=[corners.reduce((s,p)=>s+p.x,0)/(4*width),corners.reduce((s,p)=>s+p.y,0)/(4*height)]
 }
 }
 seen={ids,centers,gray,time:performance.now()}
 }
 worker.postMessage({width,height,data},[data.buffer])
 }
 timer=setInterval(()=>{
 if(!stream||busy||generation!==epoch||video.readyState<2)return
 const w=video.videoWidth,h=video.videoHeight
 if(!w||!h)return
 const now=performance.now()
 el('resolution').textContent=w+' × '+h
 mc.drawImage(video,0,0,320,200)
 sc.drawImage(meter,0,0,64,40)
 const pixels=sc.getImageData(0,0,64,40).data,gray=new Uint8Array(2560)
 let light=0,detail=0
 for(let i=0;i<gray.length;i++){
 gray[i]=(pixels[4*i]+2*pixels[4*i+1]+pixels[4*i+2])/4;light+=gray[i]
 }
 light=Math.round(light/gray.length)
 const data=mc.getImageData(0,0,320,200).data
 let n=0
 for(let i=321;i<320*199-1;i+=7){
 const j=i*4+1
 detail+=Math.abs(4*data[j]-data[j-4]-data[j+4]-data[j-1280]-data[j+1280]);n++
 }
 detail=Math.round(detail/Math.max(1,n)*10)/10
 if(!prev||diff(gray,prev)>3.5)steady=now
 prev=gray
 if(seen&&(diff(gray,seen.gray)>8||now-seen.time>900)){
 pen.clearRect(0,0,canvas.width,canvas.height);seen=null
 }
 const ids=seen?.ids||[],centers=seen?.centers||{}
 const prior=last(),difference=prior?diff(gray,prior.gray):Infinity
 let overlap=prior&&detail>=3?compare(gray,prior.gray):null
 const areas=ids.filter(id=>prior?.centers?.[id]).map(id=>{
 const [x,y]=prior.centers[id],p=centers[id]
 return Math.round(100*(1-Math.abs(x-p[0]))*(1-Math.abs(y-p[1])))
 }).sort((a,b)=>a-b)
 if(areas.length)overlap=areas[Math.floor(areas.length/2)]
 else if(difference>10&&overlap>=95)overlap=null
 const sameSize=!first()||(first().width===w&&first().height===h)
 const warning=!sameSize?'Return to the original orientation':w<h?'Rotate to landscape':light<28?'Low light':light>225?'Too bright':detail<3?'Soft or low texture':now-steady<320?'Hold steady':difference<8||overlap>=95?'Step sideways':null
 frame={ids,centers,light,detail,overlap,gray,width:w,height:h,time:now}
 el('reading').textContent=(ids.length?ids.length+' tag'+(ids.length>1?'s':''):'Scene detail')+' · '+(angle?angle[1]+'° tilt':light+' / 255 light')
 el('linked').textContent=prior?(overlap==null?'Keep views overlapping':'~'+overlap+'% overlap'):'First view'
 if(movie){
 movie.view(frame,angle,warning)
 el('linked').textContent=movie.rec()?'● Recording':'Video'
 el('guide').textContent=w<h?'Rotate to landscape before recording':light<28?'Low light':light>225?'Too bright':detail<3?'Soft or low texture':movie.rec()?'Move slowly · keep views overlapping':'Start level and face the screen'
 detect(w,h,gray,now)
 return
 }
 const gap=prior&&overlap!=null&&overlap<50
 el('guide').textContent=warning||(gap?'Low overlap · add a bridging view':el('automatic').checked&&prior?'Auto ready':'Ready · Capture')
 if(!warning&&el('automatic').checked&&prior&&now-lastSnap>=700&&shots.length<100)capture()
 else el('shutter').disabled=pending>=2||shots.length>=100
 detect(w,h,gray,now)
 },100)
}
function pauseAuto(){el('automatic').checked=false}
let pending=0,writing=Promise.resolve()
function capture(){
 if(!frame||!stream||busy||pending>=2||shots.length>=100)return
 const {width,height,gray,ids,centers,light,detail,overlap}=frame
 if(first()&&(first().width!==width||first().height!==height)){say('Match the first photo’s orientation.');return}
 if(width!==video.videoWidth||height!==video.videoHeight||video.readyState<2)return
 const full=document.createElement('canvas')
 const camera=stream.getVideoTracks()[0].getSettings().deviceId
 const shot={width,height,gray,ids,centers,light,detail,overlap,zoom,camera,angle,thumb:small.toDataURL('image/jpeg')}
 full.width=width;full.height=height
 full.getContext('2d').drawImage(video,0,0)
 const encoded=new Promise(resolve=>full.toBlob(resolve,'image/jpeg',.95)).catch(()=>null).finally(()=>{full.width=0})
 lastSnap=steady=performance.now()
 shots.push(shot);pending++
 say('Captured · saving locally')
 render()
 // Encode in parallel, commit in shutter order. Limit the in-flight canvases.
 writing=writing.then(async()=>{
 try{
 shot.blob=await encoded
 if(!shot.blob)throw Error('JPEG capture failed.')
 shot.key=await transact('readwrite',s=>s.add(shot))
 if(pending===1)say(shots.length>=100?'Set full. Download the ZIP.':'Saved '+shots.length+' locally.')
 }catch(e){
 shots.splice(shots.indexOf(shot),1)
 pauseAuto();say('Photo not saved. '+(e.name==='QuotaExceededError'?'Storage full. Download your set.':e.message))
 }finally{pending--;render()}
 })
}
el('shutter').onclick=capture
el('automatic').onchange=()=>{if(!shots.length)say('Take the first shot manually. Auto then waits for movement and a steady view.')}
async function remove(all){
 if(busy||pending||!shots.length)return
 if(all&&!confirm('Delete all '+shots.length+' photos in this browser? Download the ZIP first.'))return
 pauseAuto();busy=true;controls()
 try{
 await transact('readwrite',s=>all?s.clear():s.delete(last().key))
 if(all)shots=[];else shots.pop()
 say(all?'Local set cleared.':'Last shot removed.')
 }catch{say('Could not update local storage.')}
 finally{busy=false;render()}
}
el('undo').onclick=()=>remove(false);el('reset').onclick=()=>remove(true)
el('download').onclick=async()=>{
 if(busy||pending||!shots.length)return
 pauseAuto();busy=true;controls();say('Packing JPEGs on this device…')
 try{
 const zip=await photoZip(shots)
 const a=document.createElement('a')
 a.href=URL.createObjectURL(zip);a.download='RoomMeter-photos-'+new Date().toISOString().replace(/[:.]/g,'-')+'.zip'
 document.body.append(a);a.click();a.remove()
 setTimeout(()=>URL.revokeObjectURL(a.href),120000)
 say('ZIP prepared. Check Downloads before clearing. '+(shots.length<3?'Desktop fitting needs at least 3 photos.':'Copy the ZIP by USB.'))
 }catch(e){say('Export failed. '+e.message)}
 finally{busy=false;controls()}
}
async function init(){
 try{
 db=await new Promise((resolve,reject)=>{
 const q=indexedDB.open('roommeter-local-photos',1)
 q.onupgradeneeded=()=>q.result.createObjectStore('shots',{autoIncrement:true,keyPath:'key'})
 q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)
 })
 shots=await transact('readonly',s=>s.getAll())
 say(shots.length?'Recovered your local set. Download it or resume.':'Photos stay in this browser until you clear them or browser storage is removed.')
 render()
 }catch{say('Local storage unavailable. Allow site storage to capture a set.')}
}
if(movie)movie.init();else init()
})()

