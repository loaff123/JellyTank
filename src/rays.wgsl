struct Frame {
 eye:vec4f,front:vec4f,right:vec4f,up:vec4f,screen:vec4f,info:vec4u
}
struct Node {low:vec3f,first:u32,high:vec3f,escape:u32}
struct Vertex {x:vec4f,n:vec4f,rest:vec4f}
struct Orb {p:vec4f,q:vec4f}
struct Hit {t:f32,tag:u32,id:u32,u:f32,v:f32}
@group(0) @binding(0) var<uniform> cam:Frame;
@group(0) @binding(1) var<storage,read> tree:array<Node>;
@group(0) @binding(2) var<storage,read> verts:array<Vertex>;
@group(0) @binding(3) var<storage,read> tris:array<vec4u>;
@group(0) @binding(4) var<storage,read> orbs:array<Orb>;
const METAL=7u;
const NONE=8u;
const EPS=.000048;
const MAXT=9.;
const EX=vec3f(1.,0.,0.);
const EY=vec3f(0.,1.,0.);
const EZ=vec3f(0.,0.,1.);
const PI=3.14159265359;
fn sat(a:f32)->f32{return clamp(a,0.,1.);}
fn pow5(a:f32)->f32{return a*a*a*a*a;}
fn invdir(d:vec3f)->vec3f{return select(vec3f(-1.),vec3f(1.),d>=vec3f(0.))/max(abs(d),vec3f(.00000001));}
fn hitBox(o:vec3f,inv:vec3f,lo:vec3f,hi:vec3f,limit:f32)->bool{
 let a=(lo-o)*inv;let b=(hi-o)*inv;
 let near=min(a,b);let far=max(a,b);
 return max(max(near.x,near.y),max(.0,near.z))<=min(min(far.x,far.y),min(limit,far.z));
}
fn hitOrbs(o:vec3f,d:vec3f,maxT:f32,ignore:u32)->Hit{
 var result=Hit(maxT,NONE,0u,0.,0.);
 for(var k=0u;k<cam.info.y;k++){
   if(k==ignore){continue;}
   let b=orbs[k];let c=o-b.p.xyz;let dotD=dot(c,d);
   let discriminant=dotD*dotD-dot(c,c)+b.p.w*b.p.w;
   if(discriminant>0.){
     let t=-dotD-sqrt(discriminant);
     if(t>EPS && t<result.t){result=Hit(t,METAL,k,0.,0.);}
   }
 }
 return result;
}
fn trace(o:vec3f,d:vec3f,limit:f32,ignore:u32)->Hit{
 var hit=hitOrbs(o,d,limit,ignore);
 var index=0u;
 let inverse=invdir(d);
 while(index<cam.info.x){
   let node=tree[index];
   if(!hitBox(o,inverse,node.low,node.high,hit.t)){
     index=node.escape;continue;
   }
   index++;
   if(node.first==0u){continue;}
   let start=node.first-1u;
   for(var j=start;j<start+8u;j++){
     let face=tris[j];
     let a=verts[face.x].x.xyz;
     let e1=verts[face.y].x.xyz-a;let e2=verts[face.z].x.xyz-a;
     let det=cross(d,e2);
     let den=dot(det,e1);
     if(abs(den)<.0000000002){continue;}
     let tvec=o-a;let u=dot(det,tvec)/den;
     if(u<0. || u>1.){continue;}
     let q=cross(tvec,e1);
     let v=dot(d,q)/den;
     if(v<0. || u+v>1.){continue;}
     let t=dot(e2,q)/den;
     if(t>EPS && t<hit.t){hit=Hit(t,face.w&15u,j,u,v);}
   }
 }
 return hit;
}
fn normal(h:Hit)->vec3f{
  let f=tris[h.id];
  let v=verts[f.x].n.xyz*(1.-h.u-h.v)+verts[f.y].n.xyz*h.u+verts[f.z].n.xyz*h.v;
  return normalize(v+vec3f(.0000001));
}
fn tint(id:u32)->vec3f{
  if(id%3u==0u){return vec3f(1.,.012,.104);}
  if(id%3u==1u){return vec3f(.024,.823,.736);}
  return vec3f(1.,.396,.017);
}
const SHADOW=vec2u(640,384);
const TABLE=vec2f(.59,.35);
fn shadowUV(p:vec3f)->vec2f{return .5+.5*p.xz/TABLE;}
