'use strict'
const PlaneFit=(()=>{
 const add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i])
 const mul=(a,k)=>a.map(v=>v*k),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0)
 const norm=a=>Math.hypot(...a),unit=a=>mul(a,1/(norm(a)||1))
 const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
 const mean=list=>mul(list.reduce(add),1/list.length)
 const rad=Math.PI/180
 const angle=(a,b)=>Math.acos(Math.max(-1,Math.min(1,dot(unit(a),unit(b)))))
 const axes=[1,1,0,0,2,2]
 const tags=['Front','Rear','Left','Right','Floor','Ceiling','Left slope','Right slope','Front slope','Rear slope']
 // Small, damped Gauss-Newton solves with a Huber loss in normalized units.
 function solve(start,residual){
 let x=start,lambda=.001
 const cost=r=>r.reduce((s,v)=>s+(Math.abs(v)<2?v*v:4*Math.abs(v)-4),0)
 for(let it=0;it<28;it++){
 const r=residual(x),w=r.map(v=>Math.min(1,2/Math.abs(v)))
 const J=x.map((_,k)=>residual(x.map((v,i)=>v+(i===k?1e-5:0))).map((v,i)=>(v-r[i])*1e5))
 const a=J.map((col,i)=>{
 const weighted=col.map((v,j)=>v*w[j])
 return [...J.map((c,j)=>dot(c,weighted)*(i===j?1+lambda:1)+(i===j?1e-8:0)),-dot(r,weighted)]
 })
 for(let i=0;i<a.length;i++){
 a[i]=mul(a[i],1/a[i][i])
 for(let j=0;j<a.length;j++)if(j!==i)a[j]=sub(a[j],mul(a[i],a[j][i]))
 }
 const dx=a.map(row=>row[x.length]),candidate=add(x,dx)
 if(cost(residual(candidate))<cost(r)){
 x=candidate;lambda=Math.max(1e-7,lambda/3)
 if(norm(dx)<1e-6)break
 }else lambda*=10
 }
 return x
 }
 function rotate(v,[x,y,z]){
 const t=Math.hypot(x,y,z)
 if(!t)return v
 const a=[x/t,y/t,z/t]
 return add(add(mul(v,Math.cos(t)),mul(cross(a,v),Math.sin(t))),mul(a,dot(a,v)*(1-Math.cos(t))))
 }
 // Fit a rigid rectangle to all four corner rays across distinct viewpoints.
 // Rays intersect in the XR frame. Camera poses remain fixed.
 function square(views,edge){
 const dirs=views.map(({relative:[a,b,c,d]})=>[unit(sub(add(b,c),add(a,d))),unit(sub(add(c,d),add(a,b)))])
 const u=unit(mean(dirs.map(d=>d[0]))),v=unit(cross(cross(u,mean(dirs.map(d=>d[1]))),u))
 const [width,height]=Array.isArray(edge)?edge:[edge,edge]
 const offsets=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>add(mul(u,a*width/2),mul(v,b*height/2)))
 function errors(x){
 const corners=offsets.map(o=>add(x.slice(0,3),rotate(o,x.slice(3))))
 return views.map(view=>corners.flatMap((p,i)=>{
 const q=sub(p,view.origin),r=unit(view.rays[i])
 return mul(sub(q,mul(r,dot(q,r))),1/.006)
 }))
 }
 const x=solve([...mean(views.map(v=>v.point)),0,0,0],x=>errors(x).flat())
 const point=x.slice(0,3),a=rotate(unit(cross(u,v)),x.slice(3))
 const normal=dot(a,sub(views[0].origin,point))>0?a:mul(a,-1)
 const misses=errors(x).map(row=>norm(row)*.006/2)
 const rms=Math.sqrt(dot(misses,misses)/views.length)
 const tilt=dirs.map(([b,c])=>Math.acos(Math.min(1,Math.abs(dot(normal,unit(cross(b,c))))))).sort((a,b)=>a-b)
 return {point,normal,rms,tilt:tilt[tilt.length>>1],count:views.length}
 }
 function capture(list,obs){
 if(!obs||!obs.rays.flat().every(Number.isFinite))return 'Move closer and face the tag'
 const direction=sub(obs.origin,obs.point)
 if(norm(direction)>1.65)return 'Move closer'
 if(list.some(a=>norm(sub(a.origin,obs.origin))<.12||angle(direction,sub(a.origin,a.point))<7*rad))return 'Step sideways for a new angle'
 if(list.length>=10)return 'Views full'
 list.push(obs)
 return ''
 }
 const local=(v,yaw)=>[v[0]*Math.cos(yaw)+v[1]*Math.sin(yaw),v[1]*Math.cos(yaw)-v[0]*Math.sin(yaw),v[2]]
 const basis=(k,sign)=>[0,1,2].map(j=>j===k?sign:0)
 // Hard tape constraints: optimize yaw and one origin for a rigid box.
 // Each bevel has a tilt and a perpendicular distance from its outer corner.
 function fit(views,ref,size,edge){
 const data=[],issues=[]
 views.forEach((list,id)=>{
 if(list.length<3)return
 const tag=square(list,edge),face=id>>1
 if(!(tag.rms<.035&&tag.tilt<18*rad&&norm(tag.normal)>.99)){
 issues.push(tags[face]+' #'+id+' · inconsistent views');return
 }
 data.push({...tag,face,id})
 })
 const base=data.filter(t=>t.face<6)
 const anchors=axes.slice(0,6).map((_,i)=>base.filter(t=>t.face===i))
 const origin=[0,1,2].map(k=>{
 const samples=base.filter(t=>axes[t.face]===k).map(t=>local(sub(t.point,ref.origin),ref.yaw)[k]-(t.face%2?size[k]:0))
 return samples.length?samples.reduce((a,b)=>a+b)/samples.length:-size[k]/2
 })
 const start=[ref.yaw,...origin],slots=[]
 const slopes=[0,1,2,3].map(i=>{
 const group=data.filter(t=>t.face===6+i)
 if(!group.length)return null
 const name=tags[i+6].split(' ')[0],k=i>>1
 if(!base.some(t=>axes[t.face]===k))return {name,error:'Scan a '+(k?'front or rear':'left or right')+' wall tag'}
 if(!base.some(t=>axes[t.face]===2))return {name,error:'Scan the floor or flat ceiling'}
 slots[i]=start.length
 start.push(Math.PI/4,.35)
 return {name}
 })
 function residual(x,details=false){
 const rows=[]
 for(const t of data){
 const f=t.face,i=f-6,k=f<6?axes[f]:i>>1,sign=f%2?-1:1
 const p=sub(local(sub(t.point,ref.origin),x[0]),x.slice(1,4))
 const n=local(t.normal,x[0]),distance=sign*(p[k]-(sign<0?size[k]:0))
 let expected=basis(k,sign),gap=distance
 if(f>=6){
 if(!slots[i])continue
 const a=x[slots[i]],offset=x[slots[i]+1]
 expected=add(mul(expected,Math.sin(a)),[0,0,-Math.cos(a)])
 gap=distance*Math.sin(a)+(size[2]-p[2])*Math.cos(a)-offset
 }
 if(details)rows.push({id:t.id,gap,angle:angle(n,expected)/rad,position:p})
 else rows.push(gap/.035,...mul(sub(n,expected),1/(6*rad)))
 }
 return rows
 }
 const x=solve(start,residual),checks=residual(x,true)
 const bad=checks.filter(c=>Math.abs(c.gap)>.1||c.angle>18)
 for(const c of bad)issues.push(tags[c.id>>1]+' #'+c.id+' · '+Math.round(Math.abs(c.gap)*100)+' cm, '+Math.round(c.angle)+'° mismatch')
 slopes.forEach((s,i)=>{
 if(!s||s.error)return
 const k=i>>1,a=x[slots[i]],offset=x[slots[i]+1]
 const run=offset/Math.sin(a),drop=offset/Math.cos(a)
 if(bad.some(c=>{const f=c.id>>1;return f===i+6||axes[f]===k||axes[f]===2}))s.error='Recheck reference tags and tape size'
 else if(!(a>8*rad&&a<82*rad&&run>.06&&drop>.06&&run<size[k]&&drop<size[2]))s.error='Plane misses the room corner'
 else if(checks.some(c=>(c.id>>1)===i+6&&(c.position[2]>size[2]+.03||c.position[2]<size[2]-drop-.03)))s.error='Tag falls outside the slope'
 else Object.assign(s,{run:Math.round(run*100)/100,drop:Math.round(drop*100)/100,angle:Math.round(a/rad*10)/10})
 })
 return {mode:'planes',size,edge,ref,views,slopes,issues,checks,data,yaw:x[0],origin:x.slice(1,4),
 constrained:[0,1,2].map(k=>anchors.some((list,i)=>axes[i]===k&&list.length>0))}
 }
 return {fit,capture,square,tags}
})()
if(typeof module!=='undefined')module.exports=PlaneFit
