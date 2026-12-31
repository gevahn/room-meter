'use strict'
const {Cloud,fit,Survey,limit}=require('../docs/cloud')
const assert=require('node:assert/strict')
const c=new Cloud(),ref={origin:[0,0,0],yaw:0},costs=[]
const begin=performance.now()
// Repeated observations spread across an artificial volume, deliberately
// hostile to the plane detector. No plane support is assumed at capacity.
for(let frame=0;frame<720;frame++){
 const start=performance.now()
 c.frame++;c.prune()
 for(let n=0;n<1000;n++){
 const i=(frame>>1)*1000+n
 c.add([(i%100-50)/16,(Math.floor(i/100)%100-50)/16,(Math.floor(i/10000)-16)/16],0x445566)
 }
 if(frame%2===0)c.points(false,7500)
 costs.push(performance.now()-start)
}
assert.equal(c.size,limit)
assert(c.recycled>0)
for(let i=0;i<c.size;i++)assert.equal(c.find(c.keys[i]),i)
const after=performance.now()
const sample=c.points(true,32000)
fit(sample,ref,false)
new Survey(ref,[5,6,3]).advice()
const end=performance.now()
console.log({cells:c.size,bufferBytes:c.bytes,observations:720000,recycled:c.recycled,loopMs:Math.round(after-begin),p95BatchMs:costs.sort((a,b)=>a-b)[684].toFixed(2),liveFitMs:(end-after).toFixed(2)})
// Observe floor, ceiling and three walls first, then add the rear wall late.
c.reset()
function pass(rear){
 for(let side=0;side<6;side++){
 if(side===3&&!rear)continue
 c.frame++
 const k=side>>1,x=(k+1)%3,y=(k+2)%3,s=[2.5,3,1.5]
 for(let i=-s[x];i<s[x];i+=.06)for(let j=-s[y];j<s[y];j+=.06){
 const p=[];p[x]=i;p[y]=j;p[k]=side%2?s[k]:-s[k];c.add(p,0x556677)
 }
 }
}
pass(false);pass(false)
const before=c.size
for(let i=0;i<4;i++){
 const result=fit(c.points(true,32000),ref,false)
 assert(!result.ok)
 c.observe(result,ref);c.prune(limit)
}
assert(c.merged>0)
const reduced=c.size
pass(true);pass(true)
const final=fit(c.points(true,65000),ref)
console.log({before,reduced,dimensions:final.size,slopes:final.slopes})
assert.deepEqual(final.size,[5,6,3])
assert(final.slopes.every(x=>x===null))
