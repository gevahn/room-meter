const test=require('node:test'),assert=require('node:assert/strict')
const TagRoom=require('../docs/tag-math')
test('metric center under perspective with off-center principal point',()=>{
 const view={transform:{matrix:[1,0,0,0,0,1,0,0,0,0,1,0,1,2,3,1]},projectionMatrix:[1.8,0,0,0,0,1.2,0,0,.05,-.09]}
 const corners=[[-1,1],[1,1],[1,-1],[-1,-1]].map(([u,v])=>{
 const d=.75+.048*u*.6
 return {x:300*(1+1.8*(.1+u*.048*.8)/d-.05)-.5,y:450*(1-1.2*(.03+v*.048)/d-.09)-.5}
 })
 assert(TagRoom.dist(TagRoom.locate(corners,600,900,view,.096),[1.1,2.25,2.03])<1e-6)
 assert.equal(TagRoom.locate(Array(4).fill(corners[0]),600,900,view,.096),null)
})
test('rotated room, inconsistent faces and incomplete pairs',()=>{
 const ref={origin:[0,0,0],yaw:.37}
 const p=[[-1,-2,0],[1,-2,0],[-1,2,0],[1,2,0],[-1.6,-1,0],[-1.6,1,0],[1.6,-1,0],[1.6,1,0],[1,0,-1],null,[1,0,1.3],null]
 assert.deepEqual(TagRoom.measure(p,ref).size,[3.2,4,2.3])
 p[0][1]=-.9
 assert.equal(TagRoom.measure(p,ref).size[1],null)
 p[8]=null
 assert.equal(TagRoom.measure(p,ref).size[2],null)
 assert(!TagRoom.stable(p.slice(1,5)))
 assert.deepEqual(TagRoom.stable([[0,0,0],[0,0,0],[0,0,0],[1,0,0]]),[0,0,0])
})

test('slope markers recover seam distances independent of room translation and yaw',()=>{
 const yaw=.71,marks=Array(20).fill(null)
 for(let i=0;i<4;i++){
 const a=yaw+[0,Math.PI,Math.PI/2,-Math.PI/2][i]
 marks[12+i*2]=[1,2,3]
 marks[13+i*2]=[1+.504*Math.cos(a),2+.504*Math.sin(a),3+.378]
 }
 const report=TagRoom.measure(marks,{origin:[1,2,3],yaw})
 assert.deepEqual(report.size,[null,null,null])
 for(const s of report.slopes)assert.deepEqual([s.run,s.drop,s.angle],[.6,.45,36.9])
 assert.deepEqual(TagRoom.slopePair(0,[0,0,0],[.5,0,.375],0,.1).run,.6)
})
test('reject reversed, wrong-wall, staggered and short slope tag pairs',()=>{
 const p=[0,0,0]
 for(const q of [[.4,0,-.3],[-.4,0,.3],[.3,.5,.3],[.08,0,.08],null])
 assert(TagRoom.slopePair(0,p,q,0,.096).error)
})

test('95.2 by 96 mm printed rectangle uses decoded corner order at every rotation',()=>{
 const view={transform:{matrix:[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]},projectionMatrix:[2,0,0,0,0,2,0,0,0,0]}
 for(let quarter=0;quarter<4;quarter++){
 const a=quarter*Math.PI/2,c=Math.cos(a),s=Math.sin(a)
 const corners=[[-1,1],[1,1],[1,-1],[-1,-1]].map(([u,v])=>{
 const x=u*.0476,y=v*.048,d=.8+.3*x
 const q=x*Math.sqrt(1-.3**2)
 return {x:399.5+800*(q*c-y*s)/d,y:399.5-800*(q*s+y*c)/d}
 })
 const p=TagRoom.locate(corners,800,800,view,[.0952,.096])
 assert(TagRoom.dist(p,[0,-.8,0])<1e-7)
 }
 assert.deepEqual(TagRoom.slopePair(0,[0,0,0],[.5,0,.4],0,[.0952,.096]),TagRoom.slopePair(0,[0,0,0],[.5,0,.4],0,.096))
})
