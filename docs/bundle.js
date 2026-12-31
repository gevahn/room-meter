'use strict'
// All vectors are in XR [x,z,y] order. Camera motion is a continuous
// six-component correction to the measured XR trajectory. Each marker
// has one rigid rectangle shared by every observation of that ID.
const Bundle=(()=>{
 const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]]
 const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
 const mul=(a,k)=>[a[0]*k,a[1]*k,a[2]*k]
 const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
 const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
 const norm=a=>Math.sqrt(dot(a,a)),unit=a=>mul(a,1/(norm(a)||1))
 const mean=a=>mul(a.reduce(add),1/a.length)
 const median=a=>a.sort((x,y)=>x-y)[a.length>>1]
 const center=a=>[0,1,2].map(k=>median(a.map(p=>p[k])))
 const triplet=(x,i)=>[x[i],x[i+1],x[i+2]]
 const turn=(p,y)=>[p[0]*Math.cos(y)+p[1]*Math.sin(y),p[1]*Math.cos(y)-p[0]*Math.sin(y),p[2]]
 const deg=Math.PI/180
 function rotation([x,y,z]){
 const t=Math.hypot(x,y,z),a=t?Math.sin(t)/t:1,b=t?(1-Math.cos(t))/(t*t):.5
 return [1-b*(y*y+z*z),b*x*y-a*z,b*x*z+a*y,b*x*y+a*z,1-b*(x*x+z*z),b*y*z-a*x,b*x*z-a*y,b*y*z+a*x,1-b*(x*x+y*y)]
 }
 const rot=(m,p)=>[m[0]*p[0]+m[1]*p[1]+m[2]*p[2],m[3]*p[0]+m[4]*p[1]+m[5]*p[2],m[6]*p[0]+m[7]*p[1]+m[8]*p[2]]
 const blocks=(i,n)=>Array.from({length:n},(_,k)=>i+k)
 // Build the normal equations one local factor at a time. Tag variables
 // come first so elimination leaves only the trajectory and room frame.
 function optimize(x,factors){
 const n=x.length,mat=new Float64Array(n*n),rhs=new Float64Array(n)
 function evaluate(x,build){
 let cost=0
 for(const {indices,fn} of factors){
 const r=fn(x),m=r.length
 let sq=0
 for(const e of r)sq+=e*e
 const magnitude=Math.sqrt(sq/m),w=magnitude>2?2/magnitude:1
 cost+=magnitude>2?m*(4*magnitude-4):sq
 if(!build)continue
 const jac=[]
 for(let i=0;i<indices.length;i++){
 const k=indices[i],v=x[k]
 x[k]=v+.000001
 const col=fn(x);x[k]=v
 let b=0
 for(let j=0;j<m;j++){col[j]=(col[j]-r[j])*1e6;b+=col[j]*r[j]}
 rhs[k]-=w*b
 jac.push(col)
 for(let h=0;h<=i;h++){
 const l=indices[h],c=jac[h]
 let a=0
 for(let j=0;j<m;j++)a+=c[j]*col[j]
 mat[k*n+l]+=w*a
 }
 }
 }
 return cost
 }
 let damping=.0002
 for(let iter=0;iter<14;iter++){
 mat.fill(0);rhs.fill(0)
 const cost=evaluate(x,true)
 for(let i=0;i<n;i++)mat[i*n+i]+=damping*(1+mat[i*n+i])
 for(let i=0;i<n;i++){
 const diag=mat[i*n+i]
 for(let j=i+1;j<n;j++){
 if(!mat[j*n+i])continue
 const q=mat[j*n+i]/diag
 for(let k=i+1;k<=j;k++)mat[j*n+k]-=q*mat[k*n+i]
 rhs[j]-=q*rhs[i]
 }
 }
 for(let i=n-1;i>=0;i--){
 for(let j=i+1;j<n;j++)rhs[i]-=mat[j*n+i]*rhs[j]
 rhs[i]/=mat[i*n+i]
 }
 const trial=x.map((v,k)=>v+rhs[k]),next=evaluate(trial,false)
 if(next<=cost){
 x=trial;damping=Math.max(1e-8,damping*.3)
 if(cost-next<1e-6*(1+cost))break
 }else damping*=8
 }
 return x
 }
 function collect(list,id,t,obs){
 if(!obs||!Number.isFinite(norm(sub(obs.point,obs.origin))))return false
 const group=list[id]??=[]
 const last=group.at(-1)
 if(last&&group.length>=3&&t-group.at(-3).t<1100&&norm(sub(last.origin,obs.origin))<.045)return false
 if(group.length>=24)group.splice(3+Math.floor(18*((t*.001)%1)),1)
 group.push({...obs,t})
 return true
 }
 function landmarks(list,edge,graph){
 const tags=[]
 list.forEach((views,id)=>{
 if(!views||views.length<3)return
 const mid=center(views.map(v=>v.point))
 const valid=graph?visits(views).flatMap(s=>s.good):views.filter(v=>norm(sub(v.point,mid))<.95)
 if(valid.length<3)return
 const dirs=valid.map(({relative:[a,b,c,d]})=>[unit(sub(add(b,c),add(a,d))),unit(sub(add(c,d),add(a,b)))])
 const u=unit(mean(dirs.map(d=>d[0]))),v=unit(cross(cross(u,mean(dirs.map(d=>d[1]))),u))
 const good=valid.filter((o,i)=>dot(u,dirs[i][0])>.75&&dot(v,dirs[i][1])>.75)
 if(good.length<3||norm(v)<.9)return
 const c=mean(good.map(o=>o.point)),n=cross(u,v)
 const normal=dot(n,sub(good[0].origin,c))>0?n:mul(n,-1)
 const [width,height]=Array.isArray(edge)?edge:[edge,edge]
 const corners=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>add(mul(u,i*width/2),mul(v,j*height/2)))
 const repeat=good.some((o,i)=>i>=2&&i<good.length-1&&o.t-good[i-1].t>1800)&&good.at(-1).t-good[0].t>4000
 tags.push({id,views:good,c,normal,corners,repeat,k:tags.length*6})
 })
 return tags
 }
 // The label on each geometry sheet determines its plane. Free tags
 // still constrain camera poses, never the room heading or wall offsets.
 const roles=['Front','Rear','Left','Right','Floor','Ceiling','Left slope','Right slope','Front slope','Rear slope']
 const role=id=>roles[id>>1]||'Tracking'
 function box(tags,ref,size){
 if(!size||size.length!==3||!size.every(v=>v>=1&&v<=25))return null
 const walls=tags.filter(t=>t.id>=0&&t.id<12)
 const angles=[]
 for(const tag of walls){
 const n=turn(tag.normal,ref.yaw)
 if(tag.id>=8||Math.abs(n[2])>.35)continue
 const expected=[Math.PI/2,-Math.PI/2,0,Math.PI][tag.id>>1]
 const a=Math.atan2(n[1],n[0])-expected,d=Math.atan2(Math.sin(a),Math.cos(a))
 if(Math.abs(d)<.62)angles.push(d)
 }
 const yaw=ref.yaw+(angles.length?median(angles):0),anchors=[],origin=[]
 for(let k=0;k<3;k++){
 const group=[]
 for(const tag of walls){
 const face=tag.id>>1
 if([1,1,0,0,2,2][face]!==k)continue
 const n=turn(tag.normal,yaw)
 if(n[k]*(face%2?-1:1)<.94)continue
 const side=face%2?size[k]:0,value=turn(sub(tag.c,ref.origin),yaw)[k]-side
 if(value>.18||value+size[k]<-.18)continue
 group.push({tag,k,side,value})
 }
 if(!group.length){origin.push(-size[k]/2);continue}
 let best=[]
 for(const a of group){
 const cluster=group.filter(b=>Math.abs(a.value-b.value)<.38)
 if(cluster.length>best.length||cluster.length===best.length&&a.value<best[0].value)best=cluster
 }
 const mid=median(best.map(a=>a.value))
 origin.push(mid)
 anchors.push(...group.filter(a=>Math.abs(a.value-mid)<.29))
 }
 return anchors.length?{yaw,origin,anchors}:null
 }
 const blend=(x,k,f)=>[0,1,2,3,4,5].map(j=>x[k+j]*(1-f)+x[k+6+j]*f)
 // Nodes are SE(3) corrections to the measured XR poses. Equal corrections
 // preserve the relative XR motion. Insert paired nodes at position jumps
 // so a reset can be corrected without smearing it over many seconds.
 function schedule(graph,start,end){
 const frames=graph.frames||[],jumps=[]
 for(let i=1;i<frames.length;i++){
 const a=frames[i-1],b=frames[i],dt=(b.t-a.t)/1000
 if(!a.camera||!b.camera||dt<=0||dt>1)continue
 const jump=norm(sub(triplet(a.camera,12),triplet(b.camera,12)))
 if(jump>.24+1.65*dt)jumps.push({a:a.t,b:b.t,jump})
 }
 const chosen=jumps.sort((a,b)=>b.jump-a.jump).slice(0,8)
 const n=Math.min(36,Math.max(2,1+Math.round((end-start)/3500)))
 const times=Array.from({length:n},(_,i)=>start+i*(end-start)/(n-1))
 const ts=[...new Set([...times.filter(t=>!chosen.some(j=>t>j.a-250&&t<j.b+250)),start,end,...chosen.flatMap(j=>[j.a,j.b])])].sort((a,b)=>a-b)
 return {ts,cuts:new Set(chosen.map(j=>j.b))}
 }
 function locateTime(t,ts){
 let lo=0,hi=ts.length-1
 while(hi-lo>1){const m=(lo+hi)>>1;if(t<ts[m])hi=m;else lo=m}
 return [lo,Math.max(0,Math.min(1,(t-ts[lo])/(ts[hi]-ts[lo])))]
 }
 // Aggregate within each visit only. Global median gating used to discard
 // the entire return visit when a tracking reset separated two groups.
 function visits(views){
 const spans=[]
 for(const o of views){
 if(!spans.length||o.t-spans.at(-1).at(-1).t>1800)spans.push([])
 spans.at(-1).push(o)
 }
 return spans.map(group=>{
 const mid=center(group.map(v=>v.point))
 const good=group.filter(v=>norm(sub(v.point,mid))<.1/Math.sqrt(v.confidence||1))
 if(good.length<2)return null
 return {t:median(good.map(v=>v.t)),p:center(good.map(v=>v.point)),q:meanQuality(good),good}
 }).filter(Boolean)
 }
 const meanQuality=g=>g.reduce((s,v)=>s+(v.confidence??1),0)/g.length
 function graphEdges(graph,ts,base,ref,loops,factor){
 const sample=(t,p)=>{
 const [i,f]=locateTime(t,ts),k=base+i*6
 return {k,raw:sub(p,ref.origin),f,i:i+Math.round(f)}
 }
 function pos(s,x){
 const p=blend(x,s.k,s.f)
 return add(p,rot(rotation(p.slice(3)),s.raw))
 }
 function edge(a,b,noise){
 const keys=[...new Set([...blocks(a.k,12),...blocks(b.k,12)])]
 factor(keys,x=>mul(sub(pos(a,x),pos(b,x)),1/noise))
 }
 const pairs=loops.map(({a,b})=>{
 const u=sample(a.t,a.p),v=sample(b.t,b.p)
 edge(u,v,.045/Math.min(a.q,b.q))
 return [u,v]
 })
 const gaps=x=>pairs.map(([a,b])=>norm(sub(pos(a,x),pos(b,x))))
 // ICP across short local maps. Require reciprocal nearest neighbors,
 // multiple occupied cells per pair and bounded influence per submap.
 function match(x){
 const cells=new Map(),pts=graph.points||[],samples=[]
 const code=(a,b,c)=>a*4194304+b*2048+c
 for(let j=0;j<pts.length;j+=4){
 const a=sample(pts[j],[pts[j+1]/1000,pts[j+2]/1000,pts[j+3]/1000])
 a.p=pos(a,x);a.cell=a.p.map(v=>Math.floor(v/.12))
 const key=code(...a.cell)
 if(!cells.has(key))cells.set(key,new Map())
 const group=cells.get(key)
 if(group.has(a.i))continue
 group.set(a.i,a);samples.push(a)
 }
 for(const a of samples){
 let best=.12
 const [u,v,w]=a.cell
 for(let i=u-1;i<=u+1;i++)for(let j=v-1;j<=v+1;j++)for(let k=w-1;k<=w+1;k++){
 const group=cells.get(code(i,j,k))
 if(!group)continue
 for(const b of group.values()){
 if(Math.abs(a.i-b.i)<2)continue
 const d=norm(sub(a.p,b.p))
 if(d<best){best=d;a.near=b}
 }
 }
 }
 const pairs=new Map()
 for(const a of samples){
 const b=a.near
 if(!b||b.near!==a||a.i>b.i)continue
 const key=a.i*100+b.i
 if(!pairs.has(key))pairs.set(key,[])
 pairs.get(key).push([a,b])
 }
 let count=0,crossings=0
 const used=ts.map(()=>0)
 for(const group of [...pairs.values()].sort((a,b)=>b.length-a.length)){
 if(group.length<8)continue
 for(let j=0;j<group.length;j+=Math.ceil(group.length/10)){
 const [a,b]=group[j]
 if(used[a.i]>=20||used[b.i]>=20)break
 if(norm(sub(a.raw,b.raw))>.35)crossings++
 edge(a,b,.11);used[a.i]++;used[b.i]++;count++
 }
 }
 return {count,crossings}
 }
 return {gaps,match}
 }
 function solve({list,edge,ref,size,graph}){
 const tags=landmarks(list,edge,graph),repeats=tags.filter(a=>a.repeat)
 const enough=repeats.some(a=>repeats.some(b=>norm(sub(a.c,b.c))>.5))
 const tape=box(tags,ref,size)
 const fail=reason=>({reason,applied:false,count:tags.length,revisits:repeats.length})
 if(!enough)return fail('Revisit at least two separated tags')
 const times=tags.flatMap(t=>t.views.map(v=>v.t))
 const start=Math.min(...times,graph?.frames?.[0]?.t??Infinity),end=Math.max(...times,graph?.frames?.at(-1)?.t??-Infinity)
 const {ts,cuts}=schedule(graph||{},start,end),count=ts.length
 const loops=[]
 if(graph)for(const tag of tags){
 const spans=visits(tag.views)
 for(let j=1;j<spans.length;j++)if(spans[j].t-spans[0].t>4000)loops.push({id:tag.id,a:spans[0],b:spans[j]})
 }
 if(graph&&new Set(loops.map(l=>l.id)).size<2)return fail('Revisit at least two tags and pause at each')
 const base=6*tags.length,room=base+count*6
 let x=new Float64Array(room+(tape?4:0))
 const factors=[],images=[]
 const factor=(indices,fn)=>factors.push({indices,fn})
 for(const tag of tags){
 const k=tag.k
 x.set(tag.c,k)
 for(const view of tag.views){
 const [i,f]=locateTime(view.t,ts),a=base+i*6
 const rays=view.rays.map(unit),eye=sub(view.origin,ref.origin)
 const scale=Math.sqrt(view.confidence??1)/Math.max(.0018,norm(sub(view.point,view.origin))*.0035)
 const fn=x=>{
 const pose=blend(x,a,f),cam=rotation(pose.slice(3)),spin=rotation(triplet(x,k+3))
 const delta=sub(sub(triplet(x,k),add(ref.origin,pose)),rot(cam,eye)),out=[]
 for(let j=0;j<4;j++){
 const q=add(delta,rot(spin,tag.corners[j])),r=rot(cam,rays[j])
 out.push(...mul(cross(r,q),scale))
 }
 return out
 }
 factor([...blocks(k,6),...blocks(a,12)],fn)
 images.push({fn,scale,id:tag.id})
 }
 }
 const edges=graph&&graphEdges(graph,ts,base,ref,loops,factor)
 for(let i=0;i<count;i++){
 const a=base+i*6
 const step=cuts.has(ts[i])?28:Math.sqrt(Math.max(.12,(ts[i]-ts[i-1])/3500))
 if(!i)factor(blocks(a,6),x=>blocks(a,6).map(k=>x[k]/.0001))
 else factor(blocks(a-6,12),x=>[0,1,2,3,4,5].map(j=>(x[a+j]-x[a+j-6])/(step*(j<3 ? .047:.026))))
 // Gravity limits roll/pitch drift without freezing either DOF.
 factor([a+3,a+4],x=>[x[a+3]/.04,x[a+4]/.04])
 if(i>1&&!cuts.has(ts[i])&&!cuts.has(ts[i-1]))factor(blocks(a-12,18),x=>[0,1,2,3,4,5].map(j=>(x[a+j]-2*x[a+j-6]+x[a+j-12])/(step*(j<3 ? .04:.022))))
 }
 if(tape){
 x.set([...tape.origin,tape.yaw],room)
 factor([room+3],x=>[(x[room+3]-ref.yaw)/.32])
 for(const {tag,k,side} of tape.anchors){
 factor([...blocks(tag.k,6),room+k,room+3],x=>{
 const yaw=x[room+3],p=turn(sub(triplet(x,tag.k),ref.origin),yaw)
 const n=turn(rot(rotation(triplet(x,tag.k+3)),tag.normal),yaw)
 return [(p[k]-x[room+k]-side)/.025,n[(k+1)%3]/.07,n[(k+2)%3]/.07]
 })
 }
 }
 const error=x=>{
 const values=images.map(({fn,scale})=>Math.hypot(...fn(x))/(2*scale))
 return {median:median(values),rms:Math.sqrt(values.reduce((s,v)=>s+v*v,0)/values.length)}
 }
 const before=error(x),initial=edges?.gaps(x)
 x=optimize(x,factors)
 let matches=0,crossings=0
 if(edges){
 const prior=factors.length
 for(let pass=0;pass<2;pass++){
 factors.length=prior
 ;({count:matches,crossings}=edges.match(x))
 if(!matches)break
 x=optimize(x,factors)
 }
 }
 const after=error(x)
 const knots=Array.from({length:count},(_,i)=>({t:ts[i],pose:Array.from(x.slice(base+6*i,base+6*i+6))}))
 const peak=Math.max(...knots.map(k=>norm(k.pose))),degrees=Math.max(...knots.map(k=>norm(k.pose.slice(3))))/deg
 const final=edges?.gaps(x)
 const diagnostics=graph?{nodes:count,jumps:cuts.size,loops:loops.length,matches,crossings,ids:loops.map(l=>l.id),initial,final}:undefined
 const reject=reason=>({...fail(reason),graph:diagnostics,peak,degrees})
 if(graph&&(!final.every(Number.isFinite)||median([...final])>.13||Math.max(...final)>.35||final.reduce((s,v)=>s+v,0)>initial.reduce((s,v)=>s+v,0)+.025*loops.length))return reject('Inconsistent tag revisits')
 const supported=graph&&matches>=16&&crossings>=8&&new Set(loops.filter((l,i)=>final[i]<.12&&initial[i]>.35&&Math.min(l.a.q,l.b.q)>.4).map(l=>l.id)).size>=3
 if(!Number.isFinite(peak+degrees)||peak>(supported?2.8:.9)||degrees>(supported?40:19)||after.median>.025||after.rms>.065||after.rms>before.rms*1.02)return reject('Unreliable pose fit')
 const points=tags.map(tag=>({id:tag.id,role:role(tag.id),point:triplet(x,tag.k),normal:rot(rotation(triplet(x,tag.k+3)),tag.normal),rotation:triplet(x,tag.k+3)}))
 const report={graph:diagnostics,applied:peak>.008||degrees>.35,knots,peak,degrees,before,after,points,count:tags.length,revisits:repeats.length,views:images.length}
 if(tape){
 const from=ref.origin,to=mul(triplet(x,room),-1),yaw=x[room+3]
 const checks=tape.anchors.map(({tag,k,side})=>{
 const p=add(turn(sub(triplet(x,tag.k),from),yaw),to)
 return {id:tag.id,k,side,error:p[k]-side}
 })
 const good=checks.filter(c=>Math.abs(c.error)<.095)
 report.tape={size,checks,yaw,to}
 if(new Set(good.map(c=>c.k)).size===3&&good.length>=checks.length*.75&&Math.abs(yaw-ref.yaw)<.75){
 report.registration={from,to,yaw,ids:good.map(c=>c.id)}
 }
 }
 return report
 }
 function trajectory(report,ref){
 const knots=report.knots,ts=knots.map(k=>k.t),x=knots.flatMap(k=>k.pose)
 function at(t){
 const [i,f]=locateTime(t,ts)
 const pose=blend(x,6*i,f),m=rotation(pose.slice(3))
 const shift=sub(add(ref.origin,pose),rot(m,ref.origin))
 return p=>add(rot(m,p),shift)
 }
 return {at,correct:(p,t)=>p?at(t)(p):null}
 }
 function alignment(info){
 if(!info)return null
 return {info,local:p=>[...add(turn(sub(p,info.from),info.yaw),info.to),p[3]]}
 }
 return {role,collect,solve,trajectory,alignment,rotation,rot}
})()
if(typeof module!=='undefined')module.exports=Bundle

