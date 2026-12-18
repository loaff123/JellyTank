import {HZ,DT} from './elastic.js'
import {basis,sides,unbond,rebuild} from './lattice.js'
import {cross,norm,clamp} from './optics.js'

const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const length=a=>Math.sqrt(dot(a,a))
const diff=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const point=(arr,id)=>[arr[id*3],arr[id*3+1],arr[id*3+2]]
const hash=x=>{x=Math.imul(x^(x>>>16),0x7feb352d);x=Math.imul(x^(x>>>15),0x846ca68b);return ((x^(x>>>16))>>>0)/4294967296}

// Cache material neighbourhoods only when damage first occurs. Each
// interface knows its area and the interfaces sharing its four edges.
// Nothing in this graph marks a preferred or pre-separated piece.
function buildDualGraph(g){
  const edges=new Map(),graph=new Array(g.cells*6)
  for(let c=0;c<g.cells;c++)for(let d=1;d<6;d+=2){
    const id=c*6+d,next=g.neighbour[id]
    if(next<0)continue
    const verts=sides[d].map(a=>g.source[g.nodes[c*8+a]])
    const p=verts.map(v=>point(g.rest,v))
    const n=cross(diff(p[2],p[0]),diff(p[3],p[1]))
    const mid=[0,1,2].map(k=>(p[0][k]+p[1][k]+p[2][k]+p[3][k])*.25)
    const face=graph[id]={id,c,d,next,area:length(n)*.5,mid,edges:[],hetero:.91+.18*hash(id+6342)}
    for(let j=0;j<4;j++){
      const a=verts[j],b=verts[(j+1)%4],key=Math.min(a,b)*g.capacity+Math.max(a,b)
      if(!edges.has(key))edges.set(key,[])
      const e=edges.get(key);e.push(face);face.edges.push(e)
    }
  }
  g.interfaces=graph
}
// Material strain is sampled in the tangent plane of the impact patch.
// x = Ds * inverse(Dm) * X. Principal extension rather than a coordinate
// axis determines the first mode-I opening direction.
function stretch(g,cell,u,b){
  const inv=g.inverseBasis,k=9*cell
  const a=inv[k]*u[0]+inv[k+1]*u[1]+inv[k+2]*u[2]
  const l=inv[k+3]*u[0]+inv[k+4]*u[1]+inv[k+5]*u[2]
  const m=inv[k+6]*u[0]+inv[k+7]*u[1]+inv[k+8]*u[2]
  let s=0
  for(let j=0;j<3;j++)s+=(b[j]*a+b[j+3]*l+b[j+6]*m)**2
  return Math.sqrt(s)
}
function probe(h,full){
  const g=h.g,p=h.centre.map(x=>x/h.impulse),axis=norm(h.normal)
  const u=norm(cross(axis,Math.abs(axis[2])<.92?[0,0,1]:[1,0,0])),v=cross(axis,u)
  const rad=h.b.r,b=g.centreBasis
  let weight=0,strain=0
  const dirs=[]
  for(let t=0;t<(full?48:6);t++){
    const angle=t*Math.PI/(full?48:6)
    const n=u.map((x,k)=>Math.cos(angle)*x+Math.sin(angle)*v[k])
    dirs.push({n,E:0})
  }
  for(let c=0;c<g.cells;c++){
    const dx=g.centres[c*3]-p[0],dy=g.centres[c*3+1]-p[1],dz=g.centres[c*3+2]-p[2]
    const r2=(dx*dx+dy*dy+dz*dz)/(rad*rad)
    if(r2>1.52)continue
    const w=(1-r2/1.52)**2*g.volumes[c]
    basis(g.x,g.nodes,c*8,b)
    let tensile=0
    for(const dir of dirs){
      const e=Math.max(0,stretch(g,c,dir.n,b)-1)
      dir.E+=w*e*e;tensile=Math.max(tensile,e)
    }
    strain+=w*tensile*tensile;weight+=w
  }
  return {p,axis,dirs,strain:Math.sqrt(strain/Math.max(weight,1e-12))}
}
function rankMode(h,stress){
  let best=-1,dir=null
  for(const q of stress.dirs){
    let score=q.E
    for(const other of h.fronts){
      const cosine=dot(other.n,q.n)
      if(Math.abs(cosine)>.76){score=-1;break}
      score*=1-.47*cosine**2
    }
    if(score>best){best=score;dir=q.n}
  }
  return dir
}
// Freeze the deformed opening field at nucleation. A crack seeks a
// surface normal to the loaded material's principal tensile direction.
// An earlier blow may have bent or sheared that region. Its shape at
// rupture therefore affects the path, even for the same impact point.
function openingField(g,front){
  const residual=new Float64Array(g.cells)
  const {x,nodes,centres}=g
  const n=front.n
  let total=0,weight=0
  for(let i=0;i<g.cells;i++){
    const k=3*i
    let du=-centres[k],dv=-centres[k+1],dw=-centres[k+2]
    for(let u=0;u<8;u++){
      const j=3*nodes[i*8+u]
      du+=x[j]*.125;dv+=x[j+1]*.125;dw+=x[j+2]*.125
    }
    const dist=(centres[k]-front.p[0])**2+(centres[k+1]-front.p[1])**2+(centres[k+2]-front.p[2])**2
    const w=g.volumes[i]*Math.exp(-dist/(.039*.039))
    residual[i]=n[0]*du+n[1]*dv+n[2]*dw
    total+=w*residual[i];weight+=w
  }
  const shift=total/Math.max(weight,1e-12)
  for(let i=0;i<g.cells;i++)residual[i]-=shift
  return residual
}
function potential(g,front,i){
  const j=3*i
  const x=g.centres[j]-front.p[0],y=g.centres[j+1]-front.p[1],z=g.centres[j+2]-front.p[2]
  const n=front.n
  const local=.0075*(hash(i+front.salt)-.5)+
    .011*Math.sin(31*(x-z)+front.phase)*Math.sin(38*y+15*z)+.013*Math.sin(17*(z+y)+front.phase)*Math.sin(18*x)
  return n[0]*x+n[1]*y+n[2]*z+.72*front.opening[i]+local
}
function intercepts(g,q,f){
  return (potential(g,q,f.c)<0)!==(potential(g,q,f.next)<0)
}
function addTip(g,front,face){
  if(front.seen[face.id])return
  front.seen[face.id]=1
  if(!intercepts(g,front,face))return
  const radius=length(diff(face.mid,front.p))
  // An active tensile strain reduces the local work still needed for
  // separation. More highly loaded neighbours fail before shielded ones.
  const b=g.centreBasis
  basis(g.x,g.nodes,8*face.c,b)
  const l=stretch(g,face.c,front.n,b)
  const yieldFactor=clamp(1-.27*(l-1),.69,1.27)
  front.queue.push({face,distance:radius*yieldFactor,cost:face.area*face.hetero*yieldFactor})
}
function nucleate(h,world){
  const g=h.g,stress=probe(h,true)
  if(!g.interfaces)buildDualGraph(g)
  const n=rankMode(h,stress)
  if(!n)return
  const p=h.fronts.length?h.fronts[0].p:stress.p
  const q={n,p,queue:[],seen:new Uint8Array(g.cells*6),radius:0,area:0,
    phase:Math.atan2(n[2],n[0]),salt:Math.floor(37+193*Math.abs(n[2])),birth:world.steps}
  q.opening=openingField(g,q)
  let start=null,closest=Infinity
  for(const f of g.interfaces){
    if(!f||g.broken[f.id])continue
    const distance=length(diff(f.mid,p))
    if(distance>=closest || !intercepts(g,q,f))continue
    closest=distance;start=f
  }
  if(!start || closest>h.b.r)return
  addTip(g,q,start);q.radius=closest*1.32
  h.fronts.push(q);g.cracks.push(q)
  world.event('crack',Math.sqrt(h.work)*.5,h.b.p)
}
function propagate(h){
  let change=0
  const {g}=h
  for(const q of h.fronts){
    q.radius+=DT*Math.sqrt(g.young/g.rho)*.96
    while(q.queue.length){
      let m=0
      for(let i=1;i<q.queue.length;i++)if(q.queue[i].distance<q.queue[m].distance)m=i
      const {face,distance,cost}=q.queue[m]
      if(distance>q.radius)break
      if(!g.broken[face.id] && h.spent+cost>h.budget)break
      q.queue.splice(m,1)
      if(unbond(g,face.c,face.d)){
        h.spent+=cost;q.area+=face.area;change++
      }
      for(const e of face.edges)for(const next of e)addTip(g,q,next)
    }
  }
  return change
}
export function loadContact(world,c){
  const {g,b,j}=c
  let h=g.impacts.find(a=>a.b===b && a.last+5>=world.steps)
  if(!h){
    const approach=c.approach||0
    h={g,b,step:world.steps,last:world.steps,origin:b.p.slice(),speed:approach,load:0,work:0,spent:0,
      impulse:0,centre:[0,0,0],normal:[0,0,0],fronts:[],budget:0,unloading:false,peakStrain:0,probed:0}
    g.impacts.push(h);world.contacts.push(h)
    if(approach>.1)world.event('gel',approach,b.p)
  }
  h.last=world.steps
  if(h.unloading || h.speed<.36)return
  h.impulse+=j
  h.centre[0]+=c.sx;h.centre[1]+=c.sy;h.centre[2]+=c.sz
  h.normal[0]+=c.nx;h.normal[1]+=c.ny;h.normal[2]+=c.nz
  const power=c.nx*b.v[0]+c.ny*b.v[1]+c.nz*b.v[2]
  // Work delivered by a finite rigid impulse, evaluated at mid-step.
  const W=Math.max(0,-power+.5*(c.nx*c.nx+c.ny*c.ny+c.nz*c.nz)/b.m)
  h.work+=W
  if(power>.18*j && h.work>.16){
    h.unloading=true
    if(h.speed>.42)world.event('rebound',Math.sqrt(h.work)*.31,b.p)
  }
  const initiation=2.39*Math.PI*g.shape.r**2*g.toughness
  if(h.work<initiation*.63 || h.work-h.probed<.19)return
  h.probed=h.work
  const stress=probe(h,false)
  h.peakStrain=Math.max(h.peakStrain,stress.strain)
  const stressFactor=clamp(.61+1.18*h.peakStrain,.0,1.19)*(16000/g.young)**.125
  h.load=h.work*stressFactor
  if(h.load<=initiation || h.peakStrain<.078)return
  // Energy remaining after nucleating a process zone, in m² of new
  // interface. Remaining kinetic energy continues to drive the solver.
  h.budget=Math.max(h.budget,(h.load-initiation)*.82/g.toughness)
  const crossSection=g.shape.y*g.shape.r*2
  if(h.fronts.length<3 && h.budget>crossSection*1.28*h.fronts.length)nucleate(h,world)
}
export function growCracks(world,g){
  let changed=0
  for(const h of g.impacts){
    if(!h.fronts.length || h.spent>=h.budget || h.exhausted)continue
    changed+=propagate(h)
    if(h.fronts.every(q=>!q.queue.length || q.radius>g.shape.r*3))h.exhausted=true
  }
  if(changed)rebuild(g)
}
