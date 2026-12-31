'use strict'
const TapeUI=(()=>{
 const el=id=>document.getElementById(id),modal=el('tape'),map=el('tapeMap')
 const edge=el('tapeEdge'),value=el('tapeValue'),apply=el('tapeApply')
 const lines=(g,project)=>Tape.edges(g).map(e=>[project(e.a),project(e.b)])
 function pick(canvas,segments,e){
 const r=canvas.getBoundingClientRect(),k=canvas.width/r.width
 return Tape.hit(segments,(e.clientX-r.left)*k,(e.clientY-r.top)*canvas.height/r.height,17*k)
 }
 function bind(canvas,g,project,button){
 const segments=lines(g,project)
 canvas.onpointerup=e=>{
 const start=canvas._tapeStart
 if(!start||Math.hypot(start[0]-e.clientX,start[1]-e.clientY)>7||button.disabled)return
 const i=pick(canvas,segments,e)
 if(i>=0)button.onclick(i)
 }
 if(!canvas._tapeBound){
 canvas.addEventListener('pointerdown',e=>canvas._tapeStart=[e.clientX,e.clientY])
 canvas._tapeBound=true
 }
 }
 function open(g,callback,initial=0){
 const base=structuredClone(g),edges=Tape.edges(base),values=Array(8).fill(null)
 const c=map.getContext('2d')
 let segments,accepted
 edge.replaceChildren(...edges.map((e,i)=>new Option(e.name,i)))
 el('inferScale').checked=true
 function render(geometry){
 const [w,d,h]=geometry.size
 const k=Math.min(640/(w+.55*d),330/(.16*w+.47*d+.83*h))
 const project=([x,y,z])=>[380+k*(x-w/2+.55*(y-d/2)),224+k*(-.16*(x-w/2)+.47*(y-d/2)-.83*(z-h/2))]
 segments=lines(geometry,project)
 c.clearRect(0,0,map.width,map.height)
 for(const f of Room.mesh(geometry).faces){
 c.beginPath();for(const p of f.pts)c.lineTo(...project(p));c.closePath()
 c.lineWidth=2;c.strokeStyle='#739096';c.stroke();c.fillStyle=f.id===4?'#2c5963':'#7ab8b20e';c.fill()
 }
 c.lineCap='round'
 const focus=edge.selectedIndex
 for(const i of [...segments.keys(),focus]){
 const [a,b]=segments[i],active=i===focus
 c.lineWidth=active?10:5;c.strokeStyle=active?'#ffcb75':values[i]!=null?'#66f3ca':'#a2bdc6'
 c.beginPath();c.moveTo(...a);c.lineTo(...b);c.stroke()
 const x=(a[0]+b[0])/2,y=(a[1]+b[1])/2
 c.beginPath();c.arc(x,y,active?15:9,0,7);c.fillStyle=c.strokeStyle;c.fill()
 }
 const [a,b]=segments[0],x=(a[0]+b[0])/2,y=(a[1]+b[1])/2
 c.font='bold 23px system-ui';c.textAlign='center';c.fillStyle='#0d2b33';c.fillRect(x-53,y-51,106,32);c.fillStyle='white';c.fillText('FRONT',x,y-27)
 }
 function choose(i){
 edge.selectedIndex=i;value.value=values[i]??'';value.placeholder=edges[i].length.toFixed(2)
 el('tapePrompt').textContent='Model '+edges[i].length.toFixed(2)+' m · '+(i<4?'Measure corner to corner along the floor.':'Measure straight up from the floor to the first seam.')
 update()
 }
 function update(){
 const elRefs=el('refs');elRefs.replaceChildren()
 const status=el('tapeAlert')
 const invalid=!value.validity.valid
 const result=Tape.calibrate(base,values,el('inferScale').checked)
 const {refs,scale,conflict,known,next}=result
 let problem=invalid?'Enter a positive measurement up to 25 m.':conflict>=0?'The '+Tape.axes[conflict].toLowerCase()+' measurements disagree. Check the endpoints or remove one before applying.':!validGeometry(next)?'Check the measurements. A dimension or position is out of bounds.':''
 for(const r of refs){
 const row=document.createElement('div'),label=document.createElement('button'),remove=document.createElement('button')
 row.className='line';label.textContent=r.name+' · '+r.tape+' m'
 label.onclick=()=>choose(r.i)
 remove.textContent='Remove';remove.onclick=()=>{values[r.i]=null;choose(r.i)}
 row.append(label,remove);elRefs.append(row)
 }
 el('scaled').replaceChildren()
 Tape.axes.forEach((name,i)=>{
 const row=document.createElement('div');row.className='line'
 const type=known[i].length?'Measured':refs.length&&el('inferScale').checked?'Inferred':'Unchanged'
 row.innerHTML='<b>'+name+'</b><span>'+base.size[i].toFixed(2)+' → '+next.size[i].toFixed(2)+' m</span><em>'+type+'</em>'
 el('scaled').append(row)
 })
 const observed=scale.filter((_,i)=>known[i].length)
 status.textContent=problem||(refs.length&&scale.some(x=>Math.abs(1-x)>.15)?'Large correction. Verify the selected edge and units.':Math.max(...observed)/Math.min(...observed)>1.02?'Scale varies by direction. Consider measuring the remaining axis or leaving it unchanged.':'')
 accepted=result
 apply.disabled=!!problem||!refs.length
 render(validGeometry(next)?next:base)
 }
 value.oninput=()=>{values[edge.selectedIndex]=value.value&&value.validity.valid?+value.value:null;update()}
 edge.onchange=()=>choose(edge.selectedIndex)
 map.onclick=e=>{const i=pick(map,segments,e);if(i>=0)choose(i)}
 el('inferScale').onchange=update
 el('tapeReset').onclick=()=>{values.fill(null);choose(0)}
 el('tapeCancel').onclick=()=>modal.close()
 apply.onclick=()=>{if(!apply.disabled){callback(accepted.next,accepted.scale);modal.close()}}
 modal.onclose=()=>{
 for(const id of ['tapeReset','tapeCancel','tapeApply','tapeMap'])el(id).onclick=null
 value.oninput=edge.onchange=el('inferScale').onchange=modal.onclose=null
 el('refs').replaceChildren()
 }
 choose(Number.isInteger(initial)?initial:0)
 modal.showModal();modal.scrollTop=0
 }
 return {bind,open}
})()

