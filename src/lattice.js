// Reference configuration and mutable connectivity of the gelatin.
// Vertex slots in a hex cell are ordered by the bits X, Y, Z.
export const molds=[
  {name:'莓果',x:0,z:.018,r:.157,y:.188,n:14,m:9,flutes:10,ripple:.052,taper:.154,hard:1},
  {name:'薄荷',x:-.32,z:-.048,r:.111,y:.156,n:10,m:7,flutes:4,ripple:.006,taper:.303,hard:1.72},
  {name:'蜜橙',x:.317,z:-.044,r:.113,y:.143,n:10,m:7,flutes:6,ripple:.064,taper:.114,hard:.69}
]
export const sides=[[0,4,6,2],[1,3,7,5],[0,1,5,4],[2,6,7,3],[0,2,3,1],[4,5,7,6]]
export const distance=(p,i,j)=>Math.hypot(p[i]-p[j],p[i+1]-p[j+1],p[i+2]-p[j+2])
const point=(u,t,v,shape)=>{
  // Area-preserving concentric square-to-disc map. Interior nodes fill
  // the entire mould, including its axis. There are no coincident poles.
  let x=0,z=0,r=0
  if(u!==0 || v!==0){
    let theta
    if(Math.abs(u)>Math.abs(v)){r=u;theta=Math.PI*.25*v/u}
    else{r=v;theta=Math.PI*(.5-.25*u/v)}
    x=r*Math.cos(theta);z=r*Math.sin(theta);r=Math.abs(r)
  }
  // Retain some square curvature at the four outer corners. Mapping
  // the corners all the way to a fluted circle can invert their Jacobian.
  x+=.165*(u-x);z+=.165*(v-z)
  const a=Math.atan2(z,x)
  const fluting=1+shape.ripple*(Math.cos(shape.flutes*a-.15)+.082*Math.cos(2*shape.flutes*a-.3))*r**2
  const radius=shape.r*.98*(1.024-shape.taper*t**1.75-.071*(1-t)**18-.074*t**15)*fluting
  const height=shape.y*(t+r**7*(.037*(1-t)**11-.064*t**10))
  return [shape.x+x*radius,height,shape.z+z*radius]
}
// Columns of the trilinear map's Jacobian at a cell's centre.
export function basis(p,ids,a,b){
  const i0=3*ids[a],i1=3*ids[a+1],i2=3*ids[a+2],i3=3*ids[a+3]
  const i4=3*ids[a+4],i5=3*ids[a+5],i6=3*ids[a+6],i7=3*ids[a+7]
  for(let k=0;k<3;k++){
    const x0=p[i0+k],x1=p[i1+k],x2=p[i2+k],x3=p[i3+k]
    const x4=p[i4+k],x5=p[i5+k],x6=p[i6+k],x7=p[i7+k]
    b[k]=.25*(x1-x0+x3-x2+x5-x4+x7-x6)
    b[k+3]=.25*(x2-x0+x3-x1+x6-x4+x7-x5)
    b[k+6]=.25*(x4-x0+x5-x1+x6-x2+x7-x3)
  }
}
export const determinant=b=>b[0]*(b[4]*b[8]-b[5]*b[7])+b[1]*(b[5]*b[6]-b[3]*b[8])+b[2]*(b[3]*b[7]-b[4]*b[6])
export function inverse(b){
  const d=1/determinant(b),a=new Float64Array(9)
  for(let j=0;j<3;j++){
    const i=(j+1)%3*3,k=(j+2)%3*3
    a[3*j]=d*(b[i+1]*b[k+2]-b[i+2]*b[k+1])
    a[3*j+1]=d*(b[i+2]*b[k]-b[i]*b[k+2])
    a[3*j+2]=d*(b[i]*b[k+1]-b[i+1]*b[k])
  }
  return a
}
export function createLattice(g,shape){
  const {n,m}=shape,dx=n+1,dy=m+1
  const originalCount=dx*dy*dx,cells=n*m*n
  g.shape=shape;g.originalCount=originalCount;g.cells=cells;g.count=originalCount
  const capacity=g.capacity=8*cells
  const ref=g.rest=new Float64Array(capacity*3)
  const ids=g.nodes=new Uint32Array(8*cells)
  const nb=g.neighbour=new Int32Array(6*cells).fill(-1)
  g.broken=new Uint8Array(6*cells)
  g.source=new Uint32Array(capacity)
  const V=g.volumes=new Float64Array(cells)
  const centres=g.centres=new Float64Array(3*cells)
  const initial=g.inverseBasis=new Float64Array(9*cells)
  g.restVolume=0;g.revision=0;g.brokenCount=0
  const adj=g.incident=Array.from({length:originalCount},()=>[])
  for(let z=0,l=0;z<=n;z++)for(let y=0;y<=m;y++)for(let x=0;x<=n;x++,l++){
    ref.set(point(2*x/n-1,y/m,2*z/n-1,shape),3*l);g.source[l]=l
  }
  const b=new Float64Array(9)
  for(let z=0,c=0;z<n;z++)for(let y=0;y<m;y++)for(let x=0;x<n;x++,c++){
    for(let i=0;i<8;i++){
      const slot=8*c+i
      const l=x+(i&1)+dx*(y+((i>>1)&1)+dy*(z+(i>>2)))
      adj[l].push(slot);ids[slot]=l
      for(let k=0;k<3;k++)centres[3*c+k]+=ref[3*l+k]/8
    }
    nb.set([x?c-1:-1,x<n-1?c+1:-1,y?c-n:-1,y<m-1?c+n:-1,z?c-n*m:-1,z<n-1?c+n*m:-1],c*6)
    basis(ref,ids,8*c,b)
    V[c]=determinant(b)
    if(V[c]<=0)throw Error('Invalid reference cell')
    g.restVolume+=V[c]
    initial.set(inverse(b),9*c)
  }
  g.mass=new Float64Array(capacity);g.invMass=new Float64Array(capacity)
  g.x=ref.slice();g.prev=ref.slice();g.v=new Float64Array(ref.length)
  g.component=new Int32Array(cells);g.island=new Int32Array(capacity)
  g.surfaceMask=new Uint8Array(capacity);g.grad=new Float64Array(capacity*3)
  g.volLambda=new Float64Array(cells);g.centreBasis=new Float64Array(9);g.localGrad=new Float64Array(24)
  g.ground=new Float64Array(capacity);g.patches=new Set()
  g.edgeCount=0
  g.endpoints=new Uint32Array(cells*56)
  g.springs=new Float64Array(cells*28*3)
  hourglassBasis(g)
  rebuild(g)
}
function components(g){
  const {component,neighbour,broken,volumes,cells}=g
  const stack=new Int32Array(cells)
  component.fill(-1);const parts=[]
  for(let seed=0;seed<cells;seed++){
    if(component[seed]>=0)continue
    const label=parts.length
    let n=1,volume=0,count=0
    stack[0]=seed;component[seed]=label
    while(n){
      const i=stack[--n];volume+=volumes[i];count++
      for(let d=i*6;d<i*6+6;d++){
        const j=neighbour[d]
        if(j>=0 && component[j]<0 && !broken[d]){component[j]=label;stack[n++]=j}
      }
    }
    parts.push({volume,count})
  }
  g.parts=parts
  g.partVolume=new Float64Array(parts.length)
  g.partNorm=new Float64Array(parts.length)
}
// A corner is shared if its incident cells are still connected *around
// that corner*. Duplicating it by whole-body components would suppress
// partially open cracks. Node position and velocity are inherited exactly.
function splitCorners(g){
  const {incident,neighbour,broken,nodes}=g
  const visited=new Uint8Array(8)
  const stack=new Uint32Array(8)
  for(const original of g.patches){
    const slots=incident[original]
    visited.fill(0)
    const used=new Set()
    for(let a=0;a<slots.length;a++){
      if(visited[a])continue
      const old=nodes[slots[a]]
      let v=old
      if(used.has(old)){
        v=g.count++;g.source[v]=original
        for(let k=0;k<3;k++){
          const i=3*v+k,j=3*old+k
          g.rest[i]=g.rest[j];g.x[i]=g.x[j];g.prev[i]=g.prev[j];g.v[i]=g.v[j]
        }
      }
      used.add(old)
      let m=1;stack[0]=a;visited[a]=1
      while(m){
        const i=slots[stack[--m]],cell=i>>3
        nodes[i]=v
        for(let k=0;k<3;k++){
          const face=cell*6+2*k+((i>>k)&1),next=neighbour[face]
          if(next<0 || broken[face])continue
          for(let j=0;j<slots.length;j++){
            if(slots[j]>>3===next && !visited[j]){visited[j]=1;stack[m++]=j}
          }
        }
      }
    }
  }
  g.patches.clear()
}
export function unbond(g,c,d){
  const face=6*c+d,other=g.neighbour[face]
  if(g.broken[face] || other<0)return false
  g.broken[face]=g.broken[other*6+(d^1)]=1
  g.brokenCount++
  for(const k of sides[d])g.patches.add(g.source[g.nodes[c*8+k]])
  return true
}
export function rebuild(g){
  if(g.patches.size)splitCorners(g)
  components(g)
  const {mass,invMass,nodes,neighbour,broken,rest,component,island,surfaceMask,endpoints,springs}=g
  mass.fill(0);surfaceMask.fill(0)
  const surface=g.surface=[],faces=g.faces=[]
  const map=new Map()
  let ne=0
  for(let c=0;c<g.cells;c++){
    const V=g.volumes[c],base=8*c
    for(let i=0;i<8;i++){
      const a=nodes[base+i]
      mass[a]+=V*g.rho/8;island[a]=component[c]
      // All edges, face diagonals and body diagonals contribute to
      // deviatoric stiffness. Parallel springs on intact cells are merged.
      for(let j=i+1;j<8;j++){
        const b=nodes[base+j],key=Math.min(a,b)*g.capacity+Math.max(a,b)
        let k=map.get(key)
        if(k===undefined){
          k=ne++;map.set(key,k)
          endpoints[k*2]=a;endpoints[k*2+1]=b
          springs[3*k]=distance(rest,3*a,3*b);springs[3*k+1]=0
        }
        springs[3*k+1]+=V
      }
    }
    for(let d=0;d<6;d++){
      const j=c*6+d
      if(neighbour[j]>=0 && !broken[j])continue
      const quad=sides[d].map(k=>nodes[base+k])
      faces.push({quad,cut:!!broken[j],cell:c,side:d})
      for(const a of quad)if(!surfaceMask[a]){surfaceMask[a]=1;surface.push(a)}
    }
  }
  g.edgeCount=ne
  for(let i=0;i<ne;i++){
    const len=springs[3*i]
    springs[3*i+1]=28*len*len/(5*springs[3*i+1])
  }
  for(let i=0;i<g.count;i++)invMass[i]=1/mass[i]
  g.cellShared=g.cells;g.edgeShared=ne
  if(!g.brokenCount&&!(g.shape.n&1))pairConstraints(g,map)
  g.totalMass=g.restVolume*g.rho
  g.revision++
}
// Pair constraints on opposite sides of the intact lattice. Each pair
// reads the same pre-update values on its shared edge. This is block
// Jacobi within a pair, Gauss-Seidel between pairs. No geometric symmetry
// is imposed on the deformed state, external forces or velocities.
function pairConstraints(g,map){
  const {n,m}=g.shape,dx=n+1,sheet=dx*(m+1)
  const halfTurn=v=>n-v%dx+dx*(Math.floor(v/dx)%(m+1))+(n-Math.floor(v/sheet))*sheet
  const a=[],b=[]
  const {endpoints:ends,springs:s}=g
  for(let i=0;i<g.edgeCount;i++){
    let x=ends[2*i],y=ends[2*i+1]
    const X=halfTurn(x),Y=halfTurn(y)
    const j=map.get(Math.min(X,Y)*g.capacity+Math.max(X,Y))
    if(j<i)continue
    if(j===i || (x!==X && y!==Y)){a.push(i);if(i!==j)a.push(j);continue}
    for(const q of [i,j]){
      const k=2*q
      if(ends[k]!==halfTurn(ends[k])){
        const tmp=ends[k];ends[k]=ends[k+1];ends[k+1]=tmp
      }
      b.push(q)
    }
  }
  g.edgeShared=a.length
  const e0=ends.slice(0,g.edgeCount*2),s0=s.slice(0,g.edgeCount*3)
  a.push(...b)
  for(let i=0;i<a.length;i++){
    const j=a[i]
    ends[2*i]=e0[2*j];ends[2*i+1]=e0[2*j+1]
    s[3*i]=s0[3*j];s[3*i+1]=s0[3*j+1]
  }
  const order=g.cellOrder=new Uint32Array(g.cells)
  const common=g.sharedSlot=new Int8Array(g.cells).fill(-1)
  let k=0,t=g.cellShared=g.cells-4*m
  for(let i=0;i<g.cells/2;i++){
    const x=i%n,z=Math.floor(i/(m*n)),y=Math.floor(i/n)%m
    const j=n-1-x+n*(y+m*(n-1-z))
    if((x===n/2||x===n/2-1)&&z===n/2-1){
      common[i]=(x===n/2?4:5);common[j]=5-common[i]
      order[t++]=i;order[t++]=j
    }else{order[k++]=i;order[k++]=j}
  }
  g.deferred=new Float64Array(6)
}
// Orthonormal basis of the four non-affine modes of each hexahedron.
// The inner products with a constant, X, Y and Z all vanish. As a result
// the stabilisation preserves translations, rotations and homogeneous
// strain, including shear in a non-cubical rest element.
function hourglassBasis(g){
  const B=g.modes=new Float64Array(g.cells*32),xyz=g.rest
  g.length2=new Float64Array(g.cells)
  const P=Array.from({length:8},()=>new Float64Array(8))
  for(let c=0;c<g.cells;c++){
    g.length2[c]=g.volumes[c]**(2/3)
    for(let k=0;k<8;k++){
      const j=3*g.nodes[c*8+k],a=(k&1)?1:-1,b=(k&2)?1:-1,d=(k&4)?1:-1
      P[0][k]=1;P[1][k]=xyz[j];P[2][k]=xyz[j+1];P[3][k]=xyz[j+2]
      P[4][k]=a*b;P[5][k]=a*d;P[6][k]=b*d;P[7][k]=a*b*d
    }
    for(let h=0;h<8;h++){
      const v=P[h]
      for(let j=0;j<h;j++){
        let d=0
        for(let k=0;k<8;k++)d+=v[k]*P[j][k]
        for(let k=0;k<8;k++)v[k]-=d*P[j][k]
      }
      const len=1/Math.hypot(...v)
      for(let k=0;k<8;k++){
        v[k]*=len
        if(h>=4)B[32*c+4*k+h-4]=v[k]
      }
    }
  }
}
