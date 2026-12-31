const test=require('node:test'),assert=require('node:assert/strict')
const Bundle=require('../docs/bundle')
const ref={origin:[0,0,0],yaw:.12},size=[3.2004,4.8768,2.286],edge=.096
const add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]),mul=(a,s)=>a.map(v=>v*s)
const norm=p=>Math.hypot(...p)
function trial(repeat=true,gain=1,print=[edge,edge]){
 const list=[],layouts=[]
 for(let k=0;k<3;k++)for(let sign of [-1,1])for(let j=0;j<2;j++){
 const vec=(a,b,c)=>[0,1,2].map(i=>[a,b,c][(i+3-k)%3])
 const p=vec(sign*size[k]/2,j ? .68 : -.68,.17)
 layouts.push([p,vec(-sign,0,0),vec(0,1,0),vec(0,0,sign)])
 }
 for(let pass=0;pass<(repeat?3:1);pass++)layouts.forEach(([p,n,u,v],i)=>{
 for(let j=0;j<4;j++){
 const t=pass*24000+i*2000+j*310,r=gain*t/72000
 const spin=Bundle.rotation(mul([.024,-.031,.089],r)),rot=a=>Bundle.rot(spin,a)
 const raw=a=>add(rot(a),mul([.13,-.095,.07],r))
 const eye=add(add(p,mul(n,.8)),mul(u,.12*(j-1)))
 const origin=raw(eye),point=raw(p)
 const rays=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>sub(raw(add(p,add(mul(u,a*print[0]/2),mul(v,b*print[1]/2)))),origin))
 Bundle.collect(list,i+20,t,{point,origin,relative:rays,rays})
 }
 })
 return {list,size,edge,ref}
}
test('joint square and 6-DOF trajectory fit closes loops under tape constraints',()=>{
 const data=trial()
 // Layouts are left/right, front/rear, floor/ceiling.
 data.list=[24,25,26,27,20,21,22,23,28,29,30,31].map(i=>data.list[i])
 const s=Bundle.solve(data)
 assert.equal(s.points[0].role,'Front')
 assert(s.applied)
 assert(s.registration)
 assert.equal(s.registration.ids.length,12)
 const transform=Bundle.trajectory(s,ref)
 assert(s.after.rms<s.before.rms*.25)
 const last=s.knots.at(-1).pose
 assert(last.every(v=>Math.abs(v)>.008))
 for(const views of data.list.filter(Boolean)){
 const first=transform.correct(views[0].point,views[0].t)
 for(const v of views)assert(norm(sub(transform.correct(v.point,v.t),first))<.035)
 }
 assert.deepEqual(s.tape.size,size)
})
test('no false closure for one pass, stationary or insufficient observations',()=>{
 assert(!Bundle.solve(trial(false)).applied)
 assert(!Bundle.solve(trial(true,0)).applied)
 const data=trial()
 data.list.length=21
 assert(!Bundle.solve(data).applied)
})

test('32 markers with imperfect corner rays and unconstrained interior landmarks',()=>{
 const data=trial()
 for(let i=32;i<52;i++){
 const shift=[(i%3)*.21,.08,-.25]
 data.list[i]=data.list[20+i%12].map(o=>({...o,point:add(o.point,shift),origin:add(o.origin,shift)}))
 }
 for(const views of data.list.filter(Boolean))for(const obs of views){
 obs.rays=obs.rays.map((ray,j)=>ray.map((v,k)=>v+.0008*Math.sin(.003*obs.t+11*j+7*k)))
 }
 const s=Bundle.solve(data)
 assert.equal(s.count,32)
 assert(s.applied)
 assert(s.after.rms<s.before.rms*.35)
 assert(s.degrees>2&&s.degrees<8)
})

test('tracking tags near walls are independent of tape dimensions',()=>{
 const data=trial()
 // Shift each marker 6 cm inward so its plane resembles a speaker near a wall.
 data.list.forEach((views,i)=>{
 const k=Math.floor((i-20)/4),shift=[0,0,0]
 shift[k]=Math.sign(views[0].point[k])*(-.06)
 for(const v of views){v.point=add(v.point,shift);v.origin=add(v.origin,shift)}
 })
 const fit=Bundle.solve(data)
 assert(fit.applied)
 assert.equal(fit.tape,undefined)
 assert.equal(fit.registration,undefined)
 assert(fit.points.every(p=>p.role==='Tracking'))
 assert.deepEqual(fit.knots,Bundle.solve({...data,size:[9,8,7]}).knots)
})
test('only correctly facing geometry IDs participate in mixed scans',()=>{
 const data=trial()
 data.list[0]=data.list[24];data.list[4]=data.list[20];data.list[8]=data.list[28]
 data.list[2]=data.list[25] // front wall with a rear marker
 data.list[12]=data.list[26] // slope tag cannot become a wall
 const s=Bundle.solve(data)
 assert.deepEqual(s.registration.ids.sort(),[0,4,8])
})

test('tracking optimizer uses both print dimensions',()=>{
 const dims=[.0952,.096],data=trial(true,1,dims)
 const fit=Bundle.solve({...data,edge:dims})
 assert(fit.applied)
 assert(fit.after.rms<Bundle.solve(data).after.rms)
})
