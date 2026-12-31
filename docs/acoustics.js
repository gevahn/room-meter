'use strict'
const Room=(()=>{
const fs=48000, bands=[125,250,500,1000,2000,4000,8000], names=['Left wall','Right wall','Front wall','Rear wall','Floor','Ceiling']
const defaults={size:[4.6,6.3,2.6],points:[[.72,.5,1.1],[2.3,.36,.72],[3.88,.5,1.1],[2.12,3.95,1.03]]}
const db=x=>10*Math.log10(Math.max(x,1e-16))
const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]))
function paths(g,s){
 const a=g.points[s],m=g.points[3],d=dist(a,m)
 return names.map((name,i)=>{
 const k=i>>1,w=i%2?g.size[k]:0,b=a.slice()
 b[k]=2*w-b[k]
 const length=dist(b,m),t=(w-m[k])/(b[k]-m[k])
 return {name,delay:1000*(length-d)/343,point:m.map((v,j)=>v+t*(b[j]-v)),gain:(d/length)**2}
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
 const f=bands[band],width=Math.hypot(.29,480/f),step=.125
 const rows=[],arrivals=selection.map(s=>paths(g,s)),hits=names.map(()=>0)
 const kernel=x=>Math.abs(x)>4*width?0:Math.exp(-.5*(x/width)**2)*step/(2.50663*width)
 let total=0
 for(let [j,s] of selection.entries()){
 const p=arrivals[j],b=channels[s][band],cut=Math.max(.65,1.6*width)
 const isolated=p.map((q,i)=>q.delay>cut&&q.delay<49&&p.every((z,k)=>i===k||Math.abs(z.delay-q.delay)>2*width))
 isolated.forEach((ok,i)=>{if(ok)hits[i]++})
 for(let n=Math.ceil(cut/step);n<400;n++){
 const t=n*step,y=Math.max(0,b.e[n]-b.tail)
 if(p.some((q,i)=>!isolated[i]&&Math.abs(t-q.delay)<1.5*width))continue
 const v=p.map((q,i)=>isolated[i]?kernel(t-q.delay)*q.gain:0)
 if(v.some(a=>a>0)){rows.push([v,y]);total+=y*y}
 }
 }
 const dot=(a,b)=>a.reduce((t,x,i)=>t+x*b[i],0)
 const gram=names.map((_,i)=>names.map((_,k)=>rows.reduce((s,[v])=>s+v[i]*v[k],0)))
 const rhs=names.map((_,i)=>rows.reduce((s,[v,y])=>s+v[i]*y,0))
 const a=names.map(()=>0),ridge=Math.max(...gram.map((r,i)=>r[i]),1e-9)*.015
 for(let pass=0;pass<70;pass++)for(let i=0;i<6;i++)a[i]=Math.max(0,(rhs[i]-dot(gram[i],a)+gram[i][i]*a[i])/(gram[i][i]+ridge))
 const fit=1-rows.reduce((t,[v,y])=>t+(y-dot(a,v))**2,0)/(total||1)
 return names.map((name,i)=>{
 const similarity=Math.max(...gram[i].map((x,k)=>k===i?0:x/Math.sqrt(gram[i][i]*gram[k][k]||1)))
 const level=db(a[i]*arrivals.reduce((sum,p)=>sum+p[i].gain,0)/selection.length)
 return {name,level,fit,reason:!hits[i]||similarity>.85?'Overlap':!total||fit<.12?'Poor fit':level< -40?'Weak':'',hits:hits[i]}
 })
}
function scan(points,height){
 const [a,b,c]=points,u=[b.x-a.x,b.z-a.z],v=[c.x-b.x,c.z-b.z],w=Math.hypot(...u),l=Math.hypot(...v)
 if(Math.max(...points.map(p=>p.y))-Math.min(...points.map(p=>p.y))>.23||Math.abs(u[0]*v[0]+u[1]*v[1])>.26*w*l||Math.min(w,l)<1||Math.max(w,l)>25)throw Error('Use three floor corners forming a right angle, on the same level.')
 return [+w.toFixed(2),+l.toFixed(2),height]
}
return {fs,bands,names,defaults,db,paths,signal,sequence,calibration,correction,solve,scan}
})()
if(typeof module!=='undefined')module.exports=Room

