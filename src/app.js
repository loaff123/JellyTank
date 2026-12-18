import {getDevice} from './fluid.js'
import {clamp} from './optics.js'
import {Bench,exportAPI} from './scene.js'
import {LabSound} from './sound.js'
import {Meter} from './meters.js'
import {compare} from './scope.js'
import {icon,mountIcons} from './icons.js'
import {launch,settings,guide,factor} from './panel.js'
import {molds} from './lattice.js'

const $=s=>document.querySelector(s)
const each=(s,fn)=>document.querySelectorAll(s).forEach(fn)
const press=(q,key)=>each('[data-'+q+']',el=>el.setAttribute('aria-pressed',el.dataset[q]===String(key)))
const sound=new LabSound()
const meter=new Meter()
const viewport=$('#viewport'),sheet=$('#settings'),dialog=$('#guide')
const device=getDevice(fail)
const labs={}
let active,frozen=false,failed=false,drag=null,lastTime=0,noticeTimer,updating=true
mountIcons()

function notify(message){
  const msg=$('#notice')
  msg.textContent=message;msg.hidden=false
  clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>{msg.hidden=true},2450)
}
function fail(e){
  failed=true
  sound.gate(false)
  console.error(e)
  const el=$('#failure')
  el.hidden=false
  el.textContent='实验台未能正常运行\n'+(e?.message||String(e))+'\n请用项目的启动器打开 Chrome，并确认图形加速和 WebGPU 可用。'
}
function audioState(){
  sound.gate(!frozen && !failed && active?.running && !document.hidden)
}
function updateTime(b){
  if(!b?.loaded)return
  $('#timer').textContent=b.demo?b.elapsed.toFixed(2)+' / '+b.reel.duration+' s':b.sim.time.toFixed(3)+' s'
  if(b.demo)$('#movie-progress>div').style.width=100*b.progress+'%'
}
function state(b){
  if(active!==b||!b.loaded)return
  const paused=b.state==='paused',ended=b.state==='done',ready=b.state==='ready'
  $('#launch').innerHTML=launch(b)
  $('#live').textContent=({ready:b.demo?'演示就绪':'就绪',running:b.demo?'演示中':'运行中',paused:'已暂停',done:b.demo?'演示结束':'已停稳'})[b.state]
  $('#status').dataset.state=b.state
  $('#pause').innerHTML=b.running?icon('pause')+'暂停':paused?icon('play')+'继续':ended?icon('replay')+'重播':icon('pause')+'暂停'
  $('#pause').disabled=ready;$('#step').disabled=!paused
  $('#movie-progress').hidden=!b.demo
  $('#instruction').textContent=b.demo&&!b.pose?'自动运镜　·　拖动接管':'拖动旋转　·　滚轮缩放'
  press('rate',b.speed)
  updateTime(b)
  if(!updating)audioState()
  lastTime=performance.now()
}
function lens(b){
  if(b!==active)return
  const camera=b.camera
  const width=viewport.clientWidth,height=viewport.clientHeight
  const ppm=Math.min(width,height*16/9)/camera.span
  let u=b.isTank?1:.1
  if(u*ppm<50)u*=2
  if(u*ppm>168)u*=.5
  $('#scale i').style.width=(ppm*u).toFixed(1)+'px'
  $('#scale span').textContent=u>=1?u+' m':Math.round(u*100)+' cm'
  $('#instruction').textContent=b.demo&&!b.pose?'自动运镜　·　拖动接管':'拖动旋转　·　滚轮缩放'
}
const hooks={
  error:fail,state,lens,
  reset(b){
    meter.reset(b)
    if(active!==b)return
    sound.reset()
    meter.show(b);state(b)
  },
  jelly(b){if(active===b&&!frozen)meter.jelly(b)},
  water(b,s,v){
    if(active!==b||frozen)return
    sound.water(s,v)
    meter.water(b,s)
  }
}
function paintPanel(){
  const b=active
  press('switch',b.kind);press('mode',b.mode)
  $('#compare').hidden=b.demo
  sheet.innerHTML=settings(b)
  $('#launch').innerHTML=launch(b)
  sheet.scrollTop=0
  $('#launch').inert=!b.loaded
  sheet.inert=!b.loaded
  $('.mode').inert=!b.loaded
  $('.playback').inert=!b.loaded
  $('.viewtools').inert=!b.loaded
}
async function enter(kind){
  const b=labs[kind]
  if(!b||frozen)return
  updating=true;active=b;drag=null
  sound.reset()
  document.body.dataset.lab=kind
  $('#notice').hidden=true
  $('#loading').hidden=b.loaded
  $('#loading b').textContent=kind==='tank'?'正在准备造浪水槽':'正在准备果冻实验台'
  $('#loading span').textContent=kind==='tank'?'初始化三维粒子网格':'初始化体积软体与光线追踪'
  for(const lab of Object.values(labs))lab.canvas.hidden=b!==lab
  paintPanel()
  if(!b.loaded)await b.prepare()
  if(b!==active)return
  updating=false;b.dirty=true
  paintPanel();meter.show(b);state(b)
  if(!frozen)b.draw(performance.now())
  $('#loading').hidden=true
  const uri=new URL(location.href)
  uri.hash=kind==='tank'?'tank':'jelly'
  history.replaceState(null,'',uri)
}
function select(mode,index){
  const b=active
  b.select(mode,index)
  paintPanel()
}
function playAction(action){
  const b=active
  if(!b?.loaded||frozen)return
  if(action==='drop'){
    if(!b.drop()){
      const full=b.sim.balls.length+(b.index===1?3:1)>15
      notify(b.sim.queue.length?'本轮连击仍在进行。':full?'台面已放满，请重播或重置。':'释放位置有球，请稍候或调高落点。')
    }
  }else if(action==='default'){
    b.params=b.defaults();b.restage();paintPanel()
  }else if(action==='swap'){
    for(const [i,n] of [2.3,1,.4].entries())b.change('rho'+i,n,true)
    paintPanel();notify('红球 2.30　黄球 1.00　紫球 0.40')
  }else if(action==='motor')b.toggleMotor()
  else if(action==='watch'){
    if(b.running||b.state==='paused')b.pause()
    else b.replay()
  }else if(action==='pause')b.pause()
  else if(action==='step')b.step()
  else if(action==='reset')b.restage()
  else if(action==='replay')b.replay()
  updateTime(b)
}
document.addEventListener('click',async e=>{
  if(frozen)return
  const el=e.target.closest('button')
  if(!el)return
  const d=el.dataset,b=active
  if(d.action){playAction(d.action);return}
  if(d.switch){
    if(d.switch!==b?.kind)enter(d.switch).catch(fail)
    return
  }
  if(el.id==='sound'){
    try{
      const on=await sound.toggle()
      el.innerHTML=icon(on?'volume':'silent')+'<span>音效'+(on?'开':'关')+'</span>'
      el.setAttribute('aria-pressed',on)
      audioState()
    }catch{notify('浏览器暂时无法播放音效。')}
    return
  }
  if(el.id==='full'){
    try{
      if(document.fullscreenElement)await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    }catch{notify('可使用 F11 切换全屏。')}
    return
  }
  if(el.id==='compare'&&b?.loaded&&!b.demo){
    if(b.running)b.pause()
    if(b.isTank){
      const ticket=b.version
      await b.syncWater()
      if(frozen||failed||b!==active||b.running||ticket!==b.version||document.querySelector('dialog[open]'))return
    }
    compare(b,v=>{
      b.params=b.defaults()
      if(b.isTank){
        b.params.frequency=.37;b.params.amplitude=v/100
        select('manual',3);b.toggleMotor()
      }else{
        b.params.toughness=v
        select('manual',0);b.drop()
      }
    })
    return
  }
  if(el.id==='help'){
    if(b?.running)b.pause()
    $('#guide-text').innerHTML=guide(b?.isTank)
    dialog.showModal()
    return
  }
  if(el.closest('#guide')){dialog.close();return}
  if(!b?.loaded)return
  if(d.mode&&b.mode!==d.mode)select(d.mode,b.index)
  else if(d.shot!==undefined)select('manual',+d.shot)
  else if(d.target!==undefined){
    b.params.target=+d.target;b.restage();paintPanel()
  }else if(d.reel!==undefined){
    select('demo',+d.reel)
  }else if(d.rate){b.speed=+d.rate;press('rate',b.speed)}
  else if(['pause','step','replay','reset'].includes(el.id))playAction(el.id)
  else if(el.id==='focus'){b.setCamera();notify(b.demo?'已恢复自动运镜':'已恢复初始视角')}
  else if(el.id==='angle'){
    const cam=b.home
    b.pov=(b.pov+1)%3
    if(b.pov===0)b.setCamera()
    else if(b.pov===1)b.setCamera({...cam,az:0,el:.061})
    else b.setCamera({...cam,target:b.isTank?[4.62,1.16,1.43]:[0,.082,0],el:1.252,az:.067,span:b.isTank?13.82:1.331})
  }
})
function slider(e,final){
  const b=active
  if(!b?.loaded||b.demo||frozen||!(e.target instanceof HTMLInputElement))return
  const parent=e.target.closest('[data-key]'),key=parent.dataset.key
  const num=parent.querySelector('[type=number]'),input=parent.querySelector('[type=range]')
  if(e.target===num){
    if(!final)return
    if(!Number.isNaN(num.valueAsNumber))input.value=num.value
  }
  const v=+input.value
  num.value=v.toFixed(+num.dataset.digits)
  input.style.setProperty('--val',100*(v-input.min)/(input.max-input.min)+'%')
  b.change(key,v/factor(key),final)
  if(key==='modulus')$('#hardness').textContent='目标 '+Math.round(v*molds[b.params.target].hard*10)/10+' kPa'
}
sheet.addEventListener('input',e=>slider(e,false))
sheet.addEventListener('change',e=>slider(e,true))
sheet.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target instanceof HTMLInputElement)e.target.blur()})
viewport.addEventListener('pointerdown',e=>{
  if(!active?.loaded||frozen||!e.target.matches('canvas')||e.button!==0)return
  const b=active
  e.preventDefault();e.target.setPointerCapture(e.pointerId)
  drag={x:e.clientX,y:e.clientY,cam:b.camera}
})
viewport.addEventListener('pointermove',e=>{
  if(!drag||frozen)return
  const cam=drag.cam,dx=e.clientX-drag.x,dy=e.clientY-drag.y
  if(dx*dx+dy*dy<3)return
  const wide=active.isTank?1.24:1.47
  active.setCamera({...cam,az:cam.az-dx*.0052,el:clamp(cam.el+dy*.0043,.026,wide)})
})
for(const k of ['pointerup','pointercancel','lostpointercapture'])viewport.addEventListener(k,()=>drag=null)
viewport.addEventListener('dblclick',e=>{if(e.target.matches('canvas'))active?.setCamera()})
viewport.addEventListener('wheel',e=>{
  if(!active?.loaded||frozen)return
  e.preventDefault()
  const c=active.camera,next=c.span*Math.exp(clamp(e.deltaY,-150,150)*.00102)
  active.setCamera({...c,span:active.isTank?clamp(next,4.1,21.5):clamp(next,.295,2.25)})
},{passive:false})
document.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.altKey||e.metaKey||e.ctrlKey||frozen||dialog.open||$('#scope').open||!active?.loaded)return
  if(e.target.matches('input,textarea,select'))return
  if(e.code==='Space'){
    e.preventDefault()
    if(e.repeat)return
    if(active.state==='ready')playAction(active.demo?'watch':'drop')
    else playAction('pause')
  }
  if(e.code==='ArrowRight'&&active.state==='paused'){e.preventDefault();playAction('step')}
  if(e.code==='KeyR'&&!e.repeat)playAction('replay')
  if(e.code==='Digit1'||e.code==='Digit2')enter(e.code==='Digit2'?'tank':'jelly').catch(fail)
})
for(const panel of [dialog,$('#scope')])panel.addEventListener('click',e=>{
  if(e.target!==panel)return
  const q=panel.getBoundingClientRect()
  if(e.clientX<q.left||e.clientX>q.right||e.clientY<q.top||e.clientY>q.bottom)panel.close()
})
function invalidate(){
  if(active?.loaded){
    active.dirty=true
    meter.paint(active)
  }
}
new ResizeObserver(invalidate).observe(viewport)
document.addEventListener('visibilitychange',()=>{lastTime=performance.now();audioState();invalidate()})
window.addEventListener('hashchange',()=>{if(!frozen)enter(location.hash==='#tank'?'tank':'jelly').catch(fail)})
function animate(now){
  if(failed)return
  requestAnimationFrame(animate)
  const dt=Math.max(0,(now-lastTime)/1000)
  lastTime=now
  const b=active
  if(frozen||updating||!b?.loaded)return
  try{
    const moving=b.running
    b.update(dt)
    b.draw(now)
    if(moving)updateTime(b)
  }catch(e){fail(e)}
}
window.videoExport=exportAPI(device,$('#capture'),()=>{
  frozen=true;drag=null
  dialog.close();$('#scope').close();sound.gate(false)
},()=>{
  frozen=false;lastTime=performance.now()
  invalidate();audioState()
})
async function boot(){
  const d=await device
  for(const kind of ['jelly','tank'])labs[kind]=new Bench($('#'+kind),kind,d,sound,hooks)
  const kind=location.hash==='#tank'?'tank':'jelly'
  await enter(kind)
  requestAnimationFrame(animate)
}
boot().catch(fail)
