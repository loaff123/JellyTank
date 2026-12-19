// Hand-operated trials only. No measurements drive a solver or a reel.
// The three most recent trials per bench stay in this page's memory.
import {HZ} from './jelly.js'
import {H,L} from './fluid.js'
import {molds} from './lattice.js'
import {clamp} from './optics.js'
import {tr,moldName,shotName} from './locale.js'
import {icon} from './icons.js'
const tint=['#126fe8','#e2622b','#068578']
const d=(n,k=1)=>n.toFixed(k)
const $=s=>document.querySelector(s)

export function archive(b){
  b.trials??=[]
  if(b.trial?.samples.length>1){
    b.trials.unshift(b.trial)
    b.trials.length=Math.min(3,b.trials.length)
  }
  b.trial=null
}
export function beginTrial(b){
  if(b.demo||b.trial)return
  const r=b.trial={
    params:structuredClone(b.params),index:b.index,tank:b.isTank,
    samples:[],h:0,top:0,volume:Infinity,breaks:0,parts:1,
    first:null,extra:false,changed:false,interval:1,
    motor:b.motor,active:b.sim.active
  }
  if(!b.isTank)gelPoint(b)
}
function sample(r,row){
  // Preserve the first second at full resolution for period detection.
  // Decimate the later history if a manual experiment is left running.
  if(r.samples.length>=6000){
    r.samples=r.samples.filter((p,i)=>p[0]<=1||i%2===0)
    r.interval*=2
  }
  r.i=(r.i??0)+1
  if(r.i%r.interval===0)r.samples.push(row)
}
export function gelPoint(b){
  const r=b.trial
  if(!r)return
  const m=b.sim,g=m.gels[m.params.target],cap=b.reference*3+1
  const displacement=(g.home[cap]-g.x[cap])*1000
  if(r.first===null && g.impacts.length)r.first=m.steps
  const ratio=100*g.measure()
  r.top=m.peakDent*1000
  r.volume=Math.min(r.volume,ratio)
  r.breaks=g.brokenCount;r.parts=g.parts.length
  const p=m.params
  sample(r,[m.time,displacement,g.centroid[1]*1000,ratio,r.top,r.breaks,r.parts,g.energy,
    g.young/1000,g.toughness,p.mass,p.height,r.index===2?p.offset*g.shape.r/molds[0].r:0,m.balls.length])
}
export function tankPoint(b,s,inputs){
  const r=b.trial
  if(!r||s.t<=0||s.t<=r.last?.t)return
  const v=s.surface.filter(Number.isFinite)
  const diff=v.length?Math.max(...v)-Math.min(...v):0
  r.h=Math.max(r.h,diff)
  r.rolled=Math.max(r.rolled||0,s.overhang)
  r.surface=s.surface;r.last=s
  sample(r,[s.t,diff,...(inputs[6]?s.levels:[null,null,null]),s.surfaceMean,s.overhang,s.rms,s.spray,s.x,...inputs])
}
// Period under load, not a linearized eigenfrequency. Do not extrapolate
// from a partial record, or report a period for a disintegrated specimen.
export function period(r){
  if(r.tank||r.first===null||r.breaks||r.index!==0||r.extra||r.changed)return null
  const radius=6,a=r.samples.filter(p=>p[0]<=1)
  const signal=a.map((row,i)=>{
    const section=a.slice(Math.max(0,i-radius),i+radius+1)
    return section.reduce((v,p)=>v+p[2],0)/section.length
  })
  let first=null
  for(let i=Math.max(radius,r.first-1);i<signal.length-2*radius;i++){
    if(signal[i]===Math.min(...signal.slice(i-radius,i+radius+1)) &&
       signal[i]+.2<Math.max(signal[i-radius],signal[i+radius])){
      if(first!==null)return 1000*(a[i][0]-first)
      first=a[i][0]
    }
  }
  return null
}

const modes=()=>tr([
  [['Center dent','mm',1],['Centroid height','mm',2],['Volume','%',3]],
  [['Profile','m',0],['Wave range','m',1],['Mean level','m',5],['Red height','m',2],['Yellow height','m',3],['Purple height','m',4]]
],[
  [['中心下移','mm',1],['质心高度','mm',2],['体积比','%',3]],
  [['纵向水面','m',0],['水面高差','m',1],['平均水位','m',5],['红球高度','m',2],['黄球高度','m',3],['紫球高度','m',4]]
])
function summary(r){
  const p=r.params
  if(r.tank){
    const wave=r.motor?tr('Amplitude ','推幅 ')+Math.round(p.amplitude*100)+' cm　'+p.frequency.toFixed(2)+' Hz':tr('Paddle off','未开造浪')
    return wave+'　'+(r.active?tr('Densities ','密度 ')+p.density.map(v=>d(v,2)).join(' / '):tr('Balls held','未放球'))
  }
  return moldName(p.target)+' · '+shotName(r.index)+'　'+p.modulus+' kPa　'+p.toughness+' J/m²　'+d(p.mass)+' kg　'+Math.round(p.height*100)+' cm'
}
function row(r,i){
  const trial='<i style="--key:'+tint[i]+'"></i> '+tr(['Latest','Previous','Two runs ago'],['最新','前一次','前两次'])[i]
  const t=period(r)
  const cells=r.tank?
    [d(r.h,3),r.rolled??0,r.last?d(r.last.surfaceMean,3):'—']:
    [d(r.top),t===null?'—':d(t),d(r.volume,2),r.breaks+' / '+r.parts]
  const flags=[r.changed?tr('Settings changed','调过参数'):'',r.extra?tr('Extra action','追加操作'):''].filter(Boolean)
  const time=r.samples.at(-1)?.[0]??0
  return '<tr><th>'+trial+'</th><td class="trial-params">'+summary(r)+'<small>'+d(time,3)+' s'+(flags.length?' · '+flags.join(' · '):'')+'</small></td>'+
    cells.map(x=>'<td>'+x+'</td>').join('')+'</tr>'
}
const plotBox={w:856,h:225,x:66,y:15,right:28,bottom:40}
function chart(series,mode){
  const [name,unit,col]=mode
  const profile=col===0
  const traces=series.map(r=>profile?
    (r.surface||[]).map((y,i)=>[(i+.5)*H,y]):
    (r.tank&&col>=2&&col<=4&&!r.active?[]:r.samples.map(v=>[v[0],v[col]])))
  const {w,h,x,y,right,bottom}=plotBox
  const width=w-x-right,height=h-y-bottom
  let tMax=profile?L:0,min=Infinity,max=-Infinity
  for(const a of traces)for(const [t,v] of a){
    if(!Number.isFinite(v))continue
    tMax=Math.max(tMax,t);min=Math.min(min,v);max=Math.max(max,v)
  }
  if(max===-Infinity)return '<div class="empty-plot">'+(series[0]?.tank&&col>=2&&col<=4?tr('Drop the balls to track their height.','放球后可查看球心高度'):tr('Start a run to see the measurements.','开始实验后，这里会显示实测曲线'))+'</div>'
  if(!profile)tMax=Math.max(.2,Math.ceil(tMax*5)/5)
  const range=Math.max(max-min,unit==='m'?.04:.1)
  const lo=min-.11*range,hi=max+.11*range
  const X=v=>x+width*v/tMax,Y=v=>y+height*(hi-v)/(hi-lo)
  const rounded=v=>Math.abs(v)<.00001?'0':d(v,range>=10?0:range>=1?1:range>=.1?2:3)
  let out='<svg role="img" aria-label="'+name+tr(' graph','曲线')+'" viewBox="0 0 '+w+' '+h+'">'
  const line=(a,b,c,e)=>'<path class="line" d="M'+a+' '+b+'L'+c+' '+e+'"/>'
  const txt=(a,b,v,align)=>'<text x="'+a+'" y="'+b+'" text-anchor="'+align+'">'+v+'</text>'
  for(let i=0;i<=4;i++){
    const v=lo+(hi-lo)*i/4,py=Y(v)
    out+=line(x,py,x+width,py)+txt(x-11,py+4,rounded(v),'end')
  }
  const n=profile?8:6
  for(let i=0;i<=n;i++){
    let t=tMax*i/n,px=X(t)
    out+=line(px,y,px,y+height)+txt(px,h-19,+d(t,2),'middle')
  }
  for(let i=traces.length-1;i>=0;i--){
    let path='',pen=false
    for(const [t,v] of traces[i]){
      if(!Number.isFinite(v)){pen=false;continue}
      path+=(pen?'L':'M')+d(X(t),2)+' '+d(Y(v),2)
      pen=true
    }
    out+='<path d="'+path+'" fill="none" stroke="'+tint[i]+'" stroke-width="'+(i?2:2.5)+'" stroke-linejoin="round" opacity="'+(i?.81:1)+'"/>'
  }
  out+='<line id="cursor" x1="0" y1="'+y+'" x2="0" y2="'+(y+height)+'" stroke="#41637e" opacity="0" stroke-dasharray="3,4"/></svg>'
  const hint=$('#plot-info')
  const legend=()=>hint.textContent=(profile?tr('Position / m','沿槽位置 / m'):tr('Time / s','模拟时间 / s'))+'　·　'+name+' / '+unit +tr(' · Hover for values','　·　移入曲线查看读数')
  legend()
  const area=$('#detail-chart')
  area.onpointerleave=()=>{
    area.querySelector('#cursor')?.setAttribute('opacity',0)
    legend()
  }
  area.onpointermove=e=>{
    const box=area.querySelector('svg')?.getBoundingClientRect()
    if(!box)return
    const px=clamp((e.clientX-box.left)/box.width*w,x,x+width)
    const cursor=$('#cursor')
    cursor.setAttribute('x1',px);cursor.setAttribute('x2',px);cursor.setAttribute('opacity',.75)
    const pos=(px-x)/width*tMax
    const vals=traces.map((a,i)=>{
      if(!a.length||pos>a.at(-1)[0]+.002)return ''
      let l=0,u=a.length-1
      while(l<u){const mid=(l+u)>>1;if(a[mid][0]<pos)l=mid+1;else u=mid}
      if(l && Math.abs(a[l-1][0]-pos)<Math.abs(a[l][0]-pos))l--
      const v=a[l][1]
      return '<b style="color:'+tint[i]+'">'+(Number.isFinite(v)?d(v,unit==='m'?3:2)+' '+unit:'—')+'</b>'
    })
    hint.innerHTML=(profile?tr('Position ','位置 ')+d(pos,2)+' m':tr('Time ','时间 ')+d(pos,3)+' s')+'　'+vals.filter(Boolean).join('　')
  }
  return out
}

// Export only the live, manually measured samples. Density, motor and
// material inputs are captured with each row to retain parameter changes.
function saveSeries(tank,series){
  const headings=tr(tank?
    'Run,Time_s,Wave_range_m,Red_mean_height_m,Yellow_mean_height_m,Purple_mean_height_m,Mean_level_m,Air_gap_columns,RMS_speed_m_s,Spray_particles,Paddle_position_m,Red_relative_density,Yellow_relative_density,Purple_relative_density,Amplitude_m,Frequency_Hz,Paddle_on,Balls_released':
    'Run,Target,Impact,Time_s,Center_dent_mm,Centroid_height_mm,Volume_pct,Peak_dent_mm,Broken_faces,Parts,Kinetic_energy_J,Target_stiffness_kPa,Target_toughness_J_m2,Base_mass_kg,Drop_height_m,Offset_m,Balls_released',
    tank?
    '记录,模拟秒,水面高差_m,红球平均高度_m,黄球平均高度_m,紫球平均高度_m,水位_m,气隙列数,水速均方根_m_s,飞溅粒子数,推板位置_m,红球相对密度,黄球相对密度,紫球相对密度,幅度设定_m,频率设定_Hz,推板开启,已放球':
    '记录,目标,冲击方式,模拟秒,中心下移_mm,质心高度_mm,体积百分数,峰值压陷_mm,断面,连通块,动能_J,目标硬度_kPa,目标结实度_J_m2,基准球质量设定_kg,落高设定_m,偏心量_m,已放球数')
  const rows=[headings]
  for(const [i,r] of series.entries()){
    const name=tr(['Latest','Previous','Two runs ago'],['最新','前一次','前两次'])[i]
    const prefix=tank?[name]:[name,moldName(r.params.target),shotName(r.index)]
    for(const row of r.samples){
      rows.push([...prefix,...row.map(x=>Number.isFinite(x)?+x.toFixed(7):'')].join(','))
    }
  }
  const blob=new Blob(['\uFEFF',rows.join('\r\n'),'\r\n'],{type:'text/csv;charset=utf-8'})
  const a=document.createElement('a')
  a.href=URL.createObjectURL(blob)
  a.download='JellyTank-'+(tank?tr('Wave-tank','造浪水槽'):tr('Jelly-impact','果冻冲击'))+'.csv'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),3000)
}

export function compare(b,replay){
  const tank=b.isTank,root=$('#scope')
  const series=[b.trial,...b.trials].filter(r=>r?.samples.length>1).slice(0,3)
  const tabs=modes()[+tank]
  const tableHeader=tr(tank?['Max range (m)','Air gaps','Level (m)']:['Peak (mm)','Period (ms)','Min vol. (%)','Breaks / parts'],
    tank?['最大高差 m','气隙列数','水位 m']:['峰值 mm','周期 ms','最低体积 %','断面 / 块'])
  const hints=tank?
    tr('The profile shows the last sample along the tank. The table reports the largest wave range and the highest count of columns with an air gap. A gap must span at least two air cells between layers of water.','纵向剖面取各次实验的最后一次采样。高差和含气隙的列数都取采样峰值。两层水体间至少间隔两格空气，才计为一列。'):
    tr('Peak dent is the largest downward movement at the impact site. For a single centered hit without cracks, the time between the first two minima in the smoothed centroid height estimates the loaded period. A dash means the estimate is unavailable.','峰值取受压点的最大下移。正中单击且未开裂时，以平滑后质心前两次低谷的时间差估计受载周期。记录不足时留空。')
  const control=tank?
    tr('Start from still water with only the paddle at 0.37 Hz.','静水起步，只开推板，固定 0.37 Hz'):
    tr('Hit Berry in the center at 16 kPa, 4.6 kg and 34 cm.','正中击打莓果，固定 16 kPa、4.6 kg 和 34 cm')
  const values=tank?[15,40,76]:[190,106,54]
  root.innerHTML='<div class="guide-head"><h2>'+icon('chart')+tr(tank?'Wave tank runs':'Jelly impact runs',(tank?'水槽':'果冻')+'实验对照')+'</h2>'+
  (series.length?'<button class="csv" data-save title="'+tr('Download the samples from each run','下载当前各次实验的时间序列')+'">'+icon('save')+tr('Save CSV','保存 CSV')+'</button>':'')+
  '<button class="square" aria-label="'+tr('Close','关闭')+'" data-close>'+icon('close')+'</button></div>'+
  '<div class="scope-body"><div class="data-tabs">'+tabs.map(([label],i)=>'<button data-chart="'+i+'">'+label+'</button>').join('')+'</div>'+
  '<div id="detail-chart"></div><div id="plot-info"></div>'+
  (series.length?'<div class="run-table"><table><thead><tr><th>'+tr('Run','记录')+'</th><th>'+tr('Settings','实验条件')+'</th>'+tableHeader.map(v=>'<th>'+v+'</th>').join('')+'</tr></thead><tbody>'+series.map(row).join('')+'</tbody></table></div>':'')+
  '<p>'+hints+tr(' The page keeps the last three manual runs.',' 页面内保留最近三次手动实验。')+'</p>'+
  '<div class="samples"><div><strong>'+(tank?tr('Compare amplitudes','推幅对照'):tr('Compare toughness','结实度对照'))+'</strong><small>'+control+'</small></div>'+
  values.map(v=>'<button data-trial="'+v+'" title="'+tr('Start a run with these settings','用这组初始条件开始一次实验')+'">'+icon('play')+v+(tank?' cm':' J/m²')+'</button>').join('')+'</div></div>'
  const show=i=>{
    for(const el of root.querySelectorAll('[data-chart]'))el.setAttribute('aria-pressed',+el.dataset.chart===i)
    $('#plot-info').textContent=''
    $('#detail-chart').innerHTML=chart(series,tabs[i])
  }
  root.onclick=e=>{
    const el=e.target.closest('button')
    if(!el)return
    if(el.hasAttribute('data-save'))saveSeries(tank,series)
    if(el.hasAttribute('data-close'))root.close()
    if(el.hasAttribute('data-chart'))show(+el.dataset.chart)
    if(el.hasAttribute('data-trial')){
      root.close()
      replay(+el.dataset.trial)
    }
  }
  show(0);root.showModal()
}
