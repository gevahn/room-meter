'use strict'
const PrintSize=(()=>{
 const key='room-print-mm'
 const valid=a=>Array.isArray(a)&&a.length===2&&a.every(n=>Number.isFinite(n)&&n>=35&&n<=200)
 const preset=new URLSearchParams(location.search).get('tagMm')?.split(',').map(Number)
 let mm=valid(preset)?preset:null
 if(!mm)try{const saved=JSON.parse(localStorage.getItem(key));if(valid(saved))mm=saved}catch{}
 const fields={}
 for(const prefix of ['tag','drift']){
 const root=$(prefix+'Print'),row=document.createElement('div')
 row.className='line'
 const note=document.createElement('p')
 note.textContent='Black border as printed, with the page upright. Keep width and height in this order when mounting sideways.'
 fields[prefix]=['Width','Height'].map(axis=>{
 const label=document.createElement('label'),input=document.createElement('input')
 label.textContent=axis+' (mm)'
 Object.assign(input,{id:prefix+axis,type:'number',min:35,max:200,step:.01,inputMode:'decimal',required:true})
 label.append(input);row.append(label);return input
 })
 root.append(note,row)
 }
 function fill(prefix){
 const prior=state.tagSurvey?.edge
 const pair=(Array.isArray(prior)?prior:[prior,prior]).map(v=>Math.round(v*100000)/100)
 const values=mm||(valid(pair)?pair:[96,96])
 fields[prefix].forEach((x,i)=>x.value=values[i])
 }
 function read(prefix){
 const inputs=fields[prefix]
 if(inputs.some(x=>!x.reportValidity()))return null
 mm=inputs.map(x=>x.valueAsNumber)
 try{localStorage.setItem(key,JSON.stringify(mm))}catch{}
 return mm.map(x=>x/1000)
 }
 return {fill,read}
})()
