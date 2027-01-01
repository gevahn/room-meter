'use strict'
importScripts('vendor/cv.js','vendor/aruco.js','vendor/dictionaries/apriltag_36h11.js')
const photo=new URL(location.href).searchParams.has('photo')
const dict=AR.DICTIONARIES.APRILTAG_36h11
dict.codeList=dict.codeList.slice(0,photo||new URL(location.href).searchParams.has('walk')?52:20)
dict.tau=2
const minEdge=photo?16:new URL(location.href).searchParams.has('walk')?24:60
const detector=new AR.Detector({dictionaryName:'APRILTAG_36h11'})
onmessage=({data})=>{
 try{
 const tags=detector.detect(data).map(t=>{
 let reason=t.hammingDistance>1?'code distance':null
 t.corners.forEach(({x,y},i)=>{
 const b=t.corners[(i+1)%4]
 if(x<=3||y<=3||x>=data.width-4||y>=data.height-4)reason="image edge"
 else if(Math.hypot(x-b.x,y-b.y)<minEdge)reason="small edge"
 })
 return {id:t.id,corners:t.corners,hammingDistance:t.hammingDistance,reason}
 })
 postMessage(minEdge<=24?tags:tags.filter(t=>!t.reason))
 }finally{
 data.data.fill(0)
 for(const image of [detector.grey,detector.thres,detector.homography])image?.data?.fill(0)
 detector.binary?.fill(0)
 detector.candidates=[];detector.contours=[]
 }
}
