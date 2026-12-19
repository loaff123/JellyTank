import {tr} from './locale.js'
import {Fluid,defaultsTank,RATE} from './fluid.js'
import {TankView,tankHome} from './tank.js'
import {Jelly,defaultsJelly,HZ} from './jelly.js'
import {JellyView,jellyHome} from './jelly-view.js'
import {preset,runs,rewind,seekForward} from './director.js'
import {clamp,mix,view} from './optics.js'
import {archive,beginTrial,gelPoint,tankPoint} from './scope.js'

// Manual framing looks at the current soft-body bounds and rigid spheres.
// Allow for queued drops and a short outward velocity look-ahead. The slower
// inward response keeps small vibrations from pumping the lens.
function fitStage(sim,last,dt){
  const top=sim.gels[sim.params.target].initialBounds[4]
  const deck=sim.queue.map(({params:p})=>[top+p.height+p.r,p.r])
  const high=Math.max(.32,...sim.balls.map(b=>b.p[1]+b.r),...deck.map(([y,r])=>y+r))
  const el=.46-.169*clamp((high-.31)/.32)
  const cam={...jellyHome(),target:[0,.105,.029],az:.093,el,dist:1.885}
  const {front,up,right}=view(cam,16/9)
  const dots=(n,p)=>n[0]*(p[0]-cam.target[0])+n[1]*(p[1]-cam.target[1])+n[2]*(p[2]-cam.target[2])
  let min=0,max=0,left=0,rightEdge=0
  const point=(p,r=0)=>{
    const mag=cam.dist/Math.max(.55,cam.dist+dots(front,p)-r*.25)
    const u=dots(right,p),v=dots(up,p)
    left=Math.min(left,mag*(u-r));rightEdge=Math.max(rightEdge,mag*(u+r))
    min=Math.min(min,mag*(v-r));max=Math.max(max,mag*(v+r))
  }
  for(const g of sim.gels){
    if(g.brokenCount){
      const p=g.x
      for(const i of g.surface)point([p[3*i],p[3*i+1],p[3*i+2]])
    }else{
      const [x,y,z,X,Y,Z]=g.extents
      for(const a of [x,X])for(const b of [y,Y])for(const c of [z,Z])point([a,b,c])
    }
  }
  for(const b of sim.balls){
    point(b.p,b.r)
    const end=b.p.map((v,i)=>v+b.v[i]*.046)
    end[1]=Math.max(b.r,end[1]-.0104)
    point(end,b.r)
  }
  for(const [y,r] of deck)point([0,y,0],r)
  const centerY=(min+max)*.48
  const centerX=(left+rightEdge)*.34
  cam.span=Math.max(1.005,(max-min)*2.065,Math.max(centerX-left,rightEdge-centerX)*2.23)
  cam.target=cam.target.map((v,k)=>v+up[k]*centerY+right[k]*centerX)
  if(!last)return cam
  const f=1-Math.exp(-dt/(cam.span>last.span?.034:.066))
  const out={...cam,el:mix(last.el,cam.el,f),span:mix(last.span,cam.span,f),
     target:cam.target.map((v,i)=>mix(last.target[i],v,f))}
  return out
}

export function dimensions(canvas,scale=1,exporting=false){
  const width=canvas.clientWidth||innerWidth,height=canvas.clientHeight||innerHeight
  const r=exporting?1:Math.min(window.devicePixelRatio||1,scale,Math.sqrt(4850000/(width*height)))
  return [Math.max(1,Math.round(width*r)),Math.max(1,Math.round(height*r))]
}

export class Scene {
  constructor(canvas,kind,d,event){
    this.canvas=canvas;this.kind=kind;this.d=d;this.event=event
    this.isTank=kind==='tank';this.rate=this.isTank?RATE:HZ
    this.defaults=this.isTank?defaultsTank:defaultsJelly
  }
  async initialize(){
    if(!this.ready)this.ready=this.create()
    await this.ready
    return this
  }
  async create(){
    if(this.isTank){
      this.sim=await Fluid.create(this.d)
      this.view=await TankView.create(this.canvas,this.sim)
    }else{
      this.sim=new Jelly(this.defaults(),this.event)
      this.view=await JellyView.create(this.canvas,this.d,this.sim)
    }
  }
  render(camera,exporting=false){
    const [width,height]=dimensions(this.canvas,2,exporting)
    const area=width*height
    const factor=area<=(exporting?2073600:765000)&&Math.max(width,height)*2<=this.d.limits.maxTextureDimension2D?2:1
    this.view.resize(width,height,factor)
    this.view.draw(camera)
  }
}

export class Bench extends Scene {
  constructor(canvas,kind,d,sound,hooks){
    super(canvas,kind,d,(...args)=>sound.tick(...args))
    this.sound=sound;this.hooks=hooks
    this.params=this.defaults()
    this.mode='manual';this.index=this.isTank?3:0
    this.speed=1;this.pose=null;this.pov=0;this.version=0
    this.state='ready';this.elapsed=0;this.progress=0;this.carry=0
    this.dirty=true;this.loaded=false
  }
  async prepare(){
    await this.initialize()
    this.loaded=true;this.restage()
    return this
  }
  get demo(){return this.mode==='demo'}
  get running(){return this.state==='running'}
  get run(){return runs[this.index]}
  get motor(){return this.isTank && !!this.sim?.motor}
  get home(){
    if(this.demo)return this.reel.camera(this.elapsed)
    if(this.isTank)return tankHome()
    return this.fitted??fitStage(this.sim)
  }
  get camera(){return this.pose??this.home}
  setCamera(camera=null){
    this.pose=camera;this.dirty=true
    if(!camera)this.pov=0
  }
  restage(){
    archive(this)
    this.version++;this.setCamera();this.fitted=null
    this.elapsed=0;this.progress=0;this.carry=0;this.state='ready';this.quiet=0
    this.waterStats=null;this.polling=null;this.lastProbe=-1e6;this.restMark=null
    this.reel=this.demo?preset(this.run):null
    this.stepCost=7
    if(this.demo)rewind(this.sim,this.reel)
    else{
      this.sim.reset(this.params)
      if(this.isTank)this.sim.hold()
      else this.sim.trigger(this.run)
    }
    this.dirty=true
    this.hooks.reset(this)
  }
  select(mode,index){
    this.index=index;this.mode=mode;this.restage()
  }
  change(key,value,final){
    const sim=this.sim
    if(this.trial)this.trial.changed=true
    if(key.startsWith('rho')){
      const id=+key.slice(3)
      this.params.density[id]=value;sim.params.density[id]=value
    }else{
      this.params[key]=value;sim.params[key]=value
    }
    if(!this.isTank){
      if(this.state==='ready'){
        if(key==='modulus'&&final)this.restage()
        else{
          sim.balls=[];sim.queue=[];sim.trigger(this.run);this.fitted=null
        }
      }
      if(key==='modulus'||key==='toughness')sim.setMaterial(this.params.modulus,this.params.toughness)
    }else if(sim.held)sim.hold()
    this.dirty=true;this.quiet=0
    if(this.state==='done' && (key.startsWith('rho')||key==='modulus'))this.start()
  }
  start(){
    beginTrial(this)
    this.state='running';this.quiet=0;this.carry=0
    this.hooks.state(this)
  }
  drop(){
    if(this.demo){this.replay();return true}
    if(this.isTank){
      if(this.trial){this.trial.active=true;this.trial.extra=true}
      this.version++;this.polling=null
      this.sim.release();this.waterStats=null;this.lastProbe=-1e6
    }else if(this.state!=='ready'){
      const total=this.sim.balls.length+this.sim.queue.length+(this.index===1?3:1)
      if(total>15||this.sim.queue.length)return false
      if(!this.sim.trigger(this.run))return false
      if(this.trial)this.trial.extra=true
      this.fitted=null
    }
    this.dirty=true;this.start();return true
  }
  toggleMotor(){
    if(this.trial){this.trial.motor=true;this.trial.extra=true}
    this.sim.motor=!this.sim.motor
    this.start()
  }
  replay(){
    const motor=this.motor,release=this.isTank && (this.sim.active||!motor)
    this.restage()
    if(!this.demo && this.isTank){
      this.sim.motor=motor
      if(release)this.sim.release()
    }
    this.start()
  }
  pause(){
    if(this.state==='running'){
      this.state='paused';this.dirty=true;this.hooks.state(this)
    }else if(this.state==='paused')this.start()
    else if(this.state==='done')this.replay()
  }
  advance(dt,single=false){
    if(single&&this.state!=='paused')return
    const m=this.sim
    if(this.demo){
      const r=this.reel
      this.elapsed=Math.min(r.duration,this.elapsed+dt)
      seekForward(m,r,this.elapsed)
      this.progress=this.elapsed/r.duration
    }else{
      this.carry+=dt*this.rate
      const n=Math.floor(this.carry+1e-8)
      this.carry-=n
      if(!n)return
      if(!this.isTank && !this.fitted)this.fitted=fitStage(m)
      m.advance(n,this.isTank?undefined:()=>gelPoint(this))
      this.elapsed=m.time
      if(!this.isTank){
        this.fitted=fitStage(m,this.fitted,n/this.rate)
        const resting=!m.queue.length&&m.balls.every(b=>Math.hypot(...b.v)<.016 && Math.hypot(...b.w)<.31)
                    &&m.gels.every(g=>g.energy<.004)
        this.quiet=resting?this.quiet+n:0
      }
    }
    this.dirty=true
    const done=this.demo?this.progress>=1:this.quiet>this.rate*(this.isTank?1.36:.295)
    if(done&&!single){
      this.state='done'
      this.hooks.state(this)
    }
  }
  step(){this.advance(1/24,true)}
  update(dt){
    if(!this.running)return
    let add=Math.min(dt,.052)*this.speed
    if(this.isTank){this.advance(add);return}
    // Allocate CPU time per displayed frame, never change a solver tick.
    // A slow contact lengthens interactive playback, including slow motion.
    // The export clock never consults this wall-time estimate.
    const sim=this.sim,start=performance.now(),before=sim.steps
    const awake=sim.gels.some(g=>!g.sleep)
    const budget=clamp(dt*935,17,26)
    const maxTicks=awake ? clamp(budget/this.stepCost,1,12)*this.speed : 19
    if(this.demo){
      const delta=(this.reel.time(this.elapsed+add)-this.reel.time(this.elapsed))*this.rate
      if(delta>maxTicks)add*=maxTicks/delta
    }else add=Math.min(add,maxTicks/this.rate)
    this.advance(add)
    const solved=sim.steps-before
    if(awake && solved>0){
      const cost=clamp((performance.now()-start)/solved,.4,32)
      this.stepCost=mix(this.stepCost,cost,cost>this.stepCost?.49:.21)
    }
  }
  draw(now){
    if(!this.dirty)return
    this.dirty=false
    this.render(this.camera)
    this.hooks.lens(this)
    if(this.isTank){
      if(this.sim.steps&&(now-this.lastProbe>42||!this.running))this.probe(now)
    }else this.hooks.jelly(this)
  }
  async syncWater(){
    const version=this.version
    await this.polling
    if(version===this.version&&this.sim.steps&&this.waterStats?.t!==this.sim.time){
      await this.probe(performance.now())
    }
  }
  probe(now){
    if(this.polling)return this.polling
    const version=this.version,m=this.sim,v=m.lastSpeed
    const inputs=[...m.params.density,m.params.amplitude,m.params.frequency,+m.motor,+m.active]
    this.lastProbe=now
    this.polling=m.inspect(true).then(s=>{
      if(version!==this.version)return
      if(s.bad)throw Error(tr('The fluid solver produced an invalid particle.','流体求解器出现无效粒子'))
      const dt=s.t-(this.waterStats?.t??s.t)
      this.waterStats=s
      if(!this.demo){
        tankPoint(this,s,inputs)
        const idle=!m.motor&&!m.returning&&s.rms<.022&&(!m.active||s.states.every(b=>Math.hypot(b[4],b[5],b[6])<.088))
        // Very small density contrasts produce slow but sustained drift.
        // Check travel over the entire quiet interval before auto-pausing.
        if(!this.quiet)this.restMark=s.states
        const moving=idle&&m.active&&s.states.some((b,i)=>{
          const a=this.restMark[i]
          return Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2])>.008
        })
        this.quiet=idle&&!moving?this.quiet+clamp(dt,0,.2)*this.rate:0
      }
      this.hooks.water(this,s,v)
    }).catch(this.hooks.error).finally(()=>{
      if(version!==this.version)return
      this.polling=null
      if(!this.running&&this.waterStats?.t!==m.time)this.dirty=true
    })
    return this.polling
  }
}

// A separate renderer and solver keep manual work, clocks and sliders
// untouched throughout capture. The only input to a captured tick is t.
const raf=()=>new Promise(resolve=>requestAnimationFrame(resolve))
export function exportAPI(devicePromise,container,freeze,thaw){
  const cache={}
  let active=null,token=0
  const draw=async(a,t)=>{
    const {scene,reel}=a
    if(reel.time(t)*reel.rate+1e-7<scene.sim.steps)rewind(scene.sim,reel)
    seekForward(scene.sim,reel,t)
    scene.render(reel.camera(t),true)
    await scene.d.queue.onSubmittedWorkDone()
    await raf();await raf()
  }
  return Object.freeze({
    runs,
    async begin(runId,{fps}={}){
      if(!Number.isInteger(fps)||fps<=0)throw new RangeError(tr('fps must be a positive integer.','fps 需要为正整数'))
      const reel=preset(runId)
      const version=++token
      freeze()
      container.hidden=false;document.body.classList.add('export')
      const d=await devicePromise
      const key=reel.isTank?'tank':'jelly'
      if(!cache[key]){
        const canvas=document.createElement('canvas')
        container.appendChild(canvas)
        cache[key]=new Scene(canvas,key,d)
      }
      for(const [name,s] of Object.entries(cache))s.canvas.hidden=name!==key
      const scene=await cache[key].initialize()
      if(version!==token)throw Error(tr('Export canceled.','导出已取消'))
      rewind(scene.sim,reel)
      const frames=reel.duration*fps
      active={reel,scene,frames,fps}
      await draw(active,0)
      return {frames}
    },
    async frame(i){
      if(!active)throw new Error(tr('Call videoExport.begin first.','请先调用 videoExport.begin'))
      if(!Number.isInteger(i)||i<0||i>=active.frames)throw new RangeError(tr('Frame number outside the current clip.','不在本段帧号范围'))
      await draw(active,i/active.fps)
    },
    end(){
      token++;active=null
      for(const scene of Object.values(cache)){
        scene.canvas.hidden=true
        if(scene.view)scene.view.resize(4,4)
      }
      container.hidden=true;document.body.classList.remove('export')
      thaw()
    }
  })
}
