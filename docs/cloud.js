'use strict'
// World points in this module are [XR x, XR z, XR y, packed RGB]. Rotate
// horizontal coordinates into the room frame before fitting the enclosure.
const Walk=(()=>{
const round=v=>Math.round(v*100)/100
const limit=250000,cols=36,rows=28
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
// Fixed-capacity dense records. Hash chains store slot+1 (0 is empty).
// Raw voxel keys are signed 30-bit. Plane tiles live in a disjoint range.
class Cloud{
 constructor(capacity=limit){
 this.capacity=capacity;this.head=new Uint32Array(1<<Math.ceil(Math.log2(capacity)))
 this.xyz=new Float32Array(capacity*3)
 this.keys=new Int32Array(capacity);this.rgb=new Int32Array(capacity)
 this.last=new Uint32Array(capacity);this.hits=new Uint16Array(capacity);this.next=new Uint32Array(capacity)
 this.bytes=[this.head,this.xyz,this.keys,this.rgb,this.last,this.hits,this.next].reduce((s,x)=>s+x.byteLength,0)
 this.reset()
 }
 reset(){
 this.head.fill(0);this.size=this.cursor=this.frame=this.pruned=this.merged=this.recycled=0
 this.seed=3137;this.planes=null;this.pending=Array(6).fill(null)
 }
 hash(key){return Math.imul(key,0x9e3779b1)>>>Math.clz32(this.head.length-1)}
 find(key){
 for(let i=this.head[this.hash(key)]-1;i>=0;i=this.next[i]-1)if(this.keys[i]===key)return i
 return -1
 }
 link(i,key){
 const h=this.hash(key)
 this.keys[i]=key;this.next[i]=this.head[h];this.head[h]=i+1
 }
 unlink(i){
 const h=this.hash(this.keys[i])
 if(this.head[h]===i+1)this.head[h]=this.next[i]
 else{
 let k=this.head[h]-1
 while(this.next[k]!==i+1)k=this.next[k]-1
 this.next[k]=this.next[i]
 }
 }
 remove(i){
 this.unlink(i)
 const j=--this.size
 if(i===j)return
 this.unlink(j);this.link(i,this.keys[j])
 this.rgb[i]=this.rgb[j];this.hits[i]=this.hits[j];this.last[i]=this.last[j]
 for(let k=0;k<3;k++)this.xyz[3*i+k]=this.xyz[3*j+k]
 }
 // Select a weak or stale cell when even the compacted room fills the pool.
 victim(){
 let best=-1,min=Infinity
 for(let j=0;j<16;j++){
 this.seed=(Math.imul(1664525,this.seed)+1013904223)>>>0
 const i=Math.floor(this.seed/4294967296*this.size)
 const cost=(this.hits[i]>1?100:0)+(this.keys[i]>=1073741824?80:0)+Math.min(30,this.hits[i])+Math.max(0,25-this.frame+this.last[i])
 if(cost<min){min=cost;best=i}
 }
 return best
 }
 observe(fit,ref){
 // Track independent plane estimates. An incomplete room can still free
 // space, without inferring a missing edge from the size of the room.
 if(!fit){this.pending.fill(null);this.planes=null;return}
 const faces=fit.sides.map((side,i)=>{
 const a=this.pending[i]
 if(!side){this.pending[i]=null;return null}
 if(!a||Math.abs(a.yaw-fit.yaw)>.026||Math.abs(side.value-a.value)>.085){
 this.pending[i]={yaw:fit.yaw,value:side.value,streak:1}
 return null
 }
 if(++a.streak<3)return null
 const b=fit.sides.map((p,k)=>{
 const extent=side.extent?.[k]??p?.value
 if(!p)return extent
 return k%2?Math.min(p.value,extent):Math.max(p.value,extent)
 })
 if(!b.every(Number.isFinite))return null
 return {bounds:b,value:side.value}
 })
 this.planes=faces.some(Boolean)?{r:rotate(ref.origin,fit.yaw),grid:rotate(ref.origin,ref.yaw),faces}:null
 }
 tile(p){
 const {r,grid,faces}=this.planes,q=r(p)
 for(let side=0;side<6;side++){
 const plane=faces[side],k=side>>1
 if(!plane||Math.abs(q[k]-plane.value)>.055)continue
 const b=plane.bounds,i=(k+1)%3,j=(k+2)%3
 if(q[i]-b[2*i]<.22||q[j]-b[2*j]<.22||b[2*i+1]-q[i]<.22||b[2*j+1]-q[j]<.22)return null
 // Fixed grid keys survive small changes in fitted yaw and bounds.
 const a=grid(p),u=Math.floor(a[i]*10)+512,v=Math.floor(a[j]*10)+512,z=Math.floor(a[k]*2)+64
 if(u<0||u>=1024||v<0||v>=1024||z<0||z>=128)return null
 return 1073741824+side*134217728+z*1048576+u*1024+v
 }
 return null
 }
 prune(budget=4096){
 let n=Math.min(budget,this.size)
 while(n--&&this.size){
 if(this.cursor>=this.size)this.cursor=0
 const i=this.cursor
 if(this.hits[i]===1&&this.frame-this.last[i]>96){
 this.remove(i);this.pruned++;continue
 }
 if(this.planes&&this.hits[i]>=2&&this.keys[i]<1073741824){
 const key=this.tile([this.xyz[3*i],this.xyz[3*i+1],this.xyz[3*i+2]])
 if(key!=null){
 const j=this.find(key)
 if(j<0){this.unlink(i);this.link(i,key)}
 else{
 const t=Math.min(12,this.hits[i])/(Math.min(12,this.hits[i])+Math.min(12,this.hits[j]))
 for(let k=0;k<3;k++)this.xyz[3*j+k]+=(this.xyz[3*i+k]-this.xyz[3*j+k])*t
 if(this.rgb[i]>=0&&(this.rgb[j]<0||this.last[i]>this.last[j]))this.rgb[j]=this.rgb[i]
 this.last[j]=Math.max(this.last[i],this.last[j]);this.hits[j]=Math.min(65535,this.hits[i]+this.hits[j])
 this.remove(i);this.merged++;continue
 }
 }
 }
 this.cursor++
 }
 }
 add(p,rgb){
 const [x,y,z]=p
 if(!Number.isFinite(x+y+z)||Math.max(Math.abs(x),Math.abs(y),Math.abs(z))>=30)return
 let key=Math.round(x*16)*1048576+Math.round(y*16)*1024+Math.round(z*16)
 // Merge new observations only into tiles supported by repeated depth hits.
 if(this.planes){
 const tile=this.tile(p)
 if(tile!=null&&this.find(tile)>=0)key=tile
 }
 let i=this.find(key)
 if(i>=0){
 if(this.last[i]===this.frame)return this.hits[i]
 this.last[i]=this.frame;this.hits[i]=Math.min(65535,this.hits[i]+1)
 for(let k=0;k<3;k++)this.xyz[i*3+k]+=(p[k]-this.xyz[i*3+k])/Math.min(this.hits[i],12)
 if(rgb!=null)this.rgb[i]=rgb
 return this.hits[i]
 }
 if(this.size===this.capacity){i=this.victim();this.unlink(i);this.recycled++}
 else i=this.size++
 this.link(i,key);this.last[i]=this.frame;this.hits[i]=1;this.rgb[i]=rgb??-1
 this.xyz[3*i]=x;this.xyz[3*i+1]=y;this.xyz[3*i+2]=z
 return 1
 }
 sample(view,depth,pixels,dots){
 this.frame++;this.prune()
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
 snapshot(max){
 const stride=Math.max(1,this.size/max),out=new Float32Array(3*Math.min(this.size,max))
 let k=0
 for(let j=0;j<this.size&&k<out.length;j+=stride){
 const i=Math.floor(j)
 if(this.hits[i]<2)continue
 for(let a=0;a<3;a++)out[k++]=this.xyz[3*i+a]
 }
 return out.subarray(0,k)
 }
 points(stable=false,max=Infinity){
 const stride=Math.max(1,this.size/max),out=[]
 for(let j=0;j<this.size;j+=stride){
 const i=Math.floor(j)
 if(!stable||this.hits[i]>=2)out.push([this.xyz[i*3],this.xyz[i*3+1],this.xyz[i*3+2],this.rgb[i]<0?null:this.rgb[i],this.hits[i]])
 }
 return out
 }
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
 const extent=[Infinity,-Infinity,Infinity,-Infinity,Infinity,-Infinity]
 for(const p of near)for(let k=0;k<3;k++){
 extent[2*k]=Math.min(extent[2*k],p[k]);extent[2*k+1]=Math.max(extent[2*k+1],p[k])
 }
 return {value:values[values.length>>1],tiles:tiles.size,count:values.length,extent}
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
// Surface maps use wall-facing left/right, or a top view with front at the top.
// Count distinct 20 cm patches, not frames or visits to the same spot.
const labels=['Left wall','Right wall','Front wall','Rear wall','Floor','Ceiling']
function coverage(points,fit,ref,preferred=-1,previous=null){
 const yaw=fit?.yaw??ref.yaw,r=rotate(ref.origin,yaw)
 const sides=fit?.sides||Array(6).fill(null)
 const bounds=sides.map((side,i)=>side?.value??(i%2?1:-1)*([2.4,3,1.35][i>>1]))
 const charts=sides.map((side,i)=>{
 const axis=i>>1,u=axis===0?1:0,v=axis===2?1:2
 const minU=bounds[u*2],minV=bounds[v*2],w=bounds[u*2+1]-minU,h=bounds[v*2+1]-minV
 const flipX=i===0||i===3,flipY=axis!==2
 const cells=Array.from({length:9},()=>new Set())
 return {axis,u,v,minU,minV,w,h,flipX,flipY,cells,found:!!side}
 })
 for(const p of points){
 const q=r(p)
 for(let i=0;i<6;i++){
 const a=charts[i]
 if(!a.found||Math.abs(q[a.axis]-bounds[i])>.10)continue
 const x=q[a.u]-a.minU,y=q[a.v]-a.minV
 if(x<0||x>=a.w||y<0||y>=a.h)continue
 const col=Math.floor(3*x/a.w),row=Math.floor(3*y/a.h)
 a.cells[(a.flipY?2-row:row)*3+(a.flipX?2-col:col)].add(Math.floor(x*5)*256+Math.floor(y*5))
 }
 }
 const maps=charts.map(a=>a.cells.map(c=>Math.min(1,c.size/Math.max(4,a.w*a.h*25/9*.34))))
 const order=preferred>=0?[preferred]:[2,1,3,0,4,5]
 let face=order.find(i=>!sides[i]),cell=4
 if(face==null){
 let lowest=Infinity
 for(const i of order)for(const j of [4,1,7,3,5,0,2,6,8]){
 const value=maps[i][j]
 if(value<lowest){lowest=value;face=i;cell=j}
 }
 if(previous&&order.includes(previous.face)&&maps[previous.face][previous.cell]<1){
 face=previous.face;cell=previous.cell
 }
 }else if(previous&&order.includes(previous.face)&&!sides[previous.face])face=previous.face
 const a=charts[face],row=Math.floor(cell/3),col=cell%3
 const q=[0,0,0]
 q[a.axis]=bounds[face]
 q[a.u]=a.minU+((a.flipX?2-col:col)+.5)*a.w/3
 q[a.v]=a.minV+((a.flipY?2-row:row)+.5)*a.h/3
 const c=Math.cos(yaw),s=Math.sin(yaw)
 const target=[ref.origin[0]+q[0]*c-q[1]*s,ref.origin[1]+q[0]*s+q[1]*c,ref.origin[2]+q[2]]
 const vertical=(face<4?['upper','middle','lower']:['front','middle','rear'])[row]
 const region=cell===4?'center':vertical+' '+['left','center','right'][col]
 const complete=order.every(i=>maps[i].every(x=>x>=1))
 return {maps,face,cell,target,complete,label:labels[face]+(a.found?' · '+region:' · find surface')}
}
function guide(target,view){
 const m=view.transform.matrix,x=target[0]-m[12],y=target[2]-m[13],z=target[1]-m[14]
 const u=x*m[0]+y*m[1]+z*m[2],v=x*m[4]+y*m[5]+z*m[6],d=-(x*m[8]+y*m[9]+z*m[10])
 if(d<0&&Math.hypot(u,v)<-.45*d)return 'Turn around'
 if(d>0&&Math.hypot(u,v)<.22*d)return 'On target · move sideways'
 return ['→ Right','↗ Up right','↑ Up','↖ Up left','← Left','↙ Down left','↓ Down','↘ Down right'][(Math.round(Math.atan2(v,u)*4/Math.PI)+8)%8]
}
return {point,facing,rotate,Cloud,fit,color,limit,cols,rows,coverage,guide}
})()
if(typeof module!=='undefined')module.exports=Walk

