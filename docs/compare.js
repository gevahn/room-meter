const hz=f=>f>=1000?f/1000+' kHz':f+' Hz'
bands.forEach((f,i)=>{
 const b=document.createElement('button');b.textContent=hz(f);b.onclick=()=>{band=i;compare()};$('bands').append(b)
})
for(const id of ['before','after','scope','ear'])$(id).onchange=()=>{
 if(id==='scope'&&$('scope').selectedIndex)$('ear').selectedIndex=$('scope').selectedIndex-1
 if(id==='ear'&&$('scope').selectedIndex)$('scope').selectedIndex=$('ear').selectedIndex+1
 compare()
}
const delta=v=>(v>0?'+':'')+v.toFixed(1)
let inspected=null
$('refit').onchange=compare
function compare(){
 const takes=samples||state.takes
 let A=takes[$('before').selectedIndex]
 let B=takes[$('after').selectedIndex-1]
 $('empty').hidden=!!A;$('analysis').hidden=!A
 if(!A)return
 const messages=[]
 const withSlopes=g=>({...g,slopes:Room.offsets(state.g)})
 $('refitLabel').hidden=!!samples
 if(!samples&&$('refit').checked){
 const error=Room.checkSlopes(withSlopes(A.g))||(B&&Room.checkSlopes(withSlopes(B.g)))
 if(error){$('refit').checked=false;messages.push('Original geometry retained. '+error)}
 else{
 A={...A,g:withSlopes(A.g)}
 B=B&&{...B,g:withSlopes(B.g)}
 messages.push('Using the current slopes with the recorded dimensions and positions. Saved takes are unchanged.')
 }
 }
 if(samples)messages.push('Synthetic example · Left wall treated. Your saved project is unchanged.')
 if(B&&B.channels===A.channels){B=null;messages.push('Choose a different second take.')}
 if(B&&JSON.stringify([A.g.size,A.g.points,Room.offsets(A.g)])!==JSON.stringify([B.g.size,B.g.points,Room.offsets(B.g)])){B=null;messages.push('Comparison disabled. Room or microphone coordinates changed.')}
 if(B&&A.cal!==B.cal)messages.push('Different microphone calibration. Treat level changes with caution.')
 if(B&&A.device!==B.device)messages.push('Input device changed between takes.')
 if(band<2)messages.push('Low-frequency localization is especially uncertain. Check the measured bands.')
 if(A.g.cells?.length||B?.g.cells?.length)messages.push('At 2 kHz and above, fits skip speaker paths near scanned objects. Obstructed? means a possible obstruction, not measured attenuation.')
 $('caution').textContent=messages.join(' ')
 all('#bands button').forEach((b,i)=>b.classList.toggle('on',i===band))
 const scope=$('scope').selectedIndex,sel=scope?[scope-1]:[0,1,2]
 const left=solve(A.g,A.channels,band,sel),right=B&&solve(B.g,B.channels,band,sel)
 const current=left.find(x=>x.id===(inspected??selected))?.id??0
 const score=v=>Math.max(0,Math.round(v[0].fit*100))+'%'
 $('fit').textContent='Model fit '+score(left)+(B?' / '+score(right):'')
 $('ranking').replaceChildren()
 function bar(n){return '<i style="width:'+Math.max(1,Math.min(100,(n+40)*2.5))+'%"></i>'}
 left.forEach((x,i)=>{
 const y=right?.[i],button=document.createElement('button')
 button.className='rank '+(x.id===current?'chosen':'')
 const reason=x.reason||y?.reason
 button.innerHTML='<span>'+x.name+'</span><span class="bar">'+(x.reason?'':bar(x.level))+(y&&!y.reason?bar(y.level):'')+'</span><span>'+(x.reason?'—':x.level.toFixed(1)+' dB')+'</span><em>'+(reason||(y?delta(y.level-x.level)+' dB':'Fit'))+'</em>'
 button.onclick=()=>{inspected=x.id;compare();if(Room.planes(state.g).some(p=>p.id===x.id)){selected=x.id;surfaces();draw()}}
 $('ranking').append(button)
 })
 $('explain').textContent='Green shows baseline level.'+(B?' Gold shows the second take. The last column is the change. Negative means quieter.':'')+' Overlap means the arrival is too close to the direct sound or another surface. Model fit measures how much of the selected energy pattern the model explains.'
 const avg=(t,i,key)=>Room.db(sel.reduce((s,j)=>s+10**(t.channels[j][i][key]/10),0)/sel.length)
 $('response').innerHTML='<table><tr><th>Band</th><th>Response</th>'+(B?'<th>Δ</th>':'')+'<th>Late</th>'+(B?'<th>Δ</th>':'')+'</tr>'+bands.map((f,i)=>'<tr class="'+(band===i?'chosen':'')+'"><td>'+hz(f)+'</td>'+['level','late'].map(k=>'<td>'+avg(A,i,k).toFixed(1)+'</td>'+(B?'<td>'+delta(avg(B,i,k)-avg(A,i,k))+'</td>':'')).join('')+'</tr>').join('')+'</table>'
 const s=$('ear').selectedIndex,p=paths(A.g,s).find(q=>q.id===current)
 $('arrival').textContent=!p.valid?p.name+' · No first reflection reaches the mic from this speaker.':p.name+' · expected '+p.delay.toFixed(2)+' ms after direct sound. Point '+p.point.map(n=>n.toFixed(2)).join(' / ')+' m from left, front, floor.'+(p.delay>50?' Outside plot.':'')
 if(p.obstacle)$('arrival').textContent+=' Possible obstruction in the scan.'
 $('legend').innerHTML='● Baseline '+(B?'<span class="second">　● Second take</span>':'')+'　┊ Expected arrival'
 const c=$('plot').getContext('2d'),x=t=>85+t*13.7,y=d=>50-Math.min(0,Math.max(-50,d))*7
 c.clearRect(0,0,800,480);c.font='23px system-ui';c.fillStyle='#bbd5d3';c.textAlign='right'
 for(let d=0;d>=-50;d-=10){c.fillText(d,71,y(d)+7);c.fillStyle='#557075';c.fillRect(85,y(d),685,1);c.fillStyle='#bbd5d3'}
 c.textAlign='center';for(let t=0;t<=50;t+=10)c.fillText(t,x(t),435)
 c.fillText('Delay (ms)',430,472);c.fillText('dB',50,23)
 for(let [t,col] of [[A,'#69ebcc'],[B,'#ffc06d']]){
 if(!t)continue
 c.beginPath();t.channels[s][band].e.forEach((v,i)=>c.lineTo(x(i/8),y(Room.db(v))));c.strokeStyle=col;c.lineWidth=3;c.stroke()
 }
 if(p.valid&&p.delay<=50){c.fillStyle='white';for(let j=32;j<400;j+=14)c.fillRect(x(p.delay),j,3,8)}
 $('quality').replaceChildren()
 for(const t of [A,B].filter(Boolean)){
 const h=document.createElement('b');h.textContent=t.name;$('quality').append(h)
 const lines=['Peak '+t.peak.toFixed(1)+' dBFS · clock '+t.ppm+' ppm · timing residual '+t.residual.toFixed(2)+' ms','Impulse peak above tail · '+t.snr.join(' / ')+' dB (L / C / R)']
 if(!samples)lines.push((t.device||'System input')+' · '+(t.calName||'No calibration')+(t.warning?' · '+t.warning:''))
 if(t.optical)lines.push('Observed audio minus flash · '+t.optical.offsets.join(' / ')+' ms. Flash span '+t.optical.span+' ms vs 18,000 ms expected. Camera interval up to '+t.optical.frame+' ms. Includes sound travel and phone latency.')
 else if(t.attempted)lines.push('Flash check unavailable. Keep the bright screen centered throughout.')
 for(let line of lines){const p=document.createElement('p');p.textContent=line;$('quality').append(p)}
 }
}
geometry();list()

