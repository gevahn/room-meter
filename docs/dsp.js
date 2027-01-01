'use strict'
if(typeof importScripts==='function')importScripts('acoustics.js?v=1.49.0','inverse.js?v=1.49.0')
const Ac=typeof module==='undefined'?Room:require('./acoustics')
const Inv=typeof module==='undefined'?Inverse:require('./inverse')
const {fs,db}=Ac
function fft(x,y,inv=false){
 const n=x.length
 for(let i=1,j=0;i<n;i++){
 let bit=n>>1
 while(j&bit){j^=bit;bit>>=1}
 j^=bit
 if(i<j){let t=x[i];x[i]=x[j];x[j]=t;t=y[i];y[i]=y[j];y[j]=t}
 }
 for(let l=1;l<n;l*=2){
 const a=(inv?1:-1)*Math.PI/l,c=Math.cos(a),s=Math.sin(a)
 for(let i=0;i<n;i+=2*l){
 let r=1,h=0
 for(let k=i;k<i+l;k++){
 const j=k+l,u=x[j]*r-y[j]*h,v=x[j]*h+y[j]*r
 x[j]=x[k]-u;y[j]=y[k]-v;x[k]+=u;y[k]+=v
 const z=r*c-h*s;h=h*c+r*s;r=z
 }
 }
 }
 if(inv)for(let i=0;i<n;i++){x[i]/=n;y[i]/=n}
}
function sync(a){
 const m=Ac.signal(true),n=65536,x=new Float64Array(n),y=x.slice(),u=x.slice(),v=x.slice(),candidates=[]
 u.set(m);fft(u,v)
 for(let p=0;p+m.length<a.length;p+=n-m.length){
 x.fill(0);y.fill(0);x.set(a.subarray(p,p+n));fft(x,y)
 for(let i=0;i<n;i++){let t=x[i]*u[i]+y[i]*v[i];y[i]=y[i]*u[i]-x[i]*v[i];x[i]=t}
 fft(x,y,true)
 for(let j=0;j<n-m.length;j+=4800){
 let peak=0,index=0
 for(let k=j;k<Math.min(j+4800,n-m.length);k++)if(Math.abs(x[k])>peak){peak=Math.abs(x[k]);index=k}
 if(peak>1e-6)candidates.push({t:p+index,peak})
 }
 }
 candidates.sort((a,b)=>b.peak-a.peak)
 let best=0,marks
 for(const first of candidates.slice(0,50)){
 const group=[first]
 for(let j=1;j<4;j++)group.push(candidates.find(o=>Math.abs(o.t-first.t-j*fs*6)<fs*.045))
 if(group.some(o=>!o))continue
 const score=Math.min(...group.map(o=>o.peak))
 if(score>best){best=score;marks=group.map(o=>o.t)}
 }
 if(!marks||best<candidates[0].peak*.13||best<(candidates[Math.floor(candidates.length/2)]?.peak||0)*5)throw Error('Four center chirps not found. Record the full RoomMeter LCR clip with the correct mic and center enabled.')
 const rate=(marks[3]-marks[0])/18
 const residual=Math.max(...marks.map((t,i)=>Math.abs(t-marks[0]-6*i*rate)))/48
 if(residual>1.5||Math.abs(rate-fs)>fs*.002)throw Error('Timing signals are inconsistent. Check for dropouts, disable processing and retry.')
 return {marks,rate,ppm:Math.round((rate/fs-1)*1e6),residual}
}
// Frame timestamps and audio block times are translated to the page performance clock.
function optical(light,times){
 if(light.length<40)return null
 const edges=[]
 for(let i=3;i<light.length;i++){
 const [t,b]=light[i],prev=light[i-1],delta=b-prev[1]
 if(delta>24&&b>100&&b-light[i-3][1]>35&&t-prev[0]<150)edges.push({time:(t+prev[0])/2,delta,gap:t-prev[0]})
 }
 const hits=times.map(t=>edges.filter(e=>Math.abs(e.time-t)<650).sort((a,b)=>b.delta-a.delta)[0])
 if(hits.some(e=>!e))return null
 const offsets=hits.map((e,i)=>Math.round(times[i]-e.time))
 return {offsets,frame:Math.round(Math.max(...hits.map(e=>e.gap))),span:Math.round(hits[3].time-hits[0].time)}
}
function extract(a,clock,ch,cal){
 const n=262144,x=new Float64Array(n),y=x.slice(),u=x.slice(),v=x.slice(),ref=Ac.signal()
 const start=clock.marks[ch] + .93*clock.rate
 for(let i=0;i<fs*4.8;i++){
 const t=start+i*clock.rate/fs,k=Math.floor(t)
 x[i]=a[k]+(a[k+1]-a[k])*(t-k)
 }
 u.set(ref);fft(u,v);fft(x,y)
 for(let i=0;i<n;i++){
 const f=Math.min(i,n-i)*fs/n
 const factor=f<42||f>15300?0:10**(-Ac.correction(cal,f)/20)/(u[i]*u[i]+v[i]*v[i]+.01)
 const r=(x[i]*u[i]+y[i]*v[i])*factor
 y[i]=(y[i]*u[i]-x[i]*v[i])*factor;x[i]=r
 }
 fft(x,y,true)
 let peak=0,at=0
 for(let i=fs*.04;i<fs*.10;i++)if(Math.abs(x[i])>peak){peak=Math.abs(x[i]);at=i}
 const size=32768,ir=new Float64Array(size),im=ir.slice()
 ir.set(x.subarray(at-480,at-480+size))
 let noise=0
 for(let j=24000;j<32000;j++)noise+=ir[j]**2
 const snr=db(peak**2/(noise/8000+1e-22))
 if(!Number.isFinite(snr)||snr<32||peak<1e-6)throw Error(['Left','Center','Right'][ch]+' sweep is weak or missing. Check routing, clipping and room noise.')
 const impulse=Inv.pack(ir)
 fft(ir,im)
 const result=Ac.bands.map(f=>{
 const r=new Float64Array(size),h=r.slice()
 let power=0,weight=0
 for(let i=0;i<size;i++){
 const hz=Math.min(i,size-i)*fs/size
 const w=Math.exp(-.5*((hz-f)/(.29*f))**2)
 r[i]=ir[i]*w;h[i]=im[i]*w
 power+=r[i]**2+h[i]**2;weight+=w*w
 }
 fft(r,h,true)
 const half=Math.round(Math.max(18,fs*.72/f))
 let direct=0,late=0,early=0,floor=0
 for(let i=480-half;i<=480+half;i++)direct+=r[i]**2
 direct=Math.max(direct,1e-24)
 for(let i=480+half+1;i<480+fs*.4;i++){if(i<2880)early+=r[i]**2;else late+=r[i]**2}
 for(let i=24500;i<32500;i++)floor+=r[i]**2
 const e=Array.from({length:400},(_,j)=>{
 let sum=0
 for(let i=477+j*6;i<483+j*6;i++)sum+=r[i]**2
 return +((sum/direct).toPrecision(5))
 })
 return {e,decay:Inv.decay(r),tail:floor/8000*6/direct,level:db(power/weight),late:db(late/(early+direct))}
 })
 return {result,impulse,snr:Math.round(snr),lag:(at-3360)/48}
}
function analyze({samples,rate,cal,light=[],origin=0}){
 if(samples.length<18.1*rate)throw Error('Recording too short. Include all four timing signals.')
 let peak=0
 const a=new Float32Array(Math.floor(samples.length*fs/rate))
 for(let i=0;i<a.length;i++){
 const t=i*rate/fs,k=Math.floor(t)
 a[i]=samples[k]+((samples[k+1]??samples[k])-samples[k])*(t-k)
 peak=Math.max(peak,Math.abs(a[i]))
 }
 if(peak>=.999)throw Error('Mic clipped. Lower playback volume and repeat.')
 const c=sync(a),data=[0,1,2].map(s=>extract(a,c,s,cal))
 return {impulses:data.map(d=>d.impulse),channels:data.map(d=>d.result),snr:data.map(d=>d.snr),lag:data.map(d=>d.lag),ppm:c.ppm,residual:c.residual,peak:db(peak**2),optical:optical(light,c.marks.map(p=>origin+p/48))}
}
if(typeof module!=='undefined')module.exports={analyze,fft,optical}
else if(typeof document==='undefined')self.onmessage=e=>{try{postMessage(analyze(e.data))}catch(error){postMessage({error:error.message})}}

