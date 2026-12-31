'use strict'
importScripts('vendor/cv.js','vendor/aruco.js','vendor/dictionaries/apriltag_36h11.js')
const dict=AR.DICTIONARIES.APRILTAG_36h11
dict.codeList=dict.codeList.slice(0,new URL(location.href).searchParams.has('walk')?52:20)
dict.tau=2
const minEdge=new URL(location.href).searchParams.has('walk')?24:60
const detector=new AR.Detector({dictionaryName:'APRILTAG_36h11'})
onmessage=({data})=>{
 try{
 const tags=detector.detect(data).filter(t=>t.hammingDistance<=1&&t.corners.every(({x,y},i)=>{
 const b=t.corners[(i+1)%4]
 return x>3&&y>3&&x<data.width-4&&y<data.height-4&&Math.hypot(x-b.x,y-b.y)>=minEdge
 }))
 postMessage(tags)
 }finally{data.data.fill(0)}
}
