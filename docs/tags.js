'use strict'
;(()=>{
const axes=['Width','Depth','Height']
const label=id=>id<12?TagRoom.names[id>>1]+' '+String(id).padStart(2,'0'):TagRoom.walls[(id-12)>>1]+' '+(id%2?'↑':'↓')+id
const length=v=>v?v.toFixed(2)+' m / '+(v/.3048).toFixed(2)+' ft':'—'
$('tagOpen').onclick=()=>$('tagSetup').showModal()
$('tagCancel').onclick=()=>$('tagSetup').close()
$('tagXR').addEventListener('beforexrselect',e=>e.preventDefault())
function review(report){
 const modal=$('tagReview'),{faces,size,pairs,drift}=report
 const rows=$('tagValues');rows.replaceChildren()
 const inputs=size.map((v,i)=>{
 const first=[2,0,4][i],both=faces.slice(first,first+2)
 const l=document.createElement('label'),box=document.createElement('input')
 l.className='check';box.type='checkbox';box.disabled=!v
 box.checked=!!v&&both.every(f=>f.count===2)&&!drift.some(Boolean)&&(i===2||pairs>0)
 l.append(box,axes[i]+' · '+length(v))
 const note=document.createElement('p')
 note.textContent=both.map(f=>f.name+' '+(f.error!=null?'Δ '+Math.round(f.error*100)+' cm':f.count?'one tag':'missing')).join(' · ')+(v?'':' · Check placement, facing and agreement.')
 if(both.some(f=>f.count))rows.append(l,note);return box
 })
 const chosen=report.slopes.map((s,i)=>{
 if(!s)return null
 const l=document.createElement('label'),box=document.createElement('input')
 l.className='check';box.type='checkbox';box.disabled=!!s.error
 box.checked=!s.error&&!drift[12+i*2]&&!drift[13+i*2]
 l.append(box,s.name+' slope'+(s.error?'':' · '+s.angle+'°'))
 const note=document.createElement('p')
 note.textContent=s.error||'Run '+length(s.run)+' · Drop '+length(s.drop)
 rows.append(l,note)
 return box
 })
 $('tagSummary').textContent=(pairs?'Heading from '+pairs+' wall pair(s). ':'Using initial phone heading. ')+(drift.some(Boolean)?'Repeat differences over 15 cm. Rescan before trusting these readings. ':'')+(faces.some(f=>f.count)?'Δ compares two tags on the same plane. Disagreement above 15 cm blocks that axis.':'Slope angles are measured above horizontal.')
 $('tagProblem').textContent=''
 $('tagApply').onclick=()=>{
 if(!inputs.some(x=>x.checked)&&!chosen.some(x=>x?.checked)){$('tagProblem').textContent='Select a measured dimension or slope.';return}
 try{
 const measured=chosen.map((x,i)=>x?.checked?[report.slopes[i].run,report.slopes[i].drop]:null)
 resize(size.map((v,i)=>inputs[i].checked?v:state.g.size[i]),measured)
 state.tagSurvey={...report,applied:inputs.map(x=>x.checked),appliedSlopes:measured}
 state.custom=true;geometry();persist();modal.close();notice('AprilTag dimensions applied. Check speaker and mic positions.')
 }catch(e){$('tagProblem').textContent=e.message}
 }
 $('tagDiscard').onclick=()=>modal.close()
 modal.showModal()
}
$('tagGo').onclick=async()=>{
 const input=$('tagWidth')
 if(!input.value||!input.reportValidity()){input.required=true;input.reportValidity();return}
 const edge=+input.value/1000
 $('tagSetup').close();notice('')
 let session,worker,ended=false,head,ref,result,pending,last=-Infinity,empty=0,read,started
 const marks=Array(20).fill(null),samples=marks.map(()=>[]),drift=marks.map(()=>0),buttons=[]
 function hint(t){$('tagHint').textContent=t}
 function stop(msg){
 if(ended)return
 notice(msg)
 session?.end().catch(()=>{})
 }
 let showSlopes=false
 function refresh(){
 const estimate=TagRoom.measure(marks,ref,edge)
 buttons.forEach((b,id)=>{
 b.hidden=(id>=12)!==showSlopes
 b.textContent=label(id)+(marks[id]?' ✓':samples[id].length?' …':'')
 b.classList.toggle('read',!!marks[id]);b.classList.toggle('drift',!!drift[id])
 })
 $('tagSize').textContent=estimate.size.map((n,i)=>axes[i][0]+' '+(n?n.toFixed(2):'—')).join(' · ')+' m'
 $('tagSwitch').textContent=showSlopes?'Show room tags':'Show slope tags'
 if(showSlopes)$('tagSize').textContent=estimate.slopes.filter(Boolean).map(s=>s.name+' · '+(s.error||s.run+' × '+s.drop+' m')).join(' / ')||'Scan LOW ↓ and HIGH ↑ on the slope'
 $('tagFinish').disabled=!estimate.slopes.some(s=>s&&!s.error)&&![0,2,4].some(i=>estimate.faces[i].count&&estimate.faces[i+1].count)
 const bad=estimate.faces.filter(f=>f.error>.15)
 if(!showSlopes&&bad.length)$('tagSize').textContent+=' · Recheck '+bad.map(f=>f.name).join(', ')
 return estimate
 }
 try{
 session=await navigator.xr.requestSession('immersive-ar',{requiredFeatures:['camera-access','dom-overlay'],domOverlay:{root:$('tagXR')}})
 session.addEventListener('end',()=>{
 ended=true;worker?.terminate();$('tagXR').hidden=true;$('tagList').replaceChildren()
 for(const id of ['tagExit','tagFront','tagFinish','tagSwitch'])$(id).onclick=null
 if(result)review(result)
 })
 const gl=document.createElement('canvas').getContext('webgl2',{xrCompatible:true,alpha:true})
 await gl.makeXRCompatible()
 session.updateRenderState({baseLayer:new XRWebGLLayer(session,gl)})
 const space=await session.requestReferenceSpace('local')
 if(ended)return
 space.addEventListener?.('reset',()=>stop('Tracking origin changed. Restart the marker scan.'))
 worker=new Worker('tag-worker.js?v=1.37.0')
 worker.onerror=()=>stop('Tag reader failed to load. Reload and try again.')
 worker.onmessage=({data})=>{
 if(ended||!pending)return
 const {view,w,h}=pending;pending=null
 let message=''
 for(const {id,corners} of data){
 if(!marks[id]&&!samples[id].length)showSlopes=id>=12
 const p=TagRoom.locate(corners,w,h,view,edge)
 if(!p){message='Face '+label(id)+' more squarely.';continue}
 const list=samples[id];list.push(p);if(list.length>7)list.shift()
 const stable=TagRoom.stable(list)
 message=label(id)+' · hold steady'
 if(!stable)continue
 if(!marks[id]){marks[id]=stable;message=label(id)+' ✓ · move to the next marker';continue}
 const change=TagRoom.dist(stable,marks[id])
 if(change>.15)drift[id]=Math.max(change,drift[id])
 message=label(id)+' ✓ · repeat Δ '+Math.round(change*100)+' cm'+(drift[id]?' · check tracking or tap to reset':'')
 }
 if(data.length)refresh()
 if(message){hint(message);started=performance.now()}
 else if(performance.now()-started>2000)hint('Center a whole tag · move closer · tap an ID to reset')
 }
 $('tagExit').onclick=()=>session.end()
 $('tagSwitch').hidden=true
 $('tagFront').hidden=false;$('tagFront').disabled=true;$('tagFinish').hidden=true;$('tagSize').textContent=''
 $('tagFront').onclick=()=>{
 if(!head)return
 ref=head;started=performance.now()
 $('tagSwitch').hidden=false;$('tagSwitch').onclick=()=>{showSlopes=!showSlopes;refresh()}
 $('tagFront').hidden=true;$('tagFinish').hidden=false
 marks.forEach((_,i)=>{
 const b=document.createElement('button')
 b.onclick=()=>{marks[i]=null;drift[i]=0;samples[i]=[];refresh();hint(label(i)+' cleared')}
 buttons.push(b);$('tagList').append(b)
 })
 refresh();hint('Find the first tag and hold still.')
 }
 $('tagFinish').onclick=()=>{
 result={...refresh(),ref,edge,marks,drift,samples,captured:new Date().toISOString()}
 session.end()
 }
 $('tagXR').hidden=false;hint('Face the front wall squarely and tap Set front.')
 function frame(t,f){
 if(ended)return
 try{
 gl.bindFramebuffer(gl.FRAMEBUFFER,session.renderState.baseLayer.framebuffer)
 gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT)
 const pose=f.getViewerPose(space),v=pose?.views[0]
 if(!v||pose.emulatedPosition){head=null;hint('Tracking paused. Look at a well-lit area.')}
 else if(!ref){head=Walk.facing(v);$('tagFront').disabled=!head;hint('Face the front wall squarely and tap Set front.')}
 else if(!pending&&t-last>180){
 last=t
 if(v.camera){
 const k=800/Math.max(v.camera.width,v.camera.height)
 const w=Math.round(v.camera.width*k),h=Math.round(v.camera.height*k)
 if(!read||read.w!==w||read.h!==h)read={w,h,get:roomCameraSampler(gl,session,w,h)}
 const data=read.get(v)
 if(data){
 empty=0
 pending={w,h,view:{transform:{matrix:Array.from(v.transform.matrix)},projectionMatrix:Array.from(v.projectionMatrix)}}
 worker.postMessage({width:w,height:h,data},[data.buffer])
 }else empty++
 }else empty++
 if(empty>15){stop('No WebXR camera frames available. Check camera access in Chrome.');return}
 }
 session.requestAnimationFrame(frame)
 }catch(e){console.error(e);stop('Could not read the XR camera. Check lighting and camera access in Android Chrome.')}
 }
 session.requestAnimationFrame(frame)
 }catch{stop('Marker scans require Android Chrome with WebXR camera access enabled.')}
}
})()
