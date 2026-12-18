import {molds} from './lattice.js'
import {Gel,HZ,SOLVER_PASSES} from './elastic.js'
import {solveBallPairs,projectBallStack,Impactor,hitBalls,overlaps,contactSphere,prepareContacts,solveContacts,limitContact} from './contacts.js'
import {loadContact,growCracks} from './fracture.js'
export {HZ}
export const defaultsJelly=()=>({modulus:16,toughness:190,mass:4.6,height:.34,target:0,offset:.092})

export class Jelly {
  constructor(params=defaultsJelly(),event=()=>{}){
    this.event=event
    this.reset(params)
  }
  reset(params=defaultsJelly()){
    this.params={...params}
    this.steps=0;this.time=0;this.balls=[];this.queue=[];this.contacts=[]
    this.gels=molds.map(s=>new Gel(s,params.modulus*1000*s.hard,params.toughness*(s.hard**.15)))
    this.peakDent=0
  }
  setMaterial(modulus,toughness){
    this.params.modulus=modulus;this.params.toughness=toughness
    for(const g of this.gels){
      const y=modulus*1000*g.shape.hard
      if(g.young!==y){g.young=y;g.wake()}
      g.toughness=toughness*g.shape.hard**.15
    }
  }
  drop(params={}){
    const p={...this.params,...params},g=this.gels[p.target],s=g.shape
    const y=Math.max(g.initialBounds[4],g.extents[4])
    const r=p.r??.064,travel=Math.sqrt(2*p.height/9.81)
    const pos=[s.x+(params.dx||0)-(params.vx||0)*travel,y+p.height+r,s.z+(params.dz||0)-(params.vz||0)*travel]
    // Repeated clicks must never spawn intersecting rigid bodies.
    for(const a of this.balls){
      if(Math.hypot(pos[0]-a.p[0],pos[1]-a.p[1],pos[2]-a.p[2])<r+a.r+.0001)return null
    }
    const b=new Impactor(pos,[params.vx||0,0,params.vz||0],r,p.mass,this.balls.length)
    this.balls.push(b)
    return b
  }
  trigger(mode){
    if(mode==='jelly-center')return !!this.drop()
    else if(mode==='jelly-offset'){
      const scale=this.gels[this.params.target].shape.r/molds[0].r
      const left=this.params.target===2?-1:1
      return !!this.drop({dx:this.params.offset*left*scale,dz:.008,vx:left*.41,vz:.055})
    }else if(mode==='jelly-multi'){
      const m=this.params.mass,h=this.params.height
      if(!this.drop({mass:m*.42,height:h*.80,dx:-.073,dz:.038,vx:-.29,vz:.21,r:.048}))return false
      this.queue.push({step:this.steps+Math.round(.36*HZ),params:{mass:m*.68,height:h*.91,dx:.069,dz:-.029,vx:.29,vz:-.15,r:.055}})
      this.queue.push({step:this.steps+Math.round(.73*HZ),params:{mass:m*1.38,height:h*1.1,dx:.004,dz:.005,r:.069}})
      return true
    }
    return false
  }
  advance(n,observe){
    for(let it=0;it<n;it++){
      const {balls,gels,queue}=this
      while(queue.length && this.steps>=queue[0].step){
        if(!this.drop(queue[0].params))break
        queue.shift()
      }
      for(let j=0;j<balls.length;j++){
        const b=balls[j];b.predict()
        for(let k=0;k<j;k++)hitBalls(b,balls[k],this.event)
      }
      for(const b of balls)b.support()
      const contacts=[]
      for(const b of balls)for(const g of gels){
        if(!overlaps(g.extents,b.p,b.r+.013))continue
        g.wake()
        contacts.push({b,g,j:0,sx:0,sy:0,sz:0,nx:0,ny:0,nz:0,peak:0,node:-1})
      }
      for(const g of gels){
        g.wasSleeping=g.sleep
        if(!g.sleep)g.predict()
      }
      const pairs=prepareContacts(gels)
      // Contact with another gel can wake a previously parked body
      // after the rigid-body broad phase. Predict that body once too.
      for(const g of gels)if(g.wasSleeping && !g.sleep)g.predict()
      for(const c of contacts)contactSphere(c.g,c.b,c)
      for(let pass=0;pass<SOLVER_PASSES;pass++){
        for(const g of gels)if(!g.sleep)g.elastic(pass)
        solveContacts(pairs)
        if(balls.length>1)solveBallPairs(balls)
        for(const c of contacts)contactSphere(c.g,c.b,c)
        for(const g of gels)if(!g.sleep)g.table()
      }
      for(const g of gels){
        if(g.sleep)continue
        // A separating fragment can also be pinched against the table or
        // another fragment after it loses contact with the ball.
        if(!g.hadLocks&&!g.brokenCount&&!pairs.length)continue
        // Refine only the cells at risk of losing orientation. Under
        // near-total compression the floor and contact normals compete.
        for(let sweep=0;sweep<56;sweep++){
          const minJ=g.volume(20+sweep)
          if(minJ>=.54)break
          for(const c of contacts)if(c.g===g)contactSphere(g,c.b,c)
          g.table()
          if(minJ>.42)break
        }
        let severe=false
        // Complement the centroid check under concentrated loads.
        for(let sweep=0;sweep<48;sweep++){
          const lowest=g.limitCorners(false,severe,severe&&sweep%2===1)
          if(lowest>=1)break
          for(const c of contacts)if(c.g===g)contactSphere(g,c.b,c)
          g.table()
          if(lowest>.16)break
          severe=true
        }
      }
      for(const g of gels)if(!g.sleep&&g.certify()){
        g.limitCount++
        for(const c of contacts)if(c.g===g)limitContact(g,c.b,c)
      }
      projectBallStack(balls,contacts)
      for(const b of balls)b.finish(this.event)
      for(const g of gels)if(!g.sleep)g.finish()
      for(const c of contacts)if(c.j>0)loadContact(this,c)
      // Include every loaded point, even if the largest normal impulse
      // was carried elsewhere. A duplicated node keeps its material ID.
      const struck=gels[this.params.target]
      if(struck.hadLocks){
        const cap=struck.initialBounds[4]*.85
        for(let i=0;i<struck.count;i++)if(struck.locks[i]){
          const sy=struck.home[3*struck.source[i]+1]
          if(sy>cap)this.peakDent=Math.max(this.peakDent,sy-struck.x[3*i+1])
        }
      }
      for(const g of gels)if(!g.sleep)growCracks(this,g)
      this.steps++;this.time=this.steps/HZ
      observe?.()
    }
  }
}
