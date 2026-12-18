@group(0) @binding(0) var img:texture_2d<f32>;
@group(0) @binding(1) var filt:sampler;
struct Screen { @builtin(position) pos:vec4f, @location(0) uv:vec2f }
@vertex fn screen(@builtin(vertex_index) k:u32)->Screen{
  let uv=vec2f(f32((k<<1u)&2u),f32(k&2u));
  return Screen(vec4f(uv*2.-1.,0.,1.),vec2f(uv.x,1.-uv.y));
}
// The artist-tuned studio uses display-space colour. Keep highlights
// over 1.0 in a float target until this gentle shoulder is applied.
fn knee(c:vec3f)->vec3f{
  let v=max(c-.908,vec3f(0.));
  return min(c,vec3f(.908))+.092*(1.-exp(-v/.092));
}
fn fetch(uv:vec2f)->vec3f{return knee(textureSampleLevel(img,filt,uv,0.).rgb);}
fn luma(c:vec3f)->f32{return dot(c,vec3f(.272,.675,.053));}
@fragment fn resolve(f:Screen)->@location(0) vec4f{
  let src=vec2f(textureDimensions(img));
  let h=1./src;let uv=f.uv;
  let ss=dpdx(uv.x)*src.x>1.5;
  // Four equidistant subpixels resolve by exact bilinear averaging
  // at 2x. At 1x take wider samples along high-contrast edges.
  let c=fetch(uv);let y=luma(c);
  let a=luma(fetch(uv-h));let b=luma(fetch(uv+vec2f(h.x,-h.y)));
  let d=luma(fetch(uv+vec2f(-h.x,h.y)));let e=luma(fetch(uv+h));
  let lo=min(y,min(min(a,b),min(d,e)));let hi=max(y,max(max(a,b),max(d,e)));
  var result=c;
  if(hi-lo>select(.048,.089,ss)){
    let g=vec2f(d+e-a-b,a+d-b-e);
    let v=h*clamp(g/(min(abs(g.x),abs(g.y))+.04),vec2f(-6.),vec2f(6.));
    let n=.5*(fetch(uv+v/6.)+fetch(uv-v/6.));
    let m=.5*n+.25*(fetch(uv+v*.5)+fetch(uv-v*.5));
    result=mix(c,select(m,n,luma(m)<lo || luma(m)>hi),select(.81,.51,ss));
  }
  let q=uv-.5;
  let grain=fract(52.982*fract(dot(f.pos.xy,vec2f(.06711056,.00583715))))-.5;
  return vec4f(result*(1.013-.064*dot(q,q))+grain/320.,1.);
}
