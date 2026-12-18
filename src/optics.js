export const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x))
export const mix=(a,b,t)=>a+(b-a)*t
export function smooth(a,b,t){const k=clamp((t-a)/(b-a));return k*k*(3-2*k)}
export function norm(v){const s=1/Math.hypot(...v);return v.map(i=>i*s)}
export function cross(a,b){return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]}
export function view({target,az=.16,el=.28,dist=17,span=12.8},aspect){
  // span is the desired horizontal framing at 16:9. Keep the subject
  // inside shorter windows as well as ultrawide capture surfaces.
  const ray=[Math.cos(el)*Math.sin(az),Math.sin(el),Math.cos(el)*Math.cos(az)]
  const eye=target.map((v,i)=>v+ray[i]*dist)
  const front=ray.map(v=>-v),right=norm(cross(front,[0,1,0])),up=cross(right,front)
  const half=span/Math.min(16/9,aspect)/dist/2
  return {eye,front,right,up,half,fov:Math.atan(half)*360/Math.PI}
}
export function frameKeys(keys,t){
  let i=0
  while(i<keys.length-2&&keys[i+1][0]<t)i++
  // Monotone Hermite tangents preserve the intended framing without
  // braking to a stop at each waypoint along a tracking shot.
  const a=keys[i],b=keys[i+1],h=b[0]-a[0],u=clamp((t-a[0])/h)
  const values=a.map((x,k)=>{
    const slope=j=>(keys[j+1][k]-keys[j][k])/(keys[j+1][0]-keys[j][0])
    const tangent=j=>{
      if(!j||j===keys.length-1)return 0
      const left=slope(j-1),right=slope(j)
      if(left*right<=0)return 0
      const l=keys[j][0]-keys[j-1][0],r=keys[j+1][0]-keys[j][0]
      return 3*(l+r)/((2*r+l)/left+(2*l+r)/right)
    }
    return mix(x,b[k],u*u*(3-2*u))+u*(1-u)*h*((1-u)*tangent(i)-u*tangent(i+1))
  })
  return {target:values.slice(1,4),az:values[4],el:values[5],dist:values[6],span:values[7]}
}
