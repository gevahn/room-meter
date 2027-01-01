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
 $('refitOptions').hidden=!current?.scan?.ref?.origin||!current.scan.cloud?.length
 $('boxDims').textContent=state.g.size.join(' × ')+' m'
 $('shareInfo').textContent=current?'Includes '+current.scan.cloud.length.toLocaleString()+' scan points, '+(current.scan.photo?'photo poses and tag measurements, ':current.scan.replay?'time-indexed depth and camera poses, ':'')+'calibration and all measured summaries. Includes measured impulses when available. No images or raw mic recordings.':'Includes all saved project data. No full scan is available for this project.'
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
 const header='RoomMeter gzip base64 v1\n'
 async function unpack(file){
 let blob=file
 const start=new Uint8Array(await file.slice(0,header.length).arrayBuffer())
 if(new TextDecoder().decode(start)===header){
 const bytes=atob(await file.slice(header.length).text())
 blob=new Blob([Uint8Array.from(bytes,c=>c.charCodeAt(0))])
 }else if(start[0]!==31||start[1]!==139)return JSON.parse(await file.text())
 const stream=blob.stream().pipeThrough(new DecompressionStream('gzip'))
 const reader=stream.getReader(),parts=[]
 let size=0
 while(true){
 const {done,value}=await reader.read()
 if(done)break
 if((size+=value.length)>256*1024*1024){await reader.cancel();throw Error('Project too large')}
 parts.push(value)
 }
 return JSON.parse(await new Blob(parts).text())
 }
 async function send(share,scan=current?.scan,status=$('shareStatus')){
 try{
 status.textContent='Compressing export…'
 const body=JSON.stringify({...state,scanId:undefined,fullExport:{version:document.title,created:new Date().toISOString(),scan:scan||null}})
 const name='RoomMeter-full-'+new Date().toISOString().replace(/[:.]/g,'-')
 const zipped=typeof CompressionStream!=='undefined'
 const blob=zipped?await new Response(new Blob([body]).stream().pipeThrough(new CompressionStream('gzip'))).blob():new Blob([body])
 const file=new File([blob],name+(zipped?'.json.gz':'.json'),{type:zipped?'application/gzip':'application/json'})
 const size=f=>(f.size/1e6).toFixed(2)+' MB'
 status.textContent=size(file)+' · '+(zipped?'gzip':'JSON')
 if(share&&navigator.share&&navigator.canShare){
 // Some Android share sheets allow plain text attachments but reject JSON.
 for(let attempt=0;attempt<2;attempt++){
 const f=!attempt?file:new File(zipped?[header,ScanLog.encode(new Uint8Array(await blob.arrayBuffer()))]:[body],name+'.txt',{type:'text/plain'})
 const payload={files:[f]}
 try{
 if(!navigator.canShare(payload))continue
 await navigator.share(payload);status.textContent='Shared '+f.name+' · '+size(f);return}
 catch(e){if(e.name==='AbortError'){status.textContent='Sharing canceled.';return}}
 }
 }
 download(file)
 status.textContent=(share?'File sharing unavailable. Attach the download manually. ':'')+file.name+' · '+(file.size/1e6).toFixed(2)+' MB'
 }catch{status.textContent='Could not create the export. Try again with more free memory.'}
 }
 async function load(){
 await ProjectStore.restore()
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
 return {retain,send,unpack,scan:()=>current?.scan}
})()
