// The director controls only cameras, sampling, initial conditions,
// release instructions and the piston drive. All subsequent motion
// and all rupture decisions belong to the two physical solvers.
import {tr} from './locale.js'
import {clamp,mix,smooth,frameKeys} from './optics.js'
import {HZ,defaultsJelly} from './jelly.js'
import {RATE,defaultsTank} from './fluid.js'

export const runs=Object.freeze(['jelly-center','jelly-multi','jelly-offset','tank-full'])
export const demoTitle=i=>tr(['Center hit','Triple impact','Off-center hit','Breaking waves'],['正中冲击','连击破裂','偏心冲击','风浪水槽'])[i]
export const duration=id=>[8,10,8,20][runs.indexOf(id)]

// Monotone cubic interpolation avoids speed jumps when entering slow motion.
function retime(k,t){
  let i=0
  while(i+2<k.length&&t>k[i+1][0])i++
  const slope=j=>(k[j+1][1]-k[j][1])/(k[j+1][0]-k[j][0])
  const tangent=j=>j===0?slope(0):j===k.length-1?slope(j-1):2/(1/slope(j-1)+1/slope(j))
  const h=k[i+1][0]-k[i][0],u=clamp((t-k[i][0])/h)
  return mix(k[i][1],k[i+1][1],u*u*(3-2*u))+u*(1-u)*h*((1-u)*tangent(i)-u*tangent(i+1))
}

const center={
  params:{mass:6.8,modulus:12,toughness:290,height:.29,r:.076},
  speed:[[0,0],[.52,.162],[1.04,.241],[1.76,.286],[2.31,.313],[2.82,.355],
         [3.4,.426],[3.97,.534],[4.53,.638],[5.14,.739],[5.73,.917],[6.16,1.141],
         [6.6,1.56],[6.93,2.09],[7.32,2.93],[7.68,4.0],[8,5.2]],
  lens:[
    [0,0,.288,.02,.105,.286,1.86,1.326],
    [.35,0,.272,.019,.087,.316,1.83,1.245],
    [1.23,0,.128,.012,.018,.485,1.51,.857],
    [2.03,0,.117,.019,-.047,.588,1.32,.798],
    [2.84,0,.104,.015,-.119,.231,1.35,.746],
    [3.25,0,.123,.019,-.117,.194,1.39,.816],
    [3.94,0,.182,.016,-.086,.279,1.69,.991],
    [4.96,0,.134,.018,-.226,.525,1.47,.835],
    [5.84,0,.155,.021,-.321,.419,1.62,.999],
    [6.92,0,.137,.017,-.179,.343,1.78,1.098],
    [8,0,.134,.017,-.034,.372,1.87,1.114]
  ]
}
const multi={
  params:{toughness:90},
  speed:[[0,0],[.78,.211],[1.45,.308],[1.90,.393],[2.53,.58],[3.16,.693],[3.66,.787],
         [4.33,.972],[4.63,1.012],[5.22,1.051],[5.88,1.095],[6.64,1.168],[7.42,1.29],[8.19,1.523],[9.13,1.988],[10,2.68]],
  lens:[
    [0,-.008,.261,.034,.126,.315,1.79,1.227],
    [1.06,-.057,.123,.035,.071,.408,1.42,.851],
    [1.57,-.025,.128,.052,.009,.385,1.49,.963],
    [2.18,0,.175,.019,-.149,.385,1.75,1.082],
    [3.06,.037,.12,.015,-.21,.471,1.47,.897],
    [3.89,.028,.198,0,-.119,.333,1.86,1.172],
    [4.77,0,.124,.032,-.007,.385,1.352,.827],
    [5.45,.001,.096,.028,.047,.399,1.25,.755],
    [6.25,.002,.101,.032,.133,.562,1.37,.89],
    [7.08,.003,.104,.041,.283,.699,1.57,1.094],
    [8.23,0,.09,.026,.167,.646,1.81,1.318],
    [10,-.009,.067,.028,.042,.493,1.84,1.294]
  ]
}
const offset={
  params:{toughness:280},
  speed:[[0,0],[.72,.211],[1.28,.262],[2.04,.314],[2.58,.348],[3.19,.383],[4.21,.48],
         [4.92,.586],[5.64,.81],[6.44,1.052],[7.14,1.287],[8,1.867]],
  lens:[
    [0,.015,.309,.025,-.164,.276,1.91,1.406],
    [1.32,.057,.117,.027,-.16,.434,1.41,.817],
    [2.26,.092,.104,.025,-.056,.419,1.25,.689],
    [3.12,.145,.106,.015,.065,.52,1.24,.744],
    [4.16,.208,.078,.037,.292,.635,1.32,.805],
    [5.04,.243,.066,.067,.329,.563,1.44,.902],
    [6.4,.249,.052,.083,.227,.502,1.72,.986],
    [7.21,.099,.067,.044,.095,.441,1.76,1.225],
    [8,.047,.073,.035,.033,.4,1.81,1.289]
  ]
}

const motorStart=2.46
const frequency=.374,amplitude=.797
const ramp=[[0,.125],[.46,.21],[.9,.479],[1.35,amplitude-.083],[1.82,amplitude],[2.30,amplitude],
  [2.61,.29],[3.10,.201],[3.58,.045]].map(([cycle,value])=>[motorStart+cycle*(1/frequency),value])
export function driveTank(sim,t){
  sim.motor=t>=motorStart && t<motorStart+3.62*(1/frequency)
  let b=0
  while(b<ramp.length-2 && t>=ramp[b+1][0])b++
  const u=clamp((t-ramp[b][0])/(ramp[b+1][0]-ramp[b][0]))
  sim.params.amplitude=mix(ramp[b][1],ramp[b+1][1],u)
}
const tank={
  params:{density:[.16,1,1.116],stagger:true,frequency,amplitude},
  speed:[[0,0],[.58,.391],[1.01,.56],[1.59,.779],[2.37,1.21],[3.51,2.361],
         [4.65,3.94],[5.7,5.336],[6.8,6.68],[7.8,7.98],[8.64,8.77],[9.55,9.067],
         [10.54,9.35],[11.58,9.73],[12.93,10.42],[13.81,11.07],[14.92,12.54],
         [15.82,14.15],[16.86,16.73],[17.73,21.31],[18.58,30.55],[19.43,41.94],[19.82,44.67],[20,45.02]],
  lens:[
    [0,4.62,2.01,1.44,.113,.236,18,13.29],
    [.55,5.216,2.03,1.44,.143,.348,16.43,10.98],
    [1.19,5.53,1.973,1.47,.129,.407,14.2,8.592],
    [1.71,5.64,1.92,1.48,.147,.324,13.85,8.357],
    [2.16,5.577,1.733,1.44,.155,.203,14.6,8.766],
    [2.86,5.35,1.41,1.44,.103,.112,15.6,9.83],
    [3.54,5.384,1.39,1.4,.052,.123,16.2,10.28],
    [4.7,4.51,1.712,1.392,.21,.244,17.64,13.478],
    [6.45,4.46,1.971,1.42,.204,.32,18.4,13.627],
    [7.64,4.95,1.747,1.46,.172,.196,17.52,12.351],
    [8.86,4.95,1.75,1.4,.061,.113,16.33,10.755],
    [9.65,5.549,1.819,1.46,.006,.142,15.19,9.899],
    [10.68,6.88,1.837,1.4,-.126,.131,14.67,8.53],
    [11.78,7.305,1.957,1.394,-.262,.184,14.4,8.95],
    [13.03,7.056,2.106,1.478,-.236,.222,14.81,9.96],
    [14.25,6.07,1.909,1.421,-.103,.191,17.16,11.75],
    [15.45,5.581,1.855,1.452,.051,.105,17.53,11.82],
    [16.75,5.293,1.725,1.42,.139,.086,18.37,12.769],
    [18.48,4.878,1.943,1.416,.256,.229,19.43,13.836],
    [20,4.834,2.03,1.44,.389,.115,20,13.52]
  ]
}

const reels=[center,multi,offset,tank]
export function preset(id){
  const i=runs.indexOf(id)
  if(i<0)throw new RangeError(tr('Unknown demo ','未知演示 ')+id)
  const isTank=i===3
  const config=reels[i]
  return {
    id,title:demoTitle(i),duration:duration(id),isTank,rate:isTank?RATE:HZ,
    params:{...(isTank?defaultsTank():defaultsJelly()),...structuredClone(config.params)},
    control:isTank?driveTank:undefined,
    time:t=>retime(config.speed,t),camera:t=>frameKeys(config.lens,t)
  }
}
export function rewind(sim,reel){
  sim.reset(reel.params,reel.isTank)
  if(!reel.isTank)sim.trigger(reel.id)
}
export function seekForward(sim,reel,t){
  const steps=Math.floor(reel.time(t)*reel.rate+1e-8)
  if(steps>sim.steps)sim.advance(steps-sim.steps,reel.control)
}
