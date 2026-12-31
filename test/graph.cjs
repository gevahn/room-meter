'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const Bundle=require('../docs/bundle'),Drift=require('../docs/drift'),replay=require('../replay.cjs')
const sub=(a,b)=>a.map((v,i)=>v-b[i]),add=(a,b)=>a.map((v,i)=>v+b[i])
function scan(jump){
 const history=new Drift.History(false),list=[],edge=.096,ref={origin:[0,0,0],yaw:0}
 const tags=[[-1,1,.3],[.8,1,.2],[1,-1,.5],[-.7,-1,-.3]]
 for(let frame=0;frame<160;frame++){
 const t=frame*150,pass=frame>=80&&jump
 const m=Bundle.rotation(pass?[.01,-.015,.22]:[0,0,0])
 const raw=p=>add(Bundle.rot(m,p),pass?[.76,1.17,-.2]:[0,0,0])
 const eye=raw([.1*Math.sin(frame*.12),0,0])
 const camera=[m[0],m[6],m[3],0,m[2],m[8],m[5],0,m[1],m[7],m[4],0,eye[0],eye[2],eye[1],1]
 history.begin(t,{transform:{matrix:camera},projectionMatrix:camera})
 for(let i=0;i<240;i++)history.push(raw([i%20*.15-1.5,1.5+Math.sin(i*.1)*.1,Math.floor(i/20)*.15-1]))
 if(frame%20>=4&&frame%20<10){
 const id=Math.floor(frame/20)%4,p=tags[id],point=raw(p)
 const rays=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>sub(raw(add(p,[u*.048,0,v*.048])),eye))
 Bundle.collect(list,id+20,t,{point,origin:eye,relative:rays,rays})
 }
 }
 const depth=JSON.parse(JSON.stringify(history.archive()))
 const restored=Drift.History.restore(depth)
 assert.deepEqual(restored.graphInput(),history.graphInput())
 assert.deepEqual(restored.data,history.data.slice(0,history.n*3))
 return {ref,replay:{depth,pins:[],pinTimes:[]},drift:{observations:list,edge,events:[]}}
}
test('single-tag visits, a 1.4 m tracking jump and a rotated return pass',()=>{
 const data=scan(true)
 const corrected=replay(data).summary
 assert.equal(corrected.mode,'graph',JSON.stringify(corrected))
 assert.equal(corrected.graph.jumps,1)
 assert.equal(corrected.graph.loops,4)
 assert(corrected.graph.matches>15)
 assert(Math.max(...corrected.graph.final)<.035)
 assert(Math.abs(corrected.degrees-12.65)<1)
 assert(corrected.voxels<replay(data,true).summary.voxels*.7)
})
test('zero drift stays raw, older scans fail clearly, invalid ranges rejected',()=>{
 const data=scan(false)
 assert.equal(replay(data).summary.mode,'raw')
 assert.throws(()=>replay({}),/time-indexed/)
 data.replay.depth.frames[0].end++
 assert.throws(()=>replay(data),/depth range/)
})

