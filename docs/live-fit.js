'use strict'
importScripts('cloud.js?v=1.41.0')
onmessage=({data:{coords,ref,front,previous}})=>{
 const points=[]
 for(let i=0;i<coords.length;i+=3)points.push([coords[i],coords[i+1],coords[i+2]])
 const fit=points.length>=250?Walk.fit(points,ref,false,{front,previous}):null
 if(fit)delete fit.local
 postMessage({fit})
}
