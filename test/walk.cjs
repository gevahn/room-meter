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

const Tape=require('../docs/tape')
test('one tape anchor and axis-specific scales keep the input intact',()=>{
 const g={size:[4,5,3],slopes:[[.6,.5],null,null,null],points:[[1,2,1],[2,2,1],[3,2,1],[2,3,1]]}
 const one=Tape.calibrate(g,[4.4])
 assert.deepEqual(one.next.size,[4.4,5.5,3.3])
 assert.deepEqual(one.next.slopes[0],[.66,.55])
 assert.deepEqual(Tape.calibrate(g,[4.4],false).next.size,[4.4,5,3])
 const t=Tape.calibrate(g,[4.4,4.5,null,null,2.5])
 assert.deepEqual(t.next.size,[4.4,4.5,3])
 assert.deepEqual(t.next.points[0],[1.1,1.8,1])
 assert.deepEqual(t.next.slopes[0],[.66,.5])
 assert.deepEqual(g.size,[4,5,3])
 assert.equal(Tape.calibrate(g,[4.4,4.5,4.1]).conflict,0)
 assert.equal(Tape.calibrate(g,[4.4,4.5,4.42]).next.size[0],4.41)
 assert.throws(()=>Tape.calibrate(g,[-1]))
})
test('vertical tape stops at the lower of two beveled edges',()=>{
 const g={size:[4,5,3],slopes:[[.6,.5],null,[.4,.7],null],points:[]}
 assert.deepEqual(Tape.edges(g).slice(4).map(x=>x.length),[2.3,2.3,3,2.5])
 assert.equal(Tape.hit([[[0,0],[10,10]],[[10,10],[20,0]]],16,4,2),1)
})
test('bounded pool keeps accepting new geometry, including after all slots fill',()=>{
 const c=new Walk.Cloud(4096)
 for(let j=0;j<40000;j++){
 c.frame=1+Math.floor(j/500)
 c.add([j%400/16,Math.floor(j/400)/16,0],0xff2020)
 }
 assert.equal(c.size,4096)
 assert.equal(c.recycled,40000-4096)
 for(let i=0;i<c.size;i++)assert.equal(c.find(c.keys[i]),i)
 c.frame++;c.add([-2,-3,1],42);c.frame++;c.add([-2,-3,1],42)
 c.frame+=100;c.prune(10000)
 assert.deepEqual(c.points(),[[-2,-3,1,42,2]])
 c.reset();assert.equal(c.size,0)
})
test('stable plane interiors merge without swallowing the perimeter or colors',()=>{
 const c=new Walk.Cloud(128),ref={origin:[0,0,0],yaw:0}
 const fit={ok:true,yaw:0,sides:[-2,2,-3,3,-1,1.5].map(value=>({value}))}
 for(let t=0;t<2;t++){
 c.frame++
 for(let z of [0,1.4])for(let x of [0,.063])c.add([x,3,z],0xabcdef)
 }
 c.observe(fit,ref);c.observe(fit,ref);c.prune()
 assert.equal(c.size,4)
 c.observe(fit,ref);c.prune()
 assert.equal(c.size,3);assert.equal(c.merged,1)
 assert.equal(c.points(true).filter(p=>p[2]>1).length,2)
 assert(c.points(true).every(p=>p[3]===0xabcdef))
})

const ref={origin:[0,0,0],yaw:0}
const view={transform:{matrix:[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]},projectionMatrix:[1.5,0,0,0,0,2,0,0,0,0]}
test('screen with no depth counts as viewed, independent of plane fit',()=>{
 const survey=new Walk.Survey(ref,[4,6,3])
 survey.sample(view,null)
 const a=survey.advice(2)
 assert.equal(a.maps[2][4],1)
 assert.equal(a.returns[2][4],0)
 survey.sample(view,{getDepthInMeters:()=>3})
 assert.equal(survey.advice(2).returns[2][4],1)
 survey.seen[18]=0
 const next=survey.advice(2)
 assert.equal(next.label,'Front wall · upper left')
 assert.equal(Walk.guide(next.target,view),'↖ Up left')
})
test('mark uses a median patch, review flags unknown dimensions',()=>{
 const front=Walk.wallPoint(view,{getDepthInMeters:(x,y)=>x===.5?0:3})
 assert.deepEqual(front,[0,-3,0])
 assert.equal(Walk.wallPoint(view,{getDepthInMeters:()=>0}),null)
 const points=Array.from({length:1200},(_,i)=>[i%40/10-2,2,Math.floor(i/40)/10-1.5])
 const model=Walk.fit(points,ref,true,{prior:[4,6,3],front})
 assert.deepEqual(model.assumed,[0,2])
 assert.deepEqual(model.size,[4,5,3])
 assert(model.sides[2].marked)
})
test('dense furniture flags a path, isolated noise and walls do not',()=>{
 const g=structuredClone(ac.defaults),ray=ac.paths(g,0)[0],pts=[]
 const mid=g.points[3].map((x,k)=>(x+ray.point[k])/2)
 assert.deepEqual(ac.interior(g,[mid,[0,1,1]]),[])
 for(let x=-3;x<=3;x++)for(let z=-3;z<=3;z++)pts.push([mid[0]+x*.1,mid[1],mid[2]+z*.1])
 g.cells=ac.interior(g,pts)
 assert(ac.paths(g,0)[0].obstacle)
 const channels=[ac.bands.map(()=>({e:Array(400).fill(.001),tail:0}))]
 assert.equal(ac.solve(g,channels,5,[0])[0].reason,'Obstructed?')
 assert.notEqual(ac.solve(g,channels,2,[0])[0].reason,'Obstructed?')
})

test('mic-anchored cloud needs no enclosure or depth from the screen',()=>{
 const g=ac.defaults,ref={origin:[2,3,1],yaw:Math.PI/2}
 const model=Walk.anchored([[3,3,1],[10,3,1]],ref,g)
 assert.deepEqual(model.size,g.size)
 assert.equal(model.points.length,1)
 assert.deepEqual(model.points[0].slice(0,3),[2.12,2.95,1.03])
 assert.deepEqual(model.local(ref.origin).slice(0,3),g.points[3])
})

test('review rechecks yaw and ignores densely sampled seats inside sparse walls',()=>{
 const points=[]
 for(let axis=0;axis<3;axis++)for(let sign of [-1,1]){
 const h=[2.4,3,1.35],u=(axis+1)%3,v=(axis+2)%3
 for(let a=-h[u];a<h[u];a+=.16)for(let b=-h[v];b<h[v];b+=.16){
 const p=[];p[axis]=sign*h[axis];p[u]=a;p[v]=b;points.push(p)
 }
 }
 for(let i=0;i<30000;i++)points.push([.55,(i%200)*.01-1,Math.floor(i/200)*.01-1])
 const previous={yaw:.37,sides:Array(6).fill({value:.5,streak:5})}
 const result=Walk.fit(points,ref,true,{previous,prior:[5,5,3]})
 assert.deepEqual(result.size,[4.8,6,2.7])
 assert(result.points.some(p=>p[0]>4.7))
})

test('the speaker line can correct an almost sideways initial room heading',()=>{
 const pins=[[0,1,0],[0,0,0],[0,-1,0],[2,0,0]]
 const options={pins,prior:[4,5,3]}
 const room=Walk.fit([],ref,true,options)
 assert(room.speakerAligned)
 assert.equal(room.yaw,-Math.PI/2)
 pins[1]=[1,0,0]
 assert(!Walk.fit([],ref,true,options).speakerAligned)
})

test('re-fit keeps the source intact and resists scattered ceiling returns',()=>{
 const cloud=[],scan={ref:{origin:[0,0,0],yaw:.2},cloud}
 for(let k=0;k<3;k++)for(const sign of [-1,1]){
 const half=[1600,2400,1150],u=(k+1)%3,v=(k+2)%3
 for(let a=-half[u];a<half[u];a+=100)for(let b=-half[v];b<half[v];b+=100){
 const p=[];p[k]=sign*half[k];p[u]=a;p[v]=b
 cloud.push([...p,-1,30])
 }
 }
 for(let i=0;i<2400;i++)cloud.push([i*31%3200-1600,i*73%4800-2400,1300+i*17%850,-1,2])
 const original=JSON.stringify(scan)
 const free=Walk.refit(scan)
 assert(free.robust)
 assert.deepEqual(free.size,[3.2,4.8,2.3])
 const tape=[3.25,4.88,2.29],fixed=Walk.refit(scan,{tape,angleHint:45})
 assert.deepEqual(fixed.size,tape)
 assert.deepEqual(fixed.slopes,[null,null,null,null])
 for(let k=0;k<3;k++)assert(Math.abs(fixed.sides[2*k+1].value-fixed.sides[2*k].value-tape[k])<1e-8)
 assert.equal(JSON.stringify(scan),original)
})
