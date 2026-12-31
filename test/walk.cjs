const test=require('node:test'),assert=require('node:assert/strict'),Walk=require('../docs/cloud'),ac=require('../docs/acoustics')
function scene(slopes,missing=-1){
 const g={size:[4.8,6,2.7],slopes}
 const faces=ac.planes(g),points=[]
 let seed=431
 function noise(){seed=seed*16807%2147483647;return (seed/2147483647-.5)*.046}
 for(let i=0;i<faces.length;i++){
 if(i===missing)continue
 const {n,c}=faces[i],axis=n.map(Math.abs).indexOf(Math.max(...n.map(Math.abs))),j=(axis+1)%3,k=(axis+2)%3
 for(let x=.02;x<g.size[j];x+=.082)for(let y=.02;y<g.size[k];y+=.082){
 const p=[0,0,0];p[j]=x;p[k]=y;p[axis]=(c-n[j]*x-n[k]*y)/n[axis]
 if(faces.some(f=>f.n.reduce((s,v,l)=>s+v*p[l],0)>f.c+1e-6))continue
 const a=p[0]-2.2+noise(),b=p[1]-3.3+noise()
 points.push([a*Math.cos(.23)-b*Math.sin(.23),a*Math.sin(.23)+b*Math.cos(.23),p[2]-1.4+noise(),0x985577])
 }
 }
 return Walk.fit(points,{origin:[0,0,0],yaw:0})
}
test('box with noisy walls and two different slopes',()=>{
 const model=scene([[.68,.48],[.76,.62],null,null])
 assert(model.ok)
 for(let i=0;i<3;i++)assert(Math.abs(model.size[i]-[4.8,6,2.7][i])<.06)
 for(let i=0;i<2;i++)for(let j=0;j<2;j++)assert(Math.abs(model.slopes[i][j]-[[.68,.48],[.76,.62]][i][j])<.09)
 assert.deepEqual(model.slopes.slice(2),[null,null])
 assert.equal(Walk.color(model.points,ac.planes(model)[0]),'#985577')
})
test('flat room and partial coverage',()=>{
 assert.deepEqual(scene(undefined).slopes,[null,null,null,null])
 assert(!scene(undefined,3).ok)
})
test('unprojects an off-center XR view with optical-axis depth',()=>{
 const transform={matrix:[1,0,0,0,0,1,0,0,0,0,1,0,3,2,1,1]},projectionMatrix=[2,0,0,0,0,1,0,0,.1,0]
 assert.deepEqual(Walk.point({transform,projectionMatrix},.75,.25,2),[3.6,-1,3])
})

