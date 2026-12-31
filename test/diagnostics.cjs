'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const ScanLog=require('../docs/diagnostics'),Drift=require('../docs/drift'),Walk=require('../docs/cloud')
const replay=require('../replay.cjs')
const matrix=Float32Array.from([1,0,0,0,0,1,0,0,0,0,1,0,.5,.1,-.6,1])
const view={transform:{matrix},projectionMatrix:matrix}
test('v2 unfiltered grid reproduces all samples, including gaps and filtering',()=>{
 const history=new Drift.History(false),cloud=new Walk.Cloud()
 for(let t=0;t<4;t++){
 history.begin(t,view)
 history.current.grid=new Float32Array(1008)
 cloud.sample(view,{getDepthInMeters:(u,v)=>u<.1?NaN:v<.1?0:u>.9?10:1+Math.sin(5*u+t+v)},null,null,history)
 }
 const saved=history.archive()
 assert.equal(saved.version,2)
 const restored=Drift.History.restore(JSON.parse(JSON.stringify(saved)))
 assert.deepEqual(restored.graphInput(),history.graphInput())
 assert.deepEqual(restored.data,history.data)
 assert(Number.isNaN(restored.frames[0].grid[0]))
})
test('pose rate, interruptions, native depth, sensor timestamps and motion',()=>{
 const d=ScanLog.create(true)
 for(let t=1;t<=90;t++)d.pose(t*15,view,false)
 d.pose(1400,null,false);d.pose(1800,view,true)
 d.sensor({timeStamp:12,interval:13,acceleration:{x:1},rotationRate:{gamma:2}})
 const data=new Uint16Array(320*240).fill(1234)
 const frame={}
 for(let t=1;t<=120;t++)d.depth(t,{data:data.buffer,rawValueToMeters:.001,normDepthBufferFromNormView:{matrix}}, {depthDataFormat:'luminance-alpha'},frame,t+.1)
 assert.equal(d.log.poses.length,91)
 assert.equal(d.log.projections.length,1)
 assert(d.log.events.some(e=>e.tracking==='missing'))
 assert.equal(d.log.motion[0].at(-1),2)
 assert.equal(frame.depth.sensorTimestamp,null)
 assert.deepEqual(frame.depth.normDepthBufferFromNormView,Array.from(matrix))
 assert(d.log.native.length*data.byteLength<=5*1024*1024)
 assert.deepEqual(Buffer.from(d.log.native.at(-1).buffer,'base64'),Buffer.from(data.buffer))
})
test('gzip, share fallback and plain JSON all work with offline replay',()=>{
 const input=Buffer.from('{"ok":true}'),zip=require('node:zlib').gzipSync(input)
 for(const bytes of [input,zip,Buffer.from('RoomMeter gzip base64 v1\n'+zip.toString('base64'))])assert.deepEqual(replay.read(bytes),{ok:true})
})

