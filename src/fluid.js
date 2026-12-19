import {tr} from './locale.js'
// World units are metres, seconds and kilograms. The GPU works with pressure
// impulses divided by a cell's mass. All reductions affecting physics are integer.
export const H=.08, NX=128, NY=76, NZ=36, L=NX*H, W=NZ*H, CEIL=NY*H
export const LEVEL=26*H, HOME=15*H, R=.202, COUNT=15, RATE=96, DT=1/RATE
export const BEACH=[5.36,8.56,1.04]
export const bottom=x=>Math.max(0,Math.min(1,(x-BEACH[0])/(BEACH[1]-BEACH[0])))*BEACH[2]
export const TRACERS=65536
const G=(NX+2)*(NY+2)*(NZ+2),batch=32
export const defaultsTank=()=>({density:[.38,1,2.3],amplitude:.57,frequency:.36})
export function seedWater(){
  // Stratified samples; use a reproducible sub-cell offset to avoid lattice locking.
  const p=new Float32Array(NX*NZ*26*8*8)
  let seed=78977,head=0
  const jitter=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296-.5)*.05
  for(let z=0;z<NZ;z++)for(let y=0;y<26;y++)for(let x=15;x<NX;x++){
    for(let i=0;i<8;i++){
      const X=(x+.25+(i&1)*.5+jitter())*H,Y=(y+.25+(i&2)*.25+jitter())*H
      if(Y<bottom(X))continue
      p[head]=X;p[head+1]=Y;p[head+2]=(z+.25+(i&4)*.125+jitter())*H
      head+=8
    }
  }
  return p.slice(0,head)
}
export function seedBalls(density,stagger=false){
  const b=new Float32Array(COUNT*20)
  for(let i=0;i<COUNT;i++){
    const c=i%5,g=Math.floor(i/5),row=(g+c*2)%3,k=i*20
    b[k]=2.462+c*1.528+(1-row)*.425+.084*Math.sin(i*3.5)
    b[k+1]=LEVEL+.851+.637*((row+2*c)%3)+.104*Math.sin(i*4.9)
    b[k+2]=.52+row*.922+.068*Math.sin(i*1.2);b[k+3]=R
    if(stagger){
      // A second rack spacing for the film. This changes release
      // positions only. The same forces act immediately after release.
      const phase=4.26
      b[k]+=.141*Math.sin(phase+2.2*i)+.03*(c-2)
      b[k+2]+=.087*Math.sin(phase+3.3*i)
      b[k+1]=LEVEL+.886+.62*((2*g+c+2)%3)+.096*Math.cos(i*4.26+phase)
    }
    b[k+7]=density[g]
    const t=.3+Math.sin(i*82.7)*.55
    b[k+9]=Math.cos(i)*.25;b[k+10]=Math.sin(t);b[k+11]=Math.sqrt(1-b[k+9]**2-b[k+10]**2)
    b[k+12]=.42*Math.sin(i);b[k+14]=.68*Math.cos(i)
  }
  return b
}
export async function getDevice(onError=console.error){
  if(!navigator.gpu)throw Error(tr('WebGPU is unavailable. Check hardware acceleration and use HTTPS or localhost.','WebGPU 未启用。请检查硬件加速，并使用 HTTPS 或本机启动器打开。'))
  const a=await navigator.gpu.requestAdapter()
  if(!a)throw Error(tr('Chrome could not find a WebGPU adapter.','Chrome 没有找到可用的 WebGPU 适配器。'))
  const d=await a.requestDevice()
  d.addEventListener('uncapturederror',e=>{onError(e.error.message)})
  d.lost.then(info=>{if(info.reason!=='destroyed')onError(tr('The GPU connection was lost. Refresh this page. ','GPU 设备连接中断。请刷新页面。')+info.message)})
  return d
}
export async function shader(device,name,header=''){
  const response=await fetch(new URL(name,import.meta.url))
  if(!response.ok)throw Error(tr('Could not load ','无法读取 ')+name)
  const code=header+'\n'+await response.text(),m=device.createShaderModule({code,label:name})
  const report=await m.getCompilationInfo()
  const problems=report.messages.filter(msg=>msg.type==='error')
  if(problems.length)throw Error(name+'\n'+problems.slice(0,8).map(e=>e.lineNum+':'+e.linePos+' '+e.message+'\n'+code.split('\n')[e.lineNum-1]).join('\n'))
  return m
}
export function storage(d,bytes,label,extra=0){
  return d.createBuffer({label,size:bytes,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST|extra})
}
export async function read(d,b,size=b.size,offset=0){
  const r=d.createBuffer({size,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST})
  const e=d.createCommandEncoder()
  e.copyBufferToBuffer(b,offset,r,0,size);d.queue.submit([e.finish()])
  await r.mapAsync(GPUMapMode.READ);const a=r.getMappedRange().slice(0)
  r.unmap();r.destroy();return a
}
export const constants=(n)=>[
  'const NX='+NX+'u; const NY='+NY+'u; const NZ='+NZ+'u;',
  'const SX=NX+2u; const SY=NY+2u; const SZ=NZ+2u; const SL=SX*SY;',
  'const NG=SX*SY*SZ; const NP='+n+'u; const NB='+COUNT+'u; const NBUB='+TRACERS+'u;',
  'const H='+H+'; const DT='+DT+'; const RAD='+R+';',
  'const LEN='+L+'; const WIDTH='+W+'; const CEILING='+CEIL+';',
  'const BEACH=vec3f('+BEACH.join(',')+');',
  'const LEVEL='+LEVEL+'; const AIRLINE=CEILING-2.5*H;'
].join('\n')
export class Fluid {
  static async create(d){
    const f=new Fluid();f.d=d
    f.water=seedWater();f.count=f.water.length/8;f.header=constants(f.count)
    const module=await shader(d,'water.wgsl',f.header)
    const U=GPUBufferUsage
    f.config=d.createBuffer({size:batch*256,usage:U.UNIFORM|U.COPY_DST})
    f.buffers=[f.config,...[
      [f.water.byteLength+TRACERS*32,'liquid samples + gas and fine spray'],[G*32,'P2G fixed-point'],
      [G*64,'MAC faces'],[G*32,'pressure stencil'],[G*4,'pressure impulse'],
      [COUNT*80,'spheres'],[COUNT*112,'surface integrals'],[(NX*8+32+256)*4,'telemetry']
    ].map(([bytes,name])=>storage(d,bytes,name))]
    ;[,f.particles,f.deposit,f.grid,f.eq,f.pressure,f.balls,f.forces,f.stats]=f.buffers
    const layout=d.createBindGroupLayout({entries:f.buffers.map((b,binding)=>({
      binding,visibility:GPUShaderStage.COMPUTE,buffer:binding===0?{type:'uniform',hasDynamicOffset:true,minBindingSize:64}:{type:'storage'}
    }))})
    f.group=d.createBindGroup({layout,entries:f.buffers.map((buffer,binding)=>({binding,resource:binding===0?{buffer,size:64}:{buffer}}))})
    const pl=d.createPipelineLayout({bindGroupLayouts:[layout]})
    f.pipe={}
    await Promise.all(['scatter','faces','divergence','red','black','project','bodies','gather','entrain','measure','columns'].map(async entryPoint=>{
      f.pipe[entryPoint]=await d.createComputePipelineAsync({label:entryPoint,layout:pl,compute:{module,entryPoint}})
    }))
    f.reset()
    return f
  }
  reset(params=defaultsTank(),release=false){
    this.params={...params,density:[...params.density]};this.steps=0;this.time=0
    this.paddle=HOME;this.phase=0;this.stroke=0;this.motor=false;this.active=false;this.held=false
    this.cfgOffset=0;this.lastSpeed=0;this.returning=false;this.iterations=12;this.pic=.033
    const d=this.d,e=d.createCommandEncoder()
    for(const b of this.buffers.slice(1))e.clearBuffer(b)
    d.queue.submit([e.finish()])
    d.queue.writeBuffer(this.particles,0,this.water)
    if(release)this.release()
  }
  hold(){
    this.held=true;this.active=false
    const balls=seedBalls(this.params.density,this.params.stagger)
    this.holdY=[0,0,0]
    for(let i=0;i<COUNT;i++)this.holdY[Math.floor(i/5)]+=balls[20*i+1]/5
    this.d.queue.writeBuffer(this.balls,0,balls)
  }
  release(){
    this.held=false;this.active=true
    this.d.queue.writeBuffer(this.balls,0,seedBalls(this.params.density,this.params.stagger))
  }
  // Only the wavemaker has a prescribed drive. No fluid or ball position
  // is ever derived from its phase.
  integrateMotor(){
    const {amplitude,frequency}=this.params
    const omega=2*Math.PI*frequency
    if(!this.motor){
      // A damped drive coasts back to the middle of its stroke. A direct
      // snap to zero amplitude can launch a spurious impulsive breaker.
      let v=this.lastSpeed
      if(!this.returning && !this.stroke && v===0)return
      this.returning=true
      const acc=-24*(this.paddle-HOME)-9.8*v
      v+=DT*acc
      this.paddle+=v*DT
      if(Math.abs(this.paddle-HOME)>.939){this.paddle=HOME+Math.sign(this.paddle-HOME)*.939;v=0}
      if(Math.abs(v)<.001 && Math.abs(this.paddle-HOME)<.0003){
        this.paddle=HOME;this.phase=0;v=0;this.returning=false
      }
      this.lastSpeed=v;this.stroke=0
      return
    }
    if(this.returning){
      this.returning=false
      const delta=this.paddle-HOME
      this.stroke=Math.hypot(delta,this.lastSpeed/omega)
      const angle=Math.atan2(delta,this.lastSpeed/omega)
      this.phase=angle
      for(let k=0;k<5;k++)this.phase=angle-.19*Math.sin(this.phase)
    }
    const step=Math.max(-.89*DT,Math.min(1.39*DT,(amplitude-this.stroke)*4.4*DT))
    this.stroke+=step
    this.phase+=DT*omega
    const a=this.phase+.19*Math.sin(this.phase)
    const x=HOME+Math.min(this.stroke,.925)*Math.sin(a)
    const speed=Math.max(-2.72,Math.min(2.72,(x-this.paddle)/DT))
    this.paddle+=speed*DT;this.lastSpeed=speed
  }
  advance(n,control){
    while(n>0){
      const count=Math.min(n,batch),uniforms=new Float32Array(count*64)
      const d=this.d,e=d.createCommandEncoder({label:'FLIP / '+count})
      for(let i=0;i<count;i++){
        if(control)control(this,this.time)
        this.integrateMotor()
        uniforms.set([this.paddle,this.lastSpeed,this.active?1:0,this.time,...this.params.density,this.pic,this.steps,0,0,0],i*64)
        e.clearBuffer(this.deposit);e.clearBuffer(this.forces)
        const pass=e.beginComputePass()
        pass.setBindGroup(0,this.group,[i*256])
        const go=(key,num)=>{pass.setPipeline(this.pipe[key]);pass.dispatchWorkgroups(Math.ceil(num/128))}
        go('scatter',this.count);go('faces',G);go('divergence',G)
        for(let j=0;j<this.iterations;j++){go('red',G/2);go('black',G/2)}
        go('project',G);go('bodies',1);go('gather',this.count);go('entrain',TRACERS)
        pass.end()
        this.steps++;this.time=this.steps*DT
      }
      this.cfgOffset=256*(count-1);d.queue.writeBuffer(this.config,0,uniforms)
      d.queue.submit([e.finish()]);n-=count
    }
  }
  async inspect(full=false){
    const t=this.time,x=this.paddle
    const d=this.d,e=d.createCommandEncoder()
    e.clearBuffer(this.stats)
    const pass=e.beginComputePass()
    pass.setBindGroup(0,this.group,[this.cfgOffset]);pass.setPipeline(this.pipe.measure)
    pass.dispatchWorkgroups(Math.ceil(this.count/128))
    pass.setPipeline(this.pipe.columns);pass.dispatchWorkgroups(Math.ceil(NX*NZ/128))
    pass.end()
    d.queue.submit([e.finish()])
    const [a,b]=await Promise.all([read(d,this.stats),read(d,this.balls)])
    const s=new Int32Array(a),balls=new Float32Array(b)
    const profile=[],peaks=[],surface=new Array(NX).fill(null)
    let count=0,surfaceMean=0,overhang=0,airGap=0,crest=0
    let max=0,min=10,mean=0
    for(let i=Math.ceil(x/H)+1;i<NX;i++){
      const start=i*8,v=s[start]/10000,h=s[start+1]/10000
      if(s[start+2]>0){
        const samples=s[start+2],height=s[start+3]/10000
        surface[i]=height/samples
        surfaceMean+=height;count+=samples
        overhang+=s[start+4];airGap=Math.max(airGap,s[start+5]/10000);crest=Math.max(crest,s[start+6]/10000)
      }
      if(v===0)continue
      peaks.push(v);profile.push(h);max=Math.max(max,h);min=Math.min(min,h);mean+=h
    }
    const groups=[[],[],[]],states=[]
    for(let i=0;i<COUNT;i++){
      const v=Array.from(balls.subarray(20*i,20*i+20));groups[Math.floor(i/5)].push(v[1]);states.push(v)
    }
    const k=NX*8
    const v2=s.subarray(k+32).reduce((a,b)=>a+b,0)/4096
    return {t,x,max,min,mean:mean/profile.length,top:Math.max(...peaks),foam:s[k]/100/this.count,spray:s[k+1],rms:Math.sqrt(v2/this.count),gas:s[k+4],mist:s[k+5],aloft:s[k+6],surfaceMean:surfaceMean/Math.max(1,count),overhang,airGap,crest,columns:count,bad:s[k+3],levels:groups.map(g=>g.reduce((a,b)=>a+b,0)/5),...(full?{profile,peaks,states,surface}:{})}
  }
  destroy(){for(const b of this.buffers)b.destroy()}
}
