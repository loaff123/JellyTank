// One Catmull-Clark split of the actual voxel boundary, including every
// newly exposed interface. Only shading data is filtered. These vertices
// never participate in a physics step.
export class Surface {
  constructor(g){
    this.g=g;this.rev=g.revision
    const map=new Map(),pts=this.pts=[],edges=this.edges=[],quads=this.quads=[]
    const local=new Int32Array(g.count)
    for(const v of g.surface){
      local[v]=pts.length
      pts.push({v,edges:[],faces:[]})
    }
    for(const {quad,cut,cell} of g.faces){
      const ids=quad.map(id=>local[id]),n=quads.length,es=[]
      for(let j=0;j<4;j++){
        const a=ids[j],b=ids[(j+1)%4],key=Math.min(a,b)*g.count+Math.max(a,b)
        let e=map.get(key)
        if(e===undefined){
          e=edges.length;map.set(key,e)
          edges.push({a,b,faces:[]});pts[a].edges.push(e);pts[b].edges.push(e)
        }
        edges[e].faces.push(n);pts[a].faces.push(n)
        es.push(e)
      }
      quads.push({ids,cut,cell,es})
    }
    this.num=pts.length+edges.length+quads.length
    const triangles=this.triangles=new Uint32Array(quads.length*24)
    this.a=new Float32Array(this.num*12)
    this.tmp=new Float32Array(this.num*3)
    this.base=pts.length+edges.length
    for(let n=0;n<quads.length;n++){
      const {ids,es,cut}=quads[n]
      for(let j=0;j<4;j++){
        const a=ids[j],b=pts.length+es[j],c=this.base+n,d=pts.length+es[(j+3)%4]
        triangles.set([a,b,c,a,c,d],n*24+6*j)
      }
      this.a[12*(this.base+n)+3]=+cut
    }
    this.evaluate(g.rest,8);this.evaluate(g.x,0);this.normals()
  }
  evaluate(x,offset){
    const {pts,edges,quads,base,a}=this
    const ne=pts.length
    for(let i=0;i<quads.length;i++){
      const {ids}=quads[i],k=12*(base+i)+offset
      const i0=3*pts[ids[0]].v,i1=3*pts[ids[1]].v,i2=3*pts[ids[2]].v,i3=3*pts[ids[3]].v
      for(let j=0;j<3;j++)a[k+j]=.25*(x[i0+j]+x[i1+j]+x[i2+j]+x[i3+j])
    }
    for(let i=0;i<edges.length;i++){
      const e=edges[i],k=12*(ne+i)+offset,u=3*pts[e.a].v,v=3*pts[e.b].v
      const f=e.faces[0],h=e.faces[1]??f
      const face1=12*(base+f)+offset,face2=12*(base+h)+offset
      const cut=(+quads[f].cut + +quads[h].cut)*.5
      if(offset===8)a[k-5]=cut
      // Use a sharper boundary on the lips of a tear.
      const w=cut===.5?.135:.25
      for(let j=0;j<3;j++)a[k+j]=(.5-w)*(x[u+j]+x[v+j])+w*(a[face1+j]+a[face2+j])
    }
    for(let i=0;i<pts.length;i++){
      const p=pts[i],n=p.edges.length,k=i*12+offset
      let sx=0,sy=0,sz=0,cuts=0
      for(const f of p.faces){
        const t=(base+f)*12+offset
        sx+=a[t];sy+=a[t+1];sz+=a[t+2];cuts+=+quads[f].cut
      }
      for(const id of p.edges){
        const e=edges[id],t=pts[e.a===i?e.b:e.a].v*3
        sx+=x[t];sy+=x[t+1];sz+=x[t+2]
      }
      const inv=1/((p.faces.length+n)*n*.5)
      const s=p.v*3
      const amount=cuts>0 && cuts<p.faces.length?.65:1
      const k0=1-2*amount/n
      a[k]=k0*x[s]+sx*amount*inv
      a[k+1]=k0*x[s+1]+sy*amount*inv
      a[k+2]=k0*x[s+2]+sz*amount*inv
      if(offset===8)a[k-5]=cuts/p.faces.length
    }
  }
  normals(){
    const {triangles:q,a,num,tmp}=this
    for(let i=0;i<num;i++){a[12*i+4]=0;a[12*i+5]=0;a[12*i+6]=0}
    for(let k=0;k<q.length;k+=6){
      const i=q[k]*12,j=q[k+1]*12,l=q[k+2]*12,m=q[k+5]*12
      const x=a[l]-a[i],y=a[l+1]-a[i+1],z=a[l+2]-a[i+2],u=a[m]-a[j],v=a[m+1]-a[j+1],w=a[m+2]-a[j+2]
      const nx=y*w-z*v,ny=z*u-x*w,nz=x*v-y*u
      a[i+4]+=nx;a[i+5]+=ny;a[i+6]+=nz
      a[j+4]+=nx;a[j+5]+=ny;a[j+6]+=nz
      a[l+4]+=nx;a[l+5]+=ny;a[l+6]+=nz
      a[m+4]+=nx;a[m+5]+=ny;a[m+6]+=nz
    }
    for(let i=0;i<num;i++){
      const k=12*i
      const inv=1/Math.sqrt(a[k+4]**2+a[k+5]**2+a[k+6]**2+1e-30)
      a[k+4]*=inv;a[k+5]*=inv;a[k+6]*=inv
      tmp[i*3]=a[k+4]*7;tmp[i*3+1]=a[k+5]*7;tmp[i*3+2]=a[k+6]*7
    }
    for(let k=0;k<q.length;k+=6){
      for(let j=0;j<4;j++){
        const i=q[k+(j===3?5:j)]*3,l=q[k+(j===2?5:(j+1)%4)]*3
        for(let v=0;v<3;v++){
          tmp[i+v]+=a[l*4+4+v];tmp[l+v]+=a[i*4+4+v]
        }
      }
    }
    for(let i=0;i<num;i++){
      const k=12*i,j=3*i,inv=1/Math.sqrt(tmp[j]**2+tmp[j+1]**2+tmp[j+2]**2+1e-30)
      a[k+4]=tmp[j]*inv;a[k+5]=tmp[j+1]*inv;a[k+6]=tmp[j+2]*inv
    }
  }
  update(){
    this.evaluate(this.g.x,0);this.normals()
  }
}

// A threaded BVH. The tree is partitioned by material coordinates and
// fragment ID on topology changes and refitted to the live geometry.
export class Acceleration {
  constructor(){
    this.meshes=[]
  }
  rebuild(){
    const patches=[]
    let total=0
    for(const [i,m] of this.meshes.entries()){
      m.offset=total;total+=m.num
      for(let k=0;k<m.quads.length;k++){
        const face=m.quads[k],r=(m.base+k)*12
        const part=m.g.island[m.pts[face.ids[0]].v]
        patches.push({m,index:k,mat:i+(face.cut?3:0),key:[m.a[r+8]+part*1.6,m.a[r+9],m.a[r+10]],part})
      }
    }
    this.vertices=new Float32Array(total*12)
    const count=2*patches.length-1
    this.bounds=new Float32Array(count*8)
    this.words=new Uint32Array(this.bounds.buffer)
    this.triangles=new Uint32Array(patches.length*32)
    this.size=count
    let next=0,tri=0
    const recurse=(start,end)=>{
      const i=next++,k=i*8
      if(end-start===1){
        const {m,index,mat,part}=patches[start]
        this.words[k+3]=tri+1
        for(let j=0;j<8;j++){
          const a=index*24+j*3
          const u=m.triangles
          const l=4*tri++
          this.triangles[l]=m.offset+u[a];this.triangles[l+1]=m.offset+u[a+1];this.triangles[l+2]=m.offset+u[a+2]
          this.triangles[l+3]=mat+16*part
        }
      }else{
        let axis=0,longest=0
        for(let j=0;j<3;j++){
          let min=1e6,max=-1e6
          for(let k=start;k<end;k++){
            const v=patches[k].key[j];min=Math.min(min,v);max=Math.max(max,v)
          }
          if(max-min>longest){axis=j;longest=max-min}
        }
        // Median partition in place. Sorting every subtree causes
        // long frames exactly when a new fracture surface becomes visible.
        const mid=(start+end)>>1
        let lo=start,hi=end-1
        while(lo<hi){
          let a=lo,b=hi
          const pivot=patches[(lo+hi)>>1].key[axis]
          while(a<=b){
            while(patches[a].key[axis]<pivot)a++
            while(patches[b].key[axis]>pivot)b--
            if(a<=b){
              const temp=patches[a];patches[a++]=patches[b];patches[b--]=temp
            }
          }
          if(mid<=b)hi=b
          else if(mid>=a)lo=a
          else break
        }
        recurse(start,mid);recurse(mid,end)
      }
      this.words[k+7]=next
    }
    recurse(0,patches.length)
  }
  update(gels){
    let changed=false
    for(const [i,g] of gels.entries()){
      const mesh=this.meshes[i]
      if(!mesh||mesh.g!==g||mesh.rev!==g.revision){
        this.meshes[i]=new Surface(g);changed=true
      }else if(!g.sleep)mesh.update()
    }
    if(changed)this.rebuild()
    const {bounds:t,words:u,triangles:f,vertices:p}=this
    for(const m of this.meshes)p.set(m.a,12*m.offset)
    for(let k=t.length-8;k>=0;k-=8){
      const a=u[k+3]
      if(a){
        let x=10,y=10,z=10,X=-10,Y=-10,Z=-10
        for(let i=(a-1)*4;i<(a-1)*4+32;i+=4){
          for(let j=0;j<3;j++){
            const v=f[i+j]*12
            x=Math.min(x,p[v]);y=Math.min(y,p[v+1]);z=Math.min(z,p[v+2])
            X=Math.max(X,p[v]);Y=Math.max(Y,p[v+1]);Z=Math.max(Z,p[v+2])
          }
        }
        t[k]=x-.00001;t[k+1]=y-.00001;t[k+2]=z-.00001
        t[k+4]=X+.00001;t[k+5]=Y+.00001;t[k+6]=Z+.00001
      }else{
        const left=k+8,right=u[left+7]*8
        for(let j=0;j<3;j++){
          t[k+j]=Math.min(t[left+j],t[right+j]);t[k+j+4]=Math.max(t[left+j+4],t[right+j+4])
        }
      }
    }
    return changed
  }
}
