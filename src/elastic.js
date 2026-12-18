import {basis,createLattice,determinant} from './lattice.js'

export const HZ=480,DT=1/HZ,G=9.81
export const limits=[.556,.317]
export const SOLVER_PASSES=3
const equilibrium=new Map()

export class Gel {
  constructor(shape,young,toughness){
    this.young=young;this.toughness=toughness;this.rho=995
    this.impacts=[];this.cracks=[];this.sleep=false;this.energy=0
    this.centroid=[shape.x,0,shape.z];this.extents=[0,0,0,0,0,0]
    this.relativeVolume=1;this.minJ=1
    createLattice(this,shape)
    this.locks=new Array(this.capacity).fill(null)
    this.normals=new Float64Array(this.capacity*3);this.reaction=new Float64Array(8)
    this.hadLocks=false
    this.cornerVolume=new Float64Array(this.cells*8);this.cornerIds=new Uint32Array(4)
    this.flags=new Uint8Array(this.capacity);this.limitCount=0
    this.limitCorners(true)
    this.settle()
  }
  settle(){
    // The unloaded mould has already sagged under its own weight. A short
    // damped relaxation is cached by material, never by impact or run id.
    const key=this.shape.name+'/'+this.young
    if(!equilibrium.has(key)){
      for(let i=0;i<86;i++){
        this.predict()
        for(let pass=0;pass<SOLVER_PASSES;pass++){this.elastic(pass);this.table()}
        this.finish(.868)
      }
      if(equilibrium.size>=30)equilibrium.delete(equilibrium.keys().next().value)
      equilibrium.set(key,this.x.slice(0,this.count*3))
    }else this.x.set(equilibrium.get(key))
    // Cache hits and a newly relaxed mesh must enter their first impact
    // with identical positions, velocities and XPBD multipliers.
    this.volLambda.fill(0);this.ground.fill(0)
    for(let i=2;i<this.edgeCount*3;i+=3)this.springs[i]=0
    this.v.fill(0);this.prev.set(this.x);this.finish()
    this.measure();this.home=this.x.slice(0,this.count*3);this.initialBounds=this.extents.slice()
    this.homeCentroid=this.centroid.slice();this.sleep=true
  }
  wake(){this.sleep=false}
  predict(){
    const {x,prev,v,count,springs,volLambda}=this
    if(this.hadLocks){this.locks.fill(null,0,count);this.hadLocks=false}
    for(let i=0;i<count*3;i+=3){
      prev[i]=x[i];prev[i+1]=x[i+1];prev[i+2]=x[i+2]
      x[i]+=DT*v[i];x[i+1]+=DT*(v[i+1]-DT*G);x[i+2]+=DT*v[i+2]
    }
    this.ground.fill(0,0,count);volLambda.fill(0)
    for(let i=2;i<this.edgeCount*3;i+=3)springs[i]=0
  }
  stabilise(){
    const {x,modes:B,grad:dp,invMass,nodes,length2,volumes}=this
    // Locally implicit hourglass springs. Average the corrections on
    // shared vertices with their exact cell mass contributions.
    const a=8*this.young*DT*DT/this.rho
    dp.fill(0,0,this.count*3)
    for(let i=0;i<this.cells;i++){
      const base=8*i,w=this.rho*volumes[i]*.125*a/(a+length2[i])
      let ux=0,uy=0,uz=0,vx=0,vy=0,vz=0,rx=0,ry=0,rz=0,tx=0,ty=0,tz=0
      for(let k=base;k<base+8;k++){
        const p=3*nodes[k],l=4*k,X=x[p],Y=x[p+1],Z=x[p+2]
        const a=B[l],b=B[l+1],c=B[l+2],d=B[l+3]
        ux+=a*X;uy+=a*Y;uz+=a*Z
        vx+=b*X;vy+=b*Y;vz+=b*Z
        rx+=c*X;ry+=c*Y;rz+=c*Z
        tx+=d*X;ty+=d*Y;tz+=d*Z
      }
      for(let k=base;k<base+8;k++){
        const p=3*nodes[k],l=4*k,a=B[l],b=B[l+1],c=B[l+2],d=B[l+3]
        dp[p]-=w*(a*ux+b*vx+c*rx+d*tx)
        dp[p+1]-=w*(a*uy+b*vy+c*ry+d*ty)
        dp[p+2]-=w*(a*uz+b*vz+c*rz+d*tz)
      }
    }
    for(let i=0;i<this.count;i++){
      const j=3*i,w=invMass[i]
      x[j]+=w*dp[j];x[j+1]+=w*dp[j+1];x[j+2]+=w*dp[j+2]
    }
  }
  elastic(pass){
    const {springs,endpoints,x,invMass,edgeCount,young}=this
    const c=1/(young*DT*DT)
    // e = |xi-xj|-rest. XPBD multiplier is accumulated within a tick,
    // so the compliance stays approximately independent of pass count.
    const reverse=pass&1,shared=this.edgeShared,locks=this.locks
    let waitX=0,waitY=0,waitZ=0
    for(let k=0;k<edgeCount;k++){
      const i=reverse?edgeCount-1-k:k
      const a=endpoints[2*i],b=endpoints[2*i+1],j=3*a,l=3*b
      const dx=x[j]-x[l],dy=x[j+1]-x[l+1],dz=x[j+2]-x[l+2]
      const d=Math.sqrt(dx*dx+dy*dy+dz*dz+1e-18)
      const rest=springs[3*i],ratio=d/rest
      // The elongation energy grows smoothly past the linear range.
      // Differentiate the nonlinear strain when computing the impulse.
      const t=Math.max(0,ratio-1.27)
      const f=16*t*t,G=1+3*f
      const alpha=c*springs[3*i+1]
      const wa=invMass[a],wb=invMass[b]
      const err=rest-d-rest*t*f-alpha*springs[3*i+2]
      const na=locks[a],nb=locks[b],N=this.normals
      if(!na&&!nb&&i<shared){
        const dl=err/((wa+wb)*G*G+alpha)
        springs[3*i+2]+=dl
        const corrected=G*dl,ka=wa*corrected/d,kb=wb*corrected/d
        x[j]+=ka*dx;x[j+1]+=ka*dy;x[j+2]+=ka*dz
        x[l]-=kb*dx;x[l+1]-=kb*dy;x[l+2]-=kb*dz
        continue
      }
      let sa=0,sb=0,W=wa+wb
      if(na){
        const q=(dx*N[j]+dy*N[j+1]+dz*N[j+2])/d
        if(q*err<0){sa=q;W+=q*q*(1/na.b.m-wa)}
      }
      if(nb){
        const q=(dx*N[l]+dy*N[l+1]+dz*N[l+2])/d
        if(q*err>0){sb=q;W+=q*q*(1/nb.b.m-wb)}
      }
      if(sa&&sb&&na.b===nb.b)W-=2*sa*sb*(N[j]*N[l]+N[j+1]*N[l+1]+N[j+2]*N[l+2])/na.b.m
      const dl=err/(W*G*G+alpha)
      springs[3*i+2]+=dl
      const corrected=G*dl
      const ka=wa*corrected/d,kb=wb*corrected/d
      let ax=ka*dx,ay=ka*dy,az=ka*dz
      if(sa){
        const q=wa*sa*corrected
        ax-=q*N[j];ay-=q*N[j+1];az-=q*N[j+2]
        this.transfer(j,na,sa*corrected)
      }
      if(i<shared){
        x[j]+=ax;x[j+1]+=ay;x[j+2]+=az
      }else if(((i-shared)&1)===reverse){
        waitX=ax;waitY=ay;waitZ=az
      }else{
        x[j]+=waitX+ax;x[j+1]+=waitY+ay;x[j+2]+=waitZ+az
      }
      x[l]-=kb*dx;x[l+1]-=kb*dy;x[l+2]-=kb*dz
      if(sb){
        const q=wb*sb*corrected
        x[l]+=q*N[l];x[l+1]+=q*N[l+1];x[l+2]+=q*N[l+2]
        this.transfer(l,nb,-sb*corrected)
      }
    }
    this.stabilise()
    if(this.hadLocks){
      this.volume(6+pass);this.volume(7+pass);this.volume(8+pass);this.volume(9+pass)
    }
    this.volume(pass)
    if(this.hadLocks||this.brokenCount||this.energy>.06)this.limitCorners()
  }
  transfer(p,c,impulse){
    const {rest,normals:N}=this,b=c.b
    for(let k=0;k<3;k++)b.p[k]+=N[p+k]*impulse/b.m
    const J=-impulse*HZ
    c.j+=J;c.sx+=J*rest[p];c.sy+=J*rest[p+1];c.sz+=J*rest[p+2]
    c.nx-=J*N[p];c.ny-=J*N[p+1];c.nz-=J*N[p+2]
  }
  volume(pass){
    const {x,nodes,centreBasis:b,volumes,invMass,volLambda,localGrad:g,grad,component,partNorm,partVolume,parts,island}=this
    const a=1/(Math.max(630000,38*this.young)*DT*DT)
    const guard=pass>=20
    let worst=1
    const global=pass===SOLVER_PASSES-1
    if(global){grad.fill(0,0,this.count*3);partVolume.fill(0);partNorm.fill(0)}
    const count=this.cells,locks=this.locks,normal=this.normals,react=this.reaction
    const order=this.cellOrder,defer=this.deferred,slots=this.sharedSlot
    const flip=pass&1
    for(let n=0;n<count;n++){
      const p=flip?count-1-n:n,i=order?order[p]:p,j=8*i
      const shared=p>=this.cellShared
      const first=shared&&((p&1)===flip)
      if(first)defer.fill(0)
      basis(x,nodes,j,b)
      const ax=(b[4]*b[8]-b[5]*b[7])*.25,ay=(b[5]*b[6]-b[3]*b[8])*.25,az=(b[3]*b[7]-b[4]*b[6])*.25
      const bx=(b[7]*b[2]-b[8]*b[1])*.25,by=(b[8]*b[0]-b[6]*b[2])*.25,bz=(b[6]*b[1]-b[7]*b[0])*.25
      const cx=(b[1]*b[5]-b[2]*b[4])*.25,cy=(b[2]*b[3]-b[0]*b[5])*.25,cz=(b[0]*b[4]-b[1]*b[3])*.25
      const V=4*(ax*b[0]+ay*b[1]+az*b[2]),V0=volumes[i]
      if(guard && !shared && V>.54*V0)continue
      if(guard)worst=Math.min(worst,V/V0)
      let den=0,transmit=false
      const error=guard?Math.max(.54*V0-V,0):V0-V-a*V0*volLambda[i]
      // Interior cells have four pairs of opposite volume gradients.
      // Use their antisymmetry away from active normals and the floor.
      if(!shared && !global && !guard){
        const v0=nodes[j+0],v1=nodes[j+1],v2=nodes[j+2],v3=nodes[j+3]
        const v4=nodes[j+4],v5=nodes[j+5],v6=nodes[j+6],v7=nodes[j+7]
        if(!locks[v0]&&!locks[v1]&&!locks[v2]&&!locks[v3]&&!locks[v4]&&!locks[v5]&&!locks[v6]&&!locks[v7]
           && x[3*v0+1]>=.00008&&x[3*v1+1]>=.00008&&x[3*v2+1]>=.00008&&x[3*v3+1]>=.00008
           && x[3*v4+1]>=.00008&&x[3*v5+1]>=.00008&&x[3*v6+1]>=.00008&&x[3*v7+1]>=.00008){
          const g0x=-ax-bx-cx,g0y=-ay-by-cy,g0z=-az-bz-cz
          const g1x=ax-bx-cx,g1y=ay-by-cy,g1z=az-bz-cz
          const g2x=-ax+bx-cx,g2y=-ay+by-cy,g2z=-az+bz-cz
          const g3x=ax+bx-cx,g3y=ay+by-cy,g3z=az+bz-cz
          const d0=g0x*g0x+g0y*g0y+g0z*g0z,d1=g1x*g1x+g1y*g1y+g1z*g1z,d2=g2x*g2x+g2y*g2y+g2z*g2z,d3=g3x*g3x+g3y*g3y+g3z*g3z
          const den0=invMass[v0]*d0+invMass[v1]*d1+invMass[v2]*d2+invMass[v3]*d3
                    +invMass[v4]*d3+invMass[v5]*d2+invMass[v6]*d1+invMass[v7]*d0
          const dl=1.04*error/(den0+a*V0+1e-25)
          volLambda[i]+=dl
          const l0=invMass[v0]*dl,l1=invMass[v1]*dl,l2=invMass[v2]*dl,l3=invMass[v3]*dl
          const l4=invMass[v4]*dl,l5=invMass[v5]*dl,l6=invMass[v6]*dl,l7=invMass[v7]*dl
          x[3*v0]+=l0*g0x;x[3*v0+1]+=l0*g0y;x[3*v0+2]+=l0*g0z
          x[3*v1]+=l1*g1x;x[3*v1+1]+=l1*g1y;x[3*v1+2]+=l1*g1z
          x[3*v2]+=l2*g2x;x[3*v2+1]+=l2*g2y;x[3*v2+2]+=l2*g2z
          x[3*v3]+=l3*g3x;x[3*v3+1]+=l3*g3y;x[3*v3+2]+=l3*g3z
          x[3*v4]-=l4*g3x;x[3*v4+1]-=l4*g3y;x[3*v4+2]-=l4*g3z
          x[3*v5]-=l5*g2x;x[3*v5+1]-=l5*g2y;x[3*v5+2]-=l5*g2z
          x[3*v6]-=l6*g1x;x[3*v6+1]-=l6*g1y;x[3*v6+2]-=l6*g1z
          x[3*v7]-=l7*g0x;x[3*v7+1]-=l7*g0y;x[3*v7+2]-=l7*g0z
          continue
        }
      }
      for(let u=0;u<8;u++){
        const sa=(u&1)?1:-1,sb=(u&2)?1:-1,sc=(u&4)?1:-1
        const v=nodes[j+u]
        let qx=ax*sa+bx*sb+cx*sc,qy=ay*sa+by*sb+cy*sc,qz=az*sa+bz*sb+cz*sc
        const p=3*v
        // Active-set projection. A normal blocked by a sphere is a
        // degree of freedom of the rigid body, not of the gel node.
        if(locks[v]){
          const dot=qx*normal[p]+qy*normal[p+1]+qz*normal[p+2]
          if(dot*error<0){
            qx-=dot*normal[p];qy-=dot*normal[p+1];qz-=dot*normal[p+2]
            den+=dot*dot/locks[v].b.m
            react[u]=dot;transmit=true
          }else react[u]=0
        }else react[u]=0
        if(x[p+1]<.00008 && qy*error<0)qy*=.06
        g[3*u]=qx;g[3*u+1]=qy;g[3*u+2]=qz
        den+=invMass[v]*(qx*qx+qy*qy+qz*qz)
        if(global){
          grad[3*v]+=ax*sa+bx*sb+cx*sc
          grad[3*v+1]+=ay*sa+by*sb+cy*sc
          grad[3*v+2]+=az*sa+bz*sb+cz*sc
        }
      }
      const alpha=a*V0*(pass>=32?.16:1)
      const lambda=(guard?.89:1.04)*error/(den+alpha+1e-25)
      if(!guard)volLambda[i]+=lambda
      for(let u=0;u<8;u++){
        const v=nodes[j+u],l=invMass[v]*lambda
        if(shared&&(u&5)===slots[i]){
          const s=u&2?3:0
          if(first){
            defer[s]=l*g[u*3];defer[s+1]=l*g[u*3+1];defer[s+2]=l*g[u*3+2]
          }else{
            x[3*v]+=defer[s]+l*g[u*3];x[3*v+1]+=defer[s+1]+l*g[u*3+1];x[3*v+2]+=defer[s+2]+l*g[u*3+2]
          }
        }else{
          x[3*v]+=l*g[u*3];x[3*v+1]+=l*g[u*3+1];x[3*v+2]+=l*g[u*3+2]
        }
      }
      if(transmit)for(let u=0;u<8;u++){
        if(!react[u])continue
        const v=nodes[j+u]
        this.transfer(3*v,locks[v],react[u]*lambda)
      }
    }
    if(!global)return worst
    // Re-evaluate the simultaneous volume, after all neighbours moved.
    partVolume.fill(0)
    for(let i=0;i<count;i++){
      basis(x,nodes,8*i,b)
      partVolume[component[i]]+=determinant(b)
    }
    // Once the local solve has finished, also remove accumulated bulk
    // error separately for each connected body. No coupling across a gap.
    for(let i=0;i<this.count;i++){
      const j=3*i
      partNorm[island[i]]+=invMass[i]*(grad[j]**2+grad[j+1]**2+grad[j+2]**2)
    }
    for(let k=0;k<parts.length;k++)partNorm[k]=.86*(parts[k].volume-partVolume[k])/(partNorm[k]+1e-20)
    for(let i=0;i<this.count;i++){
      const k=3*i,s=partNorm[island[i]]*invMass[i]
      x[k]+=s*grad[k];x[k+1]+=s*grad[k+1];x[k+2]+=s*grad[k+2]
    }
  }
  limitCorners(initial=false,gs=false,reverse=false){
    // A positive determinant at the element centre does not rule out a
    // folded corner. Protect the eight one-sided Jacobians as well.
    const {x,nodes,grad:delta,cornerVolume:V,cornerIds:id,invMass,localGrad:h,normals:N,locks,reaction}=this
    let lowest=1
    if(!initial)delta.fill(0,0,this.count*3)
    for(let i=0;i<this.cells*8;i++){
      const j=reverse?this.cells*8-i-1:i
      const o=3*nodes[j],a=3*nodes[j^1],b=3*nodes[j^2],c=3*nodes[j^4]
      const X=x[o],Y=x[o+1],Z=x[o+2]
      const ax=x[a]-X,ay=x[a+1]-Y,az=x[a+2]-Z
      const bx=x[b]-X,by=x[b+1]-Y,bz=x[b+2]-Z
      const cx=x[c]-X,cy=x[c+1]-Y,cz=x[c+2]-Z
      const sign=((0x69>>(j&7))&1)?1:-1
      const ux=by*cz-bz*cy,uy=bz*cx-bx*cz,uz=bx*cy-by*cx
      const d=sign*(ax*ux+ay*uy+az*uz)
      if(initial){
        if(d<=0)throw Error('Flipped rest corner')
        V[j]=d;continue
      }
      const error=0.46*V[j]-d
      if(error<=0)continue
      lowest=Math.min(lowest,d/V[j])
      id[0]=nodes[j];id[1]=nodes[j^1];id[2]=nodes[j^2];id[3]=nodes[j^4]
      h[3]=ux;h[4]=uy;h[5]=uz
      h[6]=cy*az-cz*ay;h[7]=cz*ax-cx*az;h[8]=cx*ay-cy*ax
      h[9]=ay*bz-az*by;h[10]=az*bx-ax*bz;h[11]=ax*by-ay*bx
      for(let k=0;k<3;k++)h[k]=-h[3+k]-h[6+k]-h[9+k]
      let den=0
      for(let k=0;k<4;k++){
        const p=3*id[k],l=3*k
        let u=h[l]*sign,v=h[l+1]*sign,w=h[l+2]*sign
        den+=0.025*invMass[id[k]]*(u*u+v*v+w*w)
        const contact=locks[id[k]]
        reaction[k]=0
        if(contact){
          const q=u*N[p]+v*N[p+1]+w*N[p+2]
          if(q<0){
            u-=q*N[p];v-=q*N[p+1];w-=q*N[p+2]
            reaction[k]=q;den+=q*q/contact.b.m
          }
        }
        if(x[p+1]<.00008 && v<0)v=0
        h[l]=u;h[l+1]=v;h[l+2]=w
        den+=invMass[id[k]]*(u*u+v*v+w*w)
      }
      const dl=(gs ? .86 : .18)*error/(den+1e-11)
      for(let k=0;k<4;k++){
        const p=id[k]*3,l=k*3,q=dl*invMass[id[k]]
        const target=gs?x:delta
        target[p]+=q*h[l];target[p+1]+=q*h[l+1];target[p+2]+=q*h[l+2]
        if(reaction[k])this.transfer(p,locks[id[k]],dl*reaction[k])
      }
    }
    if(!gs&&lowest<1)for(let j=0;j<this.count*3;j++)x[j]+=delta[j]
    return lowest
  }
  // Accept local increments only while the trilinear cells preserve
  // orientation. This backtracking runs solely if the projected contact
  // step is still inadmissible after the ordinary XPBD iterations.
  certify(){
    const {x,prev,nodes,centreBasis:b,volumes,cornerVolume:V,flags}=this
    const threshold=.055
    let changed=false
    for(let sweep=0;sweep<40;sweep++){
      flags.fill(0,0,this.count)
      let valid=true
      for(let i=0;i<this.cells;i++){
        const base=i*8
        basis(x,nodes,base,b)
        let good=determinant(b)>.10*volumes[i]
        for(let j=base;good&&j<base+8;j++){
          const o=3*nodes[j],a=3*nodes[j^1],k=3*nodes[j^2],c=3*nodes[j^4]
          const X=x[o],Y=x[o+1],Z=x[o+2]
          const ax=x[a]-X,ay=x[a+1]-Y,az=x[a+2]-Z
          const bx=x[k]-X,by=x[k+1]-Y,bz=x[k+2]-Z
          const cx=x[c]-X,cy=x[c+1]-Y,cz=x[c+2]-Z
          const sign=((0x69>>(j&7))&1)?1:-1
          const d=sign*(ax*(by*cz-bz*cy)+ay*(bz*cx-bx*cz)+az*(bx*cy-by*cx))
          good=d>threshold*V[j]
        }
        if(!good){
          valid=false
          for(let j=base;j<base+8;j++)flags[nodes[j]]=1
        }
      }
      if(valid)break
      changed=true
      for(let i=0;i<this.count;i++)if(flags[i]){
        for(let k=3*i;k<3*i+3;k++)x[k]=sweep<14?.5*(prev[k]+x[k]):prev[k]
      }
    }
    return changed
  }
  table(){
    const {x,prev,ground}=this
    for(let i=0;i<this.count;i++){
      const k=3*i
      if(x[k+1]<0){
        const correction=-x[k+1]
        x[k+1]=0;ground[i]+=correction
        const dx=x[k]-prev[k],dz=x[k+2]-prev[k+2]
        const fraction=Math.min(1,.23*correction/Math.sqrt(dx*dx+dz*dz+1e-18))
        x[k]-=dx*fraction;x[k+2]-=dz*fraction
      }
      x[k]=Math.max(-limits[0],Math.min(limits[0],x[k]))
      x[k+2]=Math.max(-limits[1],Math.min(limits[1],x[k+2]))
    }
  }
  finish(factor=1-DT*2.85){
    const {x,prev,v,mass}=this
    let xmin=1,ymin=2,zmin=1,xmax=-1,ymax=-1,zmax=-1,kE=0,mx=0,my=0,mz=0
    for(let i=0;i<this.count;i++){
      const k=i*3
      let dx=(x[k]-prev[k])*HZ,dy=(x[k+1]-prev[k+1])*HZ,dz=(x[k+2]-prev[k+2])*HZ
      const w=dx*dx+dy*dy+dz*dz,lim=w>49?factor*7/Math.sqrt(w):factor
      v[k]=dx*lim;v[k+1]=dy*lim;v[k+2]=dz*lim
      xmin=Math.min(xmin,x[k]);ymin=Math.min(ymin,x[k+1]);zmin=Math.min(zmin,x[k+2])
      xmax=Math.max(xmax,x[k]);ymax=Math.max(ymax,x[k+1]);zmax=Math.max(zmax,x[k+2])
      kE+=mass[i]*w*lim*lim
      mx+=x[k]*mass[i];my+=x[k+1]*mass[i];mz+=x[k+2]*mass[i]
    }
    this.extents=[xmin,ymin,zmin,xmax,ymax,zmax]
    this.centroid=[mx/this.totalMass,my/this.totalMass,mz/this.totalMass]
    this.energy=.5*kE
  }
  measure(){
    let v=0,min=Infinity,max=-Infinity
    const {x,nodes,centreBasis:b}=this
    for(let i=0;i<this.cells;i++){
      basis(x,nodes,i*8,b)
      const vol=determinant(b),J=vol/this.volumes[i]
      v+=vol;min=Math.min(J,min);max=Math.max(J,max)
    }
    this.minJ=min;this.maxJ=max;this.relativeVolume=v/this.restVolume
    return this.relativeVolume
  }
}
