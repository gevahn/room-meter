// Run with Playwright and Chrome installed. The PDF contains vector squares.
const {chromium}=require('playwright')
const {AR}=require('./docs/vendor/aruco')
require('./docs/vendor/dictionaries/apriltag_36h11')
const dictionary=new AR.Dictionary('APRILTAG_36h11')
const labels=['Front','Rear','Left','Right','Floor','Ceiling']
;(async()=>{
 const browser=await chromium.launch({channel:'chrome'})
 const page=await browser.newPage()
 const html=labels.map((label,i)=>[0,1].map(j=>{
 const id=i*2+j
 return '<section>'+dictionary.generateSVG(id)+'<aside><small>ROOMMETER / 36h11</small><h1>'+label+'<br>#'+String(id).padStart(2,'0')+'</h1><p>96 mm black edge<br>Print at actual size</p><p>'+(['Wall beside the screen','Rear wall','Left facing screen','Right facing screen','Lay flat on floor','Flat section only'][i])+'</p><p>Keep the white margin.<br>Space the pair at least 1 m apart.</p></aside></section>'
 }).join('')).join('')
 await page.setContent('<style>@page{size:letter;margin:0}body{margin:9mm 0 0;font:10pt/1.4 Arial}section{height:130mm;display:flex;align-items:center;margin:0 10mm;border-bottom:1px dashed #ccc;box-sizing:border-box;break-inside:avoid}section:nth-child(even){break-after:page;border:0}svg{width:120mm;height:120mm}aside{width:65mm}h1{font-size:26pt;line-height:1.1;margin:4mm 0}</style>'+html)
 await page.pdf({path:'docs/RoomMeter-tags.pdf',preferCSSPageSize:true,printBackground:true})
 const slopes=['Left','Right','Front','Rear'].map((wall,i)=>[1,0].map(high=>{
 const id=12+2*i+high
 const seam=high?'TOP EDGE TO CEILING SEAM':'BOTTOM EDGE TO WALL SEAM'
 return '<section class="'+(high?'high':'low')+'">'+dictionary.generateSVG(id)+'<aside><small>ROOMMETER / 36h11</small><h1>'+wall+' slope<br>#'+id+' · '+(high?'HIGH':'LOW')+'</h1><b>'+seam+'</b><p>96 mm black edge · 100%</p><p>Cut on dashed lines. Place both tags flat on the incline, one directly above the other.</p></aside></section>'
 }).join('')).join('')
 await page.setContent('<style>@page{size:letter;margin:0}body{margin:12mm 0 0;font:10pt/1.3 Arial}section{width:190mm;height:120mm;display:flex;align-items:center;margin:0 auto;position:relative;break-inside:avoid}section:before,section:after{content:"";position:absolute;width:100%;border-top:.22mm dashed #777}section:before{top:0}section:after{bottom:0}.high{margin-bottom:10mm}.low{break-after:page}svg{width:120mm;height:120mm}aside{width:67mm}h1{font-size:23pt;line-height:1.1;margin:4mm 0}</style>'+slopes)
 await page.pdf({path:'docs/RoomMeter-slopes.pdf',preferCSSPageSize:true,printBackground:true})
 const singles=labels.concat(['Left slope','Right slope','Front slope','Rear slope']).map((label,i)=>
 '<section>'+dictionary.generateSVG(i*2)+'<aside><small>ROOMMETER / PLANE FIT</small><h1>'+label+'<br>#'+String(i*2).padStart(2,'0')+'</h1><p>96 mm black edge · Print 100%</p><p>'+(['Beside screen on front wall','Rear wall','Left facing screen','Right facing screen','Flat floor','Flat ceiling · optional'][i]||'Flat on the incline, away from seams')+'</p><p>Keep white margin. Scan from at least three different positions.</p></aside></section>').join('')
 await page.setContent('<style>@page{size:letter;margin:0}body{margin:9mm 0 0;font:10pt/1.4 Arial}section{height:130mm;display:flex;align-items:center;margin:0 10mm;border-bottom:1px dashed #ccc;box-sizing:border-box;break-inside:avoid}section:nth-child(even){break-after:page;border:0}svg{width:120mm;height:120mm}aside{width:66mm}h1{font-size:22pt;line-height:1.1;margin:4mm 0}</style>'+singles)
 await page.pdf({path:'docs/RoomMeter-planes.pdf',preferCSSPageSize:true,printBackground:true})
 const tracking=Array.from({length:32},(_,i)=>{
 const id=20+i
 return '<section>'+dictionary.generateSVG(id)+'<aside><small>ROOMMETER / TRACKING</small><h1>#'+id+'</h1><b>AprilTag 36h11</b><p>96 mm black edge<br>Print 100% · Keep white margin</p><p>Use once. Place flat on a fixed surface. Spread markers across the room at different heights.</p></aside></section>'
 }).join('')
 await page.setContent('<style>@page{size:letter;margin:0}body{margin:9mm 0 0;font:10pt/1.4 Arial}section{height:130mm;display:flex;align-items:center;margin:0 10mm;border-bottom:1px dashed #ccc;box-sizing:border-box;break-inside:avoid}section:nth-child(even){break-after:page;border:0}svg{width:120mm;height:120mm}aside{width:66mm}h1{font-size:36pt;line-height:1.1;margin:4mm 0}</style>'+tracking)
 await page.pdf({path:'docs/RoomMeter-tracking.pdf',preferCSSPageSize:true,printBackground:true})
 await browser.close()
})()
