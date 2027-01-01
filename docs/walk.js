'use strict'
;(()=>{
const {cols,rows}=Walk
const titles=['Left','Right','Front','Rear','Floor','Ceiling']
const $el=(tag,txt='')=>{const e=document.createElement(tag);e.textContent=txt;return e}
const setHint=t=>{if($('hint').textContent!==t)$('hint').textContent=t}
$('anchorMic').onchange=()=>{
 $('anchorInfo').hidden=!$('anchorMic').checked
 $('anchorInfo').textContent='Start at the modeled mic instead of the room center. Hold the phone '+state.g.points[3].join(' / ')+' m from left wall, front wall and floor. Face straight forward. Room '+state.g.size.join(' × ')+' m. Check these values before starting.'
}
const tapeInputs=['Width','Depth','Height'].map(name=>{
 const l=$el('label',name+' (ft)'),x=$el('input')
 x.type='number';x.inputMode='decimal';x.step='any';x.required=true
 l.append(x);$('driftTape').querySelector('.three').append(l);x.oninput=readTape
 return x
})
function readTape(){
 const size=tapeInputs.map(x=>Math.round(+x.value*3048)/10000)
 const valid=size.every(v=>v>=1&&v<=25)
 $('driftMeters').textContent=valid?size.join(' × ')+' m':'Enter decimal feet. Each length must convert to 1–25 m.'
 return valid?size:null
}
$('useDriftTape').onchange=()=>{$('driftTape').hidden=!$('useDriftTape').checked}
$('driftTags').onchange=()=>{$('driftExtra').hidden=$('driftInfo').hidden=!$('driftTags').checked}
$('walk').onclick=()=>{
 const preset=new URLSearchParams(location.search).get('tapeFt')?.split(',').map(Number)
 const supplied=preset?.length===3&&preset.every(v=>v*.3048>=1&&v*.3048<=25)
 tapeInputs.forEach((x,i)=>x.value=supplied?preset[i]:+(state.g.size[i]/.3048).toFixed(4))
 $('useDriftTape').checked=!!supplied
 $('useDriftTape').onchange();readTape()
 const survey=state.tagSurvey
 const valid=survey?.mode==='planes'&&survey.checks?.length>=3&&survey.size.every((n,k)=>Math.abs(n-state.g.size[k])<.015)
 $('registerLabel').hidden=!valid;$('registerTags').checked=!!valid
 $('registerInfo').textContent=valid?'Use at least three spread-out tags in their original positions. Uncheck if you moved them.':'A tape survey is optional. Revisit fixed tags during this walk to correct drift.'
 PrintSize.fill('drift')
 $('anchorMic').onchange();$('driftTags').onchange();$('walkStart').showModal()
}
$('walkBack').onclick=()=>$('walkStart').close()
$('walkXR').addEventListener('beforexrselect',e=>e.preventDefault())
// Draw the opaque XR camera texture to a tiny framebuffer. No camera frame,
// depth image or XR view is kept past the frame callback.
function sampler(gl,session,cols=Walk.cols,rows=Walk.rows){
 const binding=new XRWebGLBinding(session,gl),program=gl.createProgram()
 function shader(type,body){
 const sh=gl.createShader(type)
 gl.shaderSource(sh,'#version 300 es\n'+body);gl.compileShader(sh)
 if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error('Shader unavailable')
 gl.attachShader(program,sh);gl.deleteShader(sh)
 }
 shader(gl.VERTEX_SHADER,'out vec2 uv;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);uv=vec2(p.x,1.-p.y);gl_Position=vec4(p*2.-1.,0.,1.);}')
 shader(gl.FRAGMENT_SHADER,'precision mediump float;in vec2 uv;uniform sampler2D img;out vec4 col;void main(){col=texture(img,uv);}')
 gl.linkProgram(program)
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('Program unavailable')
 const target=gl.createFramebuffer(),buf=gl.createRenderbuffer()
 gl.bindFramebuffer(gl.FRAMEBUFFER,target);gl.bindRenderbuffer(gl.RENDERBUFFER,buf)
 gl.renderbufferStorage(gl.RENDERBUFFER,gl.RGBA8,cols,rows)
 gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.RENDERBUFFER,buf)
 return view=>{
 if(!view.camera)return null
 const tex=binding.getCameraImage(view.camera)
 if(!tex)return null
 try{
 gl.bindFramebuffer(gl.FRAMEBUFFER,target);gl.useProgram(program)
 gl.viewport(0,0,cols,rows);gl.bindTexture(gl.TEXTURE_2D,tex);gl.drawArrays(gl.TRIANGLES,0,3)
 const bytes=new Uint8Array(cols*rows*4)
 gl.readPixels(0,0,cols,rows,gl.RGBA,gl.UNSIGNED_BYTE,bytes)
 if(gl.getError()!==gl.NO_ERROR||!bytes.some((v,i)=>i%4!==3&&v>0))throw Error('No color')
 return bytes
 }finally{
 gl.bindTexture(gl.TEXTURE_2D,null);gl.clear(gl.COLOR_BUFFER_BIT)
 }
 }
}
window.roomCameraSampler=sampler
function driftReader(gl,edge,log){
 const list=[],visits=new Drift.Visits(),status=$('driftStatus')
 let worker,read,pending,last=-Infinity,missing=0
 const say=text=>{status.textContent=text}
 const stop=()=>{worker?.terminate();worker=null;pending=null;read=null}
 const fail=()=>{log.events.push({t:performance.now(),camera:'unavailable'});stop();say('Tag camera unavailable · continuing with depth only')}
 try{
 worker=new Worker('tag-worker.js?v=1.48.0&walk=1')
 worker.onerror=fail
 worker.onmessage=({data})=>{
 if(!pending)return
 const {view,t,w,h,source}=pending;pending=null
 if(!data.length)log.events.push({t,detected:0})
 for(const {id,corners,hammingDistance,reason} of data){
 const record={t,id,corners:corners.map(({x,y})=>[x,y]),w,h,source,hammingDistance,reason,projection:view.projectionMatrix,camera:view.transform.matrix}
 log.detections.push(record)
 if(reason)continue
 const obs=TagRoom.locate(corners,w,h,view,edge,true)
 if(!obs){record.reason="invalid projection, range or shape";continue}
 const p=obs.point
 obs.pixels=Math.min(...corners.map(({x,y},i)=>Math.hypot(x-corners[(i+1)%4].x,y-corners[(i+1)%4].y)))
 obs.confidence=Math.min(1,obs.pixels/60,1.65/TagRoom.dist(p,obs.origin))**2
 record.confidence=obs.confidence
 record.accepted=Bundle.collect(list,id,t,obs)
 if(!record.accepted)record.reason='redundant or invalid pose'
 else if(obs.confidence<.24)record.reason='tracking only, low confidence'
 if(obs.confidence<.24){say('Tracking #'+id+' · move closer for a lock');continue}
 visits.see(id,t,p)
 const locked=visits.last.get(id).locked
 const events=visits.events
 const ids=new Set(events.map(e=>e.id))
 const repeats=[...ids].filter(k=>events.filter(e=>e.id===k).at(-1).t-events.find(e=>e.id===k).t>4000).length
 say(Bundle.role(id)+' #'+id+(locked?' ✓':' · hold steady')+' · '+ids.size+' tags · '+repeats+' revisited'+(repeats<2?' (need 2)':''))
 }
 }
 say('Pause at a tag, then revisit it before Review')
 }catch{fail()}
 function frame(view,t,session){
 if(!worker||pending||t-last<220)return
 last=t
 try{
 if(!view.camera){if(++missing>=12)fail();return}
 const k=Math.min(1,1600/Math.max(view.camera.width,view.camera.height))
 const w=Math.round(view.camera.width*k),h=Math.round(view.camera.height*k)
 if(!read||read.w!==w||read.h!==h)read={w,h,get:sampler(gl,session,w,h)}
 const data=read.get(view)
 if(!data){if(++missing>=12)fail();return}
 missing=0
 pending={t,w,h,source:[view.camera.width,view.camera.height],view:{transform:{matrix:Array.from(view.transform.matrix)},projectionMatrix:Array.from(view.projectionMatrix)}}
 worker.postMessage({width:w,height:h,data},[data.buffer])
 }catch{fail()}
 }
 return {visits,frame,stop,list}
}
function describeDrift(d){
 const cm=v=>Math.round(v*100)+' cm'
 const b=d.bundle
 if(b?.applied){
 const tape=b.tape?b.tape.checks.length+' labeled boundary tags used. ':d.tapeSize?'No labeled boundary tags used. ':''
 const registration=d.registration?'Aligned with '+d.registration.ids.length+' geometry tags.':d.mic?'Aligned at the mic.':'Tracking correction only.'
 return '6-DOF · '+(b.graph?b.graph.nodes+' poses · '+b.graph.loops+' loops · '+b.graph.matches+' depth matches · ':'')+b.count+' tags · '+b.views+' views · peak correction '+cm(b.peak)+' / '+b.degrees.toFixed(1)+'°. Corner ray RMS '+(b.before.rms*1000).toFixed(1)+' → '+(b.after.rms*1000).toFixed(1)+' mm. '+tape+registration
 }
 const note=!d.applied&&d.rejected>=2&&d.rejected>d.loops.length?'Most revisits disagreed. Cloud unchanged.':d.applied?'Tag mismatch '+cm(d.before)+' → '+cm(d.after)+' · peak shift '+cm(d.peak)+'.':
 !d.loops.length?'No usable tag revisits. Cloud unchanged.':d.peak<.02?'Shift below 2 cm. Cloud unchanged.':'Inconsistent or large offsets. Cloud unchanged.'
 return (b?.reason?b.reason+'. ':'')+(d.tapeSize&&!d.mic&&!d.registration?'Tape box not registered. ':'')+(d.applied?'Translation only · ':'')+d.loops.length+' tag revisit'+(d.loops.length===1?'':'s')+' · '+note+(d.rejected?' Rejected '+d.rejected+' outliers.':'')+(d.registration?' Aligned to '+d.registration.ids.length+' tape boundary or survey tags.':d.requested?' Survey alignment unavailable. Check the room outline.':'')
}
function map(points,ref,view,pins){
 const c=$('liveMap').getContext('2d'),r=Walk.rotate(ref.origin,ref.yaw)
 c.clearRect(0,0,420,300)
 const m=view.transform.matrix,at=r([m[12],m[14],m[13]])
 const subset=[],stride=Math.max(1,Math.floor(points.length/7500))
 let radius=2
 for(let i=0;i<points.length;i+=stride){
 const p=r(points[i]);radius=Math.max(radius,Math.abs(p[0]),Math.abs(p[1]));subset.push([p,points[i][4]])
 }
 const f=128/radius,X=p=>210+p[0]*f,Y=p=>154+p[1]*f
 c.font='bold 22px system-ui';c.fillStyle='white';c.textAlign='center';c.fillText('FRONT',210,22)
 for(const [p,n] of subset){c.fillStyle=n>1?'#61eac9':'#526e78';c.fillRect(X(p),Y(p),3,3)}
 for(const p of pins)if(p){const a=r(p);c.fillStyle='#ffcf70';c.fillRect(X(a)-5,Y(a)-5,10,10)}
 const to=r([m[12]-m[8],m[14]-m[10],m[13]-m[9]])
 c.strokeStyle='white';c.lineWidth=5;c.beginPath();c.moveTo(X(at),Y(at));c.lineTo(X(to),Y(to));c.stroke()
 c.beginPath();c.arc(X(at),Y(at),8,0,7);c.fillStyle='white';c.fill()

}
$('walkGo').onclick=async()=>{
 const useTags=$('driftTags').checked,tagEdge=useTags?PrintSize.read('drift'):null
 const constrained=$('useDriftTape').checked,tapeSize=constrained?readTape():null
 if(constrained&&!tapeSize)return
 let solving=false,solver=null
 if(useTags&&!tagEdge)return
 let reader,history,wallTime,pinTimes=[],diag,anchorView
 const motion=$('motionLog').checked,originEvents=[]
 function stopMotion(){if(diag)window.removeEventListener('devicemotion',diag.sensor)}
 $('driftStatus').hidden=!useTags
 $('walkStart').close();notice('')
 const anchored=$('anchorMic').checked
 $('object').options[4].disabled=anchored
 const want=$('wantColor').checked,dots=$('liveDots').getContext('2d')
 dots.fillStyle='#67ffe2'
 let session,ended=false,ref=null,cloud,fit,pins,head,target,done,colors,latest=0,calc=0,paint=0,lastDepth=0
 let survey,front,wall,advice=null,focus=-1,worker=null,fitting=false
 function stopWorker(){
 worker?.terminate();worker=null;fitting=false
 }
 function startWorker(){
 try{
 worker=new Worker('live-fit.js?v=1.48.0')
 worker.onmessage=({data})=>{
 fitting=false
 if(!ref||ended)return
 fit=data.fit;cloud.observe(fit,ref)
 refresh()
 }
 worker.onerror=()=>{stopWorker();calc=0}
 }catch{stopWorker()}
 }
 function estimate(){
 if(fitting)return
 if(worker){
 const coords=cloud.snapshot(32000)
 fitting=true
 worker.postMessage({coords,ref,front,previous:fit},[coords.buffer])
 }else{
 const stable=cloud.points(true,32000)
 fit=stable.length>=250?Walk.fit(stable,ref,false,{front,previous:fit}):null
 cloud.observe(fit,ref);refresh()
 }
 }
 function refresh(){
 advice=survey.advice(focus,advice)
 paintCoverage()
 }
 function paintCoverage(){
 const {maps,face,cell,complete}=advice
 $('nextZone').textContent=complete?(focus>=0?titles[face]+' viewed':'All zones viewed'):advice.label
 Array.from($('coverage').children).forEach((b,i)=>{
 b.classList.toggle('focus',i===face&&!complete);b.setAttribute('aria-pressed',i===focus)
 const side=fit?.sides[i]
 b.firstChild.nodeValue=titles[i]+(i===2&&front?' ⚑':side?.held?' ~':side?' ✓':'')
 const ctx=b.querySelector('canvas').getContext('2d')
 maps[i].forEach((value,j)=>{
 ctx.fillStyle=advice.returns[i][j]>=1?'#5ee0bf':value>=1?'#67aaf9':value?'#ecae49':'#855721'
 ctx.fillRect(j%3*30,Math.floor(j/3)*19,26,15)
 if(!complete&&i===face&&j===cell){ctx.lineWidth=4;ctx.strokeStyle='#fff7ca';ctx.strokeRect(j%3*30+2,Math.floor(j/3)*19+2,22,11)}
 })
 })
 }
 function reset(){
 stopMotion();diag=anchorView=null
 for(let i=5;i<11;i++)$('object').options[i].textContent='Anchor '+String.fromCharCode(60+i)
 stopWorker();reader?.stop();reader=history=null
 $('driftStatus').textContent=''
 dots.clearRect(0,0,360,560)
 ;['Left speaker','Center speaker','Right speaker','Mic position'].forEach((label,i)=>$('object').options[i].textContent=label)
 pinTimes=[];wallTime=undefined;front=wall=survey=null;$('object').options[4].textContent='Front wall beside screen'
 ref=fit=target=head=advice=null;focus=-1;$('coach').hidden=true;if(cloud)cloud.reset();else cloud=new Walk.Cloud();pins=[null,null,null,null];calc=paint=0
 $('front').hidden=false;$('front').disabled=true
 $('again').hidden=$('finish').hidden=$('markers').hidden=$('radar').hidden=true
 $('coverage').replaceChildren();$('object').selectedIndex=0;$('target').style.color='white'
 setHint(anchored?'Stand at the modeled mic, facing forward.':'Stand near the center. Face the screen wall straight on and tap Set front.')
 }
 try{
 if(!navigator.xr)throw Error()
 session=await navigator.xr.requestSession('immersive-ar',{
 requiredFeatures:['depth-sensing','dom-overlay'],optionalFeatures:want||useTags?['camera-access']:[],
 domOverlay:{root:$('walkXR')},depthSensing:{usagePreference:['cpu-optimized'],dataFormatPreference:['luminance-alpha','float32'],matchDepthView:true}
 })
 session.addEventListener('end',()=>{
 stopMotion();ended=true;solver?.terminate();reader?.stop();reader=history=null;stopWorker();$('walkXR').hidden=true
 for(const id of ['front','again','finish','pin','walkExit'])$(id).onclick=null
 cloud=null;colors=null;$('coverage').replaceChildren();dots.clearRect(0,0,360,560)
 if(done)review(done,pins,want)
 })
 const gl=document.createElement('canvas').getContext('webgl2',{xrCompatible:true,alpha:true})
 await gl.makeXRCompatible()
 session.updateRenderState({baseLayer:new XRWebGLLayer(session,gl)})
 const space=await session.requestReferenceSpace('local')
 if(ended)return
 if(want)try{colors=sampler(gl,session)}catch{}
 reset();$('walkXR').hidden=false
 $('again').disabled=false
 $('walkExit').onclick=()=>session.end()
 $('again').onclick=reset
 $('front').onclick=()=>{
 if(!head)return
 diag=ScanLog.create(motion,originEvents.slice())
 if(motion)window.addEventListener('devicemotion',diag.sensor)
 history=new Drift.History(useTags&&want);if(useTags)reader=driftReader(gl,tagEdge,diag.log)
 ref=head;survey=new Walk.Survey(ref,state.g.size,anchored?state.g.points[3]:null);if(!anchored)startWorker();lastDepth=performance.now()
 $('front').hidden=true;$('again').hidden=$('finish').hidden=$('markers').hidden=$('radar').hidden=false
 $('finish').disabled=$('pin').disabled=true
 $('coverage').replaceChildren(...titles.map((t,i)=>{
 const b=$el('button',t),canvas=$el('canvas')
 canvas.width=86;canvas.height=53;b.append(canvas)
 b.onclick=()=>{focus=focus===i?-1:i;advice=null;refresh()}
 return b
 }))
 $('coach').hidden=false;refresh()
 setHint('Move slowly to build depth. Cover all six surfaces.')
 }
 $('pin').onclick=()=>{
 if(performance.now()-latest>400)return
 const i=$('object').selectedIndex
 if(i===4){
 if(!wall)return
 front=wall;wallTime=latest;stopWorker();startWorker();calc=0
 $('object').options[4].textContent='Front wall marked ✓'
 $('object').selectedIndex=0;focus=-1;advice=null;refresh();return
 }
 if(!target)return
 if(i>=5){
 const id=String.fromCharCode(60+i)
 diag.log.anchors.push({id,t:latest,point:target,...anchorView})
 $('object').options[i].textContent='Anchor '+id+' · '+diag.log.anchors.filter(a=>a.id===id).length+' saved'
 return
 }
 pins[i]=target;pinTimes[i]=latest;$('object').options[i].textContent=labels[i]+' ✓'
 $('object').selectedIndex=(i+1)%4
 }
 $('finish').onclick=()=>{
 if(!ref||solving)return
 stopMotion()
 if(!reader)return finalize(null)
 solving=true;stopWorker();reader.stop()
 $('finish').disabled=$('again').disabled=$('pin').disabled=true
 $('driftStatus').textContent='Fitting camera poses and markers…'
 function complete(report){
 if(!solving||ended)return
 solver?.terminate();solver=null
 finalize(report)
 }
 try{
 solver=new Worker('bundle-worker.js?v=1.48.0')
 solver.onmessage=e=>complete(e.data)
 solver.onerror=()=>complete({reason:'Pose solver unavailable'})
 const graph=history.graphInput()
 solver.postMessage({list:reader.list,edge:tagEdge,ref,size:tapeSize,graph},[graph.points.buffer])
 }catch{complete({reason:'Pose solver unavailable'})}
 }
 function finalize(bundle){
 if(ended||!ref)return
 let alignment=null,drift=null
 const replay={depth:history.archive(),diagnostics:diag.log,pins,pinTimes,front,wallTime}
 for(const hit of diag.log.detections)if(hit.accepted&&!reader?.list[hit.id]?.some(v=>v.t===hit.t)){
 hit.accepted=false;hit.reason='replaced by later observation at view limit'
 }
 if(reader){
 const solution=Drift.solve(reader.visits.events)
 if(bundle?.applied){
 Object.assign(solution,Bundle.trajectory(bundle,ref))
 solution.report.applied=true
 }
 const requested=!anchored&&$('registerTags').checked&&reader.visits.events.some(e=>e.id<20)
 if(requested)alignment=Drift.align(solution,state.tagSurvey,state.g.size)
 if(tapeSize?.some((v,i)=>Math.abs(v-state.g.size[i])>.015))alignment=null
 if(bundle?.registration&&!anchored&&!alignment)alignment=Bundle.alignment(bundle.registration)
 drift={...solution.report,mic:anchored,bundle,tapeSize,observations:reader.list,requested,registration:alignment?.info,edge:tagEdge,step:history.step}
 if(solution.report.applied){
 const rebuilt=new Walk.Cloud()
 history.replay(rebuilt,solution)
 if(rebuilt.points(true,65000).length>=120){
 cloud=rebuilt
 pins=pins.map((p,i)=>solution.correct(p,pinTimes[i]))
 front=solution.correct(front,wallTime)
 fit=null
 }else{
 drift.applied=false;drift.after=drift.before;alignment=null;drift.registration=null
 if(bundle){bundle.applied=false;bundle.reason='Not enough repeated depth after correction'}
 }
 }
 }
 const points=cloud.points(true,65000)
 const surveyRoom=alignment&&tapeSize?{...state.g,size:tapeSize}:state.g
 let result=anchored||alignment?Walk.anchored(points,ref,surveyRoom,alignment):null
 if(alignment&&result.points.length<Math.max(50,points.length*.25)){
 drift.registration=null;alignment=null
 result=anchored?Walk.anchored(points,ref,state.g):null
 }
 if(!result)result=Walk.fit(points,ref,true,{front,previous:fit,prior:state.g.size,pins,tape:tapeSize,angleHint:$('walkAngle').checked?45:null})
 if(!result.ok){notice('The room fit failed. Please restart the walkthrough.');session.end();return}
 // Capture all remaining voxels before releasing the live scan. This
 // includes single observations and points outside the final enclosure.
 const raw=[]
 for(let i=0;i<cloud.size;i++){
 const j=i*3
 raw.push([Math.round(cloud.xyz[j]*1000),Math.round(cloud.xyz[j+1]*1000),Math.round(cloud.xyz[j+2]*1000),cloud.rgb[i],cloud.hits[i]])
 }
 result.capture={
 replay,drift,captured:new Date().toISOString(),mode:alignment?'survey':anchored?'mic':'fit',initialRoom:structuredClone(state.g),
 ref,front,pins,coverage:advice,frames:cloud.frame,merged:cloud.merged,pruned:cloud.pruned,recycled:cloud.recycled,
 coordinates:'WebXR local. Cloud rows [x mm, z mm, y mm, RGB integer (-1 absent), hits]. Ref origin, pins and front use x,z,y meters. Room axes right, rear, up in meters. Yaw in radians.',
 cloud:raw
 }
 done=result;session.end()
 }
 space.addEventListener?.('reset',e=>{if(solving)return;originEvents.push({t:e.timeStamp,reset:true,transform:e.transform?Array.from(e.transform.matrix):null});reset();setHint('Tracking origin changed. Set front again to restart.')})
 function frame(t,f){
 if(ended)return
 gl.bindFramebuffer(gl.FRAMEBUFFER,session.renderState.baseLayer.framebuffer)
 gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT)
 try{
 const pose=f.getViewerPose(space),view=pose?.views[0]
 if(solving)return
 diag?.pose(t,view,pose?.emulatedPosition)
 if(!view||pose.emulatedPosition){
 dots.clearRect(0,0,360,560)
 wall=target=head=null;$('front').disabled=$('pin').disabled=true
 setHint('Waiting for tracking. Look at a lit, detailed surface.');return
 }
 if(!ref){
 head=Walk.facing(view);$('front').disabled=!head
 setHint(head&&anchored?'Set front at the modeled mic. Face straight forward.':head?'Face the screen wall straight on and tap Set front.':'Hold the phone upright toward the screen wall.');return
 }
 if(advice)$('turn').textContent=advice.complete?(focus>=0?'Tap again for auto':$('finish').disabled?'Move for depth':'Ready to review'):Walk.guide(advice.target,view)
 if(t-latest<125)return
 latest=t
 dots.clearRect(0,0,360,560)
 reader?.frame(view,t,session)
 const depth=f.getDepthInformation(view),readTime=performance.now()
 if(!depth)diag.depth(t,null,session,null,readTime)
 target=wall=null
 survey.sample(view,depth)
 const marking=$('object').selectedIndex===4
 if(depth){
 const d=depth.getDepthInMeters(.5,.5)
 if(d>.28&&d<9)target=Walk.point(view,.5,.5,d)
 if(marking){
 wall=Walk.wallPoint(view,depth)
 if(wall&&Walk.rotate(ref.origin,ref.yaw)(wall)[1]>-.25)wall=null
 }
 let pixels
 if(colors)try{pixels=colors(view)}catch{colors=null}
 history.begin(t,view)
 anchorView={camera:Array.from(view.transform.matrix),projection:Array.from(view.projectionMatrix),uv:[.5,.5],meters:d}
 if(history.record)history.current.grid=new Float32Array(cols*rows)
 diag.depth(t,depth,session,history.record?history.current:null,readTime)
 try{if(cloud.sample(view,depth,pixels,dots,history)>25)lastDepth=t}finally{pixels?.fill(0)}
 }
 const aim=marking?wall:target
 $('target').style.color=aim?'#70ffce':'white';$('pin').disabled=!aim
 if($('finish').disabled&&cloud.size>=250&&cloud.snapshot(4000).length>=360)$('finish').disabled=false
 if(t-paint>200){refresh();map(cloud.points(false,7500),ref,view,pins);paint=t
 const removed=cloud.pruned+cloud.merged+cloud.recycled
 $('count').textContent=cloud.size.toLocaleString()+' points'+(removed?' · '+removed.toLocaleString()+' freed':'')}
 if(!anchored&&t-calc>1400){estimate();calc=t}
 if($('object').selectedIndex>=5)setHint('Mark the same fixed point on each pass. Every tap adds a reading.')
 else if(marking)setHint(wall?'Tap Mark to set the front wall here.':'Aim beside the screen on the same wall. Wait for a green crosshair.')
 else if(t-lastDepth>2500)setHint('No depth. Move sideways while looking at a lit, textured edge.')
 else if(anchored)setHint('Point cloud only · Teal depth · Blue view only')
 else if(!front&&!fit?.sides[2]&&advice.maps[2][4]>=1)setHint('Blank screen? Choose Front wall beside screen below.')
 else setHint((fit?.ok?fit.size.join(' × ')+' m · ':'')+'Teal depth · Blue view only · ✓ fitted · ~ retained')
 }catch(e){
 notice('Depth capture stopped. Try restarting AR in Chrome, or use the guided corner and slope scans.')
 session.end();return
 }finally{
 if(!ended){gl.bindFramebuffer(gl.FRAMEBUFFER,session.renderState.baseLayer.framebuffer);gl.clear(gl.COLOR_BUFFER_BIT);session.requestAnimationFrame(frame)}
 }
 }
 session.requestAnimationFrame(frame)
 }catch(e){
 session?.end().catch(()=>{});$('walkXR').hidden=true
 notice('Walkthrough requires ARCore depth access in Android Chrome. Check camera permission and Google Play Services for AR. Try without color sampling or use the guided scans.')
 }
}

$('refit').onclick=()=>{
 const scan=FullExport.scan()
 if(!scan)return
 try{
 const pins=scan.pins||[null,null,null,null],tape=$('useProjectBox').checked?state.g.size.slice():null
 const model=Walk.refit(scan,{tape,angleHint:$('refitAngle').checked?45:null,prior:state.g.size})
 if(!model.ok||!model.points.length)throw Error('Insufficient scan data')
 model.capture=scan
 review(model,pins,false)
 }catch(e){$('shareStatus').textContent='Unable to refit this scan. '+e.message}
}
if(window.roomPhotos){
 const api=window.roomPhotos,status=$('photoStatus')
 let names=[],candidate
 $('photoLab').hidden=false
 $('phoneCapture').hidden=true
 try{
 const saved=JSON.parse(localStorage.getItem('room-print-mm'))
 if(saved?.length===2){
 $('photoWidth').value=saved[0];$('photoHeight').value=saved[1]
 }
 }catch{}
 function report(rows,missing=[]){
 const counts=new Map()
 for(const row of rows)for(const id of row.ids)counts.set(id,(counts.get(id)||0)+1)
 const repeated=Array.from(counts.values()).filter(n=>n>=2).length
 $('photoOverlap').textContent=repeated+' repeated IDs for scale · inspect coverage'
 $('photoReport').hidden=false
 $('photoRows').replaceChildren(...rows.map(row=>{
 const shared=row.ids.filter(id=>counts.get(id)>1)
 const el=$el('div',(names[row.index-1]||(row.timeMs!=null?'Frame at '+(row.timeMs/1000).toFixed(2)+' s':'Photo '+row.index))+' · '+(row.ids.length?'Tags '+row.ids.join(', '):'Scene detail only')+(row.ids.length&&!shared.length?' · single sighting':'')+(row.brightness<38?' · dark':'')+(row.sharpness<15?' · low detail':'')+(missing.includes(row.index)?' · unregistered':''))
 if(missing.includes(row.index))el.style.color='#9d4718'
 return el
 }))
 }
 api.progress(data=>{
 if(data.cleanup){$('photoCleanup').textContent=data.message;return}
 status.textContent=data.message
 if(data.quality)report(data.quality)
 })
 $('photoChoose').onclick=async()=>{
 const selected=await api.select()
 if(!selected)return
 if(selected.error){status.textContent=selected.error;return}
 names=selected.names
 $('photoPanel').hidden=false
 $('photoReport').hidden=$('photoReview').hidden=true
 $('photoFiles').textContent=selected.archive?'Guided set · '+selected.archive:names.length+' photos · first view '+names[0]
 status.textContent='Check the measured black border. Leave focal length blank to use EXIF, or 16 mm when missing.'
 candidate=null
 }
 $('photoCancel').onclick=()=>api.cancel()
 $('photoReview').onclick=()=>{
 if(!candidate)return
 const options={prior:state.g.size,tape:$('photoTape').checked?state.g.size.slice():null,angleHint:$('photoAngle').checked?45:null}
 const model=Walk.refit(candidate,options)
 if(!model.ok||!model.points?.length){status.textContent='Could not locate the room boundaries. Include floor and ceiling views and try again.';return}
 model.capture=candidate
 review(model,candidate.pins,false)
 }
 $('photoSolve').onclick=async()=>{
 const busy=flag=>{
 for(const id of ['photoChoose','photoSolve','photoDense','photoWidth','photoHeight','photoFocal'])$(id).disabled=flag
 $('photoCancel').hidden=!flag
 }
 busy(true);$('photoReview').hidden=true;status.textContent='Starting local CPU reconstruction…'
 try{
 const result=await api.run({edge:[+$('photoWidth').value,+$('photoHeight').value],dense:$('photoDense').checked,focal:$('photoFocal').value?+$('photoFocal').value:null})
 if(result.error){status.textContent=result.error;return}
 candidate=result.scan
 candidate.captured=new Date().toISOString()
 candidate.initialRoom=structuredClone(state.g)
 const q=candidate.photo
 report(q.quality,q.missing)
 status.textContent=photoSummary(q)+' First registered view '+(q.video?(q.video.keyframes[q.first-1].ms/1000).toFixed(2)+' s':names[q.first-1]||'photo '+q.first)+'. '+(q.first!==1?'Front alignment may be wrong. ':'')+(q.markers.length<2?'Only one scale reference. Verify with tape. ':'')+(q.missing.length?'Inspect missing views before applying.':'')
 $('photoReview').hidden=false
 }catch(err){status.textContent='Could not complete reconstruction. '+err.message}
 finally{busy(false)}
 }
}
function photoSummary(q){
 return q.registered+'/'+q.total+(q.video?' keyframes registered from '+q.video.frames+' frames · '+q.video.gyroSamples+' gyro and '+q.video.accelSamples+' accel samples · ':' photos registered · ')+q.markers.length+' scale tags · '+q.error+' px reprojection error · '+q.sparse.toLocaleString()+' feature points · '+q.dense.toLocaleString()+' stereo cells.'
}
function review(model,pins,want){
 if(model.capture.photo)$('walkReview').querySelector('small').textContent='PHOTOGRAMMETRY · REVIEW'
 else $('walkReview').querySelector('small').textContent='DEPTH SCAN · REVIEW'
 const modal=$('walkReview'),size=model.size.slice(),prior=state.g
 const slopes=model.slopes.map((s,i)=>s?.slice()||Room.offsets(prior)[i]?.slice()||null)
 const colors=state.colors.slice(),mats=state.materials.slice(),drawn=new Set()
 const points=prior.points.map((p,i)=>(pins[i]?model.local(pins[i]).slice(0,3):p.map((x,k)=>x*size[k]/prior.size[k])).map(x=>Math.round(x*100)/100))
 const draft={size,slopes,points}
 // Keep source coordinates immutable across partial numeric input, repeat
 // edits and tape calibration. Render and save the same transformed points.
 const original=model.points.map(p=>p.slice(0,3))
 const scaledFields=[]
 function register(field,values,index,axis){
 const entry={field,values,index,axis,ratio:values[index]/size[axis]}
 scaledFields.push(entry)
 field.addEventListener('input',()=>{if(field.validity.valid&&field.value)entry.ratio=values[index]/size[axis]})
 }
 function rescale(next){
 const factors=next.map((v,k)=>v/model.size[k])
 size.splice(0,3,...next)
 model.points.forEach((p,i)=>{
 for(let k=0;k<3;k++)p[k]=original[i][k]*factors[k]
 })
 for(const {field,values,index,axis,ratio} of scaledFields){
 if(field.disabled)continue
 values[index]=Math.round(ratio*size[axis]*100)/100
 field.value=values[index]
 }
 $('cloudScale').textContent='Cloud scale · '+factors.map((x,i)=>['W','D','H'][i]+' ×'+x.toFixed(3)).join('  ')+'. Dimensions scale points, slopes and markers. The preview auto-fits.'
 }
 let rotation=-.61,lastX,drag,columns=[],valid=false
 const c=$('model').getContext('2d')
 const subset=model.points.filter((_,i)=>i%Math.max(1,Math.floor(model.points.length/16000))===0)
 function render(){
 const co=Math.cos(rotation),si=Math.sin(rotation),[w,d,h]=size
 const scale=Math.min(710/(w*Math.abs(co)+d*Math.abs(si)),380/(.48*(w*Math.abs(si)+d*Math.abs(co))+.87*h))
 const project=([x,y,z])=>[400+scale*((x-w/2)*co-(y-d/2)*si),245+scale*(.48*((x-w/2)*si+(y-d/2)*co)-.87*(z-h/2))]
 TapeUI.bind($('model'),draft,project,$('scanTape'))
 c.clearRect(0,0,800,495);c.fillStyle='#65d6c1';c.globalAlpha=.56
 for(const p of subset){
 const [x,y]=project(p)
 if(x<0||x>=800||y<0||y>=495)continue
 c.fillStyle=p[3]!=null?'#'+p[3].toString(16).padStart(6,'0'):p[2]>h*.72?'#72edd0':'#72b8df'
 c.fillRect(x,y,4,4)
 }
 c.globalAlpha=1
 if(!Room.checkSlopes(draft))for(const f of Room.mesh(draft).faces){
 c.beginPath();for(const p of f.pts)c.lineTo(...project(p));c.closePath()
 c.lineWidth=f.id>=6?4:1.6;c.strokeStyle=f.id>=6?'#ffbe60':'#c0dee2';c.stroke()
 }
 c.font='bold 20px system-ui';c.textAlign='center'
 points.forEach((p,i)=>{
 const [x,y]=project(p)
 c.beginPath();c.arc(x,y,16,0,7);c.fillStyle=pins[i]?'#ffcd74':'#cbf4f4';c.fill()
 c.fillStyle='#0d2430';c.fillText(labels[i][0],x,y+7)
 })
 }
 function check(){
 const problem=columns.some(x=>!x.disabled&&(!x.value||!x.validity.valid))?'Check the highlighted measurements.':Room.checkSlopes(draft)||(!validGeometry(draft)?'Keep speakers and the mic inside the walls and below the ceiling. Check any marked positions.':'')
 valid=!problem;$('walkError').textContent=problem;$('accept').disabled=!valid;$('scanTape').disabled=columns.some((x,i)=>!x.disabled&&(!x.value||(i<3?+x.value!==size[i]:!x.validity.valid)))||!!Room.checkSlopes(draft)
 if(size.every(x=>x>0&&x<=25))render()
 }
 function field(parent,label,v,cb,min=.01){
 const l=$el('label',label),x=$el('input')
 x.type='number';x.step=min===1?'.0001':'.01';x.min=min;x.max=25;x.value=v
 x.oninput=()=>{cb(+x.value);check()}
 l.append(x);parent.append(l);columns.push(x);return x
 }
 $('driftReport').hidden=!model.capture.drift
 $('driftReport').textContent=model.capture.drift?describeDrift(model.capture.drift):''
 $('summary').textContent=model.points.length.toLocaleString()+' repeated points · '+(model.robust?(model.tape?'Fixed dimensions · fitted position and orientation. ':'Box fitted from depth. '):model.tape?'Fixed dimensions · limited depth support. ':'')+(model.angleHint?'Slopes favor 45°. ':'')+(model.speakerAligned?'Front aligned to L/R speaker marks. ':'')+(model.registered?'Using tape dimensions and slopes. ':model.anchored?'Aligned to the modeled mic. Check the cloud against the room outline. ':'')+(model.sides[2].marked?'Front wall marked. ':'')+(model.extentAxes?.length===3?'No reliable wall pairs. The box is approximate. ':'')+(model.extentAxes?.length?'Estimated from scan extent · '+model.extentAxes.map(i=>['width','depth','height'][i]).join(', ')+'. ':'')+(model.assumed.length?'Unresolved axes use existing dimensions. Verify '+model.assumed.map(i=>['width','depth','height'][i]).join(', ')+' before applying. ':'')+(size.some((x,i)=>x<prior.size[i]*.55)?'Unusually small scan. Verify all three dimensions before applying. ':'')+'Drag to rotate. Gold lines show slopes. Check the dimensions in meters.'
 for(const id of ['newSize','edges','newPoints','palette'])$(id).replaceChildren()
 size.forEach((n,i)=>field($('newSize'),['Width (m)','Depth (m)','Height (m)'][i]+(model.assumed.includes(i)||model.extentAxes?.includes(i)?' ⚠':''),n,v=>{
 if(v>=1&&v<=25)rescale(size.map((x,k)=>k===i?v:x))
 },1))
 function palette(){
 $('palette').replaceChildren()
 for(const face of Room.planes(draft)){
 const i=face.id
 if(want&&!drawn.has(i)){
 const hex=Walk.color(model.points,face)
 if(hex){
 colors[i]=hex;drawn.add(i)
 }
 }
 const row=$el('div'),swatch=$el('i'),select=$el('select')
 row.className='line';swatch.style.backgroundColor=colors[i]
 row.append($el('span',face.name+(drawn.has(i)?' •':'')),swatch,select)
 options(select,materials);select.value=mats[i];select.setAttribute('aria-label',face.name+' material')
 select.onchange=()=>mats[i]=+select.value
 $('palette').append(row)
 }
 $('match').hidden=!drawn.size
 $('colorInfo').textContent=drawn.size?'• Sampled color. Confirm materials by eye. Color is affected by lighting.':'No camera colors collected. Existing swatches are shown. You can sample a photo later.'
 }
 $('match').onclick=()=>{
 const ids=Room.planes(draft).map(p=>p.id),known=ids.filter(i=>mats[i])
 let matches=0
 for(const i of ids){
 if(!drawn.has(i)||mats[i])continue
 const distance=j=>Math.hypot(...[1,3,5].map(k=>parseInt(colors[i].slice(k,k+2),16)-parseInt(colors[j].slice(k,k+2),16)))
 const candidates=known.filter(j=>distance(j)<32)
 if(candidates.length&&candidates.every(j=>mats[j]===mats[candidates[0]])){mats[i]=mats[candidates[0]];matches++}
 }
 palette()
 $('colorInfo').textContent=matches?matches+' similar surfaces labeled. Check the results before applying.':'Label a sampled surface first. Only similar colors with an unambiguous label are matched.'
 }
 for(let i=0;i<4;i++){
 const row=$el('div'),l=$el('label'),box=$el('input')
 l.className='check';row.className='edge';box.type='checkbox';box.checked=!!slopes[i]
 l.append(box,titles[i]+(model.slopes[i]?' · fit '+Math.round(Math.atan2(model.slopes[i][1],model.slopes[i][0])*180/Math.PI)+'°':slopes[i]?' · kept':''));row.append(l)
 const values=slopes[i]||[.6,.45]
 const fields=values.map((x,k)=>field(row,k?'Drop (m)':'Run (m)',x,v=>values[k]=v))
 fields.forEach((x,k)=>{x.disabled=!box.checked;register(x,values,k,k?2:i>>1)})
 box.onchange=()=>{slopes[i]=box.checked?values:null;fields.forEach(x=>x.disabled=!box.checked);palette();check()}
 $('edges').append(row)
 }
 $('pinInfo').textContent='From left wall, front wall and floor in meters. Marked positions are labeled ✓. Other positions were scaled from the previous room.'
 points.forEach((p,i)=>{
 const row=$el('div');row.className='coords';row.append($el('b',labels[i]+(pins[i]?' ✓':'')))
 p.forEach((n,j)=>{const x=field(row,'',n,v=>p[j]=v);register(x,p,j,j);x.setAttribute('aria-label',labels[i]+' '+['left','front','height'][j])})
 $('newPoints').append(row)
 })
 rescale(size.slice())
 $('scanFeet').onclick=()=>enterFeet(size,meters=>{rescale(meters);size.forEach((v,k)=>columns[k].value=v);check()})
 $('scanTape').onclick=i=>TapeUI.open(draft,next=>{
 rescale(next.size)
 size.forEach((v,k)=>columns[k].value=v)
 check()
 },i)
 $('model').onpointerdown=e=>{drag=e.pointerId;lastX=e.clientX;$('model').setPointerCapture(drag)}
 $('model').onpointermove=e=>{if(e.pointerId===drag&&$('model').hasPointerCapture(drag)){rotation+=(e.clientX-lastX)*.012;lastX=e.clientX;render()}}
 function snapshot(){
 const {size:detected,sides,yaw,assumed,extentAxes}=model
 return {...model.capture,fit:{size:detected,sides,yaw:yaw??model.capture.ref.yaw,assumed,extentAxes,robust:model.robust,tape:model.tape,angleHint:model.angleHint,ridges:model.ridges,slopes:model.slopes},
 scale:size.map((v,i)=>v/detected[i]),review:structuredClone(draft),colors:colors.slice(),materials:mats.slice(),
 reviewedMm:model.points.map(p=>[Math.round(p[0]*1000),Math.round(p[1]*1000),Math.round(p[2]*1000)])}
 }
 const log=model.capture.replay?.diagnostics
 $('scanStatus').textContent=model.capture.photo?photoSummary(model.capture.photo):!log?'':log.poses.length.toLocaleString()+' poses · '+log.anchors.length+' anchor marks · '+log.motion.length.toLocaleString()+' motion samples · '+log.native.length+' native depth grids'
 $('shareScan').onclick=()=>FullExport.send(true,snapshot(),$('scanStatus'))
 $('saveScan').onclick=()=>FullExport.send(false,snapshot(),$('scanStatus'))
 $('reject').onclick=()=>modal.close()
 $('accept').onclick=async()=>{
 check();if(!valid)return
 if($('keepInterior').checked){
 draft.grid=size.map(v=>Math.ceil(v*10))
 draft.cells=Room.interior(draft,model.points)
 }
 state.g=structuredClone(draft);state.colors=colors;state.materials=mats;state.custom=true
 const saving=FullExport.retain(snapshot())
 selected=0;geometry();persist()
 modal.close()
 if(!await saving){notice('Full scan is only in memory. Export it before leaving this page.');return}
 notice('Walkthrough applied. Verify speaker and mic positions before measuring.')
 }
 modal.onclose=()=>{
 $('scanFeet').onclick=$('saveScan').onclick=$('shareScan').onclick=$('scanTape').onclick=$('model').onpointerup=$('match').onclick=$('model').onpointerdown=$('model').onpointermove=$('accept').onclick=$('reject').onclick=modal.onclose=null
 c.clearRect(0,0,800,495)
 for(const id of ['newSize','edges','newPoints','palette'])$(id).replaceChildren()
 subset.length=model.points.length=0
 }
 palette();check();modal.showModal();modal.scrollTop=0
}
})()

