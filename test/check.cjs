const test=require('node:test'),assert=require('node:assert/strict')
const ac=require('../docs/acoustics'),dsp=require('../docs/dsp'),sim=require('./sim.cjs')
test('known reflection and timing shift',()=>{
 const t=dsp.analyze(sim(false,48005)),u=dsp.analyze(sim(true,48005))
 assert(Math.abs(t.ppm-104)<2)
 const solve=x=>ac.solve(ac.defaults,x.channels,3)
 assert(solve(t)[0].level>solve(u)[0].level+6)
 assert(solve(t)[2].reason==='Overlap')
 assert.throws(()=>dsp.analyze({samples:new Float32Array(24*48000),rate:48000}),/chirp/)
})
test('flash estimate, missing pulse and calibration',()=>{
 const frames=Array.from({length:700},(_,i)=>[i*33, i%182<2?200:30])
 const times=[182,364,546].map(n=>n*33+42)
 assert.equal(dsp.optical(frames,[100,...times]),null)
 const cal=ac.calibration('* Dayton\n20 -2\n200 0\n2000 2')
 assert(Math.abs(ac.correction(cal,Math.sqrt(4000))+1)<.001)
 assert.equal(dsp.optical(Array.from({length:750},(_,i)=>[i*33,[90,272,454,636].some(n=>n===i)?254:30]),[90,272,454,636].map(n=>n*33+20)).offsets[0],37)
})
test('scan and mirror geometry',()=>{
 assert.deepEqual(ac.scan([{x:0,y:1,z:0},{x:4,y:1,z:0},{x:4,y:1,z:6}],2.7),[4,6,2.7])
 assert.equal(ac.paths(ac.defaults,0)[4].point[2],0)
})
test('decoded clips have discrete channels and timing references',{skip:!process.env.FFMPEG},()=>{
 const f=(...args)=>require('child_process').execFileSync(process.env.FFMPEG,['-v','error','-i','docs/RoomMeter-LCR.mkv',...args,'-'],{maxBuffer:24e6})
 const pcm=f('-vn','-f','s16le'),video=f('-an','-vf','scale=1:1,format=gray','-f','rawvideo')
 assert.equal(pcm.length,24*48000*12)
 const a=ac.sequence(),mono=new Float32Array(a[0].length)
 for(let i=0;i<mono.length;i++)for(let c=0;c<6;c++){
 const v=pcm.readInt16LE(i*12+2*c)
 assert.equal(v,c<3?Math.round(a[[0,2,1][c]][i]*32767)||0:0)
 mono[i]+=v/32768
 }
 const marks=Array.from(video.keys()).filter(i=>video[i]>220&&video[i-1]<220)
 assert.deepEqual(marks,[72,216,360,504])
 assert.equal(dsp.analyze({samples:mono,rate:48000}).ppm,0)
})
test('ceiling bevels clip walls and account for shared corner volume',()=>{
 const g={...ac.defaults,slopes:[[1,1],[1,1],null,null]}
 const [w,d,h]=g.size
 assert(Math.abs(ac.mesh(g).volume-(w*h*d-d))<1e-8)
 g.slopes=[null,[1,1],null,[1,1]]
 assert(Math.abs(ac.mesh(g).volume-(w*h*d-d/2-w/2+1/3))<1e-8)
 assert.deepEqual(ac.paths(g,0).map(p=>p.id),[0,1,2,3,4,5,7,9])
 assert.equal(ac.checkSlopes(g),'')
 g.slopes[0]=[w-1,1]
 assert(ac.checkSlopes(g))
})
test('no mirror paths on cut-away ceiling and solver includes sloped surface',()=>{
 const g={size:[5,6,3],points:[[.5,1,1.8],[2.5,1,1],[4.5,1,1],[.5,4,1.8]],slopes:[[1,1],null,null,null]}
 const rays=ac.paths(g,0)
 assert.equal(rays[5].valid,false)
 assert.equal(rays[6].valid,true)
 assert(Math.abs(rays[6].point[0]-.15)<1e-7)
 const m=ac.solve(g,require('../docs/before.json').channels,3,[0])
 assert.equal(m[5].reason,'No path')
 assert.equal(m[6].name,'Left slope')
 g.points[3][2]=2.7
 assert(ac.checkSlopes(g))
})

const scan=require('../docs/slope')
test('two views recover slope run, drop and height across orientations',()=>{
 for(const theta of [0,1,Math.PI,4.5]){
 const c=Math.cos(theta),s=Math.sin(theta)
 function at(x,y,z){return {x:2+c*x-s*z,y:y-1.4,z:3+s*x+c*z}}
 function sight(x,y,run,height){
 const pos=at(x,y,1),target=at(run,height,.9)
 const len=Math.hypot(target.x-pos.x,target.y-pos.y,target.z-pos.z)
 return {...pos,dx:(target.x-pos.x)/len,dy:(target.y-pos.y)/len,dz:(target.z-pos.z)/len}
 }
 const marks=[at(0,0,0),at(0,0,2),sight(1.3,1.5,0,2.1),sight(1.35,1.49,.57,2.68),sight(2.6,1.4,0,2.1),sight(2.65,1.38,.57,2.68)]
 const result=scan.measure(marks)
 assert.deepEqual([result.run,result.drop,result.height],[.57,.58,2.68])
 assert.throws(()=>scan.measure([...marks.slice(0,4),marks[2]]),/distance/)
 assert.throws(()=>scan.measure([...marks.slice(0,4),sight(2.6,1.4,0,2.4)]),/estimates/)
 assert.throws(()=>scan.measure([marks[1],marks[1]]),/farther/)
 }
})
test('center sight handles off-axis projection',()=>{
 const p=new Float32Array(16);p[0]=p[5]=2;p[8]=.2
 const m=new Float32Array(16);m[0]=m[5]=m[10]=1
 const r=scan.sight({projectionMatrix:p,transform:{matrix:m}})
 assert(Math.abs(r.dx-.1)<1e-6);assert.equal(r.dz,-1)
})
