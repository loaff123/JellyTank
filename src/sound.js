// Event-driven procedural sound. All signals are synthesized locally.
// The output is created only by the user's sound-button gesture.
const cap=(x,a=0,b=1)=>Math.max(a,Math.min(b,x))
const each=(arr,f)=>{for(let i=0;i<arr.length;i++)arr[i]=f(i)}
export class LabSound {
  enabled=false
  performing=false
  voice=new Map()
  async toggle(){
    if(!this.ctx)this.prepare()
    if(this.ctx.state==='suspended')await this.ctx.resume()
    this.enabled=!this.enabled
    this.gate(this.performing)
    return this.enabled
  }
  prepare(){
    const c=this.ctx=new AudioContext({latencyHint:'interactive'})
    this.master=c.createGain();this.master.gain.value=0
    this.bus=c.createGain()
    const limiter=c.createDynamicsCompressor()
    limiter.threshold.value=-13;limiter.knee.value=12;limiter.ratio.value=5
    limiter.attack.value=.002;limiter.release.value=.14
    this.bus.connect(limiter).connect(this.master).connect(c.destination)
    let state=3935
    const rnd=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296)*2-1
    const noise=this.noise=c.createBuffer(1,2*c.sampleRate,c.sampleRate)
    each(noise.getChannelData(0),rnd)
    const room=c.createConvolver(),ir=c.createBuffer(2,Math.floor(.35*c.sampleRate),c.sampleRate)
    for(let k=0;k<2;k++)each(ir.getChannelData(k),i=>i<.015*c.sampleRate?0:rnd()*Math.exp(-i/c.sampleRate*16))
    room.buffer=ir
    const send=c.createGain();send.gain.value=.125
    this.bus.connect(room).connect(send).connect(limiter)
    const bed=(frequency,type,multiplier)=>{
      const source=c.createBufferSource(),filter=c.createBiquadFilter(),gain=c.createGain()
      source.buffer=noise;source.loop=true;source.playbackRate.value=multiplier
      filter.type=type;filter.frequency.value=frequency;filter.Q.value=.57
      gain.gain.value=0
      source.connect(filter).connect(gain).connect(this.bus);source.start()
      return {filter,gain:gain.gain}
    }
    this.wash=bed(730,'lowpass',.78)
    this.hiss=bed(2600,'bandpass',1.086)
    const motor=c.createOscillator(),drive=c.createGain()
    motor.type='sine';drive.gain.value=0;motor.connect(drive).connect(this.bus);motor.start()
    this.motor={source:motor,gain:drive.gain}
  }
  gate(value){
    this.performing=value
    this.active=!!(value && this.enabled && this.ctx)
    if(!this.ctx)return
    const now=this.ctx.currentTime
    this.master.gain.cancelScheduledValues(now)
    this.master.gain.setTargetAtTime(this.active?.63:0,now,.009)
    if(!this.active){
      for(const q of [this.motor,this.wash,this.hiss]){
        q.gain.cancelScheduledValues(now);q.gain.setTargetAtTime(0,now,.016)
      }
    }
  }
  reset(){
    this.gate(false);this.voice.clear();this.prev=null;this.foam=0;this.wall=0
  }
  tick(kind,level,p=[0,0,0]){
    if(!this.active||level<=0)return
    const c=this.ctx,t=c.currentTime+.003
    const last=this.voice.get(kind)??-10
    if(t-last<({crack:.016,water:.042,metal:.04}[kind]??.029))return
    this.voice.set(kind,t)
    const pan=cap(['water','ceramic','surf'].includes(kind)?(p[0]-5)/6:p[0]*1.4,-.79,.79)
    const connect=(src,start,attack,decay,amp)=>{
      const mixer=c.createGain(),out=c.createStereoPanner()
      out.pan.value=pan
      const a=mixer.gain
      a.setValueAtTime(.00002,start)
      a.exponentialRampToValueAtTime(Math.max(.0001,amp),start+attack)
      a.exponentialRampToValueAtTime(.00002,start+decay)
      src.connect(mixer).connect(out).connect(this.bus)
    }
    const tone=(a,b,dt,amp,delay=0,type='sine')=>{
      const s=c.createOscillator(),start=t+delay
      s.type=type;s.frequency.setValueAtTime(a,start)
      s.frequency.exponentialRampToValueAtTime(b,start+dt*.69)
      connect(s,start,.0028,dt,amp)
      s.start(start);s.stop(start+dt+.003)
    }
    const noise=(hz,q,dt,amp,delay=0,low=false)=>{
      const s=c.createBufferSource(),f=c.createBiquadFilter(),start=t+delay
      s.buffer=this.noise;s.loop=true
      f.type=low?'lowpass':'bandpass';f.frequency.value=hz;f.Q.value=q
      s.connect(f);connect(f,start,.0032,dt,amp)
      s.start(start,(start*17)%1.9);s.stop(start+dt+.005)
    }
    const w=cap(level*.452,.032,1.22)
    if(kind==='gel'){
      tone(155,40,.318,.46*w)
      tone(289,76,.179,.128*w)
      noise(488,.67,.159,.66*w,0,true)
      tone(246,386,.099,.089*w,.017)
    }else if(kind==='rebound'){
      tone(84,289,.269,.207*w)
      tone(167,501,.134,.071*w,.019)
      noise(668,.6,.11,.11*w)
    }else if(kind==='crack'){
      noise(682,.88,.21,.68*w)
      noise(3080,1.18,.073,.51*w)
      for(let i=1;i<5;i++){
        noise(1300+i*720,.75,.066,.27*w/i,.007*i*i)
        tone(399+i*78,82,.054,.095*w,.011*i)
      }
    }else if(kind==='metal'||kind==='ceramic'){
      const f=kind==='metal'?503:819
      tone(138,66,.181,.39*w)
      for(const [q,v,d] of [[1,.21,.26],[1.537,.136,.224],[2.23,.07,.127],[3.62,.029,.075]]){
        tone(f*q,f*q*.986,d,v*w)
      }
      noise(2069,1,.064,.34*w)
    }else if(kind==='water'){
      noise(458,.58,.48,.84*w,0,true)
      noise(1983,.54,.337,.244*w,.023)
      tone(92,41,.274,.29*w)
      for(let i=0;i<4;i++){
        const f=232+((p[0]*239+i*71)%375)
        tone(f,f*1.69,.092,.081*w/(i+1)**.46,.018+.028*i)
      }
    }else if(kind==='surf'){
      noise(255,.59,.57,.91*w,.0,true)
      noise(1588,.61,.493,.47*w,.041)
    }
  }
  water(s,dx){
    const last=this.prev
    this.prev=s
    if(!this.active)return
    const c=this.ctx,now=c.currentTime
    const strength=cap(Math.abs(dx)*.55)
    this.motor.source.frequency.setTargetAtTime(52+strength*34,now,.05)
    this.motor.gain.setTargetAtTime(strength*.083,now,.046)
    const sea=cap((s.rms-.045)*.6+s.foam*18)
    const splash=cap(s.foam*53+s.spray/3550)
    this.wash.gain.setTargetAtTime(sea*.64,now,.096)
    this.wash.filter.frequency.setTargetAtTime(298+sea*711,now,.16)
    this.hiss.gain.setTargetAtTime(splash*.186,now,.126)
    if(!last||last.t>=s.t)return
    for(let j=0;j<s.states.length;j++){
      const b=s.states[j],a=last.states[j]
      if(b[16]>.16&&a[16]<=.16&&a[5]<-.45)this.tick('water',-a[5]*(.38+.21*b[7]),b)
      if(b[15]>.33&&b[15]-a[15]>.18)this.tick('ceramic',b[15]*.48,b)
    }
    const wall=s.surface.at(-3)??0
    if(wall>2.62 && wall-this.wall>.06 && s.spray>35)this.tick('surf',.5+sea,[9.8,0,0])
    this.wall=wall
  }
}
