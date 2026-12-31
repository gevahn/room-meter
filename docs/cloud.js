'use strict'
// World points in this module are [XR x, XR z, XR y, packed RGB]. Rotate
// horizontal coordinates into the room frame before fitting the enclosure.
const Walk=(()=>{
const round=v=>Math.round(v*100)/100
const limit=64000,cols=36,rows=28
function point(view,u,v,d){
 const m=view.transform.matrix,p=view.projectionMatrix
 const x=(u*2-1+p[8])*d/p[0],y=(1-v*2+p[9])*d/p[5]
 const axis=i=>m[12+i]+m[i]*x+m[i+4]*y-m[i+8]*d
 return [axis(0),axis(2),axis(1)]
}
function facing(view){
 const m=view.transform.matrix
 if(Math.hypot(m[8],m[10])<.65)return null
 return {origin:[m[12],m[14],m[13]],yaw:Math.atan2(-m[8],m[10])}
}
function rotate(ref,angle){
 const c=Math.cos(angle),s=Math.sin(angle),[x,y,z]=ref
 return p=>[c*(p[0]-x)+s*(p[1]-y),c*(p[1]-y)-s*(p[0]-x),p[2]-z,p[3]]
}
class Cloud{
 constructor(){this.map=new Map();this.frame=0}
 add(p,rgb){
 const [x,y,z]=p
 if(!Number.isFinite(x+y+z)||Math.max(Math.abs(x),Math.abs(y),Math.abs(z))>=30)return
 const key=Math.round(x*16)*1048576+Math.round(y*16)*1024+Math.round(z*16)
 const old=this.map.get(key)
 if(old){
 if(old[5]===this.frame)return old[4]
 old[5]=this.frame;old[4]++
 for(let i=0;i<3;i++)old[i]+=(p[i]-old[i])/Math.min(old[4],12)
 if(rgb!=null)old[3]=rgb
 return old[4]
 }else if(this.map.size<limit)this.map.set(key,[x,y,z,rgb,1,this.frame])
 }
 sample(view,depth,pixels,dots){
 this.frame++
 let count=0
 for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
 const u=(i+.5)/cols,v=(j+.5)/rows,d=depth.getDepthInMeters(u,v)
 if(!(d>.28&&d<9))continue
 const k=(j*cols+i)*4
 const rgb=pixels?(pixels[k]<<16)|(pixels[k+1]<<8)|pixels[k+2]:null
 const hits=this.add(point(view,u,v,d),rgb);count++
 if(hits>1&&dots){dots.globalAlpha=Math.min(.72,.22+hits*.06);dots.fillRect(360*u-1.25,560*v-1.25,2.5,2.5)}
 }
 return count
 }
 points(stable=false){return Array.from(this.map.values()).filter(p=>!stable||p[4]>=2)}
}
// Search near the screen heading for the pair of horizontal axes with
// strongest plane support. Separate opposing peaks about the starting pose.
function orientation(points,ref){
 let best=ref.yaw,score=-1
 const sample=points.filter((_,i)=>i%Math.max(1,Math.floor(points.length/4200))===0)
 function search(center,range,step){
 for(let j=-range;j<=range;j++){
 const angle=center+j*step*Math.PI/180,r=rotate(ref.origin,angle)
 const hist=[new Int32Array(602),new Int32Array(602)]
 for(const p of sample){
 const q=r(p)
 for(let k=0;k<2;k++){
 const index=301+Math.round(q[k]*20)
 if(index>1&&index<600&&Math.abs(q[k])>.25)hist[k][index]++
 }
 }
 let sum=0
 for(const h of hist){
 let a=0,b=0
 for(let i=1;i<601;i++){
 const value=h[i-1]+h[i]*2+h[i+1]
 if(i<301)a=Math.max(a,value);else b=Math.max(b,value)
 }
 sum+=a+b
 }
 if(sum>score){score=sum;best=angle}
 }
 }
 search(best,16,2);search(best,5,.35)
 return best
}
function boundary(points,axis,side){
 const h=new Int32Array(302),sign=side?1:-1
 for(const p of points){
 const i=Math.round(p[axis]*sign*20)
 if(i>=5&&i<300)h[i]++
 }
 let max=0,index=0,beyond=0
 for(let i=299;i>=5;i--){
 // Prefer surfaces enclosing the cloud over interior furniture.
 const support=h[i]*2+h[i-1]+h[i+1]-.45*beyond
 if(support>max){index=i;max=support}
 beyond+=h[i+2]
 }
 const near=points.filter(p=>Math.abs(sign*p[axis]-index/20)<.09)
 const behind=points.filter(p=>{const d=index/20-sign*p[axis];return d>.11&&d<.29})
 if(near.length<1.45*behind.length)return null
 const tiles=new Set(near.map(p=>Math.floor(p[(axis+1)%3]*4)*512+Math.floor(p[(axis+2)%3]*4)))
 if(index===0||near.length<45||tiles.size<12)return null
 const values=near.map(p=>p[axis]).sort((a,b)=>a-b)
 return {value:values[values.length>>1],tiles:tiles.size,count:values.length}
}
function slope(points,size,i){
 const k=i>>1,span=size[1-k],samples=[]
 for(const p of points){
 const x=i%2?size[k]-p[k]:p[k],z=size[2]-p[2],along=p[1-k]
 if(x>.085&&x<2.5&&z>.085&&z<Math.min(2.5,size[2]*.8)&&along>.16&&along<span-.16)samples.push([x,z,along])
 }
 if(samples.length<38)return null
 let best=null
 // Hough votes in a vertical cross-section of the wall. Require both
 // cross-slope support and substantial length along the wall.
 for(let angle=12;angle<=78;angle+=2){
 const a=angle*Math.PI/180,u=Math.sin(a),v=Math.cos(a),bins=new Int32Array(100)
 for(const [x,z] of samples){const j=Math.round((x*u+z*v)*25);if(j<99)bins[j]++}
 let peak=0,q=0
 for(let j=4;j<99;j++){
 const n=bins[j]*2+bins[j-1]+bins[j+1]
 if(n>peak){peak=n;q=j/25}
 }
 if(!q)continue
 const run=q/u,drop=q/v
 if(run>Math.min(size[k],2.6)||drop>Math.min(size[2],2.6))continue
 const cells=new Set(),across=new Set(),along=new Set()
 let err=0,n=0,outside=0
 for(const [x,z,y] of samples){
 const d=x*u+z*v-q
 if(d<-.09)outside++
 if(Math.abs(d)>.06)continue
 const t=Math.floor((x*v-z*u)*10),b=Math.floor(y*4)
 cells.add(t*256+b);across.add(t);along.add(b);err+=Math.abs(d);n++
 }
 if(n<38||outside>n*.25||cells.size<15||across.size<3||along.size<Math.ceil(span*1.2))continue
 const score=(n+cells.size*2)*(1-err/n*7)
 if(!best||score>best.score)best={run:round(run),drop:round(drop),score}
 }
 return best?[best.run,best.drop]:null
}
function fit(points,ref,full=true){
 const yaw=orientation(points,ref),r=rotate(ref.origin,yaw)
 const aligned=points.map(r)
 const sides=Array.from({length:6},(_,i)=>boundary(aligned,i>>1,i%2))
 const size=[0,1,2].map(k=>sides[2*k]&&sides[2*k+1]?round(sides[2*k+1].value-sides[2*k].value):0)
 const ok=size.every(x=>x>=1&&x<=25)
 const local=p=>r(p).map((x,k)=>k===3?x:x-(sides[k*2]?.value??0))
 const result={sides,size,yaw,local,ok}
 if(!ok||!full)return result
 result.points=points.map(local).filter(p=>size.every((v,i)=>p[i]>=-.12&&p[i]<=v+.12))
 result.slopes=[0,1,2,3].map(i=>slope(result.points,size,i))
 return result
}
function color(points,plane){
 const samples=points.filter(p=>p[3]!=null&&Math.abs(plane.n.reduce((s,x,i)=>s+x*p[i],0)-plane.c)<.075)
 if(samples.length<15)return null
 return '#'+[16,8,0].map(shift=>samples.map(p=>p[3]>>shift&255).sort((a,b)=>a-b)[samples.length>>1].toString(16).padStart(2,'0')).join('')
}
return {point,facing,rotate,Cloud,fit,color,limit,cols,rows}
})()
if(typeof module!=='undefined')module.exports=Walk

