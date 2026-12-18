import {DT,HZ,G,limits} from './elastic.js'

export class Impactor {
  constructor(p,v,r,m,id){
    this.p=p;this.v=v;this.r=r;this.m=m;this.id=id
    this.prev=p.slice();this.invI=2.5/(m*r*r)
    this.w=[0,0,-.7*v[0]/r]
    this.q=[-.068,-.10,-.101,Math.sqrt(1-.068**2-.10**2-.101**2)]
    this.hits=[];this.ground=false
  }
  predict(){
    this.floorSpeed=0
    this.v[1]-=G*DT
    for(let k=0;k<3;k++){this.prev[k]=this.p[k];this.p[k]+=this.v[k]*DT}
  }
  support(){
    // Keep the floor active throughout the contact solve. A late snap
    // upward can jam a sphere through an overhanging fracture lip.
    if(this.p[1]<this.r){
      this.floorSpeed=Math.max(this.floorSpeed,(this.prev[1]-this.p[1])*HZ)
      this.p[1]=this.r
    }
  }
  finish(event){
    const {v,w,p,prev,r,q}=this
    for(let k=0;k<3;k++)v[k]=(p[k]-prev[k])*HZ
    const ground=p[1]<=r
    if(ground){
      v[1]=Math.min(v[1],-this.floorSpeed)
      if(!this.ground && v[1]<-.12)event('metal',-v[1],p)
      const speed=-v[1]
      v[1]=speed>.17?.47*speed:0;p[1]=r
      const dx=v[0]+w[2]*r,dz=v[2]-w[0]*r
      const q=Math.min(1/3.5,.25*Math.max(speed,.01)/Math.sqrt(dx*dx+dz*dz+1e-12))
      v[0]-=q*dx;v[2]-=q*dz;w[2]-=2.5*q*dx/r;w[0]+=2.5*q*dz/r
      const k=Math.max(0,1-.55*DT-.13*DT/(.01+Math.hypot(v[0],v[2])))
      v[0]*=k;v[2]*=k;w[0]*=k;w[1]*=.982;w[2]*=k
    }
    this.ground=ground
    for(let j=0;j<3;j+=2){
      const extent=limits[j>>1]-r
      if(Math.abs(p[j])>=extent){
        p[j]=Math.sign(p[j])*extent
        if(p[j]*v[j]>0){
          if(Math.abs(v[j])>.13)event('metal',Math.abs(v[j]),p)
          v[j]*=-.53
        }
      }
    }
    const [x,y,z,s]=q,[a,b,c]=w,h=.5*DT
    q[0]+=h*(a*s+b*z-c*y);q[1]+=h*(b*s+c*x-a*z);q[2]+=h*(c*s+a*y-b*x)
    q[3]-=h*(a*x+b*y+c*z)
    const l=1/Math.hypot(...q)
    for(let k=0;k<4;k++)q[k]*=l
  }
}
export function hitBalls(a,b,event){
  const dx=a.p[0]-b.p[0],dy=a.p[1]-b.p[1],dz=a.p[2]-b.p[2]
  const d=Math.sqrt(dx*dx+dy*dy+dz*dz)
  if(d>=a.r+b.r || d<1e-7)return
  const n=[dx/d,dy/d,dz/d]
  let vn=0
  for(let k=0;k<3;k++)vn+=(a.v[k]-b.v[k])*n[k]
  const den=1/a.m+1/b.m,push=(a.r+b.r-d)/den
  if(vn<-.15)event('metal',-vn,a.p)
  for(let k=0;k<3;k++){
    a.p[k]+=push*n[k]/a.m;b.p[k]-=push*n[k]/b.m
    const diff=(push+Math.min(vn,0)*1.61*DT/den)*n[k]
    a.prev[k]+=diff/a.m;b.prev[k]-=diff/b.m
  }
}
export function overlaps(ext,p,r){
  return ext[0]<=p[0]+r && ext[1]<=p[1]+r && ext[2]<=p[2]+r &&
         ext[3]>=p[0]-r && ext[4]>=p[1]-r && ext[5]>=p[2]-r
}
export function limitContact(g,b,c){
  // At the singular limit the solid cannot yield further. Project
  // unresolved penetration with zero restitution; only the inward
  // component of the velocity receives an impulse.
  let gap=0
  const {p,r,prev,m}=b,x=g.x
  for(let pass=0;pass<3;pass++)for(let i=0;i<g.count*3;i+=3){
    const dx=p[0]-x[i],dy=p[1]-x[i+1],dz=p[2]-x[i+2]
    const d2=dx*dx+dy*dy+dz*dz
    if(d2>=r*r || d2<1e-15)continue
    const d=Math.sqrt(d2),nx=dx/d,ny=dy/d,nz=dz/d
    const close=(prev[0]-p[0])*nx+(prev[1]-p[1])*ny+(prev[2]-p[2])*nz
    const displacement=r-d,impulse=Math.min(displacement,Math.max(0,close))
    gap=Math.max(gap,displacement)
    p[0]+=nx*displacement;p[1]+=ny*displacement;p[2]+=nz*displacement
    prev[0]+=nx*(displacement-impulse);prev[1]+=ny*(displacement-impulse);prev[2]+=nz*(displacement-impulse)
    b.support()
    const J=m*impulse*HZ
    c.j+=J;c.sx+=J*g.rest[i];c.sy+=J*g.rest[i+1];c.sz+=J*g.rest[i+2]
    c.nx+=nx*J;c.ny+=ny*J;c.nz+=nz*J
  }
  return gap
}
export function contactSphere(g,b,record){
  const {x,prev,invMass}=g,{p,r,m,w}=b
  b.support()
  const wb=1/m
  const R=r+.0009
  let rx=0,ry=0,rz=0,wx=0,wy=0,wz=0
  for(let i=0;i<g.count;i++){
    const k=i*3
    const dx=x[k]-p[0],dy=x[k+1]-p[1],dz=x[k+2]-p[2]
    const d2=dx*dx+dy*dy+dz*dz
    if(d2>=R*R || d2<1e-14)continue
    const d=Math.sqrt(d2),nx=dx/d,ny=dy/d,nz=dz/d
    if(!record.j)record.approach=Math.max(0,(b.v[0]-g.v[k])*nx+(b.v[1]-g.v[k+1])*ny+(b.v[2]-g.v[k+2])*nz)
    const wa=invMass[i],J=(R-d)/(wa+wb)
    g.hadLocks=true;g.locks[i]=record
    g.normals[k]=nx;g.normals[k+1]=ny;g.normals[k+2]=nz
    // Relative slip includes rotation at the sphere's contact point.
    const ux=x[k]-prev[k]-(p[0]-b.prev[0])-(w[1]*nz-w[2]*ny)*DT*r
    const uy=x[k+1]-prev[k+1]-(p[1]-b.prev[1])-(w[2]*nx-w[0]*nz)*DT*r
    const uz=x[k+2]-prev[k+2]-(p[2]-b.prev[2])-(w[0]*ny-w[1]*nx)*DT*r
    const dot=ux*nx+uy*ny+uz*nz
    const tx=ux-dot*nx,ty=uy-dot*ny,tz=uz-dot*nz
    const friction=Math.min(1/(wa+3.5*wb),.167*J/Math.sqrt(tx*tx+ty*ty+tz*tz+1e-18))
    const qx=J*nx-friction*tx,qy=J*ny-friction*ty,qz=J*nz-friction*tz
    rx+=qx;ry+=qy;rz+=qz
    x[k]+=wa*qx;x[k+1]+=wa*qy;x[k+2]+=wa*qz
    const torque=r*friction*b.invI*HZ
    wx+=torque*(ny*tz-nz*ty);wy+=torque*(nz*tx-nx*tz);wz+=torque*(nx*ty-ny*tx)
    record.j+=J*HZ
    record.sx+=J*HZ*g.rest[k];record.sy+=J*HZ*g.rest[k+1];record.sz+=J*HZ*g.rest[k+2]
    record.nx-=nx*J*HZ;record.ny-=ny*J*HZ;record.nz-=nz*J*HZ
    if(J>record.peak){record.peak=J;record.node=i}
  }
  p[0]-=wb*rx;p[1]-=wb*ry;p[2]-=wb*rz
  w[0]+=wx;w[1]+=wy;w[2]+=wz
  b.support()
}

// Embedded contact spheres sit just inside the current surface. Initially
// coincident fracture lips have no artificial explosive separation.
function fillColliders(g){
  const {x,faces,surface}=g
  const centers=g.colliders??(g.colliders=new Float64Array(g.capacity*3))
  centers.fill(0,0,g.count*3)
  const r=g.contactRadius=.011
  for(const face of faces){
    const a=3*face.quad[0],b=3*face.quad[1],c=3*face.quad[2],d=3*face.quad[3]
    const ux=x[c]-x[a],uy=x[c+1]-x[a+1],uz=x[c+2]-x[a+2]
    const vx=x[d]-x[b],vy=x[d+1]-x[b+1],vz=x[d+2]-x[b+2]
    for(const id of face.quad){
      const i=3*id
      centers[i]+=uy*vz-uz*vy;centers[i+1]+=uz*vx-ux*vz;centers[i+2]+=ux*vy-uy*vx
    }
  }
  for(const v of surface){
    const i=3*v
    const l=r/Math.sqrt(centers[i]**2+centers[i+1]**2+centers[i+2]**2+1e-20)
    centers[i]=x[i]-centers[i]*l;centers[i+1]=x[i+1]-centers[i+1]*l;centers[i+2]=x[i+2]-centers[i+2]*l
  }
}
const heads=new Int32Array(128*64*64)
const chain=new Int32Array(32768),owner=new Int32Array(32768),slot=new Int32Array(32768)
export function prepareContacts(gels){
  const active=[]
  for(const g of gels){
    if(g.brokenCount || gels.some(h=>h!==g && !(h.extents[0]>g.extents[3]+.012 || h.extents[3]<g.extents[0]-.012 ||
        h.extents[2]>g.extents[5]+.012 || h.extents[5]<g.extents[2]-.012)))active.push(g)
  }
  const pairs=[]
  if(active.length===0)return pairs
  heads.fill(0)
  let n=0
  for(const [ig,g] of active.entries()){
    fillColliders(g)
    const c=g.colliders
    for(const i of g.surface){
      const k=i*3,x=c[k],y=c[k+1],z=c[k+2]
      const cell=(64+Math.floor(x/.024))+(4+Math.floor(y/.024))*128+(32+Math.floor(z/.024))*8192
      for(let q=-8192;q<=8192;q+=8192)for(let t=-128;t<=128;t+=128)for(let f=cell+q+t-1;f<=cell+q+t+1;f++){
        for(let u=heads[f];u;u=chain[u]){
          const b=active[owner[u]],j=slot[u],l=3*j
          if(g===b && !g.brokenCount)continue
          const dx=x-b.colliders[l],dy=y-b.colliders[l+1],dz=z-b.colliders[l+2]
          const dist2=dx*dx+dy*dy+dz*dz
          if(dist2>=.0239**2 || dist2<1e-14)continue
          if(g===b && g.island[i]===g.island[j]){
            const r=g.rest
            const delta=(r[k]-r[l])**2+(r[k+1]-r[l+1])**2+(r[k+2]-r[l+2])**2
            if(delta<.048**2)continue
          }
          g.wake();b.wake()
          const nx=g.x[k]-b.x[l]-dx,ny=g.x[k+1]-b.x[l+1]-dy,nz=g.x[k+2]-b.x[l+2]-dz
          pairs.push({a:g,b,i,j,nx,ny,nz})
        }
      }
      n++;chain[n]=heads[cell];owner[n]=ig;slot[n]=i;heads[cell]=n
    }
  }
  return pairs
}
export function solveContacts(pairs){
  for(const pair of pairs){
    const {a,b,i,j,nx,ny,nz}=pair,k=3*i,l=3*j
    const x=a.x,y=b.x
    const dx=x[k]-y[l]-nx,dy=x[k+1]-y[l+1]-ny,dz=x[k+2]-y[l+2]-nz
    const d=Math.sqrt(dx*dx+dy*dy+dz*dz+1e-16)
    if(d>=.022)continue
    const wa=a.invMass[i],wb=b.invMass[j],lambda=.85*(.022-d)/(d*(wa+wb))
    const s=wa*lambda,t=wb*lambda
    x[k]+=dx*s;x[k+1]+=dy*s;x[k+2]+=dz*s
    y[l]-=dx*t;y[l+1]-=dy*t;y[l+2]-=dz*t
  }
}
// Revisit sphere contacts after pressure from the gel or the floor
// has moved a sphere. Restitution is applied only by the predictor.
// The split positional correction cannot create separating energy.
export function solveBallPairs(balls,supports=false){
  let worst=0
  for(let i=1;i<balls.length;i++)for(let j=0;j<i;j++){
    const a=balls[i],b=balls[j]
    const x=a.p,y=b.p,p=a.prev,q=b.prev
    const dx=x[0]-y[0],dy=x[1]-y[1],dz=x[2]-y[2]
    const dist2=dx*dx+dy*dy+dz*dz,r=a.r+b.r
    if(dist2>=r*r||dist2<1e-15)continue
    const d=Math.sqrt(dist2),depth=r-d
    worst=Math.max(worst,depth)
    if(depth<1e-8)continue
    const nx=dx/d,ny=dy/d,nz=dz/d
    // During the final position-only sweeps use shock propagation:
    // a supported sphere does not sink into the bodies underneath it.
    const wa=(supports&&ny<-.69?.03:1)/a.m,wb=(supports&&ny>.69?.03:1)/b.m
    const da=wa/(wa+wb),db=1-da
    const normalMotion=d-(p[0]-q[0])*nx-(p[1]-q[1])*ny-(p[2]-q[2])*nz
    const drift=supports?depth:Math.max(0,depth+Math.min(0,normalMotion))
    for(let k=0;k<3;k++){
      const n=k===0?nx:k===1?ny:nz
      x[k]+=n*depth*da;y[k]-=n*depth*db
      p[k]+=n*drift*da;q[k]-=n*drift*db
    }
  }
  return worst
}
export function projectBallStack(balls,contacts){
  if(balls.length<2)return
  for(let pass=0;pass<50;pass++){
    let error=solveBallPairs(balls,pass>=6)
    for(const a of balls){
      a.support()
      for(let j=0;j<3;j+=2){
        const extent=limits[j>>1]-a.r
        if(Math.abs(a.p[j])>extent){
          const old=a.p[j]
          a.p[j]=Math.sign(old)*extent
          a.prev[j]+=a.p[j]-old
          error=Math.max(error,Math.abs(a.p[j]-old))
        }
      }
    }
    if(error<1e-7&&pass===0)return
    for(const c of contacts)error=Math.max(error,limitContact(c.g,c.b,c))
    if(error<1e-7)return
  }
}
