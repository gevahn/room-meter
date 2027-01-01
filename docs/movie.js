'use strict'
function localMovie({el,video,say,refresh,render}){
 let db,meta=null,recorder,ending=false,working=false,start=0,bytes=0,part=0,session=null
 let failed=false,lastWarning=false,reason='',lastView=-Infinity,wake,streamActive=false,gyro=0,accel=0,permission=true
 let samples=[],poses=[],sights=[],chunks=[],chain=Promise.resolve()
 const views=[]
 window.addEventListener('beforeunload',e=>{if(rec()){e.preventDefault();e.returnValue=true}})
 const rec=()=>!!recorder
 const elapsed=()=>Math.max(0,Math.round(performance.now()-start))
 const time=ms=>[Math.floor(ms/60000),Math.floor(ms/1000)%60].map(v=>String(v).padStart(2,'0')).join(':')
 function io(mode,fn){
 return new Promise((resolve,reject)=>{
 const tx=db.transaction('walk',mode),request=fn(tx.objectStore('walk'))
 tx.oncomplete=()=>resolve(request?.result)
 tx.onabort=()=>reject(tx.error||Error('Storage unavailable'))
 })
 }
 function controls(live,busy){
 streamActive=live
 el('record').disabled=!db||working||ending||(!rec()&&(!live||busy||!!meta))
 el('record').textContent=ending?'Finishing…':rec()?'■ Stop recording':meta?'Saved on this device':'● Record video'
 el('record').classList.toggle('active',rec())
 el('videoZip').disabled=working||rec()||!meta||!bytes
 el('videoClear').disabled=working||rec()||!meta
 el('stop').hidden=rec()
 el('camera').disabled=el('zoom').disabled=rec()||busy||working
 el('locked').textContent=rec()?'Lens locked · no audio':meta?'Download or clear the saved walk.':'Choose a lens before recording.'
 el('start').disabled=!db||busy||working||rec()
 for(const link of document.querySelectorAll('header a'))link.inert=rec()||working
 el('intro').querySelector('b').textContent='Record a room walkthrough'
 update()
 }
 function update(){
 el('clock').textContent=time(rec()&&!ending?elapsed():meta?.durationMs||0)
 el('videoSize').textContent=(bytes/1e6).toFixed(1)+' MB local'
 el('sensors').textContent=rec()||meta?'Gyro '+(gyro||'—')+' · Accelerometer '+(accel||'—')+' samples':'Gyro '+(gyro?'✓':'—')+' · Accelerometer '+(accel?'✓':'—')
 el('sensors').classList.toggle('warn',!gyro||!accel)
 }
 function motion(e){
 const a=e.acceleration,b=e.accelerationIncludingGravity,r=e.rotationRate
 const hasGyro=[r?.alpha,r?.beta,r?.gamma].some(Number.isFinite)
 const hasAcc=[a?.x,a?.y,a?.z,b?.x,b?.y,b?.z].some(Number.isFinite)
 if(!hasGyro&&!hasAcc)return
 if(!rec()){
 if(!meta){if(hasGyro)gyro=1;if(hasAcc)accel=1}
 return
 }
 if(ending)return
 if(hasGyro)gyro++
 if(hasAcc)accel++
 const t=performance.now()-start
 samples.push([t,e.timeStamp-start,e.interval,a?.x,a?.y,a?.z,b?.x,b?.y,b?.z,r?.alpha,r?.beta,r?.gamma])
 }
 function watch(){window.addEventListener('devicemotion',motion)}
 function hide(){window.removeEventListener('devicemotion',motion);finish('Camera closed');if(!meta)gyro=accel=0}
 function view({ids,centers,light,detail},angle,warning){
 if(!rec()||ending)return
 const t=elapsed()
 if(t-lastView<420)return
 lastView=t
 const obs={t,ids,centers,angle,light,detail}
 sights.push(obs);views.push(obs)
 if(views.length%3===1)render()
 const warningNow=!permission||t>2500&&(!gyro||!accel)
 if(warningNow!==lastWarning)say(warningNow?'Motion readings missing. Check browser permissions. Video continues.':'Motion readings received.')
 lastWarning=warningNow
 if(video.videoWidth!==meta.width||video.videoHeight!==meta.height)finish('Frame size changed')
 }
 function clock(){
 if(!rec()||ending)return
 update()
 if(elapsed()>=600000||bytes>1250000000)finish('Recording limit reached')
 }
 setInterval(clock,500)
 function logFrame(handle){
 if(!video.requestVideoFrameCallback)return
 video.requestVideoFrameCallback((now,f)=>{
 if(recorder!==handle||ending)return
 poses.push([now-start,f.mediaTime*1000,f.presentedFrames,f.captureTime!=null?f.captureTime-start:null])
 logFrame(handle)
 })
 }
 function save(data,final=false){
 const key=++part
 const packet={session,data,samples,poses,sights,chunks}
 samples=[];poses=[];sights=[];chunks=[]
 const state={...meta,bytes,gyro,accel,parts:key,durationMs:ending?meta.durationMs:elapsed(),complete:final,reason}
 chain=chain.then(()=>failed?null:io('readwrite',store=>{
 store.add(packet,key)
 store.put(state,0)
 })).catch(()=>{
 failed=true;reason='Storage full or unavailable. Download any saved portion.'
 if(!ending)finish(reason)
 })
 }
 async function begin(stream,zoom){
 if(rec()){finish();return}
 if(!stream||working||meta)return
 permission=true;failed=false;lastWarning=false
 if(!window.MediaRecorder){say('Video recording unavailable. Try Photos.');return}
 if(!video.videoWidth||video.readyState<2){say('Wait for the camera preview.');return}
 if(video.videoWidth<video.videoHeight){say('Turn the phone sideways to record.');return}
 working=true;refresh()
 try{
 if(typeof window.DeviceMotionEvent?.requestPermission==='function'){
 try{permission=await DeviceMotionEvent.requestPermission()==='granted'}catch{permission=false}
 }
 const capacity=await navigator.storage?.estimate?.().catch(()=>null)
 if(capacity&&capacity.quota-capacity.usage<32000000)throw Error('Free storage on the phone before recording.')
 const track=stream.getVideoTracks()[0],s=track.getSettings()
 if(track.readyState!=='live'||!streamActive)throw Error('Reopen the camera first.')
 const mimeType=['video/webm;codecs=vp8','video/mp4;codecs=avc1.42E01E','video/webm;codecs=vp9','video/mp4','video/webm'].find(m=>MediaRecorder.isTypeSupported(m))
 if(!mimeType)throw Error('No supported video encoder. Try Photos.')
 const handle=new MediaRecorder(new MediaStream([track]),{mimeType,videoBitsPerSecond:video.videoWidth>=3000?24000000:12000000})
 session=crypto.randomUUID()
 const info={version:2,kind:'walkthrough',session,filename:mimeType.includes('mp4')?'walk.mp4':'walk.webm',mimeType,width:video.videoWidth,height:video.videoHeight,frameRate:s.frameRate,zoom,complete:false,parts:0,
 clock:'Milliseconds relative to MediaRecorder.start call. Browser timestamps are approximate, not hardware sync.',
 motionLayout:'callback ms, event ms, interval ms, linear ax ay az, including gravity ax ay az (m/s²), rotation alpha beta gamma (degrees/s). Null means unavailable.',
 previewLayout:'callback ms, preview mediaTime ms, presentedFrames, captureTime ms or null',
 chunkLayout:'callback ms, recorder timecode ms, bytes'}
 await io('readwrite',store=>store.add(info,0))
 meta=info
 if(track.readyState!=='live')throw Error('Camera closed.')
 views.length=0;part=bytes=gyro=accel=0;reason='';lastView=-Infinity
 samples=[];poses=[];sights=[];chunks=[];chain=Promise.resolve()
 handle.ondataavailable=e=>{
 if(!e.data.size)return
 bytes+=e.data.size
 chunks.push([elapsed(),e.timecode,e.data.size])
 save(e.data)
 }
 handle.onerror=e=>finish(e.error?.message||'Encoder interrupted')
 handle.onstop=async()=>{
 if(!ending){ending=true;meta.durationMs=elapsed()}
 if(!failed)save(null,true)
 await chain
 const saved=await io('readonly',store=>store.get(0)).catch(()=>null)
 meta=saved||meta;bytes=meta.bytes||0
 recorder=null;ending=false;working=false
 wake?.release().catch(()=>{});wake=null
 say((reason?reason+'. ':'')+(!gyro||!accel?'Incomplete sensor data. ':'')+(bytes?'Saved locally. Download the ZIP for desktop reconstruction.':'No video saved. Clear and try a lower resolution.'))
 render()
 }
 start=performance.now()
 handle.start(1000);recorder=handle
 logFrame(handle)
 navigator.wakeLock?.request('screen').then(lock=>{if(recorder===handle&&!ending)wake=lock;else lock.release()}).catch(()=>{})
 say('Recording locally. Move slowly and keep this page visible.')
 }catch(e){say(e.name==='ConstraintError'?'A recording already exists. Reload to recover it.':e.message)}
 finally{working=false;refresh()}
 }
 function finish(why=''){
 if(!rec()||ending)return
 ending=true;reason=why;meta.durationMs=elapsed()
 if(recorder.state!=='inactive')recorder.stop()
 refresh()
 }
 async function packets(visit){
 for(let i=1;i<=meta.parts;i++){
 const p=await io('readonly',s=>s.get(i))
 if(!p||p.session!==meta.session)throw Error('Recording changed in another tab. Reload this page.')
 visit(p)
 }
 }
 async function download(){
 if(working||rec()||!bytes)return
 working=true;refresh()
 try{
 say('Reading local recording…')
 const blobs=[],manifest={...meta,motion:[],preview:[],observations:[],chunks:[]}
 delete manifest.session
 await packets(p=>{
 if(p.data)blobs.push(p.data)
 for(const [src,dest] of [[p.samples,manifest.motion],[p.poses,manifest.preview],[p.sights,manifest.observations],[p.chunks,manifest.chunks]])for(const row of src)dest.push(row)
 })
 const blob=new Blob(blobs,{type:meta.mimeType})
 if(blob.size!==bytes)throw Error('Incomplete recording.')
 const zip=await photoZip([],{blob,meta:manifest},pct=>say('Packing local video · '+pct+'%'))
 const a=document.createElement('a')
 a.download='RoomMeter-walk-'+new Date().toISOString().replace(/[:.]/g,'-')+'.zip'
 a.href=URL.createObjectURL(zip);document.body.append(a);a.click();a.remove()
 setTimeout(()=>URL.revokeObjectURL(a.href),180000)
 say('Check Downloads before clearing. Transfer the ZIP over USB.')
 }catch(e){say('Export failed. '+e.message)}
 finally{working=false;refresh()}
 }
 async function clear(){
 if(rec()||working||!meta||!confirm('Delete this browser’s local video and motion readings? Download the ZIP first.'))return
 working=true;refresh()
 try{
 await io('readwrite',store=>{
 const q=store.get(0)
 q.onsuccess=()=>{
 if(q.result?.session===meta.session&&q.result?.parts===meta.parts)store.clear()
 else store.transaction.abort()
 }
 return q
 })
 meta=null;gyro=accel=bytes=0;views.length=0;say('Video cleared. Ready for another walk.')
 }catch{say('Could not clear the recording.')}
 finally{working=false;render()}
 }
 async function init(){
 try{
 db=await new Promise((resolve,reject)=>{
 const q=indexedDB.open('roommeter-local-video',1)
 q.onupgradeneeded=()=>q.result.createObjectStore('walk')
 q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)
 })
 meta=await io('readonly',s=>s.get(0))
 if(meta){
 bytes=meta.bytes||0;gyro=meta.gyro||0;accel=meta.accel||0
 await packets(p=>views.push(...p.sights))
 say(meta.complete?'Recovered your local video.':'Recording interrupted. Saved chunks may be incomplete.')
 }else say('Silent recording · Video and sensor data stay in this browser.')
 render()
 }catch{say('Local video storage unavailable. Check browser storage.')}
 }
 return {init,controls,watch,hide,view,views,rec,begin,download,clear,finish}
}

