@group(0) @binding(5) var shadow:texture_2d<f32>;
@group(0) @binding(6) var bilinear:sampler;
@group(0) @binding(7) var contacts:texture_2d<f32>;
const VOID=4294967295u;
const KEY=vec3f(-.509,.766,.393);
const INK=vec3f(.126,.233,.328);
const IVORY=vec3f(.945,.969,.994);
const ROSE=vec3f(.987,.028,.185);
fn stripe(x:f32,w:f32,aa:f32)->f32{return 1.-smoothstep(w-aa,w+aa,abs(x));}
fn period(x:f32,s:f32)->f32{return (fract(x/s+.5)-.5)*s;}
fn px(t:f32)->f32{return 2.*t*cam.screen.z/cam.screen.y;}
fn hash3(p:vec3f)->f32{
 var k=fract(p*vec3f(.1031,.1030,.0973));
 k+=dot(k,k.yzx+33.33);
 return fract((k.x+k.y)*k.z);
}
fn noise3(p:vec3f)->f32{
 let i=floor(p);let g=fract(p);let s=g*g*(3.-2.*g);
 let a=mix(mix(hash3(i),hash3(i+EX),s.x),mix(hash3(i+EY),hash3(i+EX+EY),s.x),s.y);
 let b=mix(mix(hash3(i+EZ),hash3(i+EZ+EX),s.x),mix(hash3(i+EZ+EY),hash3(i+EX+EY+EZ),s.x),s.y);
 return mix(a,b,s.z);
}
fn environment(r:vec3f)->vec3f{
 // A cool cyclorama and a row of dark studio flags.
 let horizon=1.-smoothstep(.015,.074,abs(r.y+.037));
 let ground=mix(vec3f(.235,.319,.439),vec3f(.827,.883,.951),smoothstep(-.026,.78,-r.y));
 let sky=mix(vec3f(.068,.116,.191),vec3f(.52,.705,.871),smoothstep(.0,.80,r.y));
 var c=mix(ground,sky,smoothstep(-.058,-.03,r.y));
 c*=1.-.36*horizon;
 let flag=stripe(r.x+.29,.106,.032)*smoothstep(.02,.37,r.y);
 c*=1.-.51*flag;
 c+=vec3f(.293,.277,.254)*pow(sat(dot(r,normalize(vec3f(.61,.72,.44)))),7.);
 return c;
}
fn rect(r:vec3f,axis:vec3f,dims:vec2f,edge:f32)->f32{
 let z=normalize(axis);let x=normalize(cross(EY,z));let y=cross(z,x);
 let t=dot(z,r);
 let q=abs(vec2f(dot(x,r),dot(y,r)))/max(.0001,t)-dims;
 return (1.-smoothstep(-edge,edge,max(q.x,q.y)))*step(.01,t);
}
fn lamps(r:vec3f,blur:f32)->vec3f{
 let a=rect(r,vec3f(-.60,.64,.54),vec2f(.31,.109),blur);
 let b=rect(r,vec3f(.65,.53,.58),vec2f(.071,.352),blur*.81);
 let c=rect(r,vec3f(.14,.89,-.43),vec2f(.97,.078),blur);
 let e=rect(r,vec3f(-.928,.33,-.12),vec2f(.055,.7),blur*.81);
 let f=rect(r,vec3f(.884,.34,-.49),vec2f(.165,.68),blur*1.45);
 return a*vec3f(1.,.976,.948)+(b*.827+c*.947+e*.81+f*.74)*vec3f(.926,.965,1.);
}
fn floorColor(o:vec3f,d:vec3f)->vec3f{
 var c=mix(vec3f(.874,.925,.965),vec3f(.641,.768,.876),smoothstep(-.17,.25,d.y));
 if(d.y<-.00001){
    let t=(-.073-o.y)/d.y;
    let p=o+t*d;
    let q=p.xz;
    let distance=length(q*vec2f(.56,1.));
    let aa=max(.0006,px(t)*.8);
    let s=abs(fract(q/.128+.5)-.5)*.128;
    let thin=stripe(min(s.x,s.y),.00086,aa)*min(1.,.0016/aa);
    let floor=mix(vec3f(.647,.757,.846),vec3f(.884,.925,.96),smoothstep(-.11,.84,-q.y));
    c=mix(c,floor+.11*thin,1.-smoothstep(.78,2.55,distance));
    let border=length(max(abs(q-vec2f(.018,-.012))-vec2f(.553,.315),vec2f(0.)));
    c*=1.-.21*exp(-117.*border*border)-.16*exp(-684.*border*border);
 }
 return c;
}
fn dial(p:vec2f,r:f32,aa:f32)->f32{
 let radius=length(p);
 if(abs(radius-r)>.021){return 0.;}
 let dist=radius-r;
 let a=atan2(p.y,p.x)/(2.*PI);
 let arc=2.*PI*r;
 let fine=abs(period(a,1./120.))*arc;
 let bold=abs(period(a,1./24.))*arc;
 let edge=abs(period(a,1./4.))*arc;
 let w1=stripe(fine,.00031,aa*.84)*stripe(dist-.0042,.0025,aa);
 let w2=stripe(bold,.00055,aa)*stripe(dist-.0062,.0042,aa);
 let w3=stripe(edge,.00071,aa)*stripe(dist-.0093,.007,aa);
 let line=stripe(dist,.00041,aa)+.68*stripe(dist+.006,.00027,aa);
 return sat(.39*line+.68*max(w1,max(w2,w3)));
}
fn top(p:vec3f,aa:f32)->vec3f{
 let q=p.xz;
 let s=textureSampleLevel(shadow,bilinear,shadowUV(p),0.);
 var base=mix(vec3f(.871,.922,.967),vec3f(.968,.989,1.),sat(.52+.45*q.x-.75*q.y));
 let markings=dial(q-vec2f(0.,.018),.185,aa)+dial(q-vec2f(-.32,-.048),.13,aa)+dial(q-vec2f(.317,-.044),.133,aa);
 base=mix(base,INK,sat(markings)*.68);
 let q2=abs(q)-vec2f(.51,.273);
 let line=length(max(q2,vec2f(.0)))+min(max(q2.x,q2.y),0.);
 base=mix(base,INK,.34*stripe(line-.022,.0005,aa));
 if(q.y>.233 && abs(q.x)<.482){
   let y=.283-q.y;
   let fine=stripe(period(q.x,.01),.00041,aa)*stripe(y-.0045,.0045,aa);
   let medium=stripe(period(q.x,.05),.00057,aa)*stripe(y-.0075,.0075,aa);
   let big=stripe(period(q.x,.1),.00071,aa)*stripe(y-.011,.011,aa);
   base=mix(base,INK,sat(max(fine,max(medium,big)))*.76);
 }
 // Chromatic transmission below each deformable object.
 let uv=shadowUV(p);let dx=vec2f(.0029,0.);let dy=vec2f(0.,.0049);
 let edge=textureSampleLevel(contacts,bilinear,uv,0.).x;
 let soft=.25*(textureSampleLevel(contacts,bilinear,uv+dx,0.).x+textureSampleLevel(contacts,bilinear,uv-dx,0.).x
       +textureSampleLevel(contacts,bilinear,uv+dy,0.).x+textureSampleLevel(contacts,bilinear,uv-dy,0.).x);
 var c=base*(1.-s.a*.725)+s.rgb*.82;
 c*=1.-.38*mix(edge,soft,.61);
 for(var i=0u;i<cam.info.y;i++){
    let b=orbs[i].p;let h=max(0.,b.y-b.w);
    let u=q-b.xz-h*vec2f(.16,-.11);
    let size=b.w+.30*h;
    let shade=exp(-dot(u,u)/(size*size*1.7))*.182/(1.+h*6.);
    let dist=length(u)/b.w;
    let core=.43*exp(-dist*dist*3.18-h*64.);
    c*=1.-shade-core;
 }
 return c;
}
fn tray(o:vec3f,d:vec3f,background:vec3f)->vec3f{
 if(d.y>=-.00001){return background;}
 let inv=invdir(d);
 let lo=vec3f(-.59,-.041,-.35);let hi=vec3f(.59,.0,.35);
 let a=(lo-o)*inv;let b=(hi-o)*inv;
 let ne=min(a,b);let fa=max(a,b);
 var t=max(ne.x,max(ne.y,ne.z));
 if(t>min(fa.x,min(fa.y,fa.z)) || t<0.){return background;}
 var n=vec3f(0.);
 let rad=vec3f(.029,.011,.029);
 var p=o+t*d;
 for(var i=0;i<7;i++){
   let q=(p-clamp(p,lo+rad,hi-rad))/rad;
   n=normalize(q/rad+EY*.000001);
   let dist=(length(q)-1.)/max(1.,length(q/rad));
   if(dist<.000015){break;}
   t+=dist/max(.216,-dot(n,d));p=o+d*t;
 }
 if(t>min(fa.x,min(fa.y,fa.z))){return background;}
 let face=sat(n.y);
 var c=mix(vec3f(.698,.785,.866),top(p,px(t)*.72),face);
 // A weak reflection in the polished work surface. Limit the ray
 // length to keep the effect local to the standing object.
 let glimmer=smoothstep(.003,.19,textureSampleLevel(shadow,bilinear,shadowUV(p),0.).a);
 if(face>.98 && glimmer>.0001){
   let rd=reflect(d,EY);
   let h=trace(p+rd*.00086,rd,.173,VOID);
   if(h.tag!=NONE){
     var bounce=vec3f(.118,.189,.268);
     if(h.tag!=METAL){
       let rn=normal(h);
       bounce=tint(h.tag)*(.52+.19*sat(rn.y))+.046;
     }
     c=mix(c,bounce,glimmer*(.205+.13*pow5(sat(d.y+1.)))*exp(-h.t*24.)*(1.-smoothstep(.11,.17,h.t)));
   }
 }
 let band=1.-smoothstep(-.026,-.024,p.y);
 c=mix(c,vec3f(.239,.343,.43),band);
 c+=.22*stripe(p.y+.031,.0016,.0008);
 c+=.078*max(n.x,-.33)+.08*sat(reflect(d,n).y)*(1.-face);
 return c;
}
fn metal(j:u32,p:vec3f,d:vec3f,n:vec3f,details:bool)->vec3f{
 let orb=orbs[j];let q=orb.q;
 let local=n+2.*cross(-q.xyz,cross(-q.xyz,n)+q.w*n);
 let r=reflect(d,n);
 let fres=pow5(1.-sat(-dot(n,d)));
 var c=environment(r);
 let lights=lamps(r,.014);
 let glint=pow(sat(dot(r,KEY)),70.);
 if(details){
   let other=trace(p+n*EPS*2.,r,1.4,j);
   if(other.tag<METAL){
     let g=normal(other);let lit=.61+.27*g.y+.12*dot(g,KEY);
     let col=tint(other.tag)*lit+.112*lamps(reflect(r,g),.073);
     c=mix(c,col,.86*exp(-other.t*1.49));
   }else if(other.tag==METAL){
     let b=orbs[other.id];let qn=normalize(p+other.t*r-b.p.xyz);
     c=environment(reflect(r,qn))*.86;
   }else if(r.y<-.05){
     let onTray=p-p.y/r.y*r;
     let vignette=sat(.96-length(onTray.xz*vec2f(1.1,1.5)));
     if(vignette>0.&&abs(onTray.x)<.59&&abs(onTray.z)<.35){
       let trayColor=top(onTray,.0011);
       let angle=smoothstep(.08,.44,-r.y);
       c=mix(c,trayColor*vec3f(.79,.85,.928),angle*(.22+.55*vignette));
     }
   }
 }
 let y=abs(local.y);
 let aa=clamp(px(length(cam.eye.xyz-p))*.57/orb.p.w,.003,.046);
 let ring=1.-smoothstep(.074-aa,.074+aa,y);
 let a=atan2(local.z,local.x)/(2.*PI);
 let tiny=stripe(period(a,1./128.)*6.283,.0031,aa*.69)*stripe(local.y-.032,.023,aa);
 let big=stripe(period(a,1./16.)*6.283,.0065,aa*.71)*stripe(local.y-.006,.054,aa);
 let markings=max(big,tiny);
 let brass=vec3f(1.,.723,.343)*(.714+.34*c);
 let dark=vec3f(.048,.088,.142)+.14*c;
 let belt=mix(dark,brass,sat(markings));
 c=mix(c*.971+lights*1.2+glint*.22,belt,ring);
 c=mix(c,brass,stripe(y-.076,.008,aa));
 c=mix(c,vec3f(.878,.957,1.),.57*fres);
 c+=.57*lights*ring*.12;
 return c*(.38+.62*smoothstep(.0,.043,p.y));
}
fn absorption(tag:u32)->vec3f{
 if((tag%3u)==0u){return vec3f(3.23,21.2,14.71);}
 if((tag%3u)==1u){return vec3f(24.2,5.78,6.12);}
 return vec3f(2.54,7.81,23.);
}
fn fineBubbles(rest:vec3f,n:vec3f)->vec2f{
 let g=rest*76.;
 let i=floor(g+.5);
 let f=g-i;
 let k=hash3(i+8.02);
 let center=vec3f(hash3(i+31.),hash3(i-7.1),hash3(i+27.3))*.72-.36;
 let q=f-center;
 let s=dot(q,n);
 let projected=length(q-s*n);
 let mask=step(.43,k)*(1.-smoothstep(.15,.44,abs(s)));
 let r=.037+.121*hash3(i-1.);
 let disc=mask*(1.-smoothstep(.66*r,1.12*r,projected));
 let sparkle=smoothstep(.014,.069,q.y-q.x);
 return vec2f(disc,sparkle);
}
fn gel(h:Hit,p:vec3f,d:vec3f)->vec3f{
 let f=tris[h.id];let x=verts[f.x];let y=verts[f.y];let z=verts[f.z];
 let weights=vec3f(1.-h.u-h.v,h.u,h.v);
 let coord=x.rest.xyz*weights.x+y.rest.xyz*weights.y+z.rest.xyz*weights.z;
 let crack=dot(weights,vec3f(x.x.w,y.x.w,z.x.w));
 let grain=vec3f(noise3(coord*237.),noise3(coord*211.+28.),noise3(coord*191.+9.))-.5;
 var n=normalize(normal(h)+grain*(.005+crack*.213));
 if(dot(n,d)>.0){n=normalize(n-2.*dot(n,d)*d);}
 let r=reflect(d,n);let inward=refract(d,n,1./1.365);
 let facing=sat(-dot(d,n));let edge=pow5(1.-facing);
 let enter=p+inward*EPS*2.;
 let leave=trace(enter,inward,.557,VOID);
 let thickness=select(.086,leave.t,leave.tag!=NONE);
 let out=enter+inward*thickness;
 let color=tint(h.tag);
 let A=absorption(h.tag);

 let up=sat(n.y);
 let key=sat(dot(KEY,n));
 let rim=sat(1.-abs(n.y));
 let base=exp(-max(.0,p.y)*17.8);
 let bottom=exp(-max(.0,p.y)*196.);
 let grazing=pow(1.-facing,1.6);
 var pathLength=thickness;
 var inside=vec3f(.895,.955,1.);
 if(leave.tag==METAL){
   let b=orbs[leave.id].p;
   inside=.76*metal(leave.id,out,inward,normalize(out-b.xyz),false);
 }else if(leave.tag<NONE){
   let q=normal(leave);
   let transmitted=refract(inward,-q,1.365);
   let internal=reflect(inward,q);
   let tir=dot(transmitted,transmitted)<.02;
   let dir=select(transmitted,internal,tir);
   let exitCos=dot(q,inward);
   var rear=environment(dir)*.12+.81+.18*sat(-dir.y);
   if(!tir && dir.y<-.14){
     let foot=out-dir*out.y/dir.y;
     if(abs(foot.x)<.59 && abs(foot.z)<.35){
       let shadowing=textureSampleLevel(shadow,bilinear,shadowUV(foot),0.);
       rear=mix(rear,IVORY*(1.-.51*shadowing.a)+.82*shadowing.rgb,.35);
     }
   }
   rear+=.33*lamps(dir,.187);
   let critical=1.-smoothstep(.46,.95,exitCos);
   var bounce=vec3f(.82)+color*.23;
   // The internal path length changes when the underside is seen in
   // total reflection. Trace that segment instead of shading a stripe.
   if(critical>.01){
      let h2=trace(out+internal*EPS*2.,internal,.4,VOID);
      if(h2.tag!=NONE){
        pathLength+=critical*h2.t*.93;
        if(h2.tag==METAL){
          bounce*=.63;
        }else{
          let n2=normal(h2);
          let exit2=refract(internal,-n2,1.365);
          bounce*=.64+.36*sat(dot(n2,internal));
          bounce+=.23*lamps(exit2,.197);
        }
      }
   }
   inside=mix(rear,bounce,critical);
 }
 let optical=exp(-A*pathLength);
 let inner=inside*optical;
 // Approximate subsurface diffusion with an object-space backlight
 // thickness tap. Moving parts occlude each other, including crack lips.
 let softbox=normalize(vec3f(-.63,.71,-.49));
 var path=.0;
 let ndl=dot(n,softbox);
 if(ndl<.0){
    let hit=trace(p+softbox*EPS*2.,softbox,.41,VOID);
    path=select(.09,hit.t,hit.tag!=NONE);
 }
 let shine=.234+.129*up+.085*key+.079*crack;
 let scatter=color*shine*(1.-optical);
 let transport=exp(-A*.75*path);
 let back=sat(-ndl)*exp(-path*8.);
 var c=(inner+scatter)*(.844+.082*key+.038*up);
 c+=color*(.019+.142*up+.341*base+.199*grazing+.03*crack);
 c+=vec3f(1.,.91,.97)*(.051*up+.019*crack);
 c+=transport*(.5*back+.096*grazing);
 c+=vec3f(.876,.956,1.)*grazing*.165;
 c=mix(c,c*color,.12*bottom);
 let f0=.025+edge*.83;
 let gloss=lamps(r,.029+.184*crack);
 let sky=environment(r);
 let specWeight=(.395+edge*.57+.085*rim)*(1.-.37*crack);
 c=mix(c,sky,f0);
 c+=gloss*specWeight*(vec3f(.845,.90,.99)+color*.17);
 c+=vec3f(.88,.944,1.)*.58*pow(sat(dot(r,KEY)),198.);
 let shoulder=rect(r,vec3f(.5,.15,-.88),vec2f(1.61,.217),.34);
 c+=vec3f(.89,.957,1.)*shoulder*(.15+.77*grazing);
 // Reflection of the steel in the wet surface.
 let ball=hitOrbs(p+n*EPS*2.,r,.68,VOID);
 if(ball.tag==METAL){
   let q=p+ball.t*r;
   let orb=orbs[ball.id].p;
   let mirror=metal(ball.id,q,r,normalize(q-orb.xyz),false);
   c=mix(c,mirror,(.155+.47*edge)*exp(-ball.t*8.));
 }
 var shade=1.;
 for(var i=0u;i<cam.info.y;i++){
   let b=orbs[i].p;let v=b.xyz-p;
   let dist=length(v);
   let projected=sat(dot(v,n)/max(.00001,dist));
   shade*=1.-.63*projected*pow(sat(b.w/dist),3.);
 }
 if(crack>.02){
   let occ=trace(p+n*EPS*3.,normalize(n+KEY*.31),.094,VOID);
   if(occ.tag!=NONE){
     shade*=1.-.49*crack*exp(-occ.t*35.);
   }
 }
 c*=shade*(1.-bottom*.32);
 let bubbles=fineBubbles(coord,n);
 c+=bubbles.x*(.108+.32*bubbles.y)*vec3f(1.,.96,.994);
 return c;
}
@vertex fn screen(@builtin(vertex_index) k:u32)->@builtin(position) vec4f{
 let uv=vec2f(f32((k<<1u)&2u),f32(k&2u));return vec4f(uv*2.-1.,0.,1.);
}
@fragment fn shade(@builtin(position) pixel:vec4f)->@location(0) vec4f{
 let o=cam.eye.xyz;let uv=pixel.xy/cam.screen.xy*2.-1.;
 let d=normalize(cam.front.xyz+cam.screen.z*(cam.right.xyz*uv.x*cam.screen.w-cam.up.xyz*uv.y));
 let h=trace(o,d,MAXT,VOID);
 let p=o+d*h.t;
 var rgb=vec3f(0.);
 if(h.tag==NONE || p.y<-.0008){
    rgb=tray(o,d,floorColor(o,d));
 }else if(h.tag==METAL){
    rgb=metal(h.id,p,d,normalize(p-orbs[h.id].p.xyz),true);
 }else{
    rgb=gel(h,p,d);
 }
 return vec4f(rgb,1.);
}
