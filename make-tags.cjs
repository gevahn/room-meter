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
 await browser.close()
})()
