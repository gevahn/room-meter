// Run with an FFmpeg binary and @napi-rs/canvas available.
const {createCanvas}=require('@napi-rs/canvas'),cp=require('child_process'),fs=require('fs')
const {sequence}=require('./docs/acoustics'),channels=sequence()
const canvas=createCanvas(1280,720),c=canvas.getContext('2d'),frames=[]
for(let i=0;i<24;i++){
 const s=Math.floor((i-4)/6),active=i>=4&&i<20&&(i-4)%6<4
 c.fillStyle='#101f28';c.fillRect(0,0,1280,720)
 function text(v,y,size,col){c.fillStyle=col;c.font='600 '+size+'px Segoe UI';c.textAlign='center';c.fillText(v,640,y)}
 text('ROOMMETER     /     LCR',108,28,'#72e5cf')
 for(let j=0;j<3;j++){
 c.fillStyle=active&&j===s?'#72e5cf':'#344954';c.beginPath();c.arc(385+j*255,263,42,0,7);c.fill()
 }
 text(active?['Left','Center','Right'][s]:i<3?'Starting in '+(4-i):i>21?'Done':i>=20?'Finishing':'Timing reference',440,78,'white')
 text(i>=22?'Finish the recording on your phone':'Stay still and keep the room quiet',540,32,'#abbcc8')
 c.fillStyle='#72e5cf';c.fillRect(80,635,1120*(i+1)/24,5)
 const normal=canvas.toBuffer('image/png'); if([3,9,15,21].includes(i)){c.fillStyle='white';c.fillRect(0,0,1280,720);frames.push(canvas.toBuffer('image/png'))}else frames.push(normal);for(let n=1;n<12;n++)frames.push(normal)
}
const pcm=Buffer.alloc(24*48000*12)
channels.forEach((ch,i)=>ch.forEach((x,n)=>pcm.writeInt16LE(Math.round(x*32767),n*12+[0,4,2][i])))
fs.writeFileSync('lcr.raw',pcm)
cp.execFileSync(process.argv[2]||'ffmpeg',['-v','error','-y','-f','image2pipe','-framerate','12','-i','-','-f','s16le','-ar','48000','-channel_layout','5.1','-i','lcr.raw','-vf','fps=24,format=yuv420p','-c:v','libx264','-preset','veryfast','-c:a','flac','docs/RoomMeter-LCR.mkv'],{input:Buffer.concat(frames)})
fs.unlinkSync('lcr.raw')


