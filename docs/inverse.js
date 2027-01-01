'use strict'
const Inverse=(()=>{
 const room=typeof module==='undefined'?Room:require('./acoustics')
 const fs=48000,N=32768,bin=fs/N,origin=480
 const dist=(x,y)=>Math.hypot(...x.map((v,i)=>v-y[i]))
 const mean=v=>v.reduce((a,b)=>a+b,0)/v.length
 const rms=v=>Math.sqrt(mean(v.map(x=>x*x)))
 const db=x=>10*Math.log10(Math.max(1e-20,x))
 // Noise-compensated backward energy integral. Only report a decay when the measured
 // range supports the entire -5 to -25 dB interval and a near-linear slope.
 function decay(bandIR){
  let noise=0
  for(let k=25920;k<31680;k++)noise+=bandIR[k]**2
  noise/=5760
  let sum=0;const energy=[]
  for(let k=23999;k>=origin;k--){
   sum+=bandIR[k]**2-noise
   if((k-origin)%48===0)energy.push([Math.round((k-origin)/48),sum])
  }
  if(!(sum>noise*24000*500))return null
  const line=energy.reverse().map(([x,y])=>[x,db(y/sum)]).filter(([x,y])=>y<=-5&&y>=-25)
  if(line.length<15||line[0][1]<-7||line.at(-1)[1]>-23||line.at(-1)[0]>440)return null
  const t=mean(line.map(a=>a[0])),level=mean(line.map(a=>a[1]))
  let xx=0,xy=0,yy=0
  for(const [time,a] of line){xx+=(time-t)**2;xy+=(time-t)*(a-level);yy+=(a-level)**2}
  const r2=xy*xy/(xx*yy)
  if(!(xy<0&&r2>=.93))return null
  return {ms:Math.round(-60*xx/xy),r2:+r2.toFixed(3)}
 }
 function pack(a){
  const scale=Math.max(...a.map(Math.abs))/32767||1
  const v=new DataView(new ArrayBuffer(a.length*2))
  for(let i=0;i<a.length;i++)v.setInt16(i*2,Math.round(a[i]/scale),true)
  let s=''
  for(let i=0;i<v.byteLength;i+=8192)s+=String.fromCharCode(...new Uint8Array(v.buffer,i,8192))
  return {scale,pcm:btoa(s)}
 }
 function unpack(o){
  if(!o||!Number.isFinite(o.scale)||o.scale<=0||o.scale>1e4||typeof o.pcm!=='string'||o.pcm.length!==87384)throw Error('Invalid impulse record.')
  const bytes=Uint8Array.from(atob(o.pcm),c=>c.charCodeAt(0))
  if(bytes.length!==2*N)throw Error('Invalid impulse length.')
  const view=new DataView(bytes.buffer)
  return Float64Array.from({length:N},(_,i)=>o.scale*view.getInt16(i*2,true))
 }
 function transform(a,fft){
  const x=a.slice(),y=new Float64Array(N)
  fft(x,y)
  return [x,y]
 }
 function analyze(o,fft){
  const ir=unpack(o),[x,y]=transform(ir,fft)
  // A flat early window through 30 ms, cosine fade to 40 ms, referenced to each direct arrival.
  const early=ir.map((v,i)=>v*(i<origin+1440?1:i>=origin+1920?0:.5+.5*Math.cos(Math.PI*(i-origin-1440)/480)))
  const [u,v]=transform(early,fft)
  const power=Array.from({length:850},(_,i)=>x[i]**2+y[i]**2)
  function level(f,oct=12){
   const r=2**(.5/oct),lo=Math.max(1,Math.ceil(f/r/bin)),hi=Math.max(lo+1,Math.ceil(f*r/bin))
   return db(mean(power.slice(lo,hi)))
  }
  const freq=Array.from({length:901},(_,i)=>level(i+100))
  return {freq,early:i=>[u[i],v[i]],level,ir}
 }
 function response(t,s){
  const rec=t.impulses[s]
  return analyze(rec,typeof module==='undefined'?fft:require('./dsp').fft)
 }
 const bands=[[100,250],[250,500],[500,1001]]
 function basis(g,s,bins){
  const paths=room.paths(g,s)
  return bins.map(i=>paths.map(p=>{
   const a=-2*Math.PI*i*bin*p.delay/1000,k=p.valid&&p.delay<30?Math.sqrt(p.gain):0
   return [k*Math.cos(a),k*Math.sin(a)]
  }))
 }
 function sums(row,r){
  let x=1,y=0
  for(let j=0;j<r.length;j++){x+=r[j]*row[j][0];y+=r[j]*row[j][1]}
  return [x,y]
 }
 function multiply([a,b],[c,d]){return [a*c-b*d,a*d+b*c]}
 function pair(a,b){
  const n=a.B[0].length,G=Array.from({length:n},()=>new Float64Array(n)),h=new Float64Array(n)
  // Eliminate unknown common source spectrum using H_a D_b - H_b D_a.
  for(let k=0;k<a.H.length;k++){
   const u=a.H[k],v=b.H[k],w=1/(u[0]**2+u[1]**2+v[0]**2+v[1]**2+1e-16)
   const x=[],y=[]
   for(let j=0;j<n;j++){
    const p=multiply(u,b.B[k][j]),q=multiply(v,a.B[k][j])
    x.push(p[0]-q[0]);y.push(p[1]-q[1])
   }
   for(let j=0;j<n;j++){
    h[j]+=w*(x[j]*(v[0]-u[0])+y[j]*(v[1]-u[1]))
    for(let m=0;m<n;m++)G[j][m]+=w*(x[j]*x[m]+y[j]*y[m])
   }
  }
  return {G,h}
 }
 function fit(rows,bins,s){
  const n=rows[0].B[0].length,pairs=[]
  rows.forEach((a,i)=>rows.slice(i+1).forEach(b=>pairs.push({a,b,...pair(a,b)})))
  function solve(train,omit=-1){
   const G=Array.from({length:n},()=>new Float64Array(n)),h=new Float64Array(n),r=Array(n).fill(0)
   for(const p of pairs)if(train.includes(p.a)&&train.includes(p.b)){
    for(let j=0;j<n;j++){
     h[j]+=p.h[j]
     for(let m=0;m<n;m++)G[j][m]+=p.G[j][m]
    }
   }
   const max=Math.max(...G.map((row,j)=>row[j]),1e-8)
   for(let pass=0;pass<100;pass++)for(let j=0;j<n;j++){
    if(j===omit)continue
    let x=h[j]
    for(let m=0;m<n;m++)if(m!==j)x-=G[j][m]*r[m]
    r[j]=Math.max(0,Math.min(1,x/(G[j][j]+max*.001)))
   }
   return r
  }
  function loss(test,train,r){
   let e=0,p=0
   for(let k=0;k<bins.length;k++){
    let u=0,v=0,w=0
    for(const a of train){
     const [x,y]=sums(a.B[k],r),[b,c]=a.H[k]
     u+=b*x+c*y;v+=c*x-b*y;w+=x*x+y*y
    }
    const [x,y]=multiply(sums(test.B[k],r),[u/(w+1e-12),v/(w+1e-12)])
    const [b,c]=test.H[k]
    e+=(x-b)**2+(y-c)**2;p+=b*b+c*c
   }
   return e/Math.max(p,1e-14)
  }
  const r=solve(rows),folds=rows.map(t=>{
   const train=rows.filter(a=>a!==t),v=solve(train)
   return {r:v,none:loss(t,train,Array(n).fill(0)),all:loss(t,train,v),without:v.map((_,j)=>loss(t,train,solve(train,j)))}
  })
  const err=mean(folds.map(a=>a.all)),base=mean(folds.map(a=>a.none)),improve=1-err/Math.max(1e-12,base)
  const wins=folds.filter(a=>a.all<a.none).length
  const pass=base>.006&&err<.45&&improve>.2&&wins>=Math.ceil(.67*rows.length)
  const effects=r.map((v,j)=>{
   const spread=Math.max(...folds.map(a=>Math.abs(v-a.r[j])))
   const impact=(mean(folds.map(a=>a.without[j]))-err)/Math.max(base,1e-12)
   const support=folds.filter(a=>a.without[j]>a.all).length
   return {j,v,spread,impact,support,ok:pass&&v>.10&&spread<.24&&impact>.035&&support>=Math.ceil(.67*rows.length)}
  })
  return {s,bins,rows,r,err,base,pass,improve,wins,folds,effects}
 }
 function prepare(g,s,h,bins){
  const d=dist(g.points[s],g.points[3])
  return {g,B:basis(g,s,bins),H:bins.map(i=>h.early(i).map(x=>x*d))}
 }
 function infer(set,s,band){
  const [lo,hi]=bands[band],bins=[]
  for(let j=Math.ceil(lo/bin);j*bin<hi;j+=3)bins.push(j)
  return fit(set.map(({g,h})=>prepare(g,s,h,bins)),bins,s)
 }
 function score(models,r){
  const levels=models.map(B=>B.map(q=>{const [x,y]=sums(q,r);return db(x*x+y*y)}))
  const spread=levels.map(a=>{const m=mean(a);return rms(a.map(x=>x-m))})
  return {avg:mean(spread),worst:Math.max(...spread),spread}
 }
 function search(fit){
  const {s,rows,bins,r}=fit
  if(!fit.pass)return []
  const base=rows.map(t=>t.B),ref=score(base,r),out=[]
  function evaluate(models,coeff,change){
   const test=score(models,coeff)
   const gain=ref.avg-test.avg
   const checks=fit.folds.map(f=>score(base,f.r).avg-score(models,change.j==null?f.r:f.r.map((x,j)=>j===change.j?x*.5:x)).avg)
   const risk=Math.max(...test.spread.map((x,i)=>x-ref.spread[i]))
   out.push({...change,gain,ref:ref.avg,test:test.avg,risk,stable:Math.min(...checks)>.15&&risk<.75&&gain>.45})
  }
  for(const e of fit.effects)if(e.ok)evaluate(base,r.map((x,j)=>e.j===j?x*.5:x),{j:e.j})
  for(let dx of (s===1?[0]:[-.2,-.1,0,.1,.2]))for(let dy of [-.3,-.2,-.1,0,.1,.2,.3]){
   if(!dx&&!dy)continue
   const next=rows.map(({g})=>({...g,points:g.points.map((p,k)=>s===k?[p[0]+dx,p[1]+dy,p[2]]:p)}))
   if(next.some(g=>room.checkSlopes(g)||g.points[s].some((v,i)=>v<.08||v>g.size[i]-.08)||dist(g.points[3],g.points[s])<.5))continue
   evaluate(next.map(g=>basis(g,s,bins)),r,{dx,dy})
  }
  return out.sort((a,b)=>b.gain-a.gain)
 }
 return {decay,pack,unpack,analyze,response,dist,mean,rms,bands,infer,search,bin,basis,sums}
})()
if(typeof module!=='undefined')module.exports=Inverse
