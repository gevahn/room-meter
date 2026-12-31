'use strict'
const Tape=(()=>{
const axes=['Width','Depth','Height']
function edges(g){
 const [w,d,h]=g.size,s=g.slopes||[]
 const corners=[[0,0,0],[w,0,0],[w,d,0],[0,d,0]]
 const sides=['Front','Right','Rear','Left']
 const lines=corners.map((a,i)=>({a,b:corners[(i+1)%4],axis:i%2,length:g.size[i%2],name:sides[i]+' floor edge'}))
 corners.forEach((a,i)=>{
 const drop=Math.max(s[a[0]?1:0]?.[1]||0,s[a[1]?3:2]?.[1]||0)
 const length=h-drop
 const name=['Front left','Front right','Rear right','Rear left'][i]+(drop?' to slope':' to ceiling')
 lines.push({a,b:[a[0],a[1],length],length,axis:2,name})
 })
 return lines
}
// Independent least squares on observed axes. The through-origin fit across
// all references fills missing axes only when the user requests uniform scale.
function calibrate(g,values,infer=true){
 const refs=edges(g).map((e,i)=>({...e,i,tape:values[i]})).filter(e=>e.tape!=null)
 if(refs.some(e=>!Number.isFinite(e.tape)||e.tape<=0||e.tape>25))throw Error('Enter a length in meters between 0 and 25.')
 const factor=list=>list.reduce((a,e)=>a+e.tape*e.length,0)/list.reduce((a,e)=>a+e.length**2,0)
 const known=axes.map((_,i)=>refs.filter(e=>e.axis===i))
 const scale=known.map(items=>items.length?factor(items):infer&&refs.length?factor(refs):1)
 const conflict=known.findIndex(items=>items.some(a=>items.some(b=>Math.abs(a.tape/a.length-b.tape/b.length)>Math.max(.02*scale[a.axis],.03/Math.min(a.length,b.length)))))
 const mult=(x,i)=>Math.round(x*scale[i]*100)/100
 const next={size:g.size.map(mult),points:g.points.map(p=>p.map(mult)),slopes:(g.slopes||[null,null,null,null]).map((s,i)=>s&&[mult(s[0],i>>1),mult(s[1],2)])}
 if(g.cells){next.cells=g.cells.slice();next.grid=g.grid}
 return {refs,scale,known,conflict,next}
}
function hit(lines,x,y,radius){
 let best=-1
 lines.forEach(([a,b],i)=>{
 const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy||1)))
 const gap=Math.hypot(x-a[0]-dx*t,y-a[1]-dy*t)
 if(gap<radius){best=i;radius=gap}
 })
 return best
}
return {edges,calibrate,hit,axes}
})()
if(typeof module!=='undefined')module.exports=Tape

