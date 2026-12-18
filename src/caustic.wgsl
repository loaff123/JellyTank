// Trace a 2-D bundle of photons into the *3-D* particle field. The map
// only stores irradiance on the tiles; no height map is used for water.
fn photon(c:vec2u,flux:f32){
  if(all(c<LIGHT_RES)){atomicAdd(&light[c.x+LIGHT_RES.x*c.y],u32(1024.*flux));}
}
@compute @workgroup_size(8,8)
fn trace(@builtin(global_invocation_id) g:vec3u){
  let id=g.xy;
  if(any(id>=LIGHT_RES*2u)){return;}
  let r=(vec2f(id)+.5)*DIMS.xz/(2.*vec2f(LIGHT_RES));
  if(r.x<cam.data.x){return;}
  var p=vec3f(r.x,CEILING-.02,r.y);
  let t=findInterface(p,-EY,CEILING-.03,false);
  if(t>=CEILING){return;}
  p.y-=t;
  let n=surfaceNormal(p,.075);
  let d=refract(-SUN,n,.7502);
  var b=p+d*(p.y-bed(p.x))/max(.2,-d.y);
  b=p+d*(p.y-bed(b.x))/max(.2,-d.y);
  let xz=(b.xz+.60*(b.y-p.y)*d.xz)/DIMS.xz*vec2f(LIGHT_RES);
  if(any(xz<vec2f(0.))){return;}
  let c=vec2u(xz);let f=fract(xz);
  var visibility=1.;
  if(cam.data.y>.5){
    // Occlude the incident and refracted beam using the actual sphere positions.
    for(var j=0u;j<NB;j++){
      let q=spheres[j].p.xyz-p;
      let side=select(d,SUN,q.y>0.);
      let along=clamp(dot(q,side),0.,select(length(b-p),6.,q.y>0.));
      let dist=length(q-along*side);
      let penumbra=.02+.035*along;
      visibility*=.095+.905*smoothstep(RAD-penumbra,RAD+penumbra,dist);
    }
  }
  let beam=clamp(dot(n,SUN),.04,1.)*visibility;
  photon(c,beam*(1.-f.x)*(1.-f.y));
  photon(c+vec2u(1,0),beam*f.x*(1.-f.y));
  photon(c+vec2u(0,1),beam*(1.-f.x)*f.y);
  photon(c+vec2u(1),beam*f.x*f.y);
}
@compute @workgroup_size(8,8)
fn filterLight(@builtin(global_invocation_id) g:vec3u){
  let id=g.xy;if(any(id>=LIGHT_RES)){return;}
  var a=0.;
  for(var j=-2;j<=2;j++){
    for(var i=-2;i<=2;i++){
      let c=vec2u(clamp(vec2i(id)+vec2i(i,j),vec2i(0),vec2i(LIGHT_RES)-1));
      let w=exp(-.50*f32(i*i+j*j));
      a+=w*f32(atomicLoad(&light[c.x+LIGHT_RES.x*c.y]));
    }
  }
  textureStore(photoOut,id,vec4f(a/23400.,0.,0.,1.));
}
