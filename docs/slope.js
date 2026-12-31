'use strict'
// Intersect viewing rays in the vertical section normal to the chosen wall.
// A seam is a line parallel to that wall, so the two sights can be at different
// places along the seam. XR local space has Y up, unlike the acoustic model.
const SlopeScan=(()=>{
function sight(view){
 const m=view.transform.matrix,p=view.projectionMatrix
 // The center pixel need not be the camera's optical axis.
 const u=p[8]/p[0],v=p[9]/p[5]
 return {x:m[12],y:m[13],z:m[14],dx:u*m[0]+v*m[4]-m[8],dy:u*m[1]+v*m[5]-m[9],dz:u*m[2]+v*m[6]-m[10]}
}
function measure(marks){
 if(marks.length<2)return
 const [a,b]=marks,dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz)
 if(len<1.2)throw Error('Mark the base farther along the same wall, at least 1.2 m from the first point.')
 if(Math.abs(a.y-b.y)>.075)throw Error('Floor heights disagree. Aim at the floor where it meets the wall.')
 if(marks.length===2)return
 const dist=q=>(dz*(q.x-a.x)-dx*(q.z-a.z))/len,sign=Math.sign(dist(marks[2]))
 const rays=marks.slice(2).map(q=>{
 const x=sign*dist(q),y=q.y-(a.y+b.y)/2,u=sign*(dz*q.dx-dx*q.dz)/len
 if(!Number.isFinite(x+y+u+q.dy)||x<.35||y<.15||y>3)throw Error('Check floor tracking and keep the phone on the room side of the wall.')
 if(u>=-.045||Math.abs(q.dx*dx+q.dz*dz)/len>.72)throw Error('Face the wall more directly. Stay beyond the upper seam and aim toward the wall.')
 const slope=q.dy/u
 return {x,y,u,slope,height:y-x*slope}
 })
 const [low,high,second,top]=rays
 if(low.height<.35||low.height>12)throw Error('Check the lower seam and the floor marks.')
 if(!high)return
 if(Math.abs(low.x-high.x)>.35)throw Error('Keep the phone at the same distance for both marks at this spot.')
 if(!second)return
 if(Math.abs(low.x-second.x)<.7)throw Error('Change your distance from the wall by at least 0.7 m. Moving sideways won’t work.')
 const gap=Math.abs(low.height-second.height)
 if(gap>.10)throw Error('Lower seam estimates differ by '+Math.round(gap*100)+' cm. Re-aim or redo the floor marks.')
 if(!top)return
 if(Math.abs(second.x-top.x)>.35)throw Error('Stay at the second spot while aiming at the upper seam.')
 const angle=Math.abs(Math.atan(high.slope)-Math.atan(top.slope))*180/Math.PI
 if(angle<10)throw Error('Viewing angles are too similar. Undo both marks at spot 2 and change distance more.')
 const run=(top.height-high.height)/(high.slope-top.slope)
 const height=high.height+high.slope*run,drop=height-(low.height+second.height)/2
 if(!Number.isFinite(run+drop)||run<.02||run>=Math.min(high.x,top.x)||drop<.02||height<1||height>25)throw Error('The seams did not intersect above the wall. Check the two edges and try again.')
 const round=x=>Math.round(x*100)/100
 return {run:round(run),drop:round(drop),height:round(height),gap:round(gap),angle:Math.round(angle)}
}
return {sight,measure}
})()
if(typeof module!=='undefined')module.exports=SlopeScan
