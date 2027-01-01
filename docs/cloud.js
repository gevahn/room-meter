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
 if(!side||side.held||side.marked){this.pending[i]=null;return null}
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
 sample(view,depth,pixels,dots,history){
 this.frame++;this.prune()
 let count=0
 for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
 const u=(i+.5)/cols,v=(j+.5)/rows,d=Math.fround(depth.getDepthInMeters(u,v))
 if(history?.record&&history.current.grid)history.current.grid[j*cols+i]=d
 if(!(d>.28&&d<9))continue
 const k=(j*cols+i)*4
 const rgb=pixels?(pixels[k]<<16)|(pixels[k+1]<<8)|pixels[k+2]:null
 const p=point(view,u,v,d)
 history?.push(p,rgb)
 const hits=this.add(p,rgb);count++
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
// Compare each cross-section ridge to parallel strips on BOTH sides.
// High hit counts help a thin seam survive diffuse depth scatter.
function ridge(points,size,i,angleHint){
 const k=i>>1,span=size[1-k],samples=[]
 for(const p of points){
 const x=i%2?size[k]-p[k]:p[k],z=size[2]-p[2],along=p[1-k]
 if(x>.06&&x<1.5&&z>.06&&z<1.3&&along>.18&&along<span-.18)
 samples.push([x,z,along,Math.min(p[4]||1,100)])
 }
 let best=null
 for(let angle=20;angle<=70;angle++){
 const a=angle*Math.PI/180,u=Math.sin(a),v=Math.cos(a),hist=new Float64Array(240)
 for(const [x,z,,w] of samples)hist[Math.round((x*u+z*v)*100)]+=w
 for(let j=18;j<=140;j++){
 let n=0,low=0,high=0
 for(let b=-7;b<=7;b++){
 const w=1-b*b/64
 n+=w*hist[j+b];low+=w*(hist[j+b-12]||0);high+=w*hist[j+b+12]
 }
 if(n<38||n<1.45*Math.max(low,high))continue
 const q=j/100,run=q/u,drop=q/v
 if(run>Math.min(size[k]*.65,1.65)||drop>Math.min(size[2]*.65,1.5))continue
 const score=(n-(low+high)/2)/(angleHint?1+((angle-angleHint)/10)**2:1)
 if(best&&score<=best.score)continue
 const across=new Set(),along=new Set(),tiles=new Set()
 let count=0
 for(const [x,z,y] of samples){
 if(Math.abs(x*u+z*v-q)>.055)continue
 const t=Math.floor((x*v-z*u)*10),b=Math.floor(y*4)
 count++;tiles.add(t*256+b);across.add(t);along.add(b)
 }
 if(count>=50&&tiles.size>=15&&across.size>=4&&along.size>=Math.ceil(span*2))
 best={score,run:round(run),drop:round(drop),angle,count,along:along.size}
 }
 }
 return best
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
// A nearly collinear L/C/R set supplies the horizontal screen axis.
function speakerYaw(pins){
 if(!pins)return null
 const [l,c,r,m]=pins
 if(!l||!r||!c)return null
 const span=Math.hypot(r[0]-l[0],r[1]-l[1])
 if(span<1||Math.abs(r[2]-l[2])>.5)return null
 const yaw=Math.atan2(r[1]-l[1],r[0]-l[0]),local=rotate(l,yaw)
 const [x,y]=local(c)
 if(Math.abs(x/span-.5)>.2||Math.abs(y)>.35||m&&local(m)[1]<.4)return null
 return yaw
}
// Review fits opposing faces together at every trial heading. A bounded
// kernel rewards repeated observations near a face. Points well beyond
// it have a fixed cost, so one implausible depth cannot move a wall.
function enclosure(points,ref,heading,tape,front){
 if(points.length<120)return null
 const cells=new Map(),tracked=points.some(p=>p[4]>1),resolution=tracked?16:10
 for(const p of points){
 const x=p[0]-ref.origin[0],y=p[1]-ref.origin[1],z=p[2]-ref.origin[2]
 const key=Math.round(x*resolution)*1048576+Math.round(y*resolution)*1024+Math.round(z*resolution)
 const w=Math.sqrt(Math.min(36,p[4]||1))
 const v=cells.get(key)
 if(v){v[0]+=x*w;v[1]+=y*w;v[2]+=z*w;v[3]+=w}
 else cells.set(key,[x*w,y*w,z*w,w])
 }
 const votes=Array.from(cells.values(),([x,y,z,w])=>[x/w,y/w,z/w,tracked?Math.min(9,w):1])
 if(votes.length<100)return null
 const offset=1300,n=2*offset+1,bin=.02
 function pair(h,width,mark){
 const support=new Float64Array(n),prefix=new Float64Array(n+1)
 for(let i=0;i<n;i++){
 prefix[i+1]=prefix[i]+h[i]
 if(h[i])for(let j=Math.max(0,i-7);j<=Math.min(n-1,i+7);j++)support[j]+=h[i]*(1-((i-j)/8)**2)**2
 }
 const total=prefix[n],cost=.45
 let best=-Infinity,lo,hi,left=-Infinity,right=-Infinity
 for(let i=8;i<n-8;i++){
 const x=(i-offset)*bin
 if(x<0&&(mark==null||Math.abs(mark-x)<.011)){
 const j=width?i+Math.round(width/bin):0
 const a=support[i]-cost*prefix[i-7]
 if(width){
 if(j<=offset||j>=n-8)continue
 const score=a+support[j]-cost*(total-prefix[j+8])
 if(score>best){best=score;lo=i;hi=j}
 }else if(a>left){left=a;lo=i}
 }
 if(!width&&x>0){
 const b=support[i]-cost*(total-prefix[i+8])
 if(b>right){right=b;hi=i}
 }
 }
 if(!width)best=left+right
 if(lo==null||hi==null)return null
 const a=mark??(lo-offset)*bin,b=width?a+width:(hi-offset)*bin
 return {score:best/Math.max(total,1),sides:[a,b].map((value,i)=>({value,support:support[i?hi:lo]/total}))}
 }
 const z=new Float64Array(n)
 for(const p of votes)z[offset+Math.round(p[2]/bin)]+=p[3]
 const vertical=pair(z,tape?.[2])
 if(!vertical)return null
 let best=null
 function trial(yaw){
 const c=Math.cos(yaw),s=Math.sin(yaw),x=new Float64Array(n),y=new Float64Array(n)
 for(const [a,b,,w] of votes){
 x[offset+Math.round((c*a+s*b)/bin)]+=w
 y[offset+Math.round((c*b-s*a)/bin)]+=w
 }
 const width=pair(x,tape?.[0]),depth=pair(y,tape?.[1],front?rotate(ref.origin,yaw)(front)[1]:null)
 if(!width||!depth)return
 const score=width.score+depth.score+vertical.score
 if(!best||score>best.score)best={score,yaw,sides:[...width.sides,...depth.sides,...vertical.sides]}
 }
 const start=heading??ref.yaw
 for(let j=-38;j<=38;j+=2)trial(start+j*Math.PI/180)
 if(!best)return null
 const coarse=best.yaw
 for(let j=-10;j<=10;j++)trial(coarse+j*.2*Math.PI/180)
 if(front)best.sides[2].marked=true
 // Missing walls must not be inferred from a cross-section of the
 // adjacent walls. Check for locally flat support near each maximum.
 if(!tape){
 const local=rotate(ref.origin,best.yaw),aligned=points.map(local)
 for(let i=0;i<6;i++){
 const face=best.sides[i],k=i>>1
 if(face.marked)continue
 const near=[],tiles=new Set()
 let inside=0
 for(const p of aligned){
 const d=(p[k]-face.value)*(i%2?-1:1)
 if(Math.abs(d)<.08){
 near.push(p[k]);tiles.add(Math.floor(p[(k+1)%3]*4)*512+Math.floor(p[(k+2)%3]*4))
 }else if(d>=.08&&d<.24)inside++
 }
 if(tiles.size<12||near.length<45||(!tracked&&near.length<inside*1.25))return null
 near.sort((a,b)=>a-b)
 // Refine narrow planar peaks below the histogram resolution.
 if(near[Math.floor(near.length*.75)]-near[Math.floor(near.length*.25)]<.04)face.value=near[near.length>>1]
 }
 }
 return best
}
function fit(points,ref,full=true,{front,previous,prior,pins,tape,angleHint}={}){
 const locked=!full&&previous?.sides.slice(0,4).filter(a=>a?.streak>=2).length>=2
 // Interior objects can be sampled much more densely than compacted walls.
 // Give each 10 cm cube one vote, keeping original points for the cloud.
 const occupied=new Map()
 for(const p of points){
 const key=Math.round(p[0]*10)*1048576+Math.round(p[1]*10)*1024+Math.round(p[2]*10)
 if(!occupied.has(key))occupied.set(key,p)
 }
 const votes=Array.from(occupied.values())
 const axis=full?speakerYaw(pins):null
 const box=full&&enclosure(points,ref,axis,tape,front)
 const yaw=box?.yaw??axis??(locked?previous.yaw:orientation(votes,ref)),r=rotate(ref.origin,yaw)
 const aligned=votes.map(r)
 const sides=box?.sides??Array.from({length:6},(_,i)=>boundary(aligned,i>>1,i%2))
 for(let i=0;i<6;i++){
 const old=previous?.sides[i],side=sides[i]
 if(!old||Math.abs(previous.yaw-yaw)>.035)continue
 if(!full&&!side&&old.streak>=2)sides[i]={...old,held:true}
 else if(side&&Math.abs(old.value-side.value)<.10)side.streak=(old.streak||1)+1
 }
 if(front)sides[2]={value:r(front)[1],marked:true}
 // Only review can fill gaps. Preserve the measured end of an axis
 // when possible, and flag every axis that uses an existing dimension.
 const assumed=[],extentAxes=[]
 if(!box&&full&&tape){
 for(let k=0;k<3;k++){
 const a=sides[2*k],b=sides[2*k+1],lo=a?.value??((b?.value??tape[k]/2)-tape[k])
 if(!a&&!b)assumed.push(k)
 sides[2*k]={...a,value:lo};sides[2*k+1]={value:lo+tape[k]}
 }
 }
 // Partial scan fallback fills missing faces only. Never expand a fit to chase outliers.
 if(!box&&full&&prior&&aligned.length>=120&&[0,1,2].every(k=>aligned.some(p=>p[k]<-.16)&&aligned.some(p=>p[k]>.16)))for(let k=0;k<3;k++){
 const values=aligned.map(p=>p[k]).sort((a,b)=>a-b)
 const trim=Math.floor(values.length*.02)
 const low=values[trim],high=values[values.length-1-trim]
 if(low>=-.16||high<=.16||high-low>25||high-low<.45)continue
 for(const i of [2*k,2*k+1]){
 const edge=i%2?high:low,side=sides[i]
 if(side)continue
 sides[i]={value:edge,estimated:true}
 if(!extentAxes.includes(k))extentAxes.push(k)
 }
 }
 if(prior)for(let k=0;k<3;k++){
 const lo=sides[2*k]?.value,hi=sides[2*k+1]?.value
 if(hi-lo>=.45&&hi-lo<=25)continue
 assumed.push(k)
 const span=prior[k],start=lo<0&&lo>-span?lo:hi>0&&hi<span?hi-span:-span/2
 sides[2*k]={value:start,assumed:true}
 sides[2*k+1]={value:start+span,assumed:true}
 }
 const size=full&&tape?tape.slice():[0,1,2].map(k=>sides[2*k]&&sides[2*k+1]?round(sides[2*k+1].value-sides[2*k].value):0)
 const ok=size.every(x=>x>=(prior&&full ? .45:1)&&x<=25)
 const local=p=>r(p).map((x,k)=>k===3?x:x-(sides[k*2]?.value??0))
 const result={sides,size,yaw,local,ok,assumed,extentAxes,speakerAligned:!box&&axis!=null,robust:!!box,tape:full&&tape?tape:null,angleHint}
 if(!ok||!full)return result
 result.points=points.map(local).filter(p=>size.every((v,i)=>p[i]>=-.12&&p[i]<=v+.12))
 const weighted=box?points.map(p=>[...local(p),p[4]]):[]
 result.ridges=[0,1,2,3].map(i=>box?ridge(weighted,size,i,angleHint):null)
 result.slopes=result.ridges.map((v,i)=>v?[v.run,v.drop]:slope(result.points,size,i))
 return result
}
// Known-room scans use the phone pose at the modeled microphone as
// their only registration. No inferred enclosure, yaw or slope fit.
function anchored(points,ref,g,alignment=null){
 const r=rotate(ref.origin,ref.yaw),mic=g.points[3],size=g.size.slice()
 const local=alignment?.local||(p=>r(p).map((v,k)=>k===3?v:v+mic[k]))
 return {anchored:true,registered:!!alignment,local,size,ok:true,assumed:[],sides:Array(6).fill({}),
 slopes:Array(4).fill(null),points:points.map(local).filter(p=>size.every((v,i)=>p[i]>=-.12&&p[i]<=v+.12))}
}
function color(points,plane){
 const samples=points.filter(p=>p[3]!=null&&Math.abs(plane.n.reduce((s,x,i)=>s+x*p[i],0)-plane.c)<.075)
 if(samples.length<15)return null
 return '#'+[16,8,0].map(shift=>samples.map(p=>p[3]>>shift&255).sort((a,b)=>a-b)[samples.length>>1].toString(16).padStart(2,'0')).join('')
}
const labels=['Left wall','Right wall','Front wall','Rear wall','Floor','Ceiling']
// Fixed guide box around the starting pose. Aim and depth returns are
// independent of the changing fitted planes and of point-cloud pruning.
class Survey {
 constructor(ref,size,origin){
 this.ref=ref
 this.r=rotate(ref.origin,ref.yaw)
 this.half=size.map(v=>v/2)
 this.shift=this.half.map((h,i)=>origin?origin[i]-h:0)
 this.seen=new Uint16Array(54)
 this.depth=new Uint16Array(54)
 }
 sample(view,depth){
 const m=view.transform.matrix,o=this.r([m[12],m[14],m[13]])
 const start=this.half.map((h,k)=>Math.max(-.94,Math.min(.94,(o[k]+this.shift[k])/h)))
 for(let i=0;i<12;i++)for(let j=0;j<12;j++){
 const u=(i+.5)/12,v=(j+.5)/12,p=this.r(point(view,u,v,1))
 let t=Infinity,k=-1
 const dir=this.half.map((h,a)=>(p[a]-o[a])/h)
 for(let a=0;a<3;a++){
 const dist=(Math.sign(dir[a])-start[a])/dir[a]
 if(dist>0&&dist<t){t=dist;k=a}
 }
 if(k<0)continue
 const face=k*2+Number(dir[k]>0)
 const pos=(a,flip)=>Math.max(0,Math.min(11,Math.floor(6+6*(flip?-1:1)*(start[a]+dir[a]*t))))
 const x=pos(k===0?1:0,face===0||face===3),y=pos(k===2?1:2,k!==2)
 const cell=face*9+Math.floor(y/4)*3+Math.floor(x/4),bit=1<<((y%4)*4+x%4)
 this.seen[cell]|=bit
 const d=depth?.getDepthInMeters(u,v)
 if(d>.28&&d<9)this.depth[cell]|=bit
 }
 }
 advice(preferred=-1,previous=null){
 function fraction(bits){
 let count=0
 while(bits){bits&=bits-1;count++}
 return Math.min(1,count/6)
 }
 const grid=bits=>labels.map((_,i)=>Array.from(bits.subarray(i*9,i*9+9),fraction))
 const maps=grid(this.seen),returns=grid(this.depth)
 const order=preferred>=0?[preferred]:[2,1,3,0,4,5]
 let face=order[0],cell=4
 if(previous&&order.includes(previous.face)&&maps[previous.face][previous.cell]<1){
 face=previous.face;cell=previous.cell
 }else{
 for(const i of order)for(const j of [4,1,7,3,5,0,2,6,8]){
 if(maps[i][j]<maps[face][cell]){face=i;cell=j}
 }
 }
 const row=Math.floor(cell/3),col=cell%3,k=face>>1
 const q=[0,0,0]
 q[k]=face%2?1:-1
 q[k===0?1:0]=(col-1)*(face===0||face===3?-2:2)/3
 q[k===2?1:2]=(row-1)*(k===2?2:-2)/3
 const [x,y,z]=q.map((v,a)=>v*this.half[a]-this.shift[a])
 const {yaw,origin}=this.ref,c=Math.cos(yaw),s=Math.sin(yaw)
 const target=[origin[0]+x*c-y*s,origin[1]+x*s+y*c,origin[2]+z]
 const vertical=(face<4?['upper','middle','lower']:['front','middle','rear'])[row]
 const region=cell===4?'center':vertical+' '+['left','center','right'][col]
 return {maps,returns,face,cell,target,complete:maps[face][cell]>=1,label:labels[face]+' · '+region}
 }
}
function wallPoint(view,depth){
 const values=[]
 for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++){
 const d=depth.getDepthInMeters(.5+i*.012,.5+j*.012)
 if(d>.28&&d<9)values.push(d)
 }
 values.sort((a,b)=>a-b)
 const median=values[values.length>>1]
 return values.filter(d=>Math.abs(d-median)<.08).length>=13?point(view,.5,.5,median):null
}
function guide(target,view){
 const m=view.transform.matrix,x=target[0]-m[12],y=target[2]-m[13],z=target[1]-m[14]
 const u=x*m[0]+y*m[1]+z*m[2],v=x*m[4]+y*m[5]+z*m[6],d=-(x*m[8]+y*m[9]+z*m[10])
 if(d<0&&Math.hypot(u,v)<-.45*d)return 'Turn around'
 if(d>0&&Math.hypot(u,v)<.22*d)return 'On target · move sideways'
 return ['→ Right','↗ Up right','↑ Up','↖ Up left','← Left','↙ Down left','↓ Down','↘ Down right'][(Math.round(Math.atan2(v,u)*4/Math.PI)+8)%8]
}
function refit(scan,options={}){
 const points=[],stride=Math.max(1,scan.cloud.length/65000)
 for(let i=0;i<scan.cloud.length;i+=stride){
 const [x,y,z,c,h]=scan.cloud[Math.floor(i)]
 if(h>=2)points.push([x/1000,y/1000,z/1000,c<0?null:c,h])
 }
 return fit(points,scan.ref,true,{pins:scan.pins,front:scan.front,...options})
}
return {point,facing,rotate,Cloud,fit,refit,anchored,color,limit,cols,rows,Survey,wallPoint,guide}
})()
if(typeof module!=='undefined')module.exports=Walk

