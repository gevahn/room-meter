'use strict'
function reviewSlope(i,r){
 const dialog=$('review'),g=state.g
 $('reviewTitle').textContent=names[i]+' · slope scan'
 $('reading').textContent='Horizontal run '+r.run.toFixed(2)+' m · Vertical drop '+r.drop.toFixed(2)+' m · '+Math.round(Math.atan2(r.drop,r.run)*180/Math.PI)+'°'
 $('agreement').textContent='Viewing angle difference '+r.angle+'°. Lower seam readings differ by '+Math.round(r.gap*100)+' cm. These are estimates. Repeat the scan if the edges were hard to see.'
 $('useHeight').checked=false
 $('heightText').textContent='Use measured ceiling height of '+r.height.toFixed(2)+' m instead of '+g.size[2].toFixed(2)+' m for the whole room. Speaker and mic heights will stay fixed.'
 $('reviewError').textContent=''
 $('dismiss').onclick=()=>dialog.close()
 $('apply').onclick=()=>{
 const size=g.size.slice(),slopes=Room.offsets(g).slice()
 if($('useHeight').checked)size[2]=r.height
 slopes[i]=[r.run,r.drop]
 const candidate={...g,size,slopes}
 const error=Room.checkSlopes(candidate)
 if(error||!validGeometry(candidate)){
 $('reviewError').textContent=error||'The new height would put a speaker or mic outside the room. Check the positions first.'
 return
 }
 state.g=candidate;selected=6+i;persist();geometry();dialog.close()
 notice('Applied '+names[i].toLowerCase()+' scan. Ceiling height '+size[2].toFixed(2)+' m.')
 }
 dialog.showModal()
}
$('scan').onclick=()=>startAR(null)
$('ar').addEventListener('beforexrselect',e=>e.preventDefault())
async function startAR(wall){
 const slope=wall!==null,ar=$('ar'),points=[]
 const steps=slope?[
 'Find the floor. Aim at the line where this wall meets the floor.',
 'Mark another point on that same floor line, at least 1.2 m along it.',
 'Spot 1 · Stand beyond the slope. Aim at the lower seam where the wall meets the slope.',
 'Spot 1 · Stay here. Aim at the upper seam where the slope meets flat ceiling.',
 'Spot 2 · Move about 1 m nearer or farther from the wall. Aim at the lower seam again.',
 'Spot 2 · Stay here. Aim at the upper seam again.'
 ]:['Front left floor corner','Front right floor corner','Rear right floor corner']
 let session,req,point,stamp=0,result,ended=false
 function display(){
 $('arstep').textContent=(slope?names[wall]:'Room footprint')+' · '+(points.length+1)+' / '+steps.length
 $('artip').textContent=steps[points.length]
 $('undo').disabled=!points.length
 $('mark').textContent=slope?(points.length<2?'Mark base':'Mark seam'):'Mark corner'
 $('mark').disabled=true;point=null
 }
 try{
 if(!navigator.xr)throw Error('AR unavailable.')
 session=await navigator.xr.requestSession('immersive-ar',{requiredFeatures:['hit-test','dom-overlay'],domOverlay:{root:ar}})
 session.addEventListener('end',()=>{
 ended=true;ar.hidden=true;$('mark').onclick=$('undo').onclick=$('exit').onclick=null
 if(result)reviewSlope(wall,result)
 })
 const gl=document.createElement('canvas').getContext('webgl',{xrCompatible:true,alpha:true})
 await gl.makeXRCompatible()
 session.updateRenderState({baseLayer:new XRWebGLLayer(session,gl)})
 const local=await session.requestReferenceSpace('local'),viewer=await session.requestReferenceSpace('viewer')
 req=await session.requestHitTestSource({space:viewer})
 if(ended)return
 ar.hidden=false;$('arerror').textContent='';display()
 $('exit').onclick=()=>session.end()
 $('undo').onclick=()=>{points.pop();$('arerror').textContent='';display()}
 $('mark').onclick=()=>{
 if(!point||performance.now()-stamp>250||points.length>=steps.length)return
 try{
 const next=points.concat(point)
 if(slope)result=SlopeScan.measure(next)
 else if(next.length===3){
 const size=Room.scan(next,state.g.size[2]);resize(size);state.custom=true;geometry();persist()
 notice('Measured '+size[0]+' × '+size[1]+' m. Check speaker positions and ceiling height.')
 }
 points.push(point);$('arerror').textContent=''
 if(points.length===steps.length){$('mark').disabled=true;session.end();return}
 display()
 }catch(e){$('arerror').textContent=e.message}
 }
 function frame(t,f){
 if(ended)return
 session.requestAnimationFrame(frame)
 gl.bindFramebuffer(gl.FRAMEBUFFER,session.renderState.baseLayer.framebuffer)
 gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT)
 const pose=f.getViewerPose(local)
 point=null
 if(pose&&!pose.emulatedPosition){
 if(slope&&points.length>=2)point=SlopeScan.sight(pose.views[0])
 else{
 const hit=f.getHitTestResults(req)[0]?.getPose(local)?.transform.position
 if(hit)point={x:hit.x,y:hit.y,z:hit.z}
 }
 }
 stamp=performance.now()
 $('mark').disabled=!point;$('aim').style.color=point?'#59ffd0':'white'
 }
 session.requestAnimationFrame(frame)
 }catch(e){session?.end().catch(()=>{});ar.hidden=true;notice('AR scan needs compatible Android Chrome with Google Play Services for AR and camera access. You can also enter measurements below.')}
}
