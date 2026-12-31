const test=require('node:test'),assert=require('node:assert/strict')
const PlaneFit=require('../docs/planes'),TagRoom=require('../docs/tag-math')
const ref={origin:[0,0,0],yaw:.24},size=[3.2004,4.8768,2.286]
function observations(point,normal,noise=0){
 const [x,y,z]=normal,h=Math.hypot(x,y)
 const u=h?[-y/h,x/h,0]:[1,0,0],v=h?[-x*z/h,-y*z/h,h]:[0,1,0]
 const list=[]
 for(const shift of [-.32,-.16,0,.16,.32]){
 const eye=point.map((a,k)=>a+normal[k]*.72+u[k]*shift)
 const m=[u[0],u[2],u[1],0,v[0],v[2],v[1],0,x,z,y,0,eye[0],eye[2],eye[1],1]
 const view={transform:{matrix:m},projectionMatrix:[1.4,0,0,0,0,1.05,0,0,0,0]}
 const corners=[[-1,1],[1,1],[1,-1],[-1,-1]].map(([a,b],i)=>({x:299.5+420*(a*.048-shift)/.72+noise*Math.sin(i+shift*20),y:399.5-420*b*.048/.72+noise*Math.cos(i+shift*20)}))
 const obs=TagRoom.locate(corners,600,800,view,.096,true)
 assert.equal(PlaneFit.capture(list,obs),'')
 }
 return list
}
function room(noise=0){
 const views=Array.from({length:20},()=>[])
 views[4]=observations([-1.6,.7,0],[1,0,0],noise)
 views[6]=observations([size[0]-1.6,-.3,.5],[-1,0,0],noise)
 views[0]=observations([.8,-2,0],[0,1,0],noise)
 views[8]=observations([.4,0,-1.2],[0,0,1],noise)
 views[12]=observations([-1.4,-.3,1.086-.30],[.6,0,-.8],noise)
 views[14]=observations([size[0]-1.6-.35,.2,1.086-.35],[-Math.SQRT1_2,0,-Math.SQRT1_2],noise)
 return views
}
test('fits both slopes from separated views with floor and fixed tape dimensions',()=>{
 const data=room(.22)
 const r=PlaneFit.fit(data,ref,size,.096)
 assert.deepEqual(r.issues,[])
 assert(Math.abs(r.yaw)<.02)
 for(const [i,run,drop] of [[0,.6,.45],[1,.7,.7]]){
 assert(Math.abs(r.slopes[i].run-run)<.03)
 assert(Math.abs(r.slopes[i].drop-drop)<.03)
 }
 assert.deepEqual(r.size,size)
})
test('withholds a slope with no height reference or conflicting tape width',()=>{
 const data=room()
 assert(PlaneFit.fit(data,ref,[4,5,2.286],.096).slopes[0].error)
 data[8]=[]
 assert(PlaneFit.fit(data,ref,size,.096).slopes[1].error)
})
test('requires distinct camera views and allows a minimal floor + wall + slope survey',()=>{
 const a=room(),v=a[4][0],obs=[v]
 assert(PlaneFit.capture(obs,v))
 assert.equal(obs.length,1)
 a[0]=[];a[6]=[];a[14]=[]
 const result=PlaneFit.fit(a,ref,size,.096)
 assert.equal(result.slopes[0].run,.6)
 assert.equal(result.slopes[0].drop,.45)
})
