import {tr} from './locale.js'
import {dot,ballColors} from './panel.js'
import {clamp} from './optics.js'
const $=s=>document.querySelector(s)
const cells=[0,1,2].map(i=>$('#m'+i))
export class Meter {
  constructor(){
    this.plot=$('#plot');this.ctx=this.plot.getContext('2d')
  }
  reset(b){
    b.history=[];b.readings=null;b.reference=0
    if(!b.isTank){
      const g=b.sim.gels[b.sim.params.target]
      // The original centre of the upper cap, in material coordinates.
      const {m,n}=g.shape
      b.reference=(n/2)+(n+1)*(m+(m+1)*(n/2))
    }
  }
  show(b){
    const keys=b.isTank?
      tr(['Red height','Yellow height','Purple height'],['红球高度','黄球高度','紫球高度']):
      tr(['Peak dent','Volume','Breaks / parts'],['峰值压陷','体积比','断面 / 连通块'])
    const unit=b.isTank?['m','m','m']:['mm','%','']
    const hints=b.isTank?keys.map((k,i)=>tr('Mean height of the '+['red','yellow','purple'][i]+' ball centers above the tank floor','从槽底水平面量起的组内平均'+k)):tr([
      'Greatest downward displacement at the point of impact',
      'Current volume as a percentage of the undeformed mesh volume',
      'Broken cell interfaces and separate pieces in the target jelly'],[
      '目标果冻上部受压材料点的最大下移量','目标果冻的体积相对未加载参考网格的比值','已断开的体素界面总数和当前独立部分数'])
    cells.forEach((el,i)=>{
      el.title=hints[i]
      el.innerHTML='<span>'+(b.isTank?dot(ballColors[i])+' ':'')+keys[i]+'</span><div><big>—</big><small>'+unit[i]+'</small></div>'
    })
    this.labels=cells.map(c=>c.querySelector('big'))
    $('#graph-label').textContent=b.isTank?tr('Wave range / m','水面高差  /  m'):tr('Center dent / mm','中心压陷  /  mm')
    if(b.readings)this.report(b,...b.readings)
    else this.report(b,0,...(b.isTank?(b.sim.holdY??[0,0,0]).map(v=>v.toFixed(2)):['0.0','100.00','0 / 1']))
    this.paint(b)
  }
  jelly(b){
    const sim=b.sim,g=sim.gels[sim.params.target],id=3*b.reference+1
    const dent=1000*Math.max(0,g.home[id]-g.x[id])
    const parts=g.parts.length
    this.report(b,dent,(1000*sim.peakDent).toFixed(1),(100*g.measure()).toFixed(2),g.brokenCount+' / '+parts)
  }
  water(b,s){
    const a=s.surface.filter(v=>Number.isFinite(v))
    const difference=a.length?Math.max(...a)-Math.min(...a):0
    this.report(b,difference,...s.levels.map(v=>v.toFixed(2)))
  }
  report(b,y,...values){
    b.readings=[y,...values]
    values.forEach((v,i)=>{if(this.labels[i].textContent!==v)this.labels[i].textContent=v})
    const t=b.isTank?(b.waterStats?.t??0):b.sim.time,h=b.history
    if(!h.length||t>h.at(-1)[0]){
      h.push([t,y])
      if(h.length>1200)h.splice(0,200)
    }
    this.paint(b)
  }
  paint(b){
    const c=this.plot,h=b.history
    if(!c.clientWidth||!h)return
    const ratio=Math.min(3,devicePixelRatio)
    const width=c.clientWidth,height=c.clientHeight
    if(c.width!==Math.round(width*ratio)||c.height!==Math.round(height*ratio)){
      c.width=Math.round(width*ratio);c.height=Math.round(height*ratio)
    }
    const ctx=this.ctx
    ctx.setTransform(ratio,0,0,ratio,0,0)
    ctx.clearRect(0,0,width,height)
    let top=b.isTank?2.18:164
    for(const p of h)top=Math.max(top,p[1]*1.04)
    const span=b.isTank?12:1.58
    const t0=Math.max(0,b.sim.time-span),scale=(width-7)/span
    ctx.beginPath();ctx.lineWidth=1;ctx.strokeStyle='#dde6f1'
    ctx.moveTo(0,height-3.5);ctx.lineTo(width,height-3.5)
    for(let i=0;i<=12;i++){
      const u=(width-1)*i/12
      ctx.moveTo(u,height-3.5);ctx.lineTo(u,height-(i%3===0?9:6))
    }
    ctx.stroke()
    let lastX=2.8,lastY=height-3.5,firstX=0,start=true
    ctx.beginPath()
    for(let i=0;i<h.length;i++){
      const x=h[i][0]-t0
      if(x<0)continue
      lastX=3+x*scale;lastY=height-3.5-(height-7)*clamp(h[i][1]/top)
      if(start){ctx.moveTo(lastX,lastY);firstX=lastX;start=false}
      else ctx.lineTo(lastX,lastY)
    }
    ctx.strokeStyle='#1975ed';ctx.lineWidth=1.75;ctx.lineJoin='round';ctx.stroke()
    ctx.lineTo(lastX,height-3);ctx.lineTo(firstX,height-3);ctx.closePath()
    const gradient=ctx.createLinearGradient(0,0,0,height)
    gradient.addColorStop(0,'#398efb49');gradient.addColorStop(1,'#398efb0a')
    ctx.fillStyle=gradient;ctx.fill()
    ctx.beginPath();ctx.arc(lastX,lastY,2.7,0,2*Math.PI);ctx.fillStyle='#1772eb';ctx.fill()
  }
}
