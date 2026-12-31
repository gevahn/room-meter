const test=require('node:test'),assert=require('node:assert/strict')
const Drift=require('../docs/drift'),Walk=require('../docs/cloud')
const event=(id,t,...point)=>({id,t,point})
test('one stable observation per visit, with gaps and noise',()=>{
 const v=new Drift.Visits()
 for(let i=0;i<25;i++)v.see(2,250*i,[1,2,3])
 assert.equal(v.events.length,1)
 for(let i=0;i<4;i++)v.see(2,9000+250*i,[i===1?5:1,2,3])
 assert.equal(v.events.length,2)
 assert(!Drift.solve(v.events).report.applied)
})
test('crossed revisits jointly recover a linear 3D drift, pin and cloud',()=>{
 const events=[event(1,0,1,2,0),event(2,10000,2.1,-1.05,.025),event(1,30000,1.3,1.85,.075),event(2,40000,2.4,-1.2,.1)]
 const sol=Drift.solve(events)
 assert(sol.report.applied)
 assert(sol.report.after<.02)
 assert(Walk.rotate([0,0,0],0)(sol.correct([1.2,1.9,.05],20000))[0]<1.02)
 const history=new Drift.History(true)
 for(let i=0;i<=40;i++){
 history.begin(i*1000)
 history.push([1+i*.01,2-i*.005,i*.0025],0x789abc)
 }
 const cloud=new Walk.Cloud(1024)
 history.replay(cloud,sol)
 assert.equal(cloud.size,1)
 assert.equal(cloud.points()[0][3],0x789abc)
 assert.equal(cloud.points()[0][4],41)
})
test('no constraint for isolated, brief or implausible observations',()=>{
 const s=Drift.solve([event(0,0,0,0,0),event(0,200,0,.2,0),event(1,5000,0,1,0),event(0,9000,1,0,0)])
 assert.equal(s.report.rejected,1)
 assert(!s.report.applied)
 assert.deepEqual(s.correct([1,2,3],5000),[1,2,3])
})
test('tape registration rotates, translates, and rejects moved or insufficient tags',()=>{
 const pts=[[0,1,1],[1,0,1],[0,-1,0],[1,2,2]]
 const s=Drift.solve(pts.map((p,i)=>event(i,i*1000,...p)))
 const size=[3,4,2.5],survey={mode:'planes',size,checks:pts.map(([x,y,z],id)=>({id,position:[y+1,2-x,z+.3],gap:0,angle:0}))}
 survey.checks[3].position=[1,2,1]
 const fit=Drift.align(s,survey,size)
 assert.deepEqual(fit.info.ids,[0,1,2])
 assert(Math.hypot(...fit.local([0,0,0]).slice(0,3).map((v,k)=>v-[1,2,.3][k]))<1e-6)
 assert(!Drift.align(s,survey,[4,5,2.5]))
 survey.checks.length=2
 assert(!Drift.align(s,survey,size))
})
test('bounded history thins whole frames and retains timing',()=>{
 const h=new Drift.History(false,4096)
 for(let i=0;i<50;i++){h.begin(i);for(let j=0;j<1000;j++)h.push([i/10,0,0])}
 assert(h.step>1&&h.n<=4096)
 for(const f of h.frames)assert.equal(h.data[3*f.start],f.t*100)
})

test('tracking IDs cannot register the scan to saved room geometry',()=>{
 const pts=[[0,1,1],[1,0,1],[0,-1,0]]
 const s=Drift.solve(pts.map((p,i)=>event(i+20,i*1000,...p)))
 const size=[3,4,2.5],survey={mode:'planes',size,checks:pts.map((p,id)=>({id:id+20,position:p,gap:0,angle:0}))}
 assert.equal(Drift.align(s,survey,size),null)
})
