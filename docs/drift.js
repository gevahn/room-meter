'use strict'
const Drift=(()=>{
 const add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i])
 const mul=(a,n)=>a.map(v=>v*n),length=a=>Math.hypot(...a)
 const mean=ps=>mul(ps.reduce(add),1/ps.length)
 const median=a=>a.sort((x,y)=>x-y)[a.length>>1]
 // Each visit is a short burst of agreeing positions. Continuous viewing
 // does not create a new anchor. Split long gaps and ignore isolated hits.
 class Visits{
 constructor(){this.last=new Map();this.events=[]}
 see(id,t,p){
 let b=this.last.get(id)
 if(!b||t-b.t>1500){b={points:[],first:t};this.last.set(id,b)}
 b.t=t
 if(b.locked||this.events.length>=128)return false
 b.points.push(p)
 if(b.points.length>5)b.points.shift()
 if(b.points.length<3)return false
 const mid=[0,1,2].map(k=>median(b.points.map(q=>q[k])))
 const good=b.points.filter(q=>length(sub(q,mid))<.045)
 if(good.length<3)return false
 b.locked=true
 this.events.push({id,t,point:mean(good)})
 return true
 }
 }
 // Solve for a continuous piecewise-linear translation. Each loop constrains
 // the difference between two times. A random-walk prior penalizes fast
 // corrections. The Gram matrix is the overlap of the time intervals.
 function solve(events){
 const loops=[],last=new Map()
 let rejected=0
 for(const e of events){
 const a=last.get(e.id)
 if(!a){last.set(e.id,e);continue}
 if(e.t-a.t<4000)continue
 const delta=sub(a.point,e.point)
 if(length(delta)>.75){rejected++;continue}
 loops.push({id:e.id,start:a.t,end:e.t,delta})
 last.set(e.id,e)
 }
 // Overlapping constraints share a weak velocity prior. Pure interval
 // overlap otherwise allocates excess motion to double-covered sections.
 const groups=[]
 for(const a of [...loops].sort((a,b)=>a.start-b.start)){
 let g=groups.at(-1)
 if(!g||a.start>=g.end){g={start:a.start,end:a.end};groups.push(g)}
 g.end=Math.max(g.end,a.end)
 }
 const basis=loops.map(a=>groups.find(g=>g.start<=a.start&&g.end>=a.end))
 function kernel(i,t){
 const a=loops[i],g=basis[i],ratio=(a.end-a.start)/(g.end-g.start)
 return Math.max(0,Math.min(a.end,t)-a.start)+2*ratio*Math.max(0,Math.min(g.end,t)-g.start)
 }
 const rows=loops.map((a,i)=>[
 ...loops.map((b,j)=>kernel(i,b.end)-kernel(i,b.start)+(i===j?1600:0)),...a.delta])
 for(let i=0;i<rows.length;i++){
 rows[i]=mul(rows[i],1/rows[i][i])
 for(let j=0;j<rows.length;j++)if(j!==i)rows[j]=sub(rows[j],mul(rows[i],rows[j][i]))
 }
 const shift=t=>{
 const d=[0,0,0]
 loops.forEach((_,i)=>{
 const span=kernel(i,t)
 for(let k=0;k<3;k++)d[k]+=rows[i][loops.length+k]*span
 })
 return d
 }
 const knots=events.map(e=>({t:e.t,offset:shift(e.t)}))
 const before=loops.map(a=>length(a.delta))
 const after=loops.map(a=>length(sub(a.delta,sub(shift(a.end),shift(a.start)))))
 const rms=v=>Math.sqrt(v.reduce((s,x)=>s+x*x,0)/(v.length||1))
 const peak=Math.max(0,...knots.map(k=>length(k.offset)))
 const applied=!(rejected>=2&&rejected>loops.length)&&peak>=.02&&peak<=.8&&rms(after)<.10&&rms(after)<rms(before)
 const offset=applied?shift:()=>[0,0,0]
 const correct=(p,t)=>p?add(p,offset(t)):null
 return {offset,correct,report:{events,loops,rejected,knots,before:rms(before),after:applied?rms(after):rms(before),peak,applied}}
 }
 // Register two independent XR origins using unique IDs and gravity.
 // Rotation about vertical and a single translation preserve tape scale.
 function align(solution,survey,size){
 if(survey?.mode!=='planes'||!Array.isArray(survey.checks)||!survey.size?.every((n,k)=>Math.abs(n-size[k])<.015))return null
 const pairs=[]
 for(const c of survey.checks||[]){
 if(!Number.isInteger(c.id)||c.id<0||c.id>=20||!Array.isArray(c.position)||c.position.length!==3||!c.position.every(Number.isFinite)||c.angle>18||Math.abs(c.gap)>.1)continue
 const samples=solution.report.events.filter(e=>e.id===c.id).map(e=>solution.correct(e.point,e.t))
 if(samples.length)pairs.push({id:c.id,a:mean(samples),b:c.position})
 }
 if(pairs.length<3)return null
 // Seed with every sufficiently wide pair to tolerate a moved marker.
 function estimate(ps){
 const from=mean(ps.map(p=>p.a)),to=mean(ps.map(p=>p.b))
 let d=0,s=0,spread=0
 for(const p of ps){
 const [x,y]=sub(p.a,from),[u,v]=sub(p.b,to)
 spread+=u*u+v*v;d+=x*u+y*v;s+=y*u-x*v
 }
 if(spread<.5)return null
 const yaw=Math.atan2(s,d),co=Math.cos(yaw),si=Math.sin(yaw)
 function local(p){
 const x=p[0]-from[0],y=p[1]-from[1]
 return [to[0]+x*co+y*si,to[1]-x*si+y*co,to[2]+p[2]-from[2],p[3]]
 }
 const errors=pairs.map(p=>length(sub(local(p.a).slice(0,3),p.b)))
 const good=pairs.filter((p,i)=>errors[i]<.12)
 return {local,good,info:{from,to,yaw,ids:good.map(p=>p.id),errors:pairs.map((p,i)=>[p.id,errors[i]])}}
 }
 let best=estimate(pairs)
 for(let i=0;i<pairs.length;i++)for(let j=0;j<i;j++){
 const seed=estimate([pairs[i],pairs[j]])
 if(seed&&(!best||seed.good.length>best.good.length))best=seed
 }
 if(!best||best.good.length<3)return null
 const fit=estimate(best.good)
 return fit&&fit.good.length>=Math.max(3,Math.ceil(pairs.length*.65))?fit:null
 }
 // Retain compact XYZ observations before voxel merging, never camera
 // frames. Thin the history uniformly if the 12/20 MB budget fills up.
 class History{
 constructor(color,max=2000000){
 this.data=new Int16Array(max*3)
 this.colors=color?new Int32Array(max):null
 this.max=max;this.frames=[];this.n=0;this.step=1;this.index=0
 }
 begin(t,view){
 if(this.index++%this.step){this.record=false;return}
 if(this.n+1024>this.max||this.frames.length>=2000){
 let end=0
 this.frames=this.frames.filter((f,i)=>{
 if(i%2)return false
 this.data.copyWithin(end*3,f.start*3,f.end*3)
 this.colors?.copyWithin(end,f.start,f.end)
 const count=f.end-f.start
 f.start=end;end+=count;f.end=end;return true
 })
 this.n=end;this.step*=2
 }
 this.record=true;this.current={t,start:this.n,end:this.n,camera:view&&Array.from(view.transform.matrix),projection:view&&Array.from(view.projectionMatrix)};this.frames.push(this.current)
 }
 push(p,rgb){
 if(!this.record||this.n>=this.max||p.some(x=>!Number.isFinite(x)||Math.abs(x)>30))return
 for(let k=0;k<3;k++)this.data[3*this.n+k]=Math.round(p[k]*1000)
 if(this.colors)this.colors[this.n]=rgb??-1
 this.current.end=++this.n
 }

 // Raw, pre-correction XYZ. Frame ranges are point indices, end exclusive.
 archive(){
 // XYZ is exactly reproducible from the grid, camera and projection.
 // Avoid sending both representations over email.
 if(this.frames.length&&this.frames.every(f=>f.grid)){
 const frames=this.frames.map(({grid,...f})=>({...f,meters:btoa(String.fromCharCode(...new Uint8Array(grid.buffer)))}))
 return {version:2,cols:36,rows:28,step:this.step,frames,format:'meters = base64 Float32 LE unfiltered depth at normalized view pixel centers (i+.5)/36, (j+.5)/28. Row-major. t in ms, [start,end) XYZ point range after filtering. Column-major camera-to-XR and projection matrices.'}
 }
 const bytes=new Uint8Array(this.n*6),out=new DataView(bytes.buffer)
 for(let i=0;i<this.n*3;i++)out.setInt16(i*2,this.data[i],true)
 const parts=[]
 for(let i=0;i<bytes.length;i+=24576)parts.push(btoa(String.fromCharCode(...bytes.subarray(i,i+24576))))
 return {version:1,format:'base64 int16 LE x,z,y mm in XR local, before correction. t in ms, [start,end) points. Camera to XR and projection matrices column-major WebXR.',step:this.step,frames:this.frames,xyz:parts.join('')}
 }
 static restore(raw){
 if(raw?.version===2){
 if(raw.cols!==36||raw.rows!==28||!Array.isArray(raw.frames)||raw.frames.length>2000)throw Error('Invalid depth grid')
 const walk=typeof module!=='undefined'?require('./cloud'):Walk
 const h=new History(false)
 h.step=raw.step
 for(const {meters,...f} of raw.frames){
 if(!Number.isFinite(f.t)||f.t<=(h.frames.at(-1)?.t??-Infinity)||f.start!==h.n||meters.length!==5376||f.camera.length!==16||f.projection.length!==16)throw Error('Invalid depth frame')
 const grid=new Float32Array(Uint8Array.from(atob(meters),c=>c.charCodeAt(0)).buffer)
 const view={transform:{matrix:f.camera},projectionMatrix:f.projection}
 h.current={...f,grid};h.record=true
 h.frames.push(h.current)
 for(let i=0;i<grid.length;i++){
 const d=grid[i]
 if(d>.28&&d<9)h.push(walk.point(view,(i%36+.5)/36,(Math.floor(i/36)+.5)/28,d))
 }
 if(h.n!==f.end)throw Error('Depth projection mismatch')
 }
 return h
 }
 if(raw?.version!==1||typeof raw.xyz!=='string'||raw.xyz.length>16000000||raw.xyz.length%8||!Array.isArray(raw.frames))throw Error('Unsupported depth archive')
 const n=raw.xyz.length/8,h=new History(false,n)
 let end=0,last=-Infinity
 for(const f of raw.frames){
 if(!Number.isFinite(f.t)||f.t<=last||f.start!==end||!Number.isInteger(f.end)||f.end<end||f.end>n)throw Error('Invalid time or depth range')
 last=f.t;end=f.end
 }
 if(end!==n)throw Error('Incomplete depth archive')
 const bytes=atob(raw.xyz)
 for(let i=0;i<n*3;i++)h.data[i]=bytes.charCodeAt(i*2)|(bytes.charCodeAt(i*2+1)<<8)
 h.frames=raw.frames;h.n=n;h.step=raw.step
 return h
 }
 graphInput(){
 // Same deterministic, bounded sample for live solving and offline replay.
 const frames=this.frames,points=[],stride=Math.max(1,Math.ceil(this.n/48000))
 for(const f of frames){
 for(let i=f.start+Math.floor(stride/2);i<f.end;i+=stride)points.push(f.t,this.data[i*3],this.data[i*3+1],this.data[i*3+2])
 }
 return {frames:frames.map(({t,camera})=>({t,camera})),points:new Float64Array(points)}
 }
 replay(cloud,solution){
 for(const f of this.frames){
 const apply=solution.at?.(f.t),shift=apply?null:solution.offset(f.t)
 cloud.frame++;cloud.prune()
 for(let i=f.start;i<f.end;i++){
 const j=3*i
 const p=[this.data[j]/1000,this.data[j+1]/1000,this.data[j+2]/1000]
 cloud.add(apply?apply(p):add(p,shift),this.colors?.[i])
 }
 }
 }
 }
 return {Visits,solve,align,History}
})()
if(typeof module!=='undefined')module.exports=Drift
