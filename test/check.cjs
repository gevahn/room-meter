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
