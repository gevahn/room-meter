let audio,stream,rec,chunks=[],light=[],start=0,job,wake,tracking=false,preview,meta,origin,opening=false
const statusText=t=>$('status').textContent=t
function release(){
 tracking=false;stream?.getTracks().forEach(t=>t.stop());stream=null
 if(preview)$('camera').cancelVideoFrameCallback?.(preview)
 $('camera').srcObject=null;$('camera').hidden=true
 rec?.disconnect();rec=null;audio?.close();audio=null;wake?.release();wake=null
 $('level').textContent='Microphone off';$('meter').firstElementChild.style.width='0%'
 $('enable').textContent='Enable mic';$('record').disabled=true
}
function controls(active){
 busy=active
 for(let id of ['mic','optical','cal','uncal','take'])$(id).disabled=active
 $('stop').hidden=!active;$('enable').hidden=active
}
function cancel(message){
 if(rec)rec.port.onmessage=null
 release();chunks=[];light=[];job?.terminate();job=null;controls(false)
 $('record').textContent='Start recording';statusText(message)
}
function watch(){
 const v=$('camera'),c=document.createElement('canvas');c.width=16;c.height=12
 const ctx=c.getContext('2d',{willReadFrequently:true})
 function frame(now,info){
 if(!stream)return
 if(tracking){
 ctx.drawImage(v,v.videoWidth*.38,v.videoHeight*.38,v.videoWidth*.24,v.videoHeight*.24,0,0,16,12)
 const bytes=ctx.getImageData(0,0,16,12).data
 let sum=0;for(let i=1;i<bytes.length;i+=4)sum+=bytes[i]
 light.push([info.captureTime??info.presentationTime??now,sum/192]);ctx.clearRect(0,0,16,12)
 }
 preview=v.requestVideoFrameCallback(frame)
 }
 if(v.requestVideoFrameCallback)preview=v.requestVideoFrameCallback(frame)
}
async function connect(){
 if(opening||busy)return
 if(stream){release();statusText('Microphone off.');return}
 opening=true;$('enable').disabled=true
 try{
 if(!navigator.mediaDevices?.getUserMedia)throw Error('Use HTTPS in Chrome for microphone access.')
 const device=$('mic').value
 audio=new AudioContext();await audio.resume()
 await audio.audioWorklet.addModule('input.js')
 stream=await navigator.mediaDevices.getUserMedia({audio:{deviceId:device?{exact:device}:undefined,echoCancellation:false,noiseSuppression:false,autoGainControl:false,channelCount:1},video:$('optical').checked?{facingMode:{ideal:'environment'},width:{ideal:480},height:{ideal:360},frameRate:{ideal:30}}:false})
 if($('measure').hidden||!audio){release();return}
 const track=stream.getAudioTracks()[0],cfg=track.getSettings()
 const devices=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audioinput')
 $('mic').replaceChildren(new Option('System default',''),...devices.map((d,i)=>new Option(d.label||'Input '+(i+1),d.deviceId)))
 $('mic').value=cfg.deviceId||device
 const processing=['echoCancellation','noiseSuppression','autoGainControl']
 const warnings=[]
 if(processing.some(k=>cfg[k]))warnings.push('Input processing enabled')
 if(processing.some(k=>cfg[k]===undefined))warnings.push('Processing settings unconfirmed')
 if(!/dayton|imm.?6|usb/i.test(track.label))warnings.push('USB mic not confirmed')
 meta={device:track.label,warning:warnings.join('. '),attempted:$('optical').checked}
 $('device').textContent=(track.label||'System input')+' · '+audio.sampleRate+' Hz. '+warnings.join('. ')
 if(meta.attempted){
 const v=$('camera');v.hidden=false;v.srcObject=stream;await v.play();watch()
 }
 for(let t of stream.getTracks())t.onended=()=>cancel('Device disconnected. Reconnect and try again.')
 rec=new AudioWorkletNode(audio,'room-input')
 audio.createMediaStreamSource(stream).connect(rec);rec.connect(audio.destination)
 rec.port.onmessage=({data:{peak,a,t}})=>{
 if(!audio)return
 const level=20*Math.log10(peak||1e-7)
 $('level').textContent=Math.round(level)+' dBFS'
 const meter=$('meter').firstElementChild
 meter.style.width=Math.max(0,100+level*1.3)+'%';meter.style.background=level> -2?'#ef846f':'#68ebbf'
 if(tracking&&a){
 if(!chunks.length){start=t;origin=performance.now()-(audio.currentTime-t)*1000}
 chunks.push(a);const elapsed=t-start
 $('clock').textContent='00:'+String(Math.floor(elapsed)).padStart(2,'0')
 if(elapsed>=59.9)finish()
 }
 }
 $('enable').textContent='Turn off';$('record').disabled=false
 statusText('Check the input label below. Start recording before pressing Play on the Shield.')
 }catch(e){cancel(e.message+' Check permissions and the USB mic. Try turning off the camera check.')}
 finally{opening=false;$('enable').disabled=false}
}
$('enable').onclick=connect
$('mic').onchange=$('optical').onchange=()=>{if(stream){release();connect()}}
$('record').onclick=async()=>{
 if(tracking)return finish()
 if(!rec||busy)return
 if(!state.custom&&!confirm('Using the example room. Enter your own room dimensions and positions first for meaningful reflections. Continue anyway?'))return
 if(state.g.points.slice(0,3).some(p=>Math.hypot(...p.map((x,j)=>x-state.g.points[3][j]))<.25))return notice('Move the modeled mic away from the speakers.')
 if(meta.warning&&!confirm(meta.warning+'. Confirm the intended input is active. Continue?'))return
 if(samples){samples=null;$('demo').textContent='Explore demo';list()}
 chunks=[];light=[];controls(true);tracking=true;rec.port.postMessage(true)
 $('record').textContent='Finish & analyze';statusText('Recording · Play the MKV now. Finish after the last chirp.')
 try{const lock=await navigator.wakeLock?.request('screen');if(tracking)wake=lock;else lock?.release()}catch{}
}
function finish(){
 if(!tracking)return
 tracking=false
 const rate=audio.sampleRate
 release();statusText('Aligning timing marks and separating reflections…')
 if(!chunks.length)return cancel('No samples captured.')
 const samples=new Float32Array(chunks.length*2048)
 chunks.forEach((v,i)=>samples.set(v,i*2048));chunks=[]
 try{
 job=new Worker('dsp.js')
 job.onerror=e=>cancel('Analysis failed. '+e.message)
 job.onmessage=({data})=>{
 if(data.error)return cancel(data.error)
 const result={...meta,...data,calName:state.calName}
 cancel('Take saved on this device.');saveTake(result)
 }
 job.postMessage({samples,rate,origin,light,cal:state.cal},[samples.buffer]);light=[]
 }catch(e){cancel(e.message)}
}
$('stop').onclick=()=>cancel('Capture canceled.')
document.addEventListener('visibilitychange',()=>{if(document.hidden&&(stream||tracking))cancel('Capture stopped. Keep RoomMeter visible during recording.')})
function calInfo(){
 $('calinfo').textContent=state.calName?state.calName+' · '+state.cal.length+' points · response compensation only':'No calibration. Results are relative, without absolute SPL.'
 $('uncal').hidden=!state.calName
}
$('cal').onchange=async e=>{
 const f=e.target.files[0];if(!f)return
 try{const cal=Room.calibration(await f.text());if(!busy){state.cal=cal;state.calName=f.name;persist();calInfo()}}
 catch(err){notice(err.message)}finally{e.target.value=''}
}
$('uncal').onclick=()=>{state.cal=[];state.calName='';persist();calInfo()}
calInfo()
$('scan').onclick=async()=>{
 let session,req,point,points=[]
 const ar=$('ar'),tip=$('artip')
 const instructions=['Front left','Front right','Rear right']
 try{
 if(!navigator.xr)throw Error('AR unavailable.')
 session=await navigator.xr.requestSession('immersive-ar',{requiredFeatures:['hit-test','dom-overlay'],domOverlay:{root:ar}})
 session.addEventListener('end',()=>{ar.hidden=true;req?.cancel?.();$('mark').onclick=null})
 const gl=document.createElement('canvas').getContext('webgl',{xrCompatible:true,alpha:true})
 await gl.makeXRCompatible()
 session.updateRenderState({baseLayer:new XRWebGLLayer(session,gl)})
 const local=await session.requestReferenceSpace('local'),viewer=await session.requestReferenceSpace('viewer')
 req=await session.requestHitTestSource({space:viewer})
 ar.hidden=false
 $('exit').onclick=()=>session.end()
 $('mark').onclick=()=>{
 if(!point)return
 points.push({x:point.x,y:point.y,z:point.z})
 if(points.length===3){
 try{
 const size=Room.scan(points,state.g.size[2]);resize(size);state.custom=true;geometry();persist()
 notice('Measured '+size[0]+' × '+size[1]+' m. Enter the ceiling height and check speaker and mic positions.')
 }catch(e){notice(e.message+' Retry the scan.')}
 session.end()
 }
 }
 function frame(t,f){
 session.requestAnimationFrame(frame)
 gl.bindFramebuffer(gl.FRAMEBUFFER,session.renderState.baseLayer.framebuffer)
 gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT)
 const hit=f.getHitTestResults(req)[0];point=hit?.getPose(local)?.transform.position
 $('mark').disabled=!point;$('aim').style.color=point?'#59ffd0':'white'
 tip.textContent=(instructions[points.length]||'Last')+' floor corner · '+(point?'Aim the crosshair, then mark.':'Move slowly to find a surface.')
 }
 session.requestAnimationFrame(frame)
 }catch(e){session?.end().catch(()=>{});ar.hidden=true;notice('AR scan needs compatible Android Chrome with Google Play Services for AR and camera access. You can also enter measurements below.')}
}

