'use strict'
// ZIP32, stored entries. The JPEGs are already compressed. Read only one
// image into JS memory at a time, and let Blob hold references to the rest.
async function photoZip(shots){
 const table=Uint32Array.from({length:256},(_,i)=>{
 let v=i
 for(let j=0;j<8;j++)v=(v>>>1)^(v&1?0xedb88320:0)
 return v>>>0
 })
 const files=[],directory=[],notes=[]
 let pos=0,dirSize=0
 async function append(name,blob){
 if(pos+blob.size>1500000000)throw Error('Archive too large. Export a smaller set.')
 const data=new Uint8Array(await blob.arrayBuffer())
 let crc=-1
 for(let i=0;i<data.length;i++)crc=(crc>>>8)^table[(crc^data[i])&255]
 const key=new TextEncoder().encode(name)
 const head=new Uint8Array(30+key.length),h=new DataView(head.buffer)
 h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(12,33,true)
 h.setUint32(14,~crc,true);h.setUint32(18,data.length,true);h.setUint32(22,data.length,true)
 h.setUint16(26,key.length,true);head.set(key,30)
 const row=new Uint8Array(46+key.length),r=new DataView(row.buffer)
 r.setUint32(0,0x02014b50,true);r.setUint16(4,20,true);row.set(head.subarray(4,30),6)
 r.setUint32(42,pos,true);row.set(key,46)
 directory.push(row);dirSize+=row.length
 files.push(head,blob);pos+=head.length+data.length
 }
 for(const [i,shot] of shots.entries()){
 const name=String(i+1).padStart(4,'0')+'.jpg'
 const {width,height,ids,light,detail,angle,overlap,zoom}=shot
 notes.push({name,width,height,ids,light,detail,angle,overlap,zoom})
 await append(name,shot.blob)
 }
 await append('roommeter.json',new Blob([JSON.stringify({version:1,photos:notes})]))
 const end=new Uint8Array(22),e=new DataView(end.buffer)
 e.setUint32(0,0x06054b50,true);e.setUint16(8,directory.length,true);e.setUint16(10,directory.length,true)
 e.setUint32(12,dirSize,true);e.setUint32(16,pos,true)
 return new Blob([...files,...directory,end],{type:'application/zip'})
}
if(typeof module!=='undefined')module.exports=photoZip
