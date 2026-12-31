'use strict'
const Room=(()=>{
const fs=48000, bands=[125,250,500,1000,2000,4000,8000], names=['Left wall','Right wall','Front wall','Rear wall','Floor','Ceiling']
const defaults={size:[4.6,6.3,2.6],points:[[.72,.5,1.1],[2.3,.36,.72],[3.88,.5,1.1],[2.12,3.95,1.03]]}
const db=x=>10*Math.log10(Math.max(x,1e-16))
const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]))
const dot3=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const sub=(a,b)=>a.map((x,k)=>x-b[k])
const cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x]
const offsets=g=>g.slopes||[null,null,null,null]
// Outward unit normals. Interior points have nonpositive signed distance.
function planes(g){
 const out=names.map((name,i)=>{
 const k=i>>1,n=[0,0,0];n[k]=i%2?1:-1
 return {id:i,name,n,c:i%2?g.size[k]:0}
 })
 offsets(g).forEach((s,i)=>{
 if(!s)return
 const [run,drop]=s,k=i>>1,len=Math.hypot(run,drop),n=[0,0,run/len]
 n[k]=(i%2?1:-1)*drop/len
 out.push({id:6+i,name:names[i].replace('wall','slope'),n,c:(i%2?n[k]*g.size[k]:0)+n[2]*(g.size[2]-drop)})
 })
 return out
}
function checkSlopes(g){
 const v=offsets(g)
 if(!Array.isArray(v)||v.length!==4||v.some(s=>s!==null&&(!Array.isArray(s)||s.length!==2||!s.every(n=>Number.isFinite(n)&&n>=.01)||s[1]>=g.size[2])))return 'Use positive distances and keep the drop below the ceiling height.'
 for(let i of [0,2])if((v[i]?.[0]||0)+(v[i+1]?.[0]||0)>=g.size[i>>1])return 'Leave some flat ceiling between the slopes.'
 for(const p of planes(g).slice(6))if(g.points.some(x=>dot3(x,p.n)>=p.c-1e-7))return 'A speaker or the mic would be outside the room. Check its position first.'
 return ''
}
// Enumerate vertices of the convex intersection, then order each face.
function mesh(g){
 const faces=planes(g).map(p=>({...p,pts:[]}))
 for(let i=0;i<faces.length;i++)for(let j=0;j<i;j++)for(let k=0;k<j;k++){
 const [a,b,c]=[faces[i],faces[j],faces[k]],u=cross(b.n,c.n),v=cross(c.n,a.n),w=cross(a.n,b.n),den=dot3(a.n,u)
 if(Math.abs(den)<1e-10)continue
 const x=u.map((q,t)=>(a.c*q+b.c*v[t]+c.c*w[t])/den)
 if(faces.some(p=>dot3(p.n,x)>p.c+1e-7))continue
 for(const p of [a,b,c])if(!p.pts.some(y=>dist(x,y)<1e-7))p.pts.push(x)
 }
 let volume=0
 for(const p of faces){
 const pts=p.pts,center=[0,1,2].map(i=>pts.reduce((a,x)=>a+x[i],0)/pts.length)
 const u=sub(pts[0],center),v=cross(p.n,u)
 const angle=x=>Math.atan2(dot3(sub(x,center),v)/Math.hypot(...u),dot3(sub(x,center),u))
 pts.sort((a,b)=>angle(a)-angle(b))
 for(let i=1;i+1<pts.length;i++)volume+=dot3(pts[0],cross(pts[i],pts[i+1]))/6
 }
 return {faces,volume}
}
// Encode occupied interior cells as three 8-bit indices in room-relative
// coordinates. Keep at most one sample per ~10 cm cube, no RGB or frames.
function interior(g,points){
 const faces=planes(g),grid=g.size.map(v=>Math.ceil(v*10)),bins=new Set()
 for(const p of points){
 if(faces.some(f=>f.c-dot3(f.n,p)<.18))continue
 const [x,y,z]=grid.map((n,k)=>Math.floor(p[k]*n/g.size[k]))
 bins.add(x*65536+y*256+z)
 }
 const dense=[]
 for(const b of bins){
 let neighbors=0
 for(const d of [1,256,65536])neighbors+=Number(bins.has(b+d))+Number(bins.has(b-d))
 if(neighbors>=2)dense.push(b)
 }
 return dense.filter((_,i)=>i%Math.ceil(dense.length/12000)===0)
}
function scatter(g){
 if(!Array.isArray(g.cells))return []
 const step=g.size.map((v,k)=>v/(g.grid?.[k]||Math.ceil(v*10)))
 return g.cells.slice(0,12000).map(b=>step.map((v,k)=>(((b>>(16-k*8))&255)+.5)*v))
}
// A cluster near a ray means possible interference. No attenuation or
// object material is inferred from the depth returns.
function crossing(points,a,b){
 const d=sub(b,a),length=dist(a,b)
 if(length<.65)return null
 const u=d.map(x=>x/length)
 let hits=0
 for(const p of points){
 const t=(p[0]-a[0])*u[0]+(p[1]-a[1])*u[1]+(p[2]-a[2])*u[2]
 if(t<.32||t>length-.32)continue
 if((p[0]-a[0]-t*u[0])**2+(p[1]-a[1]-t*u[1])**2+(p[2]-a[2]-t*u[2])**2<.16**2&&++hits>=3)return p
 }
 return null
}
function paths(g,s){
 const cloud=scatter(g)
 const a=g.points[s],m=g.points[3],d=dist(a,m),faces=planes(g)
 return faces.map(({name,id,n,c})=>{
 const b=a.map((x,k)=>x+2*(c-dot3(n,a))*n[k])
 const length=dist(b,m),t=(c-dot3(n,m))/dot3(n,sub(b,m))
 const point=m.map((v,j)=>v+t*(b[j]-v))
 const valid=faces.every(p=>dot3(p.n,point)<=p.c+1e-7)
 const obstacle=valid&&(crossing(cloud,a,point)||crossing(cloud,point,m))
 return {name,id,valid,obstacle,delay:1000*(length-d)/343,point,gain:valid?(d/length)**2:0}
 })
}
function signal(marker=false){
 const seconds=marker?.18:4,n=Math.round(fs*seconds),x=new Float32Array(n)
 const lo=marker?1250:35,k=Math.log((marker?5800:16000)/lo)/seconds
 for(let i=0;i<n;i++){
 const w=Math.min(1,i/(fs*.01),(n-i-1)/(fs*.01))
 x[i]=(marker?.046:.08)*Math.sin(2*Math.PI*lo*Math.expm1(i/fs*k)/k)*Math.sin(Math.PI*w/2)**2
 }
 return x
}
function sequence(){
 const x=Array.from({length:3},()=>new Float32Array(fs*24))
 for(let i=0;i<3;i++)x[i].set(signal(),fs*(4+6*i))
 for(let i=0;i<4;i++)x[1].set(signal(true),fs*(3+6*i))
 return x
}
function calibration(str){
 const v=[]
 for(let line of str.split(/\r?\n/)){
 const cells=line.trim().split(/[\s,;]+/),f=+cells[0],gain=+cells[1]
 if(f>0&&f<=100000&&Math.abs(gain)<60)v.push([f,gain])
 }
 v.sort((a,b)=>a[0]-b[0])
 if(v.length<3||v.some(([x],i)=>i&&x===v[i-1][0]))throw Error('Expected a Dayton text file with frequency and response in dB.')
 return v
}
function correction(cal,f){
 if(!cal?.length)return 0
 let l=0,r=cal.length-1
 if(f<=cal[l][0])return cal[l][1]
 if(f>=cal[r][0])return cal[r][1]
 while(r-l>1){let m=(r+l)>>1;if(cal[m][0]<f)l=m;else r=m}
 return cal[l][1]+(cal[r][1]-cal[l][1])*Math.log(f/cal[l][0])/Math.log(cal[r][0]/cal[l][0])
}
// Energy-domain first-order image-source model. Fit all selected speakers together.
// Each column is a unit-area pulse scaled for the extra propagation distance.
function solve(g,channels,band,selection=[0,1,2]){
 const names=planes(g).map(p=>p.name)
 const f=bands[band],width=Math.hypot(.29,480/f),step=.125
 const rows=[],arrivals=selection.map(s=>paths(g,s)),hits=names.map(()=>0)
 const kernel=x=>Math.abs(x)>4*width?0:Math.exp(-.5*(x/width)**2)*step/(2.50663*width)
 let total=0
 for(let [j,s] of selection.entries()){
 const p=arrivals[j],b=channels[s][band],cut=Math.max(.65,1.6*width)
 const isolated=p.map((q,i)=>q.valid&&!(f>=2000&&q.obstacle)&&q.delay>cut&&q.delay<49&&p.every((z,k)=>i===k||!z.valid||Math.abs(z.delay-q.delay)>2*width))
 isolated.forEach((ok,i)=>{if(ok)hits[i]++})
 for(let n=Math.ceil(cut/step);n<400;n++){
 const t=n*step,y=Math.max(0,b.e[n]-b.tail)
 if(p.some((q,i)=>q.valid&&!isolated[i]&&Math.abs(t-q.delay)<1.5*width))continue
 const v=p.map((q,i)=>isolated[i]?kernel(t-q.delay)*q.gain:0)
 if(v.some(a=>a>0)){rows.push([v,y]);total+=y*y}
 }
 }
 const dot=(a,b)=>a.reduce((t,x,i)=>t+x*b[i],0)
 const gram=names.map((_,i)=>names.map((_,k)=>rows.reduce((s,[v])=>s+v[i]*v[k],0)))
 const rhs=names.map((_,i)=>rows.reduce((s,[v,y])=>s+v[i]*y,0))
 const a=names.map(()=>0),ridge=Math.max(...gram.map((r,i)=>r[i]),1e-9)*.015
 for(let pass=0;pass<70;pass++)for(let i=0;i<names.length;i++)a[i]=Math.max(0,(rhs[i]-dot(gram[i],a)+gram[i][i]*a[i])/(gram[i][i]+ridge))
 const fit=1-rows.reduce((t,[v,y])=>t+(y-dot(a,v))**2,0)/(total||1)
 return names.map((name,i)=>{
 const similarity=Math.max(...gram[i].map((x,k)=>k===i?0:x/Math.sqrt(gram[i][i]*gram[k][k]||1)))
 const level=db(a[i]*arrivals.reduce((sum,p)=>sum+p[i].gain,0)/selection.length)
 return {name,id:arrivals[0][i].id,level,fit,reason:arrivals.every(p=>!p[i].valid)?'No path':arrivals.every(p=>!p[i].valid||p[i].delay>=49)?'Too late':!hits[i]&&f>=2000&&arrivals.some(p=>p[i].obstacle)?'Obstructed?':!hits[i]||similarity>.85?'Overlap':!total||fit<.12?'Poor fit':level< -40?'Weak':'',hits:hits[i]}
 })
}
function scan(points,height){
 const [a,b,c]=points,u=[b.x-a.x,b.z-a.z],v=[c.x-b.x,c.z-b.z],w=Math.hypot(...u),l=Math.hypot(...v)
 if(Math.max(...points.map(p=>p.y))-Math.min(...points.map(p=>p.y))>.23||Math.abs(u[0]*v[0]+u[1]*v[1])>.26*w*l||Math.min(w,l)<1||Math.max(w,l)>25)throw Error('Use three floor corners forming a right angle, on the same level.')
 return [+w.toFixed(2),+l.toFixed(2),height]
}
return {fs,bands,names,defaults,db,offsets,planes,mesh,checkSlopes,interior,scatter,paths,signal,sequence,calibration,correction,solve,scan}
})()
if(typeof module!=='undefined')module.exports=Room

