import {TRACERS,H,NX,NY,NZ,L,W,shader,storage} from './fluid.js'
import {view} from './optics.js'

export const tankHome=()=>({target:[4.70,1.99,W/2],az:.118,el:.258,dist:18.5,span:13.68})
const bytes=GPU=>GPU.TEXTURE_BINDING|GPU.STORAGE_BINDING
export class TankView {
  static async create(canvas,fluid){
    const self=new TankView()
    self.canvas=canvas;self.sim=fluid;const d=self.d=fluid.d
    self.ctx=canvas.getContext('webgpu');self.format=navigator.gpu.getPreferredCanvasFormat()
    self.ctx.configure({device:d,format:self.format,alphaMode:'opaque'})
    self.buffers=[];self.textures=[]
    const bind=(pipeline,mapping)=>d.createBindGroup({layout:pipeline.getBindGroupLayout(0),
      entries:Object.entries(mapping).map(([n,r])=>({binding:Number(n),resource:r instanceof GPUBuffer?{buffer:r}:r}))})
    const alloc=(size,name)=>{const b=storage(d,size,name);self.buffers.push(b);return b}
    const tex=(size,label)=>{
      const t=d.createTexture({size,label,dimension:size.length===3?'3d':'2d',format:'rgba16float',usage:bytes(GPUTextureUsage)})
      self.textures.push(t);return t.createView()
    }
    const size=[NX*2,NY*2,NZ*2]
    const v1=tex(size,'particle density'),v2=tex(size,'filtered density')
    const A=self.acc=alloc(NX*NY*NZ*8*8,'voxel deposit')
    const light=self.light=alloc(NX*NZ*16*4,'photons')
    const photo=tex([NX*4,NZ*4],'irradiance')
    const linear=d.createSampler({minFilter:'linear',magFilter:'linear'})
    self.frame=d.createBuffer({size:96,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})
    const lib=fluid.header+'\n'+await (await fetch(new URL('view.wgsl',import.meta.url))).text()
    const [field,caustic,cast,mist,finish]=await Promise.all([shader(d,'field.wgsl',fluid.header),shader(d,'caustic.wgsl',lib),
      shader(d,'tank.wgsl',lib),shader(d,'spray.wgsl',lib),shader(d,'finish.wgsl')])
    const proc=async(module,entryPoint,bindings,dims)=>{
      const p=await d.createComputePipelineAsync({layout:'auto',label:entryPoint,compute:{module,entryPoint}})
      const group=bind(p,bindings)
      return pass=>{pass.setPipeline(p);pass.setBindGroup(0,group);pass.dispatchWorkgroups(...dims)}
    }
    const dims=[NX/4,NY/2,NZ/2]
    const camera={0:self.frame,1:v2,2:linear}
    const render=async(module,vertex,fragment,bindings,transparent=false)=>{
      const pipeline=await d.createRenderPipelineAsync({label:fragment,layout:'auto',vertex:{module,entryPoint:vertex},
        fragment:{module,entryPoint:fragment,targets:[{format:'rgba16float',...(transparent?{blend:{
          color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha'},alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha'}
        }}:{})}]},depthStencil:{format:'depth32float',depthCompare:'less-equal',depthWriteEnabled:!transparent}})
      const group=bind(pipeline,bindings)
      return (pass,...n)=>{pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.draw(...n)}
    }
    self.passes=await Promise.all([
      proc(field,'raster',{0:fluid.particles,1:A},[Math.ceil((fluid.count+TRACERS)/128)]),
      proc(field,'pack',{1:A,2:v1,5:fluid.balls},dims),
      proc(field,'bx',{2:v2,3:v1,4:linear},dims),proc(field,'by',{2:v1,3:v2,4:linear},dims),proc(field,'bz',{2:v2,3:v1,4:linear},dims),
      proc(caustic,'trace',{...camera,3:fluid.balls,4:light},[NX,NZ]),proc(caustic,'filterLight',{4:light,7:photo},[NX/2,NZ/2])
    ])
    self.cast=await render(cast,'full','shade',{...camera,3:fluid.balls,6:photo})
    self.spray=await render(mist,'droplet','mist',{...camera,5:fluid.particles},true)
    self.finish=await d.createRenderPipelineAsync({layout:'auto',vertex:{module:finish,entryPoint:'screen'},fragment:{module:finish,entryPoint:'resolve',targets:[{format:self.format}]}})
    self.bindPost=view=>bind(self.finish,{0:view,1:linear})
    return self
  }
  resize(w,h,scale=1){
    if(this.color && this.canvas.width===w&&this.canvas.height===h && this.scale===scale)return
    this.scale=scale
    this.canvas.width=w;this.canvas.height=h
    const d=this.d
    this.depth?.destroy();this.color?.destroy()
    this.depth=d.createTexture({size:[w*scale,h*scale],format:'depth32float',usage:GPUTextureUsage.RENDER_ATTACHMENT})
    this.color=d.createTexture({size:[w*scale,h*scale],format:'rgba16float',usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT})
    this.post=this.bindPost(this.color.createView())
  }
  draw(camera=tankHome()){
    const w=this.color?.width??this.canvas.width,h=this.color?.height??this.canvas.height
    if(!this.color)this.resize(w,h)
    const {eye,front,right,up,half}=view(camera,w/h),f=this.sim
    const info=new Float32Array([...eye,0,...front,0,...right,0,...up,0,w,h,half,w/h,f.paddle,Number(f.active||f.held),f.time,f.lastSpeed])
    this.d.queue.writeBuffer(this.frame,0,info)
    const enc=this.d.createCommandEncoder({label:'3D volume and studio'})
    enc.clearBuffer(this.acc);enc.clearBuffer(this.light)
    const compute=enc.beginComputePass()
    for(const f of this.passes)f(compute)
    compute.end()
    const target=view=>[{view,clearValue:[.8,.86,.92,1],loadOp:'clear',storeOp:'store'}]
    const scene=enc.beginRenderPass({colorAttachments:target(this.color.createView()),
      depthStencilAttachment:{view:this.depth.createView(),depthLoadOp:'clear',depthClearValue:1,depthStoreOp:'discard'}})
    this.cast(scene,3)
    this.spray(scene,6,f.count+TRACERS)
    scene.end()
    const post=enc.beginRenderPass({colorAttachments:target(this.ctx.getCurrentTexture().createView())})
    post.setPipeline(this.finish);post.setBindGroup(0,this.post);post.draw(3);post.end()
    this.d.queue.submit([enc.finish()])
  }
  destroy(){
    for(const b of [...this.buffers,...this.textures,this.frame,this.depth,this.color])b?.destroy()
    this.ctx.unconfigure()
  }
}
