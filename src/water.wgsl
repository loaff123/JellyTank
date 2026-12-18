// Three-dimensional free-surface FLIP. u, v, w lie on the three low faces
// of a cell. Cell (1,1,1) has its lower corner at the world origin.
// cfg.drive = (piston x, piston speed, spheres enabled, elapsed time).
struct Settings { drive:vec4f, rhoPic:vec4f, step:vec4f, reserved:vec4f }
struct Sample { p:vec4f, v:vec4f } // p.w = foam, v.w = aeration / spray history
struct Accum {
  px:atomic<i32>, py:atomic<i32>, pz:atomic<i32>, density:atomic<i32>,
  mx:atomic<i32>, my:atomic<i32>, mz:atomic<i32>, minPressure:f32,
}
struct Face {
  before:vec4f, // unforced, pre-projection velocity and particle density
  after:vec4f,  // fluid velocity and classification (-1 wall, 0 air, 1 water)
  open:vec4f,   // fluid aperture on 3 low faces and index of nearest body + 1
  wall:vec4f,   // velocity of the constrained portion and signed distance
}
struct Row { lo:vec4f, hi:vec4f }
struct Sphere {
  p:vec4f, v:vec4f, q:vec4f, w:vec4f, signals:vec4f,
}
struct Integral {
  x:atomic<i32>,y:atomic<i32>,z:atomic<i32>,area:atomic<i32>,
  u:atomic<i32>,v:atomic<i32>,w:atomic<i32>,total:atomic<i32>,
  wx:atomic<i32>,wy:atomic<i32>,wz:atomic<i32>,motion:atomic<u32>,
  nx:atomic<i32>,ny:atomic<i32>,nz:atomic<i32>,p0:atomic<i32>,
  hydroX:atomic<i32>,hydroY:atomic<i32>,hydroZ:atomic<i32>,hAvg:atomic<i32>,
  waterline:atomic<i32>,second:atomic<i32>,energy:atomic<u32>,points:atomic<u32>,
  feedback:vec4f
}
@group(0) @binding(0) var<uniform> cfg:Settings;
@group(0) @binding(1) var<storage,read_write> particles:array<Sample>;
@group(0) @binding(2) var<storage,read_write> splat:array<Accum>;
@group(0) @binding(3) var<storage,read_write> grid:array<Face>;
@group(0) @binding(4) var<storage,read_write> rows:array<Row>;
@group(0) @binding(5) var<storage,read_write> psi:array<f32>;
@group(0) @binding(6) var<storage,read_write> balls:array<Sphere>;
@group(0) @binding(7) var<storage,read_write> reactions:array<Integral>;
@group(0) @binding(8) var<storage,read_write> metrics:array<atomic<i32>>;
const DX=vec3f(.5,0,0);
const DY=vec3f(0,.5,0);
const DZ=vec3f(0,0,.5);
const GRAV=9.81;
const F=8192.;
fn addr(p:vec3u)->u32 {return p.x+p.y*SX+p.z*SL;}
fn cell(i:u32)->vec3u {return vec3u(i%SX,(i/SX)%SY,i/SL);}
fn centre(i:u32)->vec3f {return (vec3f(cell(i))-.5)*H;}
fn bed(x:f32)->f32 {return BEACH.z*clamp((x-BEACH.x)/(BEACH.y-BEACH.x),0.,1.);}
fn slope(x:f32)->f32 {return select(0.,BEACH.z/(BEACH.y-BEACH.x),x>BEACH.x && x<BEACH.y);}
fn mask8(k:u32)->vec3u {return vec3u(k&1u,(k>>1u)&1u,k>>2u);}
fn weight(w:vec3f,b:vec3u)->f32 {
  let a=select(1.-w,w,b>vec3u(0));return a.x*a.y*a.z;
}
fn cap(v:vec3f,s:f32)->vec3f {return v*min(1.,s*inverseSqrt(max(.000001,dot(v,v))));}
fn inside(c:vec3u)->bool {return all(c>vec3u(0)) && all(c<=vec3u(NX,NY,NZ));}

// Particle -> grid. Scattering mass and momentum separately to each MAC
// component avoids the half-cell bias of a collocated pressure gradient.
@compute @workgroup_size(128)
fn scatter(@builtin(global_invocation_id) id:vec3u){
  let k=id.x;if(k>=NP){return;}
  let s=particles[k];if(s.p.y>AIRLINE){return;}
  let t=s.p.xyz/H+.5;let x=t+DX;let y=t+DY;let z=t+DZ;
  let v=s.v.xyz;
  for(var n=0u;n<8u;n++){
    let b=mask8(n);
    let ix=addr(vec3u(x)+b);let iy=addr(vec3u(y)+b);let iz=addr(vec3u(z)+b);
    let wx=F*weight(fract(x),b);let wy=F*weight(fract(y),b);let wz=F*weight(fract(z),b);
    atomicAdd(&splat[ix].mx,i32(round(wx)));atomicAdd(&splat[ix].px,i32(round(wx*v.x)));
    atomicAdd(&splat[iy].my,i32(round(wy)));atomicAdd(&splat[iy].py,i32(round(wy*v.y)));
    atomicAdd(&splat[iz].mz,i32(round(wz)));atomicAdd(&splat[iz].pz,i32(round(wz*v.z)));
    atomicAdd(&splat[addr(vec3u(t)+b)].density,i32(round(F*weight(fract(t),b))));
  }
}
fn rho(i:u32)->f32 {return f32(atomicLoad(&splat[i].density))/(8.*F);}
fn solid(p:vec3f)->bool {return p.x<cfg.drive.x || p.x>LEN || p.y<bed(p.x) || p.y>CEILING || p.z<0. || p.z>WIDTH;}
fn nearest(p:vec3f)->i32{
  var best=1.;var which=-1;
  if(cfg.drive.z>.5){
    for(var j=0u;j<NB;j++){
      let q=p-balls[j].p.xyz;let d=dot(q,q);
      if(d<best){best=d;which=i32(j);}
    }
  }
  return which;
}
@compute @workgroup_size(128)
fn faces(@builtin(global_invocation_id) id:vec3u){
  let i=id.x;if(i>=NG){return;}
  let p=centre(i);let isWall=solid(p);
  let u=vec3f(f32(atomicLoad(&splat[i].px)),f32(atomicLoad(&splat[i].py)),f32(atomicLoad(&splat[i].pz)));
  let m=vec3f(f32(atomicLoad(&splat[i].mx)),f32(atomicLoad(&splat[i].my)),f32(atomicLoad(&splat[i].mz)));
  let v=u/max(m,vec3f(1.));let density=rho(i);
  var fluid=density>.5;
  var w=vec3f(1.);var vel=vec3f(0.);var dist=10.;let j=nearest(p);
  if(j>=0){
    let b=balls[j];let q=p-b.p.xyz;dist=length(q)-RAD;
    w=clamp((vec3f(length(q-H*DX),length(q-H*DY),length(q-H*DZ))-RAD)/H+.5,vec3f(0.),vec3f(1.));
    vel=b.v.xyz+cross(b.w.xyz,q);
    if(!isWall && dist<1.25*H && dist> -1.05*H && !fluid){
      let near=rho(i+1u)+rho(i-1u)+rho(i+SX)+rho(i-SX)+rho(i+SL)+rho(i-SL);
      // Compare the water volume with the unoccupied fraction of the cell.
      // Merely touching a wet neighbour would exert pressure before entry.
      let open=clamp(.5+dist/H,0.,1.);
      fluid=near>.10 && (density>.43*open || (dist<0. && near>.76));
    }
  }
  if(isWall || solid(p-H*DX*2.)){
    w.x=0.;vel.x=select(0.,cfg.drive.y,p.x<cfg.drive.x+H);
  }
  if(isWall || solid(p-H*DY*2.)){w.y=0.;vel.y=0.;}
  if(isWall || solid(p-H*DZ*2.)){w.z=0.;vel.z=0.;}
  let tag=select(select(0.,1.,fluid),-1.,isWall);
  grid[i]=Face(vec4f(v,density),vec4f(v-vec3f(0.,GRAV*DT,0.),tag),vec4f(w,f32(j+1)),vec4f(vel,dist));
}
fn flux(i:u32)->vec3f {let a=grid[i];return mix(a.wall.xyz,a.after.xyz,a.open.xyz);}
// Replace the pressure drop to the nearest air centre with the drop
// to the particle-derived interface, clipped near very thin slivers.
fn invFrac(r:f32,neighbour:u32)->f32 {
  let b=grid[neighbour];
  if(b.after.w!=0.){return 1.;}
  let d=b.before.w;
  let f=clamp((r-d)/max(.02,r-.5),1.,2.8);
  return 1.+(f-1.)*.70;
}
fn sum(x:vec3f)->f32{return x.x+x.y+x.z;}
@compute @workgroup_size(128)
fn divergence(@builtin(global_invocation_id) id:vec3u){
  let i=id.x;if(i>=NG){return;}
  let a=grid[i];
  if(a.after.w<.5){rows[i]=Row(vec4f(0.),vec4f(0.));psi[i]=0.;return;}
  let lo=a.open.xyz;let hi=vec3f(grid[i+1u].open.x,grid[i+SX].open.y,grid[i+SL].open.z);
  let r=a.before.w;
  // Partial solid cells have less water per unit volume, so the
  // interface inferred from their sample density is less reliable.
  let comp=1.-.82*(1.-smoothstep(.1*H,1.9*H,a.wall.w));
  let low=lo*mix(vec3f(1.),vec3f(invFrac(r,i-1u),invFrac(r,i-SX),invFrac(r,i-SL)),comp);
  let high=hi*mix(vec3f(1.),vec3f(invFrac(r,i+1u),invFrac(r,i+SX),invFrac(r,i+SL)),comp);
  let diag=sum(low+high);
  let inflow=sum(flux(i)-vec3f(flux(i+1u).x,flux(i+SX).y,flux(i+SL).z));
  // Weak density feedback prevents long term volume loss under impact.
  let dmin=min(min(min(grid[i-1u].before.w,grid[i+1u].before.w),min(grid[i-SX].before.w,grid[i+SX].before.w)),min(grid[i-SL].before.w,grid[i+SL].before.w));
  let interior=smoothstep(.34,.66,dmin)*smoothstep(H,2.*H,a.wall.w);
  let correction=clamp((a.before.w-1.0)*.32,-.12*interior,.42);
  // Air at a partially immersed boundary can vent the contact. Do
  // not let a tensile pressure hold a departing ball to a breaking lip.
  var vented=false;
  if(a.wall.w<1.82*H){
    let openAir=select(vec3f(0.),lo,vec3f(grid[i-1u].after.w,grid[i-SX].after.w,grid[i-SL].after.w)==vec3f(0.))
               +select(vec3f(0.),hi,vec3f(grid[i+1u].after.w,grid[i+SX].after.w,grid[i+SL].after.w)==vec3f(0.));
    vented=max(max(openAir.x,openAir.y),openAir.z)>.45;
  }
  splat[i].minPressure=select(-.5,0.,vented);
  let inv=select(0.,1./max(.15,diag),diag>.035);
  rows[i]=Row(vec4f(low,inflow+correction),vec4f(high,inv));
  psi[i]=select(psi[i]*.9998,GRAV*DT*max(0.,(LEVEL-centre(i).y)/H+.5),cfg.step.x<.5);
}
// Each invocation touches only one checkerboard colour. Opposite colour
// values are read after a dispatch boundary, never raced within a pass.
fn relax(k:u32,parity:u32){
  let base=k*2u;
  let i=base+(((base/SX)+(base/SL)+parity)&1u);
  if(i>=NG){return;}
  let a=rows[i];if(a.hi.w==0.){psi[i]=0.;return;}
  let s=dot(a.lo.xyz,vec3f(psi[i-1u],psi[i-SX],psi[i-SL]))+dot(a.hi.xyz,vec3f(psi[i+1u],psi[i+SX],psi[i+SL]));
  psi[i]=clamp(mix(psi[i],(s+a.lo.w)*a.hi.w,1.81),splat[i].minPressure,22.);
}
@compute @workgroup_size(128) fn red(@builtin(global_invocation_id) id:vec3u){relax(id.x,0u);}
@compute @workgroup_size(128) fn black(@builtin(global_invocation_id) id:vec3u){relax(id.x,1u);}

@compute @workgroup_size(128)
fn project(@builtin(global_invocation_id) id:vec3u){
  let i=id.x;if(i>=NG){return;}
  let c=cell(i);let g=grid[i];
  if(any(c==vec3u(0))){grid[i].after=vec4f(g.wall.xyz,g.after.w);return;}
  let q=psi[i];
  let dv=vec3f(psi[i-1u],psi[i-SX],psi[i-SL])-q;
  // Use the same interface fractions in the MAC pressure gradient.
  let low=vec3f(rows[i-1u].hi.x,rows[i-SX].hi.y,rows[i-SL].hi.z);
  let gradWeight=select(low,rows[i].lo.xyz,g.after.w>.5);
  let j=i32(g.open.w)-1;
  let w=g.open.xyz;
  grid[i].after=vec4f(cap(mix(g.wall.xyz,g.after.xyz,w)+gradWeight*dv,12.),g.after.w);
  if(j<0 || g.after.w<.5){return;}
  // Quiet free surfaces: integrate the hydrostatic component over the
  // wet spherical cap. Sample nearby liquid-air intersections outside
  // the sphere stencil. No position target or density group enters this.
  if(g.wall.w>H*1.55 && g.wall.w<H*5.6 && g.before.w>.5){
    let next=grid[i+SX].before.w;
    let p=centre(i);let c0=balls[j].p.xyz;
    let wallClear=min(min(p.x-cfg.drive.x,LEN-p.x),min(p.z,WIDTH-p.z));
    let r2=dot(p.xz-c0.xz,p.xz-c0.xz);
    if(next<.5 && grid[i-SX].before.w>.5 && wallClear>H && r2>(RAD+1.55*H)*(RAD+1.55*H)
       && r2<(RAD+4.60*H)*(RAD+4.60*H)){
      let y=(p.y-c0.y+H*(g.before.w-.5)/(g.before.w-next))/RAD;
      if(abs(y)<1.65){
        atomicAdd(&reactions[j].waterline,i32(round(32768.*y)));
        atomicAdd(&reactions[j].second,i32(round(32768.*y*y)));
        atomicAdd(&reactions[j].energy,u32(round(min(1.,dot(g.before.xyz,g.before.xyz))*1.e6)));
        atomicAdd(&reactions[j].points,1u);
      }
    }
  }
  if(abs(g.wall.w)>H*1.85){return;}
  // Surface integral of pressure. The same cut fractions enter the
  // weighted divergence above and the equal/opposite rigid impulse here.
  let r=centre(i)-balls[j].p.xyz;
  let neg=vec3f(length(r-H*DX),length(r-H*DY),length(r-H*DZ));
  let pos=vec3f(length(r+H*DX),length(r+H*DY),length(r+H*DZ));
  let n=clamp((neg-RAD)/H+.5,vec3f(0.),vec3f(1.))-clamp((pos-RAD)/H+.5,vec3f(0.),vec3f(1.));
  let impulse=vec3i(round(q*n*65536.));
  atomicAdd(&reactions[j].x,impulse.x);
  atomicAdd(&reactions[j].y,impulse.y);
  atomicAdd(&reactions[j].z,impulse.z);
  atomicAdd(&reactions[j].area,i32(round(length(n)*4096.)));
  let av=vec3i(round(n*65536.));
  atomicAdd(&reactions[j].nx,av.x);atomicAdd(&reactions[j].ny,av.y);atomicAdd(&reactions[j].nz,av.z);
  atomicAdd(&reactions[j].p0,i32(round(length(n)*q*4096.)));
  // Record the discrete impulse of just the hydrostatic gradient.
  // A small sphere resolved by a handful of cells is quite sensitive
  // to cut-volume bias, especially along sloping walls.
  let head=-GRAV*DT*r.y/H;
  let buoy=vec3i(round(head*n*65536.));
  atomicAdd(&reactions[j].hydroX,buoy.x);
  atomicAdd(&reactions[j].hydroY,buoy.y);
  atomicAdd(&reactions[j].hydroZ,buoy.z);
  atomicAdd(&reactions[j].hAvg,i32(round(head*length(n)*4096.)));
  let weightV=smoothstep(.05,.8,g.before.w)*smoothstep(.1,.8,g.wall.w/H);
  let flow=vec3i(round(g.before.xyz*weightV*8192.));
  atomicAdd(&reactions[j].u,flow.x);atomicAdd(&reactions[j].v,flow.y);atomicAdd(&reactions[j].w,flow.z);
  atomicAdd(&reactions[j].total,i32(round(weightV*8192.)));
  // The mean velocity can vanish even in a rapidly closing cavity.
  let motion=weightV*min(1.,dot(g.before.xyz,g.before.xyz));
  atomicAdd(&reactions[j].motion,u32(round(1048576.*motion)));
  let spin=vec3i(round(cross(r,g.before.xyz)*weightV*8192.));
  atomicAdd(&reactions[j].wx,spin.x);atomicAdd(&reactions[j].wy,spin.y);atomicAdd(&reactions[j].wz,spin.z);
}

// One work item advances the small rigid-body system. This keeps contact
// ordering repeatable even if several spheres arrive in one solver tick.
fn quatStep(q:vec4f,w:vec3f)->vec4f{
  return normalize(q+.5*DT*vec4f(q.w*w+cross(w,q.xyz),-dot(q.xyz,w)));
}
fn bounce(b:Sphere,n:vec3f,depth:f32,wall:vec3f)->Sphere{
  if(depth<=0.){return b;}
  var s=b;s.p=vec4f(s.p.xyz+n*depth,RAD);
  let rv=s.v.xyz-wall+cross(s.w.xyz,-RAD*n);
  let vn=dot(n,rv);let slip=rv-n*vn;
  let j=max(0.,-vn)*select(1.,1.37,vn<-.19);
  let f=cap(-slip/3.5,j*.32);
  s.v=vec4f(s.v.xyz+j*n+f,s.v.w);
  s.w=vec4f((s.w.xyz-cross(n,f)*(2.5/RAD))*.991,max(s.w.w,-vn));
  return s;
}
@compute @workgroup_size(128)
fn bodies(@builtin(global_invocation_id) id:vec3u){
  if(id.x!=0u || cfg.drive.z<.5){return;}
  let volume=4.1887902*RAD*RAD*RAD/(H*H*H);
  let area=12.56637*RAD*RAD/(H*H);
  for(var j=0u;j<NB;j++){
    var b=balls[j];let r=cfg.rhoPic[j/5u];let m=r*volume;
    var I=vec3f(f32(atomicLoad(&reactions[j].x)),f32(atomicLoad(&reactions[j].y)),f32(atomicLoad(&reactions[j].z)))/65536.;
    let covered=f32(atomicLoad(&reactions[j].area));
    let wet=clamp(covered/(4096.*area),0.,1.);
    let normalSum=vec3f(f32(atomicLoad(&reactions[j].nx)),f32(atomicLoad(&reactions[j].ny)),f32(atomicLoad(&reactions[j].nz)))/65536.;
    let meanPressure=f32(atomicLoad(&reactions[j].p0))/max(1.,covered);
    // A wall truncates a few cut cells around an immersed contact. Close
    // the pressure integral with the mean on the missing patch; otherwise
    // even a constant hydrostatic offset would pin a light ball to a wall.
    let hydro=vec3f(f32(atomicLoad(&reactions[j].hydroX)),f32(atomicLoad(&reactions[j].hydroY)),f32(atomicLoad(&reactions[j].hydroZ)))/65536.;
    let hMean=f32(atomicLoad(&reactions[j].hAvg))/max(1.,covered);
    // Integrate the known linear component exactly when fully immersed.
    // Preserve the unsteady component from the projection, and use the
    // measured cut-cell pressure for partial immersion.
    let full=smoothstep(.76,.96,wet);
    // In a quiescent liquid the horizontal hydrostatic impulse must
    // vanish even on a partially submerged sphere. Remove the residual
    // quadrature bias, tapering this correction at high Froude numbers.
    let fro=length(b.v.xyz)*inverseSqrt(GRAV*RAD);
    let sideways=mix(smoothstep(.09,.46,wet),full,smoothstep(.07,.62,fro));
    let staticImpulse=hydro+(meanPressure-hMean)*normalSum;
    I+=vec3f(sideways,full,sideways)*(vec3f(0.,volume*GRAV*DT,0.)-staticImpulse);
    let den=f32(atomicLoad(&reactions[j].total));
    let u=.956*vec3f(f32(atomicLoad(&reactions[j].u)),f32(atomicLoad(&reactions[j].v)),f32(atomicLoad(&reactions[j].w)))/max(den,1.);
    let circ=vec3f(f32(atomicLoad(&reactions[j].wx)),f32(atomicLoad(&reactions[j].wy)),f32(atomicLoad(&reactions[j].wz)));
    let spin=cap(circ*(1.5/(RAD+H)/(RAD+H))/max(1.,den),21.);
    let v=b.v.xyz;let delta=u-v;
    // Hydrostatic consistency at rest. A tiny, persistent pressure
    // residual of the cut-cell quadrature cannot support a sphere
    // in equilibrium. Only suppress it for a slowly moving, immersed
    // body when the surrounding flow is itself almost quiescent.
    let residual=I-vec3f(0.,volume*GRAV*DT,0.);
    let pressureError=length(residual)/volume;
    let localSpeed=max(length(u),length(v));
    let hydrostatic=(1.-smoothstep(.01,.035,localSpeed))*
       (1.-smoothstep(.003,.011,pressureError))*smoothstep(.84,.962,wet);
    I.y-=hydrostatic*residual.y;
    // Resolved pressure drives the sphere. Unresolved boundary-layer
    // drag and bed lift use the measured relative velocity and circulation.
    let close=1.-smoothstep(.0,1.32*RAD,b.p.y-bed(b.p.x)-RAD);
    let shear=dot(u.xz,u.xz)*.64+dot(delta.xz,delta.xz)*.36;
    let lift=close*2.13*shear+clamp(cross(delta,b.w.xyz).y*.06,-1.2,1.2);
    let entry=max(0.,wet-b.signals.x)*smoothstep(1.1,3.6,length(delta));
    let resistance=2.39+4.65*length(delta)+3.*(1.-smoothstep(.03,.28,length(delta)));
    let drag=delta*min(.41,resistance*DT*wet+.73*entry)+vec3f(0.,lift*DT*wet,0.);
    I.y-=.028*volume*GRAV*DT*wet*(1.-full);
    let pts=f32(atomicLoad(&reactions[j].points));
    if(pts>8. && localSpeed<.060 && wet>.012){
      // A partially filled cut cell biases the net pressure on a small
      // floating sphere. Only replace the low-speed hydrostatic quadrature,
      // retaining projected forces for waves, sloping surfaces and impacts.
      let y=f32(atomicLoad(&reactions[j].waterline))/(pts*32768.);
      let variance=max(0.,f32(atomicLoad(&reactions[j].second))/(pts*32768.)-y*y);
      let speed=sqrt(f32(atomicLoad(&reactions[j].energy))/(pts*1.e6));
      let capHeight=clamp(.5*(y+1.),0.,1.);
      let hydroY=volume*GRAV*DT*capHeight*capHeight*(3.-2.*capHeight);
      let layer=sqrt(f32(atomicLoad(&reactions[j].motion))/(128.*max(1.,den)));
      let calm=(1.-smoothstep(.014,.048,max(max(localSpeed,speed),layer)))*
        (1.-smoothstep(.018,.085,sqrt(variance)))*smoothstep(8.,24.,pts);
      let bias=(hydroY-I.y)/volume;
      I.y+=calm*(1.-smoothstep(.006,.019,abs(bias)))*volume*bias;
    }
    let added=.58*wet*volume;
    let acc=(I-vec3f(0.,GRAV*DT*m,0.)+volume*drag)/(m+added);
    // A very light body can lose much of its normal speed on the
    // first impact step. Apply the same limiter to the opposing traction
    // instead of giving the water the entire unclipped drag impulse.
    let limit=max(1.45,0.35*length(delta));
    let retained=min(1.,limit/max(.001,length(acc)));
    let shellMass=max(max(.55*wet*volume,den/8192.),2.);
    reactions[j].feedback=vec4f(-drag*volume/shellMass*retained,0.);
    let vNew=cap(v+cap(acc,limit),9.5);
    b.signals=vec4f(wet,b.signals.x,I.y/volume,length(acc));
    b.v=vec4f(vNew,r);
    b.p=vec4f(b.p.xyz+DT*vNew,RAD);
    b.w=vec4f(mix(b.w.xyz,spin,DT*wet*2.45),max(0.,b.w.w-DT*7.));
    balls[j]=b;
  }
  for(var it=0u;it<3u;it++){
    for(var j=0u;j<NB;j++){
      var a=balls[j];
      for(var k=j+1u;k<NB;k++){
        var b=balls[k];let d=a.p.xyz-b.p.xyz;let dist=length(d);
        if(dist>=2.*RAD || dist<.000001){continue;}
        let n=d/dist;let ra=b.v.w/(b.v.w+a.v.w);let rb=1.-ra;
        let depth=2.*RAD-dist;
        a.p=vec4f(a.p.xyz+ra*depth*n,RAD);b.p=vec4f(b.p.xyz-rb*depth*n,RAD);
        let rel=a.v.xyz-b.v.xyz+cross(a.w.xyz+b.w.xyz,-RAD*n);
        let vn=dot(n,rel);let impulse=max(0.,-vn)*1.51;
        let tangent=cap(-(rel-vn*n)/3.5,.28*impulse);
        a.v=vec4f(a.v.xyz+ra*(impulse*n+tangent),a.v.w);
        b.v=vec4f(b.v.xyz-rb*(impulse*n+tangent),b.v.w);
        a.w=vec4f(a.w.xyz-cross(n,tangent)*ra*(2.5/RAD),max(a.w.w,-vn));
        b.w=vec4f(b.w.xyz-cross(n,tangent)*rb*(2.5/RAD),max(b.w.w,-vn));
        balls[k]=b;
      }
      a=bounce(a,vec3f(1,0,0),cfg.drive.x+RAD-a.p.x,vec3f(cfg.drive.y,0,0));
      a=bounce(a,vec3f(-1,0,0),RAD+a.p.x-LEN,vec3f(0));
      a=bounce(a,vec3f(0,0,1),RAD-a.p.z,vec3f(0));
      a=bounce(a,vec3f(0,0,-1),RAD+a.p.z-WIDTH,vec3f(0));
      let n=normalize(vec3f(-slope(a.p.x),1.,0.));
      a=bounce(a,n,RAD-(a.p.y-bed(a.p.x))*n.y,vec3f(0));
      a=bounce(a,vec3f(0,-1,0),RAD+a.p.y-CEILING,vec3f(0));
      if(it==2u){a.q=quatStep(a.q,a.w.xyz);}
      balls[j]=a;
    }
  }
}
struct Interp {velocity:vec3f,delta:vec3f,density:f32}
fn sampleMac(pos:vec3f)->Interp{
  let t=pos/H+.5;let x=t+DX;let y=t+DY;let z=t+DZ;
  var u=vec3f(0.);var v=vec3f(0.);var density=0.;
  for(var n=0u;n<8u;n++){
    let b=mask8(n);
    let ix=addr(vec3u(x)+b);let iy=addr(vec3u(y)+b);let iz=addr(vec3u(z)+b);
    let weights=vec3f(weight(fract(x),b),weight(fract(y),b),weight(fract(z),b));
    let pre=vec3f(grid[ix].before.x,grid[iy].before.y,grid[iz].before.z);
    let post=vec3f(grid[ix].after.x,grid[iy].after.y,grid[iz].after.z);
    u+=weights*post;v+=weights*pre;
    density+=grid[addr(vec3u(t)+b)].before.w*weight(fract(t),b);
  }
  return Interp(u,u-v,density);
}
@compute @workgroup_size(128)
fn gather(@builtin(global_invocation_id) id:vec3u){
  let k=id.x;if(k>=NP){return;}
  let s=particles[k];
  // Open top for airborne particles. Keep a primary sample's mass,
  // momentum and identity until it crosses back into the MAC volume.
  if(s.p.y>AIRLINE){
    let v=(s.v.xyz-vec3f(0.,GRAV*DT,0.))/(1.+DT*.238*length(s.v.xyz));
    var p=s.p.xyz+DT*v;
    p.x=clamp(p.x,cfg.drive.x+.002,LEN-.002);
    p.z=clamp(p.z,.002,WIDTH-.002);
    particles[k]=Sample(vec4f(p,s.p.w*(1.-2.3*DT)),vec4f(v,1.));
    return;
  }
  let state=sampleMac(s.p.xyz);
  let pic=state.velocity;let flip=s.v.xyz+state.delta;
  let wallX=cfg.drive.x;
  let turbulence=length(flip-pic);let speed=length(pic);
  let dilute=1.-smoothstep(.25,.82,state.density);
  let exposed=s.p.y>bed(s.p.x)+1.2*H && s.p.x>wallX+.8*H;
  var v=mix(flip,pic,cfg.rhoPic.w+.10*smoothstep(.8,3.7,turbulence));
  // Advect with projected velocities. Preserve ballistic velocity away
  // from the liquid, so detached spray can fall back into the calculation.
  let air=1.-smoothstep(.092,.255,state.density);
  let gravity=vec3f(0.,-GRAV*DT,0.);
  v=mix(v,s.v.xyz+gravity,air);
  // Unresolved droplets lose momentum to stationary air. Use quadratic
  // drag for dilute, atomized spray and blend it out in coherent water.
  let mist=(1.-smoothstep(.096,.42,state.density))*smoothstep(1.4,4.,length(v));
  let wind=1./(1.+.238*mist*length(v)*DT);
  v*=wind;
  var p=s.p.xyz+DT*mix(pic*wind,v,air);
  // Redirect fast relative motion into the thin ejecta sheet at a
  // partially wetted boundary. Its source is local slip, not a clock.
  let near=grid[addr(vec3u(s.p.xyz/H+1.))];
  var sheet=0.;
  if(near.open.w>.5 && near.wall.w<3.3*H){
    let body=balls[u32(near.open.w)-1u];let r=p-body.p.xyz;
    let down=max(0.,-body.v.y+.40*min(body.signals.w,1.));
    let wet=body.signals.x;
    let submersion=max(0.,wet-body.signals.y)*2.*RAD/DT;
    let slam=smoothstep(.035,.245,wet)*(1.-smoothstep(.51,.91,wet))*min(down,1.85*submersion);
    let a=addr(vec3u(s.p.xyz/H+1.));
    let edge=1.-smoothstep(.26,1.23,grid[a+SX].before.w);
    let d=length(r.xz);
    let band=smoothstep(.68*RAD,.96*RAD,d)*(1.-smoothstep(1.34*RAD,2.02*RAD,d));
    let lift=slam*edge*band*smoothstep(-1.1*RAD,-.45*RAD,r.y);
    let dir=vec3f(r.x/max(d,.001),0.,r.z/max(d,.001));
    let delta=vec3f(0.,max(0.,1.68*lift-v.y),0.)+dir*max(0.,0.51*lift-dot(dir,v));
    // Scale ejecta momentum by the reduced mass of a sphere and
    // an equal volume of water. Light bodies rapidly lose their speed.
    let transfer=body.v.w/(body.v.w+1.);
    let dv=delta*0.9*smoothstep(.25,1.,lift)*transfer;
    sheet=clamp(length(dv)*.52,0.,1.);
    v+=dv;p+=DT*dv;
  }
  // The thin unresolved boundary layer dissipates energy by viscous
  // wall friction. Its coefficient is independent of the motor state.
  let bd=min(p.y-bed(p.x),min(p.z,WIDTH-p.z));
  let damp=(.051+.22*(1.-smoothstep(.06,.38,length(v)))+.66*exp(-max(0.,bd)*7.))*(1.-air);
  v*=1.-damp*DT;
  if(near.open.w>.5 && near.wall.w<1.85*H){
    let traction=reactions[u32(near.open.w)-1u].feedback.xyz;
    v+=traction*smoothstep(.1,.8,near.wall.w/H)*smoothstep(.05,.8,near.before.w);
  }
  let eps=.002;
  if(p.x<wallX+eps){p.x=wallX+eps;v.x=max(v.x,cfg.drive.y);}
  if(p.x>LEN-eps){p.x=LEN-eps;v.x=min(v.x,0.);}
  if(p.z<eps){p.z=eps;v.z=max(0.,v.z);}
  if(p.z>WIDTH-eps){p.z=WIDTH-eps;v.z=min(0.,v.z);}
  let floorY=bed(p.x)+eps;
  if(p.y<floorY){
    let n=normalize(vec3f(-slope(p.x),1.,0.));
    p+=n*(floorY-p.y)*n.y;
    v-=n*min(0.,dot(v,n));v*=.974;
  }
  let c=near;
  if(c.open.w>.5 && c.wall.w<.33){
    let b=balls[u32(c.open.w)-1u];let r=p-b.p.xyz;let d=length(r);
    if(d<RAD+eps){
      let normal=r/max(.0001,d);
      let u=b.v.xyz+cross(b.w.xyz,r);
      p=b.p.xyz+normal*(RAD+eps);
      v-=normal*min(0.,dot(v-u,normal));
      v=mix(v,u,.04);
    }
  }
  p=clamp(p,vec3f(wallX+eps,eps,eps),vec3f(LEN-eps,max(CEILING,p.y),WIDTH-eps));
  p.y=max(bed(p.x)+eps,p.y);
  v=cap(v,11.);
  let production=dilute*smoothstep(1.,3.5,speed)*smoothstep(.04,.5,turbulence+abs(pic.y)*.14);
  let birth=max(sheet,select(0.,production,exposed));
  let foam=clamp(s.p.w*(1.-DT*2.3)+birth*DT*24.,0.,1.);
  var wake=0.;
  if(c.open.w>.5 && c.wall.w<1.9*H){
    let body=balls[u32(c.open.w)-1u];
    let behind=dot(p-body.p.xyz,-body.v.xyz);
    wake=smoothstep(.08,.44,behind)*smoothstep(.8,2.6,length(body.v.xyz))*smoothstep(.05,.44,body.signals.x);
  }
  let aeration=max(wake,max(s.v.w-DT*1.24,select(0.,max(air,birth),exposed && speed>1.1)));
  particles[k]=Sample(vec4f(p,foam),vec4f(v,max(0.,aeration)));
}

// Passive sub-grid phases. A slot samples an actual moving liquid marker.
// Positive signed radii represent air bubbles, negative radii fine spray.
// They resolve optical detail without adding mass to the primary liquid.
fn hash32(x:u32)->u32{
  var n=x*747796405u+2891336453u;
  n=((n>>((n>>28u)+4u))^n)*277803737u;
  return (n>>22u)^n;
}
fn rnd(x:u32)->f32{return f32(hash32(x))*2.32830644e-10;}
@compute @workgroup_size(128)
fn entrain(@builtin(global_invocation_id) id:vec3u){
  let k=id.x;if(k>=NBUB){return;}
  let j=NP+k;var b=particles[j];
  let seed=hash32(k+u32(cfg.step.x)*NBUB);
  if(b.p.w<=0.){
    var s=particles[seed%NP];
    // Importance sample freshly aerated markers near a plunging ball.
    // Spawn only from resolved liquid. Rejected samples add no bubbles.
    if(cfg.drive.z>.5 && max(s.p.w,s.v.w)<.115){
      for(var pick=1u;pick<4u;pick++){
        let sampleID=hash32(seed+pick*3517u)%NP;
        let a=particles[sampleID];
        if(max(a.p.w,a.v.w)<.115 || a.p.y>=AIRLINE){continue;}
        let cellData=grid[addr(vec3u(a.p.xyz/H+1.))];
        if(cellData.open.w<.5 || cellData.wall.w>3.27*H){continue;}
        let body=balls[u32(cellData.open.w)-1u];
        if(body.v.y>-.79 || body.signals.x<.027){continue;}
        s=a;break;
      }
    }
    let p=s.p.xyz;
    if(max(s.v.w,s.p.w)<.115 || p.y>=AIRLINE || p.y<bed(p.x)+.085){return;}
    let g=grid[addr(vec3u(p/H+1.))];
    if(g.wall.w<.008){return;}
    let r=vec3f(rnd(seed+4u),rnd(seed+7u),rnd(seed+23u));
    let speed=length(s.v.xyz);
    var entry=0.;var along=vec3f(0.);
    if(g.open.w>.5 && g.wall.w<3.1*H){
      let ball=balls[u32(g.open.w)-1u];
      let rel=p-ball.p.xyz;
      let wet=ball.signals.x;
      // The waterline on a moving sphere redirects vertical flow radially.
      let belt=smoothstep(.67*RAD,RAD,length(rel.xz))*(1.-smoothstep(.64,.97,wet));
      entry=max(0.,-ball.v.y)*belt*smoothstep(.015,.16,wet);
      along=normalize(vec3f(rel.x+.0001,0.,rel.z));
    }
    let speedup=smoothstep(.6,3.4,max(s.v.y,speed*.42+entry*.91));
    let surface=1.-smoothstep(.49,.95,g.before.w);
    let likelihood=speedup*surface*smoothstep(.11,.59,s.p.w)*smoothstep(-.5,1.6,s.v.y+entry);
    if(rnd(seed+29u)<likelihood*.84*(1.-.34*smoothstep(.4,1.1,entry)) && g.before.w>.095){
      // Break up an ejecta sheet into ballistic drops. Sub-grid velocity
      // scatter scales with measured local slip, preserving its direction.
      let fluct=length(s.v.xyz-g.after.xyz);
      let kick=entry*(.30+.69*r.x);
      var v=s.v.xyz*(.64+.35*r.z)+along*kick*.74;
      v.y=max(v.y,kick)+max(0.,s.v.y)*r.y*.33;
      v+=(r.zxy-.5)*min(2.8,.52*speed+.35*fluct+.14*entry);
      let size=.0053+.019*r.y*r.y+.0034*smoothstep(.4,2.8,entry);
      b.p=vec4f(p+(r-.5)*H*.42,.74+.62*r.z);
      b.v=vec4f(cap(v,7.5),-size);
    }else{
      let aerated=max(s.v.w,.57*s.p.w);
      let swirl=length(s.v.xyz-g.after.xyz);
      let chance=smoothstep(.11,.74,aerated)*(.37+.51*smoothstep(.15,1.1,swirl+speed*.34));
      if(g.before.w<.48 || rnd(seed+3u)>chance){return;}
      if(s.v.y>.24 && g.before.w<.81){return;}
      let size=.0045+.0185*r.x*r.x;
      b.p=vec4f(p+(r-.5)*H*.82,.42+.78*r.z);
      b.v=vec4f(s.v.xyz*.86,size);
    }
  }
  let airborne=b.v.w<0.;
  let p=b.p.xyz;
  let q=clamp(p,vec3f(.004),vec3f(LEN,CEILING,WIDTH)-.004);
  let g=grid[addr(vec3u(q/H+1.))];
  let flow=sampleMac(q);
  var size=b.v.w;
  var life=max(0.,b.p.w-DT);
  var v=b.v.xyz;
  var pos=p;
  if(airborne){
    // Fine spray falls under drag and gravity. A descending drop can
    // entrain a bubble upon re-entry, otherwise it rejoins the visible film.
    v=(v-vec3f(0.,GRAV*DT,0.))/(1.+DT*length(v)*min(.44,.0032/abs(size)));
    pos+=DT*v;
    if(flow.density>.52 && v.y<-.15){
      if(length(v-flow.velocity)<1.2 || rnd(k+164u)>.53){life=0.;}
      size=abs(size);v=mix(v,flow.velocity,.68);
    }
  }else{
    v=mix(v,flow.velocity+vec3f(0.,.16+size*9.2,0.),.19);
    pos+=DT*v;
    if(flow.density<.34){life=0.;}
  }
  if(g.open.w>.5 && g.wall.w<H){
    let ball=balls[u32(g.open.w)-1u];
    let rel=pos-ball.p.xyz;
    if(length(rel)<RAD+abs(size)){
      let n=normalize(rel+vec3f(0.,.00001,0.));
      pos=ball.p.xyz+n*(RAD+abs(size));
      v-=n*min(0.,dot(v-ball.v.xyz,n));
    }
  }
  if(pos.x<=cfg.drive.x+.01 || pos.y<=bed(pos.x) || any(pos<=vec3f(0.)) || any(pos>=vec3f(LEN,12.,WIDTH))){life=0.;}
  particles[j]=Sample(vec4f(pos,life),vec4f(v,size));
}
// Test/display probes only. These numbers never feed back into a tick.
@compute @workgroup_size(128)
fn measure(@builtin(global_invocation_id) id:vec3u){
  let k=id.x;if(k>=NP){return;}
  let s=particles[k];let x=min(NX-1u,u32(s.p.x/H));let index=x*8u;let end=NX*8u;
  atomicMax(&metrics[index],i32(s.p.y*10000.));
  var density=0.;
  if(s.p.y<=AIRLINE){density=grid[addr(vec3u(s.p.xyz/H+1.))].before.w;}
  if(density>.53){atomicMax(&metrics[index+1u],i32(s.p.y*10000.));}
  atomicAdd(&metrics[end],i32(s.p.w*100.));
  if(s.v.w>.25 && density<.32 && s.p.y>LEVEL+.05){atomicAdd(&metrics[end+1u],1);}
  // A single 32-bit sum would overflow in heavy surf. Use striped
  // reductions instead and finish adding with JS double precision.
  atomicAdd(&metrics[end+32u+(k&255u)],i32(round(dot(s.v.xyz,s.v.xyz)*4096.)));
  if(s.p.y>AIRLINE){atomicAdd(&metrics[end+6u],1);}
  if(k<NBUB){
    let b=particles[NP+k];
    if(b.p.w>0.){atomicAdd(&metrics[end+select(4u,5u,b.v.w<0.)],1);}
  }
  if(!all(abs(s.p.xyz)<vec3f(11.,13.,4.)) || !all(abs(s.v.xyz)<vec3f(12.))){atomicAdd(&metrics[end+3u],1);}
}
// A measurement from the last P2G field, sampled before projection.
// Track all interfaces along y to distinguish a rolled lip from a steep
// but single-valued wave. Exclude sphere footprints and wall ghosts.
@compute @workgroup_size(128)
fn columns(@builtin(global_invocation_id) id:vec3u){
  let k=id.x;
  if(k>=NX*NZ){return;}
  let x=1u+k%NX;let z=1u+k/NX;
  if(x<=1u || x>=NX || z<=1u || z>=NZ){return;}
  let point=(vec2f(f32(x),f32(z))-.5)*H;
  if(point.x<cfg.drive.x+H){return;}
  if(cfg.drive.z>.5){
    for(var j=0u;j<NB;j++){
      let d=point-balls[j].p.xz;
      if(dot(d,d)<(RAD+1.16*H)*(RAD+1.16*H)){return;}
    }
  }
  var top=0.;var lower=0.;var gap=0.;var wasAir=0u;var thickness=0u;
  for(var y=1u;y<=NY;y++){
    let i=addr(vec3u(x,y,z));
    let rhoNow=grid[i].before.w;
    if(rhoNow>=.50){
      thickness++;
      if(thickness==2u && wasAir>=2u && lower>.1){gap=max(gap,f32(wasAir)*H);}
      if(thickness>=2u){
        let next=grid[i+SX].before.w;
        if(next<.50){
          top=(f32(y)-.5+clamp((rhoNow-.5)/(rhoNow-next),0.,1.))*H;
          lower=top;wasAir=0u;
        }
      }
    }else{
      thickness=0u;wasAir++;
    }
  }
  if(top>0.){
    let index=(x-1u)*8u;
    atomicAdd(&metrics[index+2u],1);
    atomicAdd(&metrics[index+3u],i32(top*10000.));
    atomicAdd(&metrics[index+4u],i32(gap>.0));
    atomicMax(&metrics[index+5u],i32(gap*10000.));
    atomicMax(&metrics[index+6u],i32(top*10000.));
  }
}
