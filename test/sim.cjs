const {sequence,paths,defaults}=require('../docs/acoustics')
module.exports=function simulate(after=false,rate=48000){
 const a=new Float32Array(24*48000),xs=sequence()
 let seed=3
 for(let i=0;i<a.length;i++){seed=seed*16807%2147483647;a[i]=(seed/2147483647-.5)*.000015}
 xs.forEach((x,i)=>{
 const taps=[[0,1],...paths(defaults,i).map(({delay,gain},k)=>[Math.round(delay*48),Math.sqrt(gain)*[after?.36:.78,.46,.28,.27,.15,.38][k]])]
 for(const [delay,scale] of taps)for(let j=0;j<x.length-delay;j++)a[j+delay]+=scale*x[j]
 })
 const samples=new Float32Array(24*rate)
 for(let i=0;i<samples.length;i++){let t=i*48000/rate,k=Math.floor(t);samples[i]=a[k]+((a[k+1]||0)-a[k])*(t-k)}
 return {rate:48000,samples}
}

