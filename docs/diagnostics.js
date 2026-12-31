'use strict'
// No camera textures, pixels, or XR objects cross the frame boundary.
const ScanLog=(()=>{
 const mat=m=>m?Array.from(m):null
 function encode(bytes){
 const strings=[]
 for(let i=0;i<bytes.length;i+=24576)strings.push(btoa(String.fromCharCode(...bytes.subarray(i,i+24576))))
 return strings.join('')
 }
 function create(motion,events=[]){
 const log={
 version:1,events,anchors:[],detections:[],poses:[],motion:[],native:[],nativeStep:1,
 projections:[],motionStatus:motion?'no readings':'disabled',
 clock:'ms relative to page time origin. XR animation time t, performance.now() read time, DeviceMotion event.timeStamp. Sensor timestamp null if unavailable.',
 poseLayout:'[t, 16 column-major camera-to-XR matrix entries]. Intrinsics derive from projection and image dimensions. Points are XR x,z,y m.',
 motionLayout:'[t, interval ms, acceleration xyz, acceleration including gravity xyz (m/s²), rotation alpha beta gamma (deg/s)]',
 nativeLayout:'Base64 unmodified CPU depth buffer, row-major. Multiply by rawValueToMeters. normDepthBufferFromNormView maps normalized view into normalized depth.'
 }
 let previous,tracking,depthAvailable,frameIndex=0,bytes=0
 const limit=5*1024*1024
 function pose(t,view,emulated){
 const state=!view?'missing':emulated?'emulated':'tracked'
 if(state!==tracking)events.push({t,tracking:state})
 tracking=state
 if(previous!=null&&t-previous>250)events.push({t,gapMs:t-previous})
 previous=t
 if(view){
 log.poses.push([t,...view.transform.matrix])
 const p=view.projectionMatrix,last=log.projections.at(-1)
 if(p&&(!last||p.some((x,k)=>x!==last.matrix[k])))log.projections.push({t,matrix:mat(p)})
 }
 }
 function sensor(e){
 const a=e.acceleration,b=e.accelerationIncludingGravity,r=e.rotationRate
 if(!a&&!b&&!r)return
 log.motionStatus='received'
 log.motion.push([e.timeStamp,e.interval,a?.x,a?.y,a?.z,b?.x,b?.y,b?.z,r?.alpha,r?.beta,r?.gamma])
 }
 function depth(t,d,session,frame,readTime){
 if(depthAvailable!==!!d)events.push({t,depth:!!d})
 depthAvailable=!!d
 if(!d)return
 let info
 try{
 info={t,readTime,sensorTimestamp:d.timestamp??null,width:d.width,height:d.height,
 rawValueToMeters:d.rawValueToMeters,format:session.depthDataFormat,
 normDepthBufferFromNormView:mat(d.normDepthBufferFromNormView?.matrix),
 depthProjection:mat(d.projectionMatrix),depthTransform:mat(d.transform?.matrix)}
 }catch{info={t,readTime,sensorTimestamp:null,metadataUnavailable:true}}
 if(frame)frame.depth=info
 // Retain native keyframes uniformly across the entire walk, independent
 // of history thinning. Preserve every replay frame's sample grid separately.
 const index=frameIndex++
 if(index%log.nativeStep)return
 try{
 const data=d.data
 if(!data?.byteLength||data.byteLength>limit){log.nativeUnavailable=true;return}
 while(bytes+data.byteLength>limit&&log.native.length){
 log.nativeStep*=2
 log.native=log.native.filter(f=>f.index%log.nativeStep===0)
 bytes=log.native.reduce((n,f)=>n+f.length,0)
 if(index%log.nativeStep)return
 }
 if(index%log.nativeStep)return
 log.native.push({...info,index,length:data.byteLength,buffer:encode(new Uint8Array(data))})
 bytes+=data.byteLength
 }catch{log.nativeUnavailable=true}
 }
 return {log,pose,sensor,depth}
 }
 return {create,encode}
})()
if(typeof module!=='undefined')module.exports=ScanLog
