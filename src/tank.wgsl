// The tank is rendered by intersecting rays with the measured 3-D
// isosurface, glass edges, machined solids and dynamic rigid spheres.
struct Hit {t:f32,n:vec3f,mat:i32,part:i32}
struct Span {near:f32,far:f32,n:vec3f}
struct Out {@location(0) rgb:vec4f, @builtin(frag_depth) z:f32}
const SKY=0;
const TILE=1;
const BALL=2;
const PISTON=3;
const DECK=4;
const BASE=5;
const SUPPORT=6;
const DRIVE=7;
const RAIL=8;
const CAP=9;
const FLANK=10;
const GLASS=11;
const GASKET=12;
const TOP=4.54;
const HEIGHT=3.93;

fn rayBox(o:vec3f,d:vec3f,a:vec3f,b:vec3f)->Span{
  let inv=select(vec3f(-1.),vec3f(1.),d>=vec3f(0.))/max(abs(d),vec3f(.0000001));
  let t1=(a-o)*inv;let t2=(b-o)*inv;
  let lo=min(t1,t2);let hi=max(t1,t2);
  let t=max(max(lo.x,lo.y),lo.z);
  let n=-sign(d)*select(select(EZ,EY,t==lo.y),EX,t==lo.x);
  return Span(t,min(min(hi.x,hi.y),hi.z),n);
}
fn box(h:Hit,o:vec3f,d:vec3f,a:vec3f,b:vec3f,mat:i32,bevel:f32)->Hit{
  let q=rayBox(o,d,a,b);
  if(q.near>q.far || q.near<0. || q.near>=h.t){return h;}
  if(bevel<=0.){return Hit(q.near,q.n,mat,0);}
  let inner0=a+bevel;let inner1=b-bevel;
  var t=q.near;var v=o+t*d;
  var n=v-clamp(v,inner0,inner1);
  for(var k=0;k<5;k++){
    let s=length(n)-bevel;
    if(s<.00015){break;}
    t+=s/max(.21,-dot(normalize(n),d));v=o+t*d;
    n=v-clamp(v,inner0,inner1);
  }
  if(t>q.far || t>=h.t || length(n)-bevel>.002){return h;}
  return Hit(t,normalize(n),mat,0);
}
fn rod(h:Hit,o:vec3f,d:vec3f,yz:vec2f,r:f32,x0:f32,x1:f32,mat:i32)->Hit{
  let q=o.yz-yz;
  let a=dot(d.yz,d.yz);let b=dot(q,d.yz);let c=dot(q,q)-r*r;
  let det=b*b-a*c;
  if(det>0.){
    let t=(-b-sqrt(det))/a;let p=o+t*d;
    if(t>0. && t<h.t && p.x>x0 && p.x<x1){return Hit(t,vec3f(0.,(p.yz-yz)/r),mat,0);}
  }
  return h;
}
fn studio(r:vec3f)->vec3f{
  let z=r.y;
  var c=mix(vec3f(.52,.68,.81),vec3f(.92,.977,1.),smoothstep(-.82,-.045,z));
  c=mix(c,vec3f(.22,.413,.594),smoothstep(.0,.075,z));
  c=mix(c,vec3f(.83,.93,1.),smoothstep(.05,.9,z));
  let a=dot(r,normalize(vec3f(-.54,.52,.68)));
  let b=dot(r,normalize(vec3f(.62,.67,-.51)));
  c+=vec3f(.59,.60,.60)*(smoothstep(.926,.939,a)+smoothstep(.951,.967,b));
  c+=vec3f(.45,.47,.50)*(1.-smoothstep(.031,.055,abs(r.x-.45)))*smoothstep(.08,.3,z);
  return c;
}
fn softbox(r:vec3f,dir:vec3f,size:vec2f,edge:f32)->f32{
  let z=normalize(dir);let x=normalize(cross(EY,z));let y=cross(z,x);
  let f=dot(r,z);
  let d=abs(vec2f(dot(r,x),dot(r,y)))/max(.01,f)-size;
  return (1.-smoothstep(-edge,edge,max(d.x,d.y)))*step(.01,f);
}
fn spec(r:vec3f)->f32{
  return softbox(r,vec3f(-.56,.78,.47),vec2f(.38,.085),.025)
    +softbox(r,vec3f(.65,.52,.55),vec2f(.07,.53),.023)*.78
    +softbox(r,vec3f(-.21,.67,-.66),vec2f(.91,.055),.018)*.83;
}
fn stripe(x:f32,halfWidth:f32,aa:f32)->f32{
  return 1.-smoothstep(halfWidth-aa,halfWidth+aa,abs(x));
}
fn periodic(x:f32,period:f32)->f32{return (fract(x/period+.5)-.5)*period;}
fn grid2(p:vec2f,period:f32,w:f32,aa:f32)->f32{
  let f=abs(fract(p/period+.5)-.5)*period;
  return stripe(min(f.x,f.y),w,aa);
}
fn pixel(t:f32)->f32{return 2.*cam.screen.z*t/cam.screen.y;}
fn back(o:vec3f,d:vec3f)->vec3f{
  var color=mix(vec3f(.867,.918,.959),vec3f(.635,.76,.859),smoothstep(-.17,.26,d.y));
  if(d.y<-.00001){
    let t=(-.56-o.y)/d.y;
    let p=o+d*t;let q=p.xz-vec2f(4.75,WIDTH*.5);
    let dist=length(q*vec2f(.55,1.));
    let opacity=1.-smoothstep(7.,25.,dist);
    let aa=max(.004,pixel(t)*.86);
    let g=grid2(q,1.,.009,aa)*min(.92,.016/aa);
    let ground=mix(vec3f(.647,.757,.846),vec3f(.884,.925,.96),smoothstep(-1.,8.,-q.y));
    color=mix(color,ground+.101*g,opacity);
    let border=length(max(abs(q-vec2f(.22,-.15))-vec2f(5.92,1.65),vec2f(0.)));
    color*=1.-.20*exp(-border*border*1.21)-.16*exp(-border*border*6.);
  }
  return color;
}
fn rig(o:vec3f,d:vec3f)->Hit{
  var h=Hit(FAR,EY,SKY,0);
  let piston=cam.data.x;
  h=box(h,o,d,vec3f(-1.43,-.229,-.29),vec3f(LEN+.29,-.018,WIDTH+.29),DECK,.072);
  h=box(h,o,d,vec3f(-1.34,-.379,-.21),vec3f(LEN+.20,-.191,WIDTH+.21),BASE,.056);
  for(var k=0;k<2;k++){
    let x=select(-.98,LEN-.38,k>0);
    h=box(h,o,d,vec3f(x,-.55,.03),vec3f(x+.56,-.34,WIDTH-.03),SUPPORT,.082);
  }
  let housing=rayBox(o,d,vec3f(-1.4,-.02,-.1),vec3f(piston+.05,HEIGHT+.16,WIDTH+.1));
  if(housing.far>max(housing.near,0.)){
    h=box(h,o,d,vec3f(-1.18,-.01,.12),vec3f(-.66,.24,WIDTH-.12),BASE,.055);
    for(var j=0;j<2;j++){
      let z=select(.41,WIDTH-.41,j>0);
      h=box(h,o,d,vec3f(-1.09,.02,z-.17),vec3f(-.74,3.63,z+.17),DRIVE,.054);
      h=box(h,o,d,vec3f(-1.11,3.49,z-.19),vec3f(-.72,3.67,z+.19),GASKET,.04);
      for(var k=0;k<2;k++){
        let y=select(.76,3.17,k>0);
        h=box(h,o,d,vec3f(-1.29,y-.193,z-.223),vec3f(-.54,y+.193,z+.223),SUPPORT,.064);
        h=rod(h,o,d,vec2f(y,z),.113,-.64,-.44,BASE);
        h=rod(h,o,d,vec2f(y,z),.085,-.47,-.41,CAP);
        h=rod(h,o,d,vec2f(y,z),.055,-.46,piston-.08,RAIL);
        h=rod(h,o,d,vec2f(y,z),.132,piston-.24,piston-.077,SUPPORT);
      }
    }
    h=box(h,o,d,vec3f(piston-.134,.02,.017),vec3f(piston,HEIGHT,WIDTH-.017),PISTON,.017);
    h=box(h,o,d,vec3f(piston-.175,HEIGHT-.104,.009),vec3f(piston+.032,HEIGHT+.016,WIDTH-.009),CAP,.031);
    h=box(h,o,d,vec3f(piston-.156,.014,.007),vec3f(piston+.013,.103,WIDTH-.007),CAP,.018);
    h=box(h,o,d,vec3f(piston-.16,.102,WIDTH-.071),vec3f(piston-.013,HEIGHT-.088,WIDTH-.008),DRIVE,.021);
    h=box(h,o,d,vec3f(piston-.16,.102,.008),vec3f(piston-.013,HEIGHT-.088,.071),DRIVE,.021);
  }
  // Tapered glass rims. Panel surfaces are composited after refraction.
  for(var k=0;k<2;k++){
    let z=select(-.032,WIDTH+.032,k>0);
    let x=select(-.032,LEN+.032,k>0);
    h=box(h,o,d,vec3f(-.061,TOP-.021,z-.022),vec3f(LEN+.061,TOP+.019,z+.022),GLASS,.009);
    h=box(h,o,d,vec3f(x-.022,TOP-.021,-.061),vec3f(x+.022,TOP+.019,WIDTH+.061),GLASS,.009);
    h=box(h,o,d,vec3f(-.09,-.019,z-.054),vec3f(LEN+.09,.065,z+.054),RAIL,.017);
    h=box(h,o,d,vec3f(x-.054,-.019,-.078),vec3f(x+.054,.065,WIDTH+.078),RAIL,.017);
    for(var j=0;j<2;j++){
      let zz=select(-.032,WIDTH+.032,j>0);
      h=box(h,o,d,vec3f(x-.02,.041,zz-.02),vec3f(x+.02,TOP,zz+.02),GLASS,.009);
      h=box(h,o,d,vec3f(x-.084,-.025,zz-.084),vec3f(x+.084,.164,zz+.084),SUPPORT,.027);
    }
  }
  return h;
}
fn contents(o:vec3f,d:vec3f,limit:f32)->Hit{
  var h=Hit(limit,EY,SKY,0);
  let dx=BEACH.z/(BEACH.y-BEACH.x);
  for(var j=0;j<3;j++){
    let m=select(0.,dx,j==1);
    let c=select(select(0.,BEACH.z,j==2),-BEACH.x*dx,j==1);
    let den=d.y-m*d.x;
    let t=(m*o.x+c-o.y)/den;
    let p=o+t*d;
    let x0=select(select(0.,BEACH.y,j==2),BEACH.x,j==1);
    let x1=select(select(BEACH.x,LEN,j==2),BEACH.y,j==1);
    if(den<-.00001 && t>=-.0001 && t<h.t && p.x>=x0 && p.x<=x1 && p.z>=0. && p.z<=WIDTH){
      h=Hit(t,normalize(vec3f(-m,1.,0.)),TILE,j);
    }
  }
  if(d.x<-.00001){
    let t=(cam.data.x-o.x)/d.x;let p=o+d*t;
    if(t>0. && t<h.t && p.y<HEIGHT && p.y>=0. && p.z>=0. && p.z<=WIDTH){h=Hit(t,EX,PISTON,0);}
  }
  if(cam.data.y>.5){
    for(var j=0u;j<NB;j++){
      let c=o-spheres[j].p.xyz;
      let b=dot(c,d);let det=b*b-dot(c,c)+RAD*RAD;
      if(det>0.){
        let t=-b-sqrt(det);
        if(t>.00001 && t<h.t){h=Hit(t,normalize(c+d*t),BALL,i32(j));}
      }
    }
  }
  return h;
}
fn enamel(j:i32)->vec3f{
  if(j<5){return vec3f(1.,.247,.106);}
  if(j<10){return vec3f(1.,.799,.064);}
  return vec3f(.429,.071,1.);
}
fn ballColor(h:Hit,p:vec3f,d:vec3f)->vec3f{
  let b=spheres[h.part];let n=h.n;let v=-d;let r=reflect(d,n);
  let quat=b.q;
  let local=n+2.*cross(-quat.xyz,cross(-quat.xyz,n)+quat.w*n);
  let aa=clamp(pixel(h.t)*.55/RAD,.012,.072);
  let band=stripe(local.y,.083,aa);
  let thin=stripe(abs(local.y)-.142,.012,aa*.68);
  let f=pow5(1.-sat(dot(n,v)));
  let lightDir=normalize(vec3f(-.54,.81,.54));
  let key=sat(dot(n,lightDir)*.6+.5);
  let baseColor=mix(enamel(h.part),vec3f(1.,.988,.928),sat(band+.85*thin));
  let clear=studio(r);
  let ao=smoothstep(.0,.33,p.y-bed(p.x));
  let kick=pow(sat(dot(n,normalize(vec3f(.6,.35,-.75)))),4.);
  let c=baseColor*(.393+.644*key+.067*sat(-n.y))*(.704+.296*ao)+.048*clear+.167*kick;
  return mix(c,clear,.022+.57*f)+vec3f(.94,.97,1.)*spec(r)*.87+.36*pow(sat(dot(r,lightDir)),46.);
}
fn shadow(p:vec3f)->f32{
  var s=1.;
  if(cam.data.y>.5){
    for(var j=0u;j<NB;j++){
      let c=spheres[j].p.xyz-p;
      let h=max(.0,c.y-RAD);let q=c.xz+.17*h*vec2f(.86,-.4);
      let size=RAD*.94+.126*h;
      let a=exp(-1.21*dot(q,q)/(size*size));
      let contact=exp(-dot(c.xz,c.xz)/(RAD*RAD*.69))*exp(-h*10.);
      s*=1.-.428*a/(1.+2.21*h)-.36*contact;
    }
  }
  return s;
}
fn irradiance(p:vec3f)->f32{
  let uv=(p.xz+(p.y-bed(p.x))*vec2f(.095,-.065))/DIMS.xz;
  return textureSampleLevel(photo,filt,uv,0.).x;
}
fn tick(x:f32,height:f32,aa:f32)->f32{
  let a=stripe(periodic(x,.1),.005,aa)*step(height,.053);
  let b=stripe(periodic(x,.5),.008,aa)*step(height,.112);
  let c=stripe(periodic(x,1.),.010,aa)*step(height,.164);
  return max(a,max(b,c));
}
fn paint(h:Hit,p:vec3f,d:vec3f)->vec3f{
  let mat=h.mat;let n=h.n;let r=reflect(d,n);
  let a=max(.0025,pixel(length(cam.eye.xyz-p))*.62);
  let diff=.58+.45*sat(dot(n,SUN))+.116*sat(n.z);
  let fres=pow5(1.-sat(dot(-d,n)));
  var refl=studio(r)+vec3f(spec(r)*.54);
  if(mat==BALL){return ballColor(h,p,d);}
  if(mat==TILE){
    let lines=grid2(p.xz,.25,.004,a);
    let large=grid2(p.xz,1.,.008,a);
    let point=1.-smoothstep(.012,.019,length(fract(p.xz+.5)-.5));
    let fade=1.-.24*exp(-max(0.,p.x-cam.data.x)*5.)-.13*exp(-min(p.z,WIDTH-p.z)*8.)-.11*exp((p.x-LEN)*9.);
    let c=mix(vec3f(.775,.894,.949),vec3f(.91,.948,.97),.3+.36*p.x/LEN);
    let albedo=mix(c,vec3f(.125,.341,.501),sat(.24*lines+.27*large+.32*point));
    return albedo*shadow(p)*diff*fade;
  }
  if(mat==FLANK){
    let top=bed(p.x)-p.y;
    let q=fract(p.xy*6.25+.5)-.5;
    let dotMask=1.-smoothstep(.042,.111,length(q));
    let rim=1.-smoothstep(.012,.04,top);
    let bevel=stripe(top-.057,.012,a);
    var c=mix(vec3f(.57,.706,.802),vec3f(.858,.91,.945),sat(p.y));
    c-=vec3f(.165,.147,.127)*dotMask;
    c=mix(c,INK,.47*bevel);
    return mix(c,vec3f(.95,1.,1.),rim);
  }
  if(mat==PISTON){
    let edge=min(p.z,WIDTH-p.z);
    let rim=min(p.y,HEIGHT-p.y);
    let seam=periodic(p.z,.173);
    let groove=stripe(seam,.017,a);
    let lip=stripe(seam+.019,.008,a);
    var c=vec3f(.455,.556,.654)+vec3f(.039,.041,.044)*cos(p.z*8.1);
    c+=vec3f(.12*lip-.173*groove)*smoothstep(.09,.14,edge)*smoothstep(.11,.22,rim);
    let screw=length(vec2f(edge-.121,rim-.203));
    c=mix(c,vec3f(.193,.249,.312),1.-smoothstep(.04,.047,screw));
    c+=.4*stripe(screw-.037,.004,a);
    if(rim<.1){c=GOLD;}
    if(edge<.074){c=INK*1.45;}
    return c*(.78+.21*sat(p.y/HEIGHT))+.165*refl;
  }
  if(mat==GLASS){
    let q=vec3f(.23,.357,.444)+.27*refl;
    return mix(q,vec3f(.91,.991,1.),sat(fres*.71+.66*max(n.y,0.)+.18*n.x));
  }
  if(mat==RAIL){return mix(vec3f(.463,.591,.703)*diff,refl,.71)+.18*spec(r);}
  if(mat==DECK){
    let lip=max(p.z-WIDTH,-p.z);
    let t=select(0.,tick(p.x,abs(lip-.09),a),lip>.084 && p.x>=0. && p.x<=LEN && n.y>.6);
    let lower=stripe(p.y+.142,.008,a);
    let c=mix(vec3f(.949,.97,.991),INK,sat(t+lower*.45));
    return c*diff+.091*refl;
  }
  if(mat==SUPPORT){return INK*(.98+diff*.35)+refl*.144;}
  if(mat==GASKET){return vec3f(.036,.076,.108)+refl*.098;}
  if(mat==CAP){return GOLD*diff+refl*.117;}
  if(mat==DRIVE){
    let belt=stripe(periodic(p.y-.76,2.41),.035,a);
    let seam=stripe(periodic(p.x,.072),.003,a);
    return mix(vec3f(.237,.343,.422)*(.87-.28*seam),GOLD,belt)+refl*.186;
  }
  let mark=stripe(p.y+.31,.009,a);
  return mix(vec3f(.194,.309,.392)*diff,vec3f(.59,.775,.877),mark*.7)+.155*refl;
}
fn throughWater(src:vec3f,p:vec3f,dist:f32,mat:i32)->vec3f{
  let deep=sat((LEVEL-p.y+.25)/2.46);
  let k=select(1.,.255,mat==BALL);
  let attenuation=exp(-vec3f(.441,.181,.073)*max(.0,dist)*k);
  let sea=mix(vec3f(.07,.705,.979),vec3f(.022,.267,.518),deep);
  var c=src*attenuation+sea*(1.-attenuation);
  let caustic=irradiance(p);
  let beam=sat((caustic-.5)*.43);
  if(mat==TILE || mat==BALL || mat==PISTON){
    let factor=select(.139,.077,mat==BALL);
    c+=vec3f(.71,.98,1.)*factor*clamp(caustic-.83,-.61,2.18);
  }
  if(mat==SKY){
    c=mix(c,sea,.145)+vec3f(.18,.75,.973)*.056*beam;
  }
  return c;
}
// Single-scattering approximation. Integrate the projected pattern along
// the view in the direction of the light, including a diffuse blue term.
fn shafts(enter:vec3f,d:vec3f,t:f32)->vec3f{
  var k=0.;
  for(var j=0;j<9;j++){
    let q=enter+d*(f32(j)+.5)*t/9.;
    let p=q+vec3f(.24*q.y,.0,-.07*q.y);
    let irradianceSample=irradiance(p);
    k+=clamp(irradianceSample-.94,-.5,1.54);
  }
  let path=1.-exp(-t*1.05);
  let atten=.55+.45*sat(enter.y/LEVEL);
  return path*(vec3f(.063,.097,.111)*k/5.6+vec3f(.035,.054,.057)*sat(enter.y/LEVEL))*atten;
}
fn reflected(o:vec3f,d:vec3f)->vec3f{
  var result=studio(d);
  var nearest=20.;
  if(cam.data.y>.5){
    // The lamp and ball stripes share the same reflection.
    for(var j=0u;j<NB;j++){
      let c=o-spheres[j].p.xyz;let b=dot(c,d);let delta=b*b-dot(c,c)+RAD*RAD;
      if(delta>.0){
        let t=-b-sqrt(delta);
        if(t>.012 && t<nearest){
          nearest=t;
          let n=normalize(c+t*d);
          result=ballColor(Hit(t,n,BALL,i32(j)),o+t*d,d)*.73;
        }
      }
    }
  }
  if(d.x<-.01){
    let t=(cam.data.x-o.x)/d.x;let p=o+t*d;
    if(t>0. && t<nearest && p.z>0. && p.z<WIDTH && p.y<HEIGHT && p.y>0.){result=vec3f(.3,.48,.61)+.071*cos(p.z*39.);}
  }
  return result;
}
fn skin(p:vec3f,d:vec3f,n:vec3f,src:vec3f,submerged:bool)->vec3f{
  let r=reflect(d,n);
  let cosine=sat(dot(-d,n));
  let edge=pow5(1.-cosine);
  let reflection=reflected(p+n*.009,r);
  let sparkle=spec(r);
  let s=liquid(p);
  let noise=.59*valueNoise(p*36.)+.41*valueNoise(p*83.);
  let froth=smoothstep(.092,.525,s.y/max(s.x,.3));
  let foam=smoothstep(.29,.91,froth*.76+.88*(noise-.43))*smoothstep(.0,.23,froth);
  var c=src;
  if(submerged){
    c=mix(c,vec3f(.026,.48,.633)+.44*reflection,.66);
    c+=vec3f(.14,.21,.22)*sparkle;
  }else{
    let tinted=mix(vec3f(.016,.354,.514),vec3f(.103,.896,1.),sat(.15+.57*dot(n,SUN)+.35*r.x));
    let sunspot=softbox(r,vec3f(.33,.37,-.82),vec2f(.395,.27),.16);
    let skybox=softbox(r,vec3f(-.46,.445,-.894),vec2f(.11,.29),.071);
    let clear=sat(n.y);
    let water=mix(c,tinted,.29)+vec3f(.148,.237,.201)*sunspot+
      vec3f(.093,.153,.18)*skybox*clear;
    c=mix(water,reflection,.196+.715*edge);
    c+=vec3f(.89,.973,1.)*(.78*sparkle*(.49+.51*edge)+.45*pow(sat(dot(r,SUN)),189.));
  }
  return mix(c,vec3f(.798,.95,1.)*(.716+.328*noise+.144*sat(n.y)),foam);
}
fn volume(base:vec3f,h:Hit,o:vec3f,d:vec3f,range:Span)->vec4f{
  let entry=o+range.near*d;
  if(entry.y<bed(entry.x)-.0001){
    return vec4f(paint(Hit(range.near,range.n,FLANK,0),entry,d),range.near);
  }
  let wet=density(entry)>ISO;
  var origin=entry;
  var ray=d;
  if(wet){
    // Flat glass and the water behind it. Moderate the jump at the seam
    // so the same stripe can still be followed across the water line.
    ray=normalize(mix(d,refract(d,range.n,.751),.65));
  }
  let boundary=rayBox(origin,ray,vec3f(cam.data.x,0.,0.),DIMS);
  let end=max(.0,boundary.far);
  let first=contents(origin,ray,end+.003);
  let t=findInterface(origin,ray,min(first.t,end),wet);
  var c=base;var z=h.t;
  if(first.mat!=SKY){
    c=paint(first,origin+ray*first.t,ray);
    z=range.near+first.t;
  }
  if(t==FAR){
    if(wet){
      c=throughWater(c,origin+ray*first.t,first.t,first.mat)+shafts(origin,ray,first.t)*select(1.,.38,first.mat==BALL);
      c+=vec3f(.037,.061,.068)*pow5(1.-abs(dot(ray,range.n)));
    }
  }else{
    let p=origin+ray*t;
    let face=surfaceNormal(p,.053);
    let n=select(face,-face,wet);
    let k=select(.7502,1.333,wet);
    let transmitted=refract(ray,n,k);
    let tir=dot(transmitted,transmitted)<.01;
    let rd=select(transmitted,reflect(ray,n),tir);
    let start=p+.017*rd;
    let path=rayBox(start,rd,vec3f(cam.data.x,0.,0.),DIMS);
    let hit=contents(start,rd,max(.001,path.far+.01));
    var under=base;let at=start+rd*hit.t;
    if(hit.mat!=SKY){
      under=paint(hit,at,rd);
    }else{
      under=mix(studio(rd),vec3f(.65,.851,.932),.78);
    }
    if(!wet){
      let endWater=findInterface(start,rd,hit.t,true);
      let depth=min(hit.t,endWater); 
      under=throughWater(under,at,depth,hit.mat);
      let diffuse=vec3f(.112,.673,.862)+vec3f(.13,.134,.128)*sat(rd.x+.5);
      // Avoid equally sharp front-glass and free-surface images of deep
      // objects. Keep the shallower image clear from above the tank.
      let grazing=1.-smoothstep(.42,.95,abs(dot(ray,n)));
      let haze=select(.40,.41+.45*grazing,hit.mat==BALL);
      let clarity=smoothstep(.24,.78,n.y)*smoothstep(.18,1.08,depth);
      under=mix(under,diffuse,haze*clarity);
      let veil=grazing*clarity*smoothstep(.63,1.43,depth);
      under=mix(under,diffuse,.36*veil);
      if(endWater<hit.t){
        let outPoint=start+rd*endWater;
        let outer=surfaceNormal(outPoint,.064);
        under=mix(under,vec3f(.72,.947,1.)+.24*studio(reflect(rd,outer)),.22+.29*pow5(1.-abs(dot(rd,outer))));
      }
    }else{
      if(tir){under=throughWater(under,at,hit.t,hit.mat);}
      under=throughWater(under,p,t,SKY);
    }
    c=skin(p,ray,n,under,wet);z=range.near+t;
  }
  if(wet){
    let tint=smoothstep(.25,.93,entry.y/LEVEL);
    let surf=smoothstep(.0,.65,1.-density(entry+EY*.18));
    c+=vec3f(.067,.090,.083)*surf*tint;
  }
  let atSide=1.-smoothstep(.01,.12,abs(density(entry)-ISO));
  let seam=1.-smoothstep(.005,.27,abs(density(entry)-ISO));
  c+=vec3f(.015,.098,.123)*seam;
  c=mix(c,vec3f(.84,.994,1.),.71*atSide);
  return vec4f(c,z);
}
fn glazing(c:vec3f,q:vec3f,n:vec3f,d:vec3f,t:f32)->vec3f{
  let a=max(.0013,pixel(t)*.59);
  let edge=min(q.x,LEN-q.x);
  let top=TOP-q.y;
  let v=pow5(1.-abs(dot(d,n)));
  let r=reflect(d,n);
  var color=c;
  let slant=q.x-.34*q.y;
  let stripeA=stripe(slant-8.46,.175,.148)+stripe(slant-8.83,.035,.034)+stripe(slant-.58,.12,.06);
  let stripeB=stripe(q.x+.33*q.y-2.34,.39,.35);
  let shine=.012+.136*stripeA+.06*stripeB+.19*v;
  color=mix(color,vec3f(.899,.974,1.),shine);
  color+=.013*spec(r);
  if(abs(n.z)>.5){
    let ruler=select(0.,tick(q.y,edge-.089,a),edge>.086 && q.x>LEN-.284 && q.y>=.17 && q.y<TOP-.09);
    color=mix(color,INK,.83*ruler);
    color+=vec3f(.04,.058,.067)*stripe(top-.048,.007,a);
    color*=1.-.11*stripe(edge-.019,.008,a);
  }
  return color;
}
@fragment fn shade(f:Pixel)->Out{
  let o=cam.eye.xyz;let d=screenRay(f.pos.xy);
  let h=rig(o,d);
  var c=back(o,d);var z=h.t;
  if(h.mat!=SKY){c=paint(h,o+h.t*d,d);}
  let span=rayBox(o,d,vec3f(cam.data.x,0.,0.),DIMS);
  if(span.near>0. && span.near<span.far && span.near<h.t){
    let color=volume(c,h,o,d,span);c=color.xyz;z=color.w;
  }
  let pane=rayBox(o,d,vec3f(-.048,.035,-.048),vec3f(LEN+.048,TOP,WIDTH+.048));
  if(pane.near>0. && pane.near<pane.far && pane.near<z && abs(pane.n.y)<.5){
    c=glazing(c,o+pane.near*d,pane.n,d,pane.near);
  }
  return Out(vec4f(c,1.),min(.999999,z/FAR));
}
