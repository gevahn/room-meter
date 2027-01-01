function demonstration(room){
 const g={size:[3.6,5.2,2.5],points:[[.55,.6,.88],[1.8,.68,.52],[3.05,.65,.88],[1.72,3.1,1.05]],slopes:[[.45,.45],[.45,.45],null,null]}
 const offsets=[[0,0,0],[0,0,0],[.24,0,0],[-.22,0,0],[0,.27,0],[0,-.27,0],[0,0,.15],[0,0,-.12]]
 return offsets.map((off,i)=>{
  const geom=structuredClone(g)
  geom.points[3]=g.points[3].map((x,k)=>x+off[k])
  const impulses=[0,1,2].map(s=>{
   const ir=new Float64Array(32768),a=1/Inverse.dist(geom.points[s],geom.points[3])
   ir[480]=a
   for(const p of room.paths(geom,s))if(p.valid){
    const n=480+p.delay*48,k=Math.floor(n),b=a*Math.sqrt(p.gain)*[.31,.27,.82,.23,.60,.26,.17,.12][p.id]
    ir[k]+=b*(1-n+k);ir[k+1]+=b*(n-k)
   }
   return Inverse.pack(ir)
  })
  return {name:['Origin','Repeat','Right','Left','Back','Forward','High','Low'][i],g:geom,series:'Synthetic',impulses,device:'USB demo',snr:[70,70,70],peak:-12,residual:0,cal:'demo',ppm:0}
 })
}

const Study=(()=>{
 const api=Inverse,plan=[['Reference',0,0,0],['Repeat',0,0,0],['Left 20 cm',-.2,0,0],['Right 20 cm',.2,0,0],['Up 10 cm',0,0,.1],['Down 10 cm',0,0,-.1],['Forward 20 cm',0,-.2,0],['Back 20 cm',0,.2,0],['Custom • current Room mic']]
 let example=null,group=[],entries=[],active=[],dropped=new Set(),series=[],identity='',speaker=0,range=2,focus=500,trial=null
 const cache=new WeakMap(),pos=p=>p.map(x=>x.toFixed(2)).join(' / ')+' m',fmt=x=>(x>=0?'+':'')+x.toFixed(1),el=(tag,t,cls='')=>{const v=document.createElement(tag);v.textContent=t;v.className=cls;return v}
 const signature=t=>JSON.stringify([t.g.size,t.g.points.slice(0,3),Room.offsets(t.g),t.device,t.cal,t.materials,t.setup||'']),seriesName=t=>String(t.series||'Baseline')
 const source=()=>example||state.takes.filter(t=>t.impulses)
 const get=(t,s)=>{
  if(!cache.has(t))cache.set(t,[])
  const a=cache.get(t)
  return a[s]??=api.response(t,s)
 }
 const anchor=()=>state.studyOrigin||state.g.points[3]
 const stepPos=i=>i===8?state.g.points[3].slice():anchor().map((x,k)=>+(x+plan[i][k+1]).toFixed(4))
 const batch=()=>$('series').value.trim()||'Baseline'
 function planInfo(){
  const i=$('step').selectedIndex,p=stepPos(i),g={...state.g,points:[...state.g.points.slice(0,3),p]}
  const valid=validGeometry(g)&&g.points.slice(0,3).every(a=>api.dist(a,p)>=.25)
  $('coord').textContent=(valid?'Move the mic to ':'Outside usable geometry · ')+pos(p)+' from left wall, front wall and floor. Origin '+pos(anchor())+'.'
  $('prepare').disabled=!valid
  const done=state.takes.filter(t=>t.impulses&&seriesName(t)===batch()&&JSON.stringify([t.g.size,t.g.points.slice(0,3),Room.offsets(t.g)])===JSON.stringify([g.size,g.points.slice(0,3),Room.offsets(g)]))
  $('progressStudy').replaceChildren()
  plan.slice(0,8).forEach(([label],j)=>{
   const b=el('button',label)
   if(done.filter(t=>api.dist(t.g.points[3],stepPos(j))<.005).length>=(j===1?2:1)){b.className='studied';b.textContent='✓ '+label}
   b.onclick=()=>{$('step').selectedIndex=j;planInfo()};$('progressStudy').append(b)
  })
 }
 options($('step'),plan.map(p=>p[0]))
 $('anchor').onclick=()=>{state.studyOrigin=state.g.points[3].slice();persist();planInfo()}
 $('step').onchange=planInfo;$('series').oninput=planInfo
 $('prepare').onclick=()=>{
  if(!state.custom)return notice('Set or import your measured room geometry first.')
  state.studyOrigin??=anchor().slice()
  const i=$('step').selectedIndex
  state.g.points[3]=stepPos(i)
  $('captureSeries').value=batch();$('take').value=plan[i][0];identity=batch()
  persist();geometry();tab('measure')
 }
 function target(){if(!$('avrSettings').value)$('avrSettings').value=state.studySettings||'';$('targetMic').textContent='Mic · '+pos(state.g.points[3])+' from left, front and floor. Confirm actual position before recording.'}
 $('studyExample').onclick=()=>{example=example?null:demonstration(Room);identity='';dropped.clear();show()}
 function show(){
  $('planBox').hidden=!!example
  $('studyExample').textContent=example?'Exit synthetic data':'Try synthetic data'
  planInfo()
  series=[...new Set(source().map(seriesName))]
  $('studyEmpty').hidden=series.length>0;$('studyBody').hidden=!series.length
  if(!series.length)return
  options($('seriesPick'),series);$('seriesPick').selectedIndex=series.includes(identity)?series.indexOf(identity):series.length-1
  refresh()
 }
 function refresh(){
  identity=series[$('seriesPick').selectedIndex]
  group=source().filter(t=>seriesName(t)===identity)
  speaker=$('invSpeaker').selectedIndex;range=$('invRange').selectedIndex
  $('included').replaceChildren()
  group.forEach(t=>{
   const l=el('label','', 'check'),b=el('input','');b.type='checkbox';b.checked=!dropped.has(t)
   b.onchange=()=>{if(b.checked)dropped.delete(t);else dropped.add(t);refresh()}
   l.append(b,document.createTextNode(t.name+' · '+pos(t.g.points[3])));$('included').append(l)
  })
  const before=entries[$('invTake').selectedIndex]?.t,after=source()[$('invCompare').selectedIndex-1]
  entries=group.filter(t=>!dropped.has(t)).map(t=>({t,g:t.g,h:get(t,speaker)}))
  const ref=entries[0],warnings=[]
  $('qualityStudy').textContent=''
  if(ref?.t?.setup)warnings.push('Receiver · '+ref.t.setup)
  if(example)warnings.push('Synthetic example · Known first reflections only. No real measurements.')
  for(const id of ['effects','where','fitStudy','validation','trials','issues','checks','readout','curveInfo'])$(id).replaceChildren()
  options($('invTake'),entries.map(x=>x.t.name))
  $('invTake').selectedIndex=Math.max(0,entries.findIndex(x=>x.t===before))
  options($('invCompare'),['No overlay',...source().map(t=>seriesName(t)+' · '+t.name)])
  $('invCompare').selectedIndex=after?source().indexOf(after)+1:0
  $('invGraph').getContext('2d').clearRect(0,0,1100,545)
  $('traceDown').disabled=$('irDown').disabled=!ref
  trial=null
  if(!ref){$('qualityStudy').textContent='Include a take to start.';active=[];return}
  const faces=Room.planes(ref.g),prev=$('invFace').selectedIndex
  options($('invFace'),faces.map(p=>p.name));$('invFace').selectedIndex=prev>=0&&prev<faces.length?prev:2
  const compatible=entries.filter(q=>signature(q.t)===signature(ref.t))
  if(compatible.length<entries.length)warnings.push('Setup mismatch. Exclude takes with different geometry, input, calibration or materials. Use a separate series for changed speakers.')
  active=[]
  let repeat=null
  for(const q of compatible){
   const same=active.find(x=>api.dist(q.g.points[3],x.g.points[3])<.015)
   if(same){
    const [lo,hi]=api.bands[range],err=api.rms(q.h.freq.slice(lo-100,hi-100).map((x,i)=>x-same.h.freq[i+lo-100]))
    repeat=Math.max(repeat||0,err)
   }else active.push(q)
  }
  const weak=compatible.some(({t})=>t.snr[speaker]<40||t.peak> -1||t.residual>.8||/processing enabled/i.test(t.warning||''))
  const unverified=compatible.some(({t})=>t.warning)
  if(unverified)warnings.push('Review USB routing and processing warnings on Compare. Confirm the correct mic before trusting comparisons.')
  if(!ref.t.cal||ref.t.cal==='[]')warnings.push('No calibration file. Levels are relative.')
  if(weak)warnings.push('Quality gate failed. Check input processing, clipping margin, noise and clock stability.')
  if(repeat===null||repeat>1.5)warnings.push(repeat===null?'Repeat one position without moving the mic.':'Repeat differs by over 1.5 dB RMS. Check volume, noise and mic placement.')
  const extent=Math.max(...active.flatMap(a=>active.map(b=>api.dist(a.g.points[3],b.g.points[3]))))
  if(active.length<4||extent<.25)warnings.push('Use four or more distinct mic locations spanning at least 25 cm.')
  $('qualityStudy').append(el('b',active.length+(active.length===1?' position · ':' positions · ')+(repeat===null?'No repeat':'Worst repeat '+repeat.toFixed(2)+' dB RMS')+' · '+labels[speaker]))
  if(warnings.length)$('qualityStudy').append(el('p',warnings.join(' ')))
  if(active.length>=4&&extent>=.25&&repeat!==null&&repeat<=1.5&&!weak&&compatible.length===entries.length){
   trial=api.infer(active,speaker,range)
   results(faces)
  }else $('validation').textContent='Waiting for a consistent series. The traces below remain available for inspection.'
  trace()
 }
 function results(faces){
  const t=trial
  $('fitStudy').textContent=t.pass?'Validated for this series':'Inconclusive'
  $('validation').textContent='Withheld position error '+(t.err*100).toFixed(0)+'% vs '+(t.base*100).toFixed(0)+'% direct only. Better at '+t.wins+' of '+active.length+' positions. '+(t.pass?'Inspect supported paths before testing changes.':'First reflections do not reliably predict these measurements. No placement recommendation.')
  const sorted=[...t.effects].sort((a,b)=>b.impact-a.impact)
  for(const e of sorted){
   const b=el('button',faces[e.j].name+' · '+(e.ok?'Supported · '+e.support+'/'+active.length+' checks':'Unresolved'),e.ok?'evGood':'')
   b.onclick=()=>{$('invFace').selectedIndex=e.j;trace()};$('effects').append(b)
  }
  if(!t.pass){$('trials').textContent='Compare a temporary change at the same positions. Room modes and late reflections can dominate this band.';return}
  const search=api.search(t)
  for(const kind of ['Speaker','Surface']){
   const v=search.find(a=>a.stable&&(kind==='Speaker'?a.j==null:a.j!=null))
   if(!v){$('trials').append(el('p',kind+' · No stable improvement across the measured positions.'));continue}
   const label=kind==='Surface'?'Test absorption on '+faces[v.j].name.toLowerCase():['Move '+labels[speaker]+' speaker',v.dx?Math.abs(v.dx*100)+' cm '+(v.dx>0?'right':'left'):'',v.dy?Math.abs(v.dy*100)+' cm '+(v.dy>0?'toward seats':'toward screen'):''].filter(Boolean).join(' ')
   const button=el('button',label,'evGood')
   button.onclick=()=>{if(v.j!=null){$('invFace').selectedIndex=v.j;trace()}else{
    const p=active[0].g.points[speaker].slice();p[0]+=v.dx;p[1]+=v.dy
    $('trialPoint').textContent='Proposed speaker from left, front and floor · '+pos(p)+'. Check physical clearance and imaging.'
   }}
   $('trials').append(button,el('p','Modeled response variation '+v.ref.toFixed(1)+' → '+v.test.toFixed(1)+' dB RMS. Largest modeled worsening '+Math.max(0,v.risk).toFixed(1)+' dB.'))
  }
  $('trials').append(el('p','Test one change at a time, then repeat the same mic positions in a new series. Keep the original settings for comparison.'))
  const p=el('p','');p.id='trialPoint';$('trials').append(p)
 }
 function trace(){
  const row=entries[$('invTake').selectedIndex];if(!row)return
  const b=source()[$('invCompare').selectedIndex-1],other=b&&get(b,speaker),face=$('invFace').selectedIndex
  const p=Room.paths(row.g,speaker)[face]||Room.paths(row.g,speaker)[0],e=trial?.effects[face]
  const cancellation=p.valid&&p.delay>0?500/p.delay:Infinity
  $('where').textContent=p.valid?p.name+' · '+pos(p.point)+' from left, front and floor · +'+p.delay.toFixed(2)+' ms · first cancellation '+Math.round(cancellation)+' Hz. '+(e?.ok?'Effective pressure weight '+e.v.toFixed(2)+' ± '+e.spread.toFixed(2)+' across refits.':'Geometry only. This surface is unconfirmed.'):'No specular path at this position.'
  const points=active.map(a=>Room.paths(a.g,speaker)[face]).filter(x=>x?.valid)
  if(points.length>1){
   const spans=[0,1,2].map(j=>points.map(q=>q.point[j])).map(v=>[Math.min(...v),Math.max(...v)])
   const axes=spans.map(([l,h],i)=>h-l>.005?['From left','From front','Height'][i]+' '+l.toFixed(2)+'–'+h.toFixed(2)+' m':'').filter(Boolean)
   if(axes.length)$('where').append(el('span','Geometric reflection span across '+points.length+' positions · '+axes.join(' · ')+'. Allow for measurement error.'))
  }
  const oct=[24,12,6][$('invSmooth').selectedIndex]
  const levels=h=>oct===12?h.freq:Array.from({length:901},(_,i)=>h.level(i+100,oct))
  const curves=active.map(x=>levels(x.h)),a=levels(row.h),z=other&&levels(other)
  const c=$('invGraph').getContext('2d'),x=i=>72+i*1.105
  let lo=Infinity,hi=-Infinity
  for(const v of [...curves,a,z].filter(Boolean)){lo=Math.min(lo,...v);hi=Math.max(hi,...v)}
  hi=Math.ceil(hi/5)*5+2;lo=Math.floor(lo/5)*5-2
  const y=v=>12+(hi-v)*245/(hi-lo)
  const mobile=c.canvas.clientWidth<600;c.canvas.height=mobile?545:310;c.canvas.style.aspectRatio='1100/'+c.canvas.height;c.scale(1,c.canvas.height/310);c.clearRect(0,0,1100,310);c.font=mobile?'23px system-ui':'18px system-ui';c.textAlign='right';c.fillStyle='#accacd'
  for(let d=Math.ceil(lo/5)*5;d<hi;d+=hi-lo>50?10:5){c.fillText(d,62,y(d)+6,62);c.fillStyle='#35555e';c.fillRect(72,y(d),994,1);c.fillStyle='#accacd'}
  c.textAlign='center';for(let i=0;i<=900;i+=mobile?200:100)c.fillText(i+100,x(i),286,95)
  c.beginPath()
  for(let i=0;i<=900;i++)c.lineTo(x(i),y(Math.max(...curves.map(q=>q[i]))))
  for(let i=900;i>=0;i--)c.lineTo(x(i),y(Math.min(...curves.map(q=>q[i]))))
  c.fillStyle='#8ac7e644';c.fill()
  if(cancellation>0)for(let k=1;k*cancellation<=1000;k+=2)if(k*cancellation>=100){c.fillStyle='#dcb3ff';for(let v=14;v<255;v+=10)c.fillRect(x(k*cancellation-100),v,2,5)}
  for(const [curve,color]of [[a,'#7ff8d1'],[z,'#ffbf64']])if(curve){c.beginPath();curve.forEach((v,i)=>c.lineTo(x(i),y(v)));c.strokeStyle=color;c.lineWidth=2.6;c.stroke()}
  c.fillStyle='white';c.fillRect(x(focus-100),10,1.5,249)
  const index=focus-100
  $('readout').textContent=focus+' Hz · '+a[index].toFixed(1)+' dB'+(z?' · Δ '+fmt(z[index]-a[index])+' dB':'')
  $('curveInfo').textContent='Relative level · Tap the plot. Purple lines show single-reflection estimates. '+(b&&signature(row.t)!==signature(b)?'Setup differs between traces. Check volume, calibration and geometry.':'')
  const issues=$('issues');issues.replaceChildren()
  const avg=(h,l,r)=>Room.db(api.mean(h.freq.slice(l-100,r-100).map(v=>10**(v/10))))
  for(const [l,r]of [[136,153],[500,576]]){
   const measure=h=>l===136?h.level(144,6)-(h.level(120,6)+h.level(170,6))/2:avg(h,l,r)-(avg(h,400,500)+avg(h,576,676))/2
   const vals=active.map(t=>measure(t.h))
   issues.append(el('b',(l===136?'144 Hz':'500–575 Hz')+' · '+fmt(measure(row.h))+' dB'),el('p','Across positions '+fmt(Math.min(...vals))+' to '+fmt(Math.max(...vals))+' dB.'+(other?' Overlay '+fmt(measure(other))+' dB.':'')))
  }
  const dips=[]
  for(let i=30;i<=870;i++){
   const v=(a[i-30]+a[i+30])*.5-a[i]
   if(v>=4&&a[i]===Math.min(...a.slice(i-12,i+13)))dips.push([i+100,v])
  }
  for(const [f,d]of dips.sort((a,b)=>b[1]-a[1]).slice(0,3)){
   const btn=el('button',f+' Hz · −'+d.toFixed(1)+' dB');btn.onclick=()=>{focus=f;trace()};issues.append(btn)
  }
  issues.append(el('p','Band levels are relative to neighboring bands. Narrow dips compare with ±30 Hz. A dip alone cannot identify its cause.'))
  const q=row.t
  $('checks').replaceChildren(el('b',pos(q.g.points[3])),el('p',String(q.device||'Unknown')+' · '+(q.calName||'No calibration name')+' · '+q.snr[speaker]+' dB peak above tail · '+q.peak.toFixed(1)+' dBFS peak · '+q.ppm+' ppm · '+q.residual.toFixed(2)+' ms timing residual. '+(q.warning||'')))
  if(q.channels){
   const table=document.createElement('table')
   const header=table.insertRow()
   for(const text of ['Band','T20','Overlay','Late / early'])header.append(el('th',text))
   Room.bands.forEach((f,k)=>{
    const line=table.insertRow(),a=q.channels[speaker][k],value=t=>Number.isFinite(t?.decay?.ms)?t.decay.ms+' ms':'—'
    for(const v of [hz(f),value(a),value(b?.channels?.[speaker][k]),a.late.toFixed(1)+' dB'])line.insertCell().textContent=v
   })
   $('checks').append(table,el('p','T20 extrapolates a 60 dB decay from −5 to −25 dB. A dash means insufficient clean decay, an irregular slope or no overlay. Late / early compares energy at 50–400 ms with the earlier response.'))
  }
  $('traceDown').onclick=()=>download('response.csv','Hz,level_dB'+(z?',overlay_dB,change_dB':'')+'\n'+a.map((v,i)=>[i+100,v,...(z?[z[i],z[i]-v]:[])].join(',')).join('\n'),'text/csv')
  $('irDown').onclick=()=>{
   const a=row.h.ir,buf=new ArrayBuffer(44+a.length*4),v=new DataView(buf)
   const tag=(i,t)=>[...t].forEach((x,k)=>v.setUint8(i+k,x.charCodeAt(0)))
   tag(0,'RIFF');tag(8,'WAVEfmt ');tag(36,'data')
   for(const [i,x]of [[4,buf.byteLength-8],[16,16],[24,48000],[28,192000],[40,buf.byteLength-44]])v.setUint32(i,x,true)
   for(const [i,x]of [[20,3],[22,1],[32,4],[34,32]])v.setUint16(i,x,true)
   a.forEach((x,i)=>v.setFloat32(44+4*i,x,true))
   download('impulse.wav',buf,'audio/wav')
  }
 }
 function download(name,data,type){
  const a=el('a','');a.href=URL.createObjectURL(new Blob([data],{type}));a.download=labels[speaker]+'-'+name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
 }
 for(const id of ['seriesPick','invSpeaker','invRange'])$(id).onchange=refresh
 for(const id of ['invTake','invCompare','invFace','invSmooth'])$(id).onchange=trace
 $('invGraph').onclick=e=>{focus=Math.min(1000,Math.max(100,100+Math.round((e.offsetX*1100/e.currentTarget.clientWidth-72)/1.105)));trace()}
 window.addEventListener('resize',()=>{if(!$('study').hidden&&entries.length)trace()})
 return {show,target}
})()
