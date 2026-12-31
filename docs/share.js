'use strict'
const FullExport=(()=>{
 let current=null
 // Keep the dense scan outside localStorage and outside individual takes.
 async function archive(value){
 const db=await new Promise((resolve,reject)=>{
 const req=indexedDB.open('room-scan',1)
 req.onupgradeneeded=()=>req.result.createObjectStore('latest')
 req.onsuccess=()=>resolve(req.result)
 req.onerror=()=>reject(req.error)
 })
 try{
 return await new Promise((resolve,reject)=>{
 const tx=db.transaction('latest',value===undefined?'readonly':'readwrite')
 const store=tx.objectStore('latest')
 const req=value===undefined?store.get(1):value?store.put(value,1):store.delete(1)
 tx.oncomplete=()=>resolve(req.result)
 tx.onabort=()=>reject(tx.error)
 })
 }finally{db.close()}
 }
 function describe(){
 $('shareInfo').textContent=current?'Includes '+current.scan.cloud.length.toLocaleString()+' scan points, '+(current.scan.replay?'time-indexed depth and camera poses, ':'')+'positions, colors, calibration and all measured summaries. No images or audio.':'Includes all saved project data. No full scan is available for this project.'
 }
 async function retain(scan){
 current=scan?{id:crypto.randomUUID(),scan}:null
 state.scanId=current?.id
 describe()
 try{await archive(current);return true}
 catch{
 $('shareInfo').textContent='Scan storage unavailable. Export before leaving this page.'
 return false
 }
 }
 function download(file){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(file);a.download=file.name;a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),60000)
 }
 async function send(share,scan=current?.scan,status=$('shareStatus')){
 try{
 const body=JSON.stringify({...state,scanId:undefined,fullExport:{version:document.title,created:new Date().toISOString(),scan:scan||null}})
 const name='RoomMeter-full-'+new Date().toISOString().replace(/[:.]/g,'-')
 const file=new File([body],name+'.json',{type:'application/json'})
 if(share&&navigator.share&&navigator.canShare){
 // Some Android share sheets allow plain text attachments but reject JSON.
 for(const f of [file,new File([file],name+'.txt',{type:'text/plain'})]){
 const payload={files:[f]}
 try{
 if(!navigator.canShare(payload))continue
 await navigator.share(payload);status.textContent='Shared '+f.name;return}
 catch(e){if(e.name==='AbortError'){status.textContent='Sharing canceled.';return}}
 }
 }
 download(file)
 status.textContent=(share?'File sharing unavailable. Attach the download manually. ':'')+file.name+' · '+(file.size/1e6).toFixed(2)+' MB'
 }catch{status.textContent='Could not create the export. Try again with more free memory.'}
 }
 async function load(){
 $('save').disabled=$('share').disabled=true
 try{
 if(state.scanId){
 const stored=await archive()
 if(stored?.id===state.scanId)current=stored
 }
 }catch{}
 describe()
 $('save').disabled=$('share').disabled=false
 }
 $('share').onclick=()=>send(true)
 $('save').onclick=()=>send(false)
 load()
 return {retain,send}
})()
