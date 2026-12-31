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
 return {cloud,summary:{mode,frames:h.frames.length,samples:h.n,voxels:cloud.size,graph:fit?.graph,reason:fit?.reason,peak:fit?.peak,degrees:fit?.degrees,pins,front}}
}
module.exports=replay
if(require.main===module){
 const args=process.argv.slice(2),[input,output]=args.filter(x=>x!=='--raw')
 if(!input)throw Error('Usage: node replay.cjs scan.json [cloud.ply] [--raw]')
 const {cloud,summary}=replay(JSON.parse(fs.readFileSync(input,'utf8')).fullExport?.scan,args.includes('--raw'))
 if(output){
 const lines=['ply','format ascii 1.0','element vertex '+cloud.size,'property float x','property float y','property float z','property int hits','end_header']
 for(let i=0;i<cloud.size;i++)lines.push(cloud.xyz.slice(i*3,i*3+3).join(' ')+' '+cloud.hits[i])
 fs.writeFileSync(output,lines.join('\n')+'\n',{flag:'wx'})
 }
 console.log(JSON.stringify(summary,null,2))
}
