// Sphere impostors for subgrid gas and disconnected water points.
// No emitter timers: lifetime and strength come from advected samples.
struct Drop {
 @builtin(position) pos:vec4f,
 @location(0) local:vec2f, @location(1) tint:vec4f, @location(2) kind:f32
}
@vertex fn droplet(@builtin(vertex_index) index:u32,@builtin(instance_index) k:u32)->Drop{
  let s=samples[k];let p=s.p.xyz;
  let off=Drop(vec4f(-2.,-2.,1.,1.),vec2f(0.),vec4f(0.),0.);
  let tracer=k>=NP;
  let gas=tracer && s.v.w>0.;
  let strength=select(max(s.p.w,s.v.w),smoothstep(.0,.24,s.p.w),tracer);
  if(strength<.05){return off;}
  let rho=density(p);
  let u=hash(k);let b=hash(k+17u);
  let foam=rho>=.235 && rho<.68;
  let spray=(rho<.235 && !gas) || (tracer && !gas);
  if(!gas && !spray && u>select(.052,.47,foam)*strength){return off;}
  if(p.y<bed(p.x)+.024 || p.x<cam.data.x+.026){return off;}
  var radius=mix(.004,.021,b*b);
  var color=vec4f(.81,.974,1.,.52*strength);
  var kind=-1.;
  if(gas){
    radius=s.v.w*(1.14+.20*u);color=vec4f(.808,.984,1.,.87*strength);
  }else if(spray){
    radius=select(.008+.022*u*u,-s.v.w*1.1,tracer);
    color=vec4f(.084,.507,.764,.89*strength*(1.-.64*smoothstep(.035,.32,rho)));kind=1.;
  }else if(foam){
    radius=mix(.008,.034,b)*(.72+.28*strength);color=vec4f(.883,.986,1.,.72*strength);kind=0.;
  }
  var center=project(p);
  let v=vec2f(dot(s.v.xyz,cam.right.xyz),dot(s.v.xyz,cam.up.xyz));
  let direction=normalize(v+vec2f(.0001));
  let along=vec2f(-direction.y,direction.x);
  let corners=array<vec2f,6>(vec2f(-1,-1),vec2f(1,-1),vec2f(1,1),vec2f(-1,-1),vec2f(1,1),vec2f(-1,1));
  let a=corners[index];
  let q=direction*a.y*select(1.,1.+.065*length(v),spray)+along*a.x;
  center=vec4f(center.xy+q*radius/vec2f(cam.screen.z*cam.screen.w,cam.screen.z),center.z-radius*1.5/FAR*center.w,center.w);
  return Drop(center,a,color,kind);
}
@fragment fn mist(p:Drop)->@location(0) vec4f{
  let r=length(p.local);if(r>1.){discard;}
  let specular=1.-smoothstep(.08,.37,length(p.local-vec2f(-.32,.4)));
  let edge=smoothstep(.57,.93,r);
  var rgb=p.tint.rgb;
  let a=1.-smoothstep(.76,1.,r);
  var opacity=p.tint.a*a;
  if(p.kind>.5){
    let fres=smoothstep(.44,.85,r);
    let rim=vec3f(.685,.914,.995);
    let light=vec3f(.966,1.,1.);
    let belly=sat(.46-.91*p.local.y)*.52;
    rgb=mix(rgb,rim,min(1.,.48*fres+belly));
    rgb=mix(rgb,light,sat(1.4*specular+.36*smoothstep(.61,.78,-p.local.y)));
    opacity*=.84+.16*edge;
  }else if(p.kind<-.5){
    let inner=1.-smoothstep(.35,.86,r);
    rgb=mix(rgb,vec3f(.04,.34,.597),.54*inner);
    opacity*=.24+.85*edge+.95*specular;rgb+=.55*specular;
  }
  return vec4f(rgb,opacity);
}
