import {Acceleration} from './surface.js'
import {shader,storage} from './fluid.js'
import {view} from './optics.js'
export const jellyHome=()=>({target:[0,.302,.015],az:.091,el:.295,dist:1.79,span:1.375})

export class JellyView {
  static async create(canvas,d,sim){
    const j=new JellyView()
    j.d=d;j.canvas=canvas;j.sim=sim;j.tree=new Acceleration()
    j.ctx=canvas.getContext('webgpu')
    j.format=navigator.gpu.getPreferredCanvasFormat()
    j.ctx.configure({device:d,format:j.format,alphaMode:'opaque'})
    j.view=d.createBuffer({size:96,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})
    j.shadow=[0,1,2].map(()=>d.createTexture({size:[640,384],usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.STORAGE_BINDING,format:'rgba16float'}))
    j.sampler=d.createSampler({magFilter:'linear',minFilter:'linear'})
    const head=await (await fetch(new URL('rays.wgsl',import.meta.url))).text()
    const [studio,shadow,post]=await Promise.all([shader(d,'gel.wgsl',head),shader(d,'shadow.wgsl',head),shader(d,'finish.wgsl')])
    const render=(module,fragment,format)=>d.createRenderPipelineAsync({layout:'auto',vertex:{module,entryPoint:'screen'},fragment:{module,entryPoint:fragment,targets:[{format}]}})
    const compute=entryPoint=>d.createComputePipelineAsync({label:entryPoint,layout:'auto',compute:{module:shadow,entryPoint}})
    ;[j.ray,j.final,j.under,j.spreadX,j.spreadY]=await Promise.all([render(studio,'shade','rgba16float'),render(post,'resolve',j.format),compute('underside'),compute('spreadX'),compute('spreadY')])
    return j
  }
  group(pipe,objects){
    return this.d.createBindGroup({layout:pipe.getBindGroupLayout(0),entries:Object.entries(objects).map(([n,r])=>({
      binding:Number(n),resource:r instanceof GPUBuffer?{buffer:r}:r
    }))})
  }
  allocate(capacity,balls){
    if(this.buffers)for(const buf of this.buffers)buf.destroy()
    this.capacity=Math.max(4096,capacity*2);this.maxBalls=Math.max(32,balls*2)
    const d=this.d,n=this.capacity
    this.buffers=[storage(d,n*2*32,'BVH'),storage(d,n*9*48,'skin'),storage(d,n*8*16,'triangles'),storage(d,this.maxBalls*32,'impactors')]
    const [tree,verts,faces,orbs]=this.buffers
    const [src,tmp,local]=this.shadow.map(t=>t.createView())
    const inputs={0:this.view,1:tree,2:verts,3:faces,4:orbs}
    this.drawGroup=this.group(this.ray,{...inputs,5:src,6:this.sampler,7:local})
    this.shadowGroups=[
      this.group(this.under,{...inputs,5:src,8:local}),
      this.group(this.spreadX,{5:tmp,6:src,7:this.sampler}),
      this.group(this.spreadY,{5:src,6:tmp,7:this.sampler})
    ]
  }
  resize(width,height,scale=1){
    if(this.color && this.canvas.width===width && this.canvas.height===height && this.scale===scale)return
    this.scale=scale
    this.color?.destroy();this.canvas.width=width;this.canvas.height=height
    this.color=this.d.createTexture({size:[width*scale,height*scale],format:'rgba16float',usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT})
    this.post=this.group(this.final,{0:this.color.createView(),1:this.sampler})
  }
  draw(camera=jellyHome()){
    const {tree,sim,d}=this,w=this.color?.width??this.canvas.width,h=this.color?.height??this.canvas.height
    if(!this.color)this.resize(w,h)
    let upload=tree.update(sim.gels)
    if(!this.buffers||tree.size>this.capacity*2||sim.balls.length>this.maxBalls){
      this.allocate(Math.ceil(tree.size/2),sim.balls.length);upload=true
    }
    const [bounds,verts,triangles,orbs]=this.buffers
    const {eye,front,right,up,half}=view(camera,w/h)
    const header=new Float32Array(24)
    header.set([...eye,0,...front,0,...right,0,...up,0,w,h,half,w/h])
    new Uint32Array(header.buffer,80).set([tree.size,sim.balls.length,0,0])
    const s=new Float32Array(sim.balls.length*8)
    for(const [i,b] of sim.balls.entries())s.set([...b.p,b.r,...b.q],8*i)
    d.queue.writeBuffer(this.view,0,header)
    d.queue.writeBuffer(bounds,0,tree.bounds);d.queue.writeBuffer(verts,0,tree.vertices)
    if(upload)d.queue.writeBuffer(triangles,0,tree.triangles)
    if(s.length)d.queue.writeBuffer(orbs,0,s)
    const enc=d.createCommandEncoder({label:'Jelly ray tracing'})
    const pass=enc.beginComputePass()
    ;[this.under,this.spreadX,this.spreadY].forEach((pipe,i)=>{
      pass.setPipeline(pipe);pass.setBindGroup(0,this.shadowGroups[i]);pass.dispatchWorkgroups(80,48)
    })
    pass.end()
    const blit=(texture,pipeline,group)=>{
      const p=enc.beginRenderPass({colorAttachments:[{view:texture.createView(),loadOp:'clear',clearValue:[.82,.92,.98,1],storeOp:'store'}]})
      p.setPipeline(pipeline);p.setBindGroup(0,group);p.draw(3);p.end()
    }
    blit(this.color,this.ray,this.drawGroup)
    blit(this.ctx.getCurrentTexture(),this.final,this.post)
    d.queue.submit([enc.finish()])
  }
  destroy(){
    for(const b of [...(this.buffers||[]),...this.shadow,this.view,this.color])b?.destroy()
    this.ctx.unconfigure()
  }
}
