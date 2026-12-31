class Recorder extends AudioWorkletProcessor{
 constructor(){
 super();this.block=new Float32Array(2048);this.n=0
 this.port.onmessage=e=>{this.record=e.data;this.n=0}
 }
 process(inputs){
 const a=inputs[0]?.[0]
 if(!a)return true
 if(!this.n)this.start=currentTime
 this.block.set(a,this.n);this.n+=a.length
 if(this.n===2048){
 let peak=0;for(let x of this.block)peak=Math.max(peak,Math.abs(x))
 this.port.postMessage({peak,a:this.record?this.block:null,t:this.start})
 this.n=0
 }
 return true
 }
}
registerProcessor('room-input',Recorder)
