struct Frame {
  eye:vec4f, front:vec4f, right:vec4f, up:vec4f,
  screen:vec4f, // width, height, half-height at z=1, aspect
  data:vec4f,   // paddle, active, seconds, motor speed
}
struct Sphere {p:vec4f,v:vec4f,q:vec4f,w:vec4f,signals:vec4f}
struct Sample {p:vec4f,v:vec4f}
@group(0) @binding(0) var<uniform> cam:Frame;
@group(0) @binding(1) var field:texture_3d<f32>;
@group(0) @binding(2) var filt:sampler;
@group(0) @binding(3) var<storage,read> spheres:array<Sphere>;
@group(0) @binding(4) var<storage,read_write> light:array<atomic<u32>>;
@group(0) @binding(5) var<storage,read> samples:array<Sample>;
@group(0) @binding(6) var photo:texture_2d<f32>;
@group(0) @binding(7) var photoOut:texture_storage_2d<rgba16float,write>;
const LIGHT_RES=vec2u(NX*4u,NZ*4u);
const SUN=vec3f(-.2873479,.9270566,.2410347);
const DIMS=vec3f(LEN,CEILING,WIDTH);
const PI=3.14159265359;
const ISO=.46;
const FAR=80.;
const MINT=vec3f(.098,.83,.78);
const GOLD=vec3f(1.,.554,.195);
const INK=vec3f(.085,.156,.225);
const ICE=vec3f(.886,.957,1.);
const EX=vec3f(1.,0.,0.);
const EY=vec3f(0.,1.,0.);
const EZ=vec3f(0.,0.,1.);
fn sat(x:f32)->f32{return clamp(x,0.,1.);}
fn pow5(x:f32)->f32{let x2=x*x;return x2*x2*x;}
fn hash(x:u32)->f32{
  var s=x*747796405u+2891336453u;
  s=((s>>((s>>28u)+4u))^s)*277803737u;
  return f32((s>>22u)^s)*2.32830644e-10;
}
fn rand3(p:vec3f)->f32 {
  var q=fract(p*.1031);
  q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);
}
fn valueNoise(p:vec3f)->f32{
  let i=floor(p);let f=fract(p);let u=f*f*(3.-2.*f);
  let a=mix(mix(rand3(i),rand3(i+EX),u.x),mix(rand3(i+EY),rand3(i+EX+EY),u.x),u.y);
  let b=mix(mix(rand3(i+EZ),rand3(i+EX+EZ),u.x),mix(rand3(i+EZ+EY),rand3(i+EX+EY+EZ),u.x),u.y);
  return mix(a,b,u.z);
}
fn bed(x:f32)->f32{return BEACH.z*sat((x-BEACH.x)/(BEACH.y-BEACH.x));}
fn coords(p:vec3f)->vec3f{
  let x=max(cam.data.x+.069,p.x);
  return clamp(vec3f(x,max(p.y,bed(x)+.08),p.z),vec3f(.074),DIMS-.074)/DIMS;
}
fn liquid(p:vec3f)->vec2f{
  let a=textureSampleLevel(field,filt,coords(p),0.);
  // Preserve the thinner wet rim where the simulation trapped air.
  let weight=smoothstep(.025,.19,a.y+.28*a.w);
  let detail=.56*a.x+.44*a.z;
  let thickness=min(.29,1.48*a.w+.74*a.y);
  return vec2f(mix(a.x,detail+thickness,weight),a.y+.27*weight*a.w);
}
fn density(p:vec3f)->f32{return liquid(p).x;}
fn surfaceNormal(p:vec3f,h:f32)->vec3f{
  let a=vec3f(density(p-EX*h),density(p-EY*h),density(p-EZ*h));
  let b=vec3f(density(p+EX*h),density(p+EY*h),density(p+EZ*h));
  return normalize(a-b+vec3f(0.,.00001,0.));
}
fn screenRay(pos:vec2f)->vec3f {
  let uv=pos/cam.screen.xy*2.-1.;
  return normalize(cam.front.xyz+cam.screen.z*(cam.right.xyz*uv.x*cam.screen.w-cam.up.xyz*uv.y));
}
fn project(p:vec3f)->vec4f {
  let d=p-cam.eye.xyz;let w=dot(d,cam.front.xyz);
  let x=dot(d,cam.right.xyz)/(cam.screen.z*cam.screen.w);let y=dot(d,cam.up.xyz)/cam.screen.z;
  return vec4f(x,y,w*length(d)/FAR,w);
}
fn findInterface(o:vec3f,d:vec3f,limit:f32,wet:bool)->f32{
  // Full ray traversal, including layers with air trapped underneath.
  var t=.0;var prev=.0;
  for(var n=0;n<210;n++){
    if(t>limit){break;}
    let rho=density(o+d*t);
    if((rho>ISO)!=wet){
      var a=prev;var b=t;
      for(var k=0;k<6;k++){
        let m=(a+b)*.5;
        if((density(o+d*m)>ISO)==wet){a=m;}else{b=m;}
      }
      return (a+b)*.5;
    }
    prev=t;t+=mix(.023,.084,smoothstep(.02,.41,abs(rho-ISO)));
    if(t>limit && prev<limit){t=limit;}
  }
  return FAR;
}
struct Pixel { @builtin(position) pos:vec4f }
@vertex fn full(@builtin(vertex_index) k:u32)->Pixel{
  let uv=vec2f(f32((k<<1u)&2u),f32(k&2u));return Pixel(vec4f(uv*2.-1.,0.,1.));
}
