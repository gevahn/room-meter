'use strict'
const TagRoom=(()=>{
 const names=['Front','Rear','Left','Right','Floor','Ceiling']
 const median=v=>{const a=v.slice().sort((x,y)=>x-y);return (a[a.length>>1]+a[(a.length-1)>>1])/2}
 const center=a=>[0,1,2].map(k=>median(a.map(p=>p[k])))
 const dist=(a,b)=>Math.hypot(...a.map((x,k)=>x-b[k]))
 // Opposite corners share a 3D midpoint. Intersect the two projected
 // diagonals to recover relative depths, then scale by the printed edge.
 function locate(corners,w,h,view,edge,details=false){
 const m=view.transform.matrix,p=view.projectionMatrix
 const rays=corners.map(({x,y})=>[((x+.5)*2/w-1+p[8])/p[0],(1-(y+.5)*2/h+p[9])/p[5],-1])
 const sub=(a,b)=>a.map((v,i)=>v-b[i]),cross=(a,b)=>a[0]*b[1]-a[1]*b[0]
 const [a,b,c,d]=rays,u=sub(c,a),v=sub(d,b),r=sub(b,a),det=cross(u,v)
 if(Math.abs(det)<1e-7)return null
 const t=cross(r,v)/det,s=cross(r,u)/det
 if(Math.max(Math.abs(t-.5),Math.abs(s-.5))>.12)return null
 const relative=[1-t,1-s,t,s].map((f,i)=>rays[i].map(x=>x*2*f))
 const sides=relative.map((q,i)=>dist(q,relative[(i+1)%4]))
 // The decoder orders corners in the printed orientation even after rotation.
 const metric=Array.isArray(edge)?edge:[edge,edge]
 const scales=sides.map((s,i)=>s/metric[i%2])
 const mean=scales.reduce((x,y)=>x+y)/4,z=1/mean
 if(!(z>.16&&z<3.5)||scales.some(l=>Math.abs(l/mean-1)>.17)||
 Math.abs(dist(relative[0],relative[2])/dist(relative[1],relative[3])-1)>.2)return null
 const mid=a.map((x,i)=>(x+t*u[i])*z)
 const axis=i=>m[12+i]+mid[0]*m[i]+mid[1]*m[4+i]+mid[2]*m[8+i]
 const point=[axis(0),axis(2),axis(1)]
 if(!details)return point
 const origin=[m[12],m[14],m[13]]
 const world=ray=>[0,2,1].map(i=>m[i]*ray[0]+m[4+i]*ray[1]+m[8+i]*ray[2])
 return {point,origin,rays:rays.map(world),relative:relative.map(world)}

 }
 function stable(samples){
 if(samples.length<3)return null
 const mid=center(samples),inliers=samples.filter(p=>dist(p,mid)<.085)
 return inliers.length>=Math.max(3,samples.length*.6)?center(inliers):null
 }
 const walls=['Left','Right','Front','Rear']
 // Each cut line is 5 cells from the center of an 8-cell black square.
 // Two tags on the same cross-section therefore omit 1.25 black edges.
 function slopePair(i,low,high,yaw,edge){
 if(!low&&!high)return null
 const name=walls[i],fail=error=>({name,error})
 if(!low||!high)return fail('Missing '+(!low?'low':'high')+' tag')
 const dx=high[0]-low[0],dy=high[1]-low[1],dz=high[2]-low[2]
 const x=dx*Math.cos(yaw)+dy*Math.sin(yaw),y=dy*Math.cos(yaw)-dx*Math.sin(yaw)
 const inward=(i<2?x:y)*(i%2?-1:1),along=Math.abs(i<2?y:x)
 const horizontal=Math.hypot(dx,dy),span=Math.hypot(horizontal,dz)
 if(dz<=.03)return fail('High tag must be above low tag')
 if(inward<=.03)return fail('Check wall selection and front heading')
 if(span<.16)return fail('Tag centers too close for a reliable slope')
 if(along>Math.max(.07,horizontal*.42))return fail('Align both tags straight up the slope and check front heading')
 const factor=1+1.25*(Array.isArray(edge)?edge[1]:edge)/span
 const cm=v=>Math.round(v*100)/100
 return {name,run:cm(horizontal*factor),drop:cm(dz*factor),angle:Math.round(Math.atan2(dz,horizontal)*1800/Math.PI)/10,span,along}
 }
 function measure(marks,ref,edge=.096){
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
 const slopes=walls.map((_,i)=>slopePair(i,marks[12+i*2],marks[13+i*2],yaw,edge))
 return {size,faces,yaw,pairs:angles.length,slopes}
 }
 return {names,walls,slopePair,locate,stable,measure,dist}
})()
if(typeof module!=='undefined')module.exports=TagRoom
