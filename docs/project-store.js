'use strict'
// Use a single structured-clone snapshot, including the impulse records.
// Existing localStorage projects remain readable until the first successful migration.
const ProjectStore=(()=>{
 let db,failed=false
 function open(){
  return new Promise((resolve,reject)=>{
   const req=indexedDB.open('room-project-v2',1)
   req.onupgradeneeded=()=>req.result.createObjectStore('projects')
   req.onerror=()=>reject(req.error)
   req.onsuccess=()=>resolve(req.result)
  })
 }
 async function restore(){
  if(localStorage.getItem('room-v2')!=='indexed')return
  document.body.inert=true
  if(document.readyState==='loading')await new Promise(resolve=>document.addEventListener('DOMContentLoaded',resolve,{once:true}))
  try{
   db=await open()
   const saved=await new Promise((resolve,reject)=>{
    const r=db.transaction('projects').objectStore('projects').get('active')
    r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)
   })
   if(!saved)throw Error()
   state=saved;geometry();list();calInfo()
  }catch{failed=true;notice('Could not restore the local project. Reload before recording. Automatic saving is paused.')}
  finally{document.body.inert=false}
 }
 let queue=Promise.resolve()
 function save(){
  if(failed){notice('Automatic saving paused. Export the project before closing.');return Promise.resolve(false)}
  if(!db&&!state.takes.some(t=>t.impulses)&&localStorage.getItem('room-v2')!=='indexed'){
   try{localStorage.setItem('room-v1',JSON.stringify(state));return Promise.resolve(true)}catch{}
  }
  const snapshot=structuredClone(state)
  queue=queue.then(async()=>{
   db??=await open()
   await new Promise((resolve,reject)=>{
    const tx=db.transaction('projects','readwrite')
    tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error)
    tx.objectStore('projects').put(snapshot,'active')
   })
   localStorage.setItem('room-v2','indexed')
   localStorage.removeItem('room-v1')
   return true
  }).catch(()=>{notice('Could not save changes locally. Export the project before closing.');return false})
  return queue
 }
 return {save,restore}
})()
