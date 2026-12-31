// Run with pdf-lib 1.17.1 after make-tags.cjs. Preserve the vector artwork.
const fs=require('node:fs')
const {PDFDocument,Duplex,PrintScaling,StandardFonts,rgb}=require('pdf-lib')
const sx=96/95.2
;(async()=>{
 for(const set of ['tracking','planes','tags','slopes']){
 const source='docs/RoomMeter-'+set
 const input=await PDFDocument.load(fs.readFileSync(source+'.pdf'))
 const out=await PDFDocument.create()
 out.setTitle('RoomMeter · '+set+' · horizontal print compensation 95.2 to 96 mm')
 const prefs=out.catalog.getOrCreateViewerPreferences()
 prefs.setDuplex(Duplex.Simplex)
 prefs.setPrintScaling(PrintScaling.None)
 const font=await out.embedFont(StandardFonts.Helvetica)
 const originals=await out.embedPages(input.getPages())
 for(const original of originals){
 const {width,height}=original
 const page=out.addPage([width,height])
 page.drawPage(original,{x:width*(1-sx)/2,y:0,xScale:sx,yScale:1})
 page.drawText('X +0.84%    /    ACTUAL SIZE    /    SINGLE SIDED',{x:360,y:24,size:7,font,color:rgb(.26,.26,.26)})
 }
 fs.writeFileSync(source+'-x952.pdf',await out.save())
 }
})()
