@group(0) @binding(5) var reflection:texture_storage_2d<rgba16float,write>;
@group(0) @binding(6) var raw:texture_2d<f32>;
@group(0) @binding(7) var linearSampler:sampler;
@group(0) @binding(8) var contacts:texture_storage_2d<rgba16float,write>;
// Sample a hemisphere just above the porcelain. Sharp occlusion belongs
// only at the feet. The broader, coloured transmission is blurred below.
fn occlusion(p:vec3f,l:vec3f)->f32{
 let b=trace(p,normalize(l),.084,4294967295u);
 if(b.tag==NONE){return 0.;}
 let t=max(0.,b.t-.0012);
 return .62*exp(-t*91.)+.38*exp(-t*34.);
}
@compute @workgroup_size(8,8)
fn underside(@builtin(global_invocation_id) id:vec3u){
 let xz=((vec2f(id.xy)+.5)/vec2f(SHADOW)*2.-1.)*TABLE;
 let point=vec3f(xz.x,-.002,xz.y);
 let h=trace(point,normalize(vec3f(-.112,1.,.092)),.85,4294967295u);
 var col=vec3f(0.);var a=.0;
 if(h.tag==METAL){
    a=.63*exp(-18.*h.t);
    col=vec3f(.039,.088,.179)*a;
 }else if(h.tag<NONE){
    let n=normal(h);
    a=.88*exp(-6.75*h.t);
    col=pow(tint(h.tag),vec3f(1.13))*a*(.66+.108*n.y);
 }
 var occ=0.;
 if(h.tag!=NONE){occ=.23*exp(-max(0.,h.t-.0015)*85.);}
 let front=occlusion(point,vec3f(.2,.7,1.))+occlusion(point,vec3f(-.2,.7,-1.));
 let side=occlusion(point,vec3f(1.,.7,-.2))+occlusion(point,vec3f(-1.,.7,.2));
 let diag=occlusion(point,vec3f(-.7,.52,-.5))+occlusion(point,vec3f(.7,.52,.5));
 let crossLight=occlusion(point,vec3f(.5,.52,-.7))+occlusion(point,vec3f(-.5,.52,.7));
 occ+=.116*(front+side)+.0765*(diag+crossLight);
 textureStore(contacts,id.xy,vec4f(occ,.0,.0,1.));
 textureStore(reflection,id.xy,vec4f(col,a));
}
fn blurred(uv:vec2f,h:vec2f)->vec4f{
 var a=vec4f(.0);var norm=.0;
 for(var i=-13;i<=13;i++){
   let z=f32(i)*2.4;
   let g=exp(-z*z/314.)+.65*exp(-z*z/12.);
   a+=g*textureSampleLevel(raw,linearSampler,uv+h*z,0.);
   norm+=g;
 }
 return a/norm;
}
@compute @workgroup_size(8,8)
fn spreadX(@builtin(global_invocation_id) id:vec3u){
  textureStore(reflection,id.xy,blurred((vec2f(id.xy)+.5)/vec2f(SHADOW),vec2f(1./640.,0.)));
}
@compute @workgroup_size(8,8)
fn spreadY(@builtin(global_invocation_id) id:vec3u){
  textureStore(reflection,id.xy,blurred((vec2f(id.xy)+.5)/vec2f(SHADOW),vec2f(0.,1./384.)));
}
