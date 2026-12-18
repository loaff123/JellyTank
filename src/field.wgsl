// Reconstruct a scalar field at twice the MAC resolution in all three
// dimensions. This is a full 3-D isosurface, including inverted sheets.
struct Sample { p:vec4f, v:vec4f }
struct Volume { mass:atomic<u32>, foam:atomic<u32> }
struct Sphere {p:vec4f,v:vec4f,q:vec4f,w:vec4f,signals:vec4f}
@group(0) @binding(0) var<storage,read> samples:array<Sample>;
@group(0) @binding(1) var<storage,read_write> acc:array<Volume>;
@group(0) @binding(2) var targetTex:texture_storage_3d<rgba16float,write>;
@group(0) @binding(3) var sourceTex:texture_3d<f32>;
@group(0) @binding(4) var linearSampler:sampler;
@group(0) @binding(5) var<storage,read> spheres:array<Sphere>;
const DIM=vec3u(NX,NY,NZ)*2u;
const RES=vec3f(DIM);
const SCALE=4096.;
fn address(c:vec3u)->u32 {return c.x+DIM.x*(c.y+DIM.y*c.z);}
@compute @workgroup_size(128)
fn raster(@builtin(global_invocation_id) id:vec3u){
  if(id.x>=NP+NBUB){return;}
  let p=samples[id.x];
  let fine=id.x>=NP;
  if(fine && (p.p.w<=0. || p.v.w>=-.004)){return;}
  // Surface reconstruction only. Include the projected opacity of
  // nearby sheet fragments so a contiguous rim is rendered as liquid.
  var fill=1.;
  var aeration=max(p.p.w,p.v.w*.53);
  if(fine){
    let radius=-p.v.w/(.5*H);
    fill=min(3.25,11.25*radius*radius)*smoothstep(.05,.38,p.p.w);
    aeration=.205;
  }
  if(p.p.y>AIRLINE){return;}
  let r=clamp(p.p.xyz*(2./H)-.5,vec3f(0.),RES-1.0002);
  let u=fract(r);
  for(var k=0u;k<8u;k++){
    let b=vec3u(k&1u,(k>>1u)&1u,k>>2u);
    let w=select(1.-u,u,b>vec3u(0));
    let i=address(vec3u(r)+b);
    let amount=SCALE*fill*w.x*w.y*w.z;
    atomicAdd(&acc[i].mass,u32(round(amount)));
    atomicAdd(&acc[i].foam,u32(round(amount*aeration)));
  }
}
@compute @workgroup_size(8,4,4)
fn pack(@builtin(global_invocation_id) c:vec3u){
  if(any(c>=DIM)){return;}
  let i=address(c);
  var m=f32(atomicLoad(&acc[i].mass))/SCALE;
  let foam=f32(atomicLoad(&acc[i].foam))/SCALE;
  let p=(vec3f(c)+.5)*(H*.5);
  // Supply the missing part of a reconstruction kernel inside an immersed
  // sphere from its measured wetted fraction. This is optical only.
  if(m<.95 && spheres[0].p.w>0.){
    for(var k=0u;k<NB;k++){
      let s=spheres[k];let q=p-s.p.xyz;
      if(dot(q,q)<RAD*RAD && s.signals.x>.01){
        let fill=1.-smoothstep(-H*.4,H*.4,q.y-RAD*(2.*s.signals.x-1.));
        m=max(m,fill);
      }
    }
  }
  textureStore(targetTex,c,vec4f(min(m,2.4),foam,min(m,1.86),min(1.,foam)));
}
fn blur(c:vec3u,axis:vec3f){
  let uv=(vec3f(c)+.5)/RES;let h=axis/RES;
  // Suppress clumping noise in the low-frequency density. A wider
  // horizontal support leaves the vertical water line well resolved.
  let flat=axis.y==0.;
  let a=select(1.342,1.422,flat);
  let b=select(3.25,3.357,flat);
  var v=select(.266,.184,flat)*textureSampleLevel(sourceTex,linearSampler,uv,0.).xy;
  v+=select(.322,.284,flat)*(textureSampleLevel(sourceTex,linearSampler,uv+a*h,0.).xy+textureSampleLevel(sourceTex,linearSampler,uv-a*h,0.).xy);
  v+=select(.045,.106,flat)*(textureSampleLevel(sourceTex,linearSampler,uv+b*h,0.).xy+textureSampleLevel(sourceTex,linearSampler,uv-b*h,0.).xy);
  if(flat){
    v+=.018*(textureSampleLevel(sourceTex,linearSampler,uv+5.32*h,0.).xy+textureSampleLevel(sourceTex,linearSampler,uv-5.32*h,0.).xy);
  }
  // Narrow filter for fast-moving sheets, wide one for bulk liquid.
  let detail=.436*textureSampleLevel(sourceTex,linearSampler,uv,0.).zw+
    .282*(textureSampleLevel(sourceTex,linearSampler,uv+1.12*h,0.).zw+
          textureSampleLevel(sourceTex,linearSampler,uv-1.12*h,0.).zw);
  textureStore(targetTex,c,vec4f(v,detail));
}
@compute @workgroup_size(8,4,4) fn bx(@builtin(global_invocation_id) c:vec3u){blur(c,vec3f(1,0,0));}
@compute @workgroup_size(8,4,4) fn by(@builtin(global_invocation_id) c:vec3u){blur(c,vec3f(0,1,0));}
@compute @workgroup_size(8,4,4) fn bz(@builtin(global_invocation_id) c:vec3u){blur(c,vec3f(0,0,1));}
