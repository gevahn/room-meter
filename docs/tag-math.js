'use strict'
const TagRoom=(()=>{
 const names=['Front','Rear','Left','Right','Floor','Ceiling']
 const median=v=>{const a=v.slice().sort((x,y)=>x-y);return (a[a.length>>1]+a[(a.length-1)>>1])/2}
 const center=a=>[0,1,2].map(k=>median(a.map(p=>p[k])))
 const dist=(a,b)=>Math.hypot(...a.map((x,k)=>x-b[k]))
 // Opposite corners share a 3D midpoint. Intersect the two projected
 // diagonals to recover relative depths, then scale by the printed edge.
 function locate(corners,w,h,view,edge){
 const m=view.transform.matrix,p=view.projectionMatrix
 const rays=corners.map(({x,y})=>[((x+.5)*2/w-1+p[8])/p[0],(1-(y+.5)*2/h+p[9])/p[5],-1])
 const sub=(a,b)=>a.map((v,i)=>v-b[i]),cross=(a,b)=>a[0]*b[1]-a[1]*b[0]
 const [a,b,c,d]=rays,u=sub(c,a),v=sub(d,b),r=sub(b,a),det=cross(u,v)
 if(Math.abs(det)<1e-7)return null
 const t=cross(r,v)/det,s=cross(r,u)/det
 if(Math.max(Math.abs(t-.5),Math.abs(s-.5))>.12)return null
 const relative=[1-t,1-s,t,s].map((f,i)=>rays[i].map(x=>x*2*f))
 const sides=relative.map((q,i)=>dist(q,relative[(i+1)%4]))
 const mean=sides.reduce((x,y)=>x+y)/4,z=edge/mean
 if(!(z>.16&&z<3.5)||sides.some(l=>Math.abs(l/mean-1)>.17)||
 Math.abs(dist(relative[0],relative[2])/dist(relative[1],relative[3])-1)>.2)return null
 const mid=a.map((x,i)=>(x+t*u[i])*z)
 const axis=i=>m[12+i]+mid[0]*m[i]+mid[1]*m[4+i]+mid[2]*m[8+i]
 return [axis(0),axis(2),axis(1)]
 }
 function stable(samples){
 if(samples.length<3)return null
 const mid=center(samples),inliers=samples.filter(p=>dist(p,mid)<.085)
 return inliers.length>=Math.max(3,samples.length*.6)?center(inliers):null
 }
 function measure(marks,ref){
 const proj=(p,yaw)=>{const x=p[0]-ref.origin[0],y=p[1]-ref.origin[1]
 return [Math.cos(yaw)*x+Math.sin(yaw)*y,Math.cos(yaw)*y-Math.sin(yaw)*x,p[2]-ref.origin[2]]}
 const angles=[]
 for(let i=0;i<8;i+=2){
 if(!marks[i]||!marks[i+1])continue
 const a=proj(marks[i],ref.yaw),b=proj(marks[i+1],ref.yaw)
 const dx=b[0]-a[0],dy=b[1]-a[1]
 if(Math.hypot(dx,dy)<.7)continue
 let ang=Math.atan2(dy,dx)-(i<4?0:Math.PI/2)
 ang-=Math.round(ang/Math.PI)*Math.PI
 if(Math.abs(ang)<Math.PI/4)angles.push(ang)
 }
 const yaw=ref.yaw+(angles.length?median(angles):0)
 const faces=names.map((name,i)=>{
 const k=[1,1,0,0,2,2][i],a=marks.slice(i*2,i*2+2).filter(Boolean).map(p=>proj(p,yaw)[k])
 return {name,count:a.length,value:a.length?median(a):null,error:a.length===2?Math.abs(a[0]-a[1]):null}
 })
 const size=[2,0,4].map(i=>{
 const a=faces[i],b=faces[i+1],length=b.value-a.value
 if(!a.count||!b.count||length<1||length>25||a.error>.15||b.error>.15)return null
 return Math.round(length*100)/100
 })
 return {size,faces,yaw,pairs:angles.length}
 }
 return {names,locate,stable,measure,dist}
})()
if(typeof module!=='undefined')module.exports=TagRoom
