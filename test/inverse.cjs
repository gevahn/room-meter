const test=require('node:test'),assert=require('node:assert/strict')
const Room=require('../docs/acoustics'),dsp=require('../docs/dsp'),inv=require('../docs/inverse')
const g={size:[3.6,5.2,2.5],points:[[.55,.6,.88],[1.8,.68,.52],[3.05,.65,.88],[1.72,3.1,1.05]],slopes:[[.45,.45],[.45,.45],null,null]}
const offsets=[[0,0,0],[.2,0,0],[-.2,0,0],[0,.2,0],[0,-.2,0],[0,0,.1],[0,0,-.1]]
const weights=[.31,.27,.82,.23,.60,.26,.17,.12]
const inputs=Room.sequence()
function take(offset){
 const geometry=structuredClone(g)
 geometry.points[3]=geometry.points[3].map((x,k)=>x+offset[k])
 const samples=new Float32Array(24*48000)
 for(let s=0;s<3;s++){
  const d=inv.dist(geometry.points[s],geometry.points[3]),source=inputs[s]
  for(const p of [{delay:0,gain:1,id:-1},...Room.paths(geometry,s)]){
   if(p.valid===false)continue
   const t=48*p.delay+48000*d/343,n=Math.floor(t),a=Math.sqrt(p.gain)*(weights[p.id]??1)/d
   for(let j=0;j<samples.length-n-1;j++){
    samples[j+n]+=source[j]*a*(1-t+n);samples[j+n+1]+=source[j]*a*(t-n)
   }
  }
 }
 return {g:geometry,...dsp.analyze({samples,rate:48000})}
}
test('signed impulse roundtrip and calibration',()=>{
 const a=new Float64Array(32768);a[480]=.333;a[1680]=-.164
 const b=inv.unpack(inv.pack(a))
 assert(Math.abs(b[1680]-a[1680])<.00001)
 assert.throws(()=>inv.unpack({scale:1,pcm:'123'}))
 const v=inv.analyze(inv.pack(a),dsp.fft)
 assert(v.level(100)>v.level(120))
})
test('multi-position LCR reconstruction through sweep extraction',()=>{
 const takes=offsets.map(take)
 assert(takes.every(t=>t.impulses.length===3))
 for(let s=0;s<3;s++){
  const positions=takes.map(t=>({g:t.g,h:inv.response(t,s)}))
  for(let band=0;band<3;band++){
   const fit=inv.infer(positions,s,band)
   console.log('Channel',s,'band',band,'error',fit.err.toFixed(4),'front',fit.r[2].toFixed(2),'floor',fit.r[4].toFixed(2))
   assert(fit.pass);assert(Math.abs(fit.r[2]-.82)<.16)
   assert(Math.abs(fit.r[4]-.60)<.16)
   assert(inv.search(fit).every(v=>Number.isFinite(v.gain)))
  }
  const shuffled=positions.map(({g},i)=>({g,h:positions[(i+2)%positions.length].h}))
  const fit=inv.infer(shuffled,s,2)
  assert(!fit.pass);assert.equal(inv.search(fit).length,0)
 }
})

test('a clean exponential decay supports T20 while silence does not',()=>{
 const a=new Float64Array(32768)
 assert.equal(inv.decay(a),null)
 for(let i=480;i<a.length;i++)a[i]=10**(-3*(i-480)/(48000*.33))
 assert(Math.abs(inv.decay(a).ms-330)<4)
})
