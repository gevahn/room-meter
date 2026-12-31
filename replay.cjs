'use strict'
// Offline geometry replay. No media, network, browser or npm modules needed.
const fs=require('node:fs')
const Drift=require('./docs/drift'),Walk=require('./docs/cloud'),Bundle=require('./docs/bundle')
function replay(scan,raw=false){
 if(!scan?.replay?.depth)throw Error('No time-indexed depth in this scan. Requires a new v1.43+ walkthrough.')
 const {ref,drift:d,replay:r}=scan,h=Drift.History.restore(r.depth)
 const fit=!raw&&d?.observations?Bundle.solve({list:d.observations,edge:d.edge,ref,size:d.tapeSize,graph:h.graphInput()}):null
 const cloud=new Walk.Cloud()
 let solution={offset:()=>[0,0,0],correct:p=>p}
 let mode='raw'
 if(fit?.applied){solution=Bundle.trajectory(fit,ref);mode='graph'}
 else if(!raw&&d?.events){
 const fallback=Drift.solve(d.events)
 if(fallback.report.applied){solution=fallback;mode='translation'}
 }
 h.replay(cloud,solution)
 const pins=r.pins.map((p,i)=>solution.correct(p,r.pinTimes[i])),front=solution.correct(r.front,r.wallTime)
 const anchors=(r.diagnostics?.anchors||[]).map(a=>({...a,corrected:solution.correct(a.point,a.t)}))
 const checks=anchors.flatMap((a,i)=>{
 const first=anchors.find(b=>b.id===a.id)
 if(first===a)return []
 const distance=key=>Math.hypot(...a[key].map((x,k)=>x-first[key][k]))
 return [{id:a.id,t:a.t,before:distance('point'),after:distance('corrected')}]
 })
 return {cloud,summary:{mode,checks,frames:h.frames.length,samples:h.n,voxels:cloud.size,graph:fit?.graph,reason:fit?.reason,peak:fit?.peak,degrees:fit?.degrees,pins,front}}
}
function read(bytes){
 const header='RoomMeter gzip base64 v1\n'
 if(bytes.subarray(0,header.length).toString()===header)bytes=Buffer.from(bytes.subarray(header.length).toString(),'base64')
 if(bytes[0]===31&&bytes[1]===139)bytes=require('node:zlib').gunzipSync(bytes,{maxOutputLength:256*1024*1024})
 return JSON.parse(bytes.toString())
}
module.exports=replay
module.exports.read=read
if(require.main===module){
 const args=process.argv.slice(2),[input,output]=args.filter(x=>x!=='--raw')
 if(!input)throw Error('Usage: node replay.cjs scan.json [cloud.ply] [--raw]')
 const {cloud,summary}=replay(read(fs.readFileSync(input)).fullExport?.scan,args.includes('--raw'))
 if(output){
 const lines=['ply','format ascii 1.0','element vertex '+cloud.size,'property float x','property float y','property float z','property int hits','end_header']
 for(let i=0;i<cloud.size;i++)lines.push(cloud.xyz.slice(i*3,i*3+3).join(' ')+' '+cloud.hits[i])
 fs.writeFileSync(output,lines.join('\n')+'\n',{flag:'wx'})
 }
 console.log(JSON.stringify(summary,null,2))
}
