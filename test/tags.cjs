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
