import {icon} from './icons.js'
import {chinese,tr,moldName,shotName} from './locale.js'
import {demoTitle,preset,runs} from './director.js'
import {molds} from './lattice.js'

export const gelColors=['#ed2c58','#16bfaf','#ff8919']
export const ballColors=['#f6532f','#f2b608','#783eec']
export const dot=c=>'<i class="dot" style="--dot:'+c+'"></i>'

const options={
  modulus:[['Stiffness','硬度'],8,36,1,'kPa',0,['Controls elasticity. Each mold has a stiffness multiplier listed in the guide.','控制弹性约束。不同模具的实际硬度见实验指南。']],
  toughness:[['Toughness','结实度'],35,330,1,'J/m²',0,['Energy required per unit of fracture area. Lower values make cracks easier to form.','单位裂面所需的有效断裂能。数值越小越容易断裂。']],
  mass:[['Ball mass','重球质量'],.8,8,.1,'kg',1,['Sets the base mass for the three-ball sequence.','连击时以此为基准质量。']],
  height:[['Drop height','下落高度'],6,52,1,'cm',0,['Vertical distance from the bottom of the ball to the top of the undeformed jelly.','从球底到未受击果冻顶面的竖直距离。'],100],
  offset:[['Offset','偏心距离'],1,13,.1,'cm',1,['Based on the Berry radius and scaled to the other two molds.','按莓果模具的半径标定，另外两块按比例缩放。'],100],
  rho0:[['Red balls','红球'],.16,2.6,.01,'',2,['Density relative to water. You can adjust this during motion.','与水的密度之比。可在运动中调整。']],
  rho1:[['Yellow balls','黄球'],.16,2.6,.01,'',2,['At 1.00 the balls have neutral buoyancy.','等于 1 时为中性浮力。']],
  rho2:[['Purple balls','紫球'],.16,2.6,.01,'',2,['The balls are the same size in all three groups.','球的尺寸与其他两组相同。']],
  amplitude:[['Amplitude','推板幅度'],3,80,1,'cm',0,['Maximum travel of the paddle to either side of its midpoint.','推板从中位向一侧的目标最大行程。'],100],
  frequency:[['Frequency','推板频率'],.21,.5,.01,'Hz',2,['Number of full paddle cycles per second.','每秒往复次数。']]
}
export const factor=k=>options[k][7]||1
export const btn=(name,label,key,value,on,more='')=>'<button data-'+key+'="'+value+'" aria-pressed="'+(value===on)+'" '+more+'>'+(name?icon(name):'')+label+'</button>'
function slider(k,params){
  const [labels,min,max,step,unit,digits,hints]=options[k],rho=k.startsWith('rho')
  const label=tr(...labels),hint=tr(...hints)
  const v=+(rho?params.density[k.slice(3)]:params[k]*factor(k)).toFixed(digits)
  const tag=rho?dot(ballColors[k.slice(3)]):''
  const percent=(v-min)/(max-min)*100
  const fields=' min="'+min+'" max="'+max+'" step="'+step+'" value="'+v.toFixed(digits)+'"'
  return '<div class="setting" data-key="'+k+'"><div class="setting-line"><label for="'+k+'" title="'+hint+'">'+tag+label+'</label>'+
   '<div class="value"><input type="number" aria-label="'+label+tr(' value','数值')+'" data-digits="'+digits+'"'+fields+'>'+(unit?'<em>'+unit+'</em>':'')+'</div></div>'+
   '<input id="'+k+'" type="range" style="--val:'+percent+'%"'+fields+'></div>'
}
const section=(name,note,body)=>'<section class="group"><div class="panel-title"><h2>'+name+'</h2>'+note+'</div>'+body+'</section>'
const extra=(s,label,act)=>'<button class="small" data-action="'+act+'">'+icon(s)+label+'</button>'
const note=s=>'<p class="guide-note">'+s+'</p>'
const restore=()=>extra('refresh',tr('Defaults','恢复默认'),'default')
const details=()=>tr([
 'Watch the surface wrap around the ball, then follow the rebound as it spreads through the jelly.',
 'Three balls land in order of increasing mass. Watch for cracks and fragments after the final hit.',
 'The ball glances off Berry, strikes Orange and rolls across the stage.',
 'Watch 15 balls settle into layers as the waves grow, curl and break against the wall.'
],[
 '一次正中落球，近看压陷、包裹和回弹时向外传播的形变。',
 '三次冲击逐渐加重，追踪最后一击的裂口与碎块。',
 '重球掠过莓果右侧，再撞向蜜橙，沿台面滚动。',
 '十五颗球分层，推板从小幅加到强浪，观察翻卷、拍壁和余波。'
])
function demos(bench){
  const {index}=bench
  const info=preset(runs[index])
  const p=info.params
  const cards=(bench.isTank?[3]:[0,1,2]).map(i=>
    btn('','<span><b class="id">0'+(i+1)+'</b><strong>'+demoTitle(i)+'</strong><em>'+preset(runs[i]).duration+' s</em></span><p>'+details()[i]+'</p>','reel',i,index,'class="reel"')
  ).join('')
  const summary=tr(bench.isTank?
    'Relative densities <b>'+p.density.join(' / ')+'</b>. The paddle runs at <b>'+p.frequency+' Hz</b>. Its amplitude rises to <b>'+Math.round(p.amplitude*100)+' cm</b> before it returns to center.':
    'Center jelly stiffness <b>'+p.modulus+' kPa</b>, toughness <b>'+p.toughness+' J/m²</b>. '+
    (index===1?'Ball masses are about <b>1.93 / 3.13 / 6.35 kg</b>.':'The <b>'+p.mass+' kg</b> ball has a radius of <b>'+Math.round((p.r??.064)*1000)+' mm</b> and falls <b>'+Math.round(p.height*100)+' cm</b>.'),
    bench.isTank?
    '同径球的相对密度为 <b>'+p.density.join(' / ')+'</b>，推板频率 <b>'+p.frequency+' Hz</b>，目标幅度逐步增至 <b>'+Math.round(p.amplitude*100)+' cm</b> 后减速回中。':
    '中央果冻硬度 <b>'+p.modulus+' kPa</b>，结实度 <b>'+p.toughness+' J/m²</b>。'+
    (index===1?'三颗球依次约为 <b>1.93 / 3.13 / 6.35 kg</b>。':'重球 <b>'+p.mass+' kg</b>，半径 <b>'+Math.round((p.r??.064)*1000)+' mm</b>，下落高度 <b>'+Math.round(p.height*100)+' cm</b>。'))
  return section(tr('Choose a demo','选择演示'),'<small>'+tr('Auto camera','自动运镜')+'</small>',cards)+section(tr('Demo settings','本段条件'),'','<p class="desc">'+summary+'</p>'+note(tr('Key moments play in slow motion. Drag to control the camera or double-click to restore automatic movement.','关键动作自动慢放。拖动可接管镜头，双击恢复自动运镜。')))
}
export function settings(bench){
  if(bench.demo)return demos(bench)
  const p=bench.params,sl=k=>slider(k,p)
  if(bench.isTank){
    return section(tr('Relative density','小球相对密度'),restore(),sl('rho0')+sl('rho1')+sl('rho2')+
     '<div class="pair" style="margin-top:8px"><small style="color:#687f94">'+tr('Water = 1 · 5 per group','水 = 1.00　每组 5 颗')+'</small>'+extra('swap',tr('Swap densities','对调浮沉'),'swap')+'</div>')+
     section(tr('Wave paddle','造浪推板'),'<small>'+tr('Horizontal','水平往复')+'</small>',sl('amplitude')+sl('frequency')+
     note(tr('Hold the frequency steady and increase the amplitude. Watch for the crest to curl forward.','试着固定频率，只增大幅度，观察浪顶何时向前翻卷。')))
  }
  const where=[1,0,2].map(i=>btn('',dot(gelColors[i])+moldName(i),'target',i,p.target,'title="'+tr('Aim at ','将重球对准')+moldName(i)+'"')).join('')
  const way=[0,2,1].map(i=>btn('',shotName(i),'shot',i,bench.index)).join('')
  const hard=Math.round(p.modulus*molds[p.target].hard*10)/10
  return section(tr('Impact','冲击方式'),restore(),'<div class="choice">'+way+'</div><div class="choice select" aria-label="'+tr('Target mold','目标果冻')+'">'+where+'</div>'+(bench.index===2?sl('offset'):''))+
    section(tr('Jelly','果冻材料'),'<small id="hardness">'+tr('Target ','目标 ')+hard+' kPa</small>',sl('modulus')+sl('toughness'))+
    section(tr('Metal ball','金属重球'),'<small>'+(bench.index===1?tr('Base values','三球的基准值'):tr('Radius 64 mm','半径 64 mm'))+'</small>',sl('mass')+sl('height'))
}
export function launch(bench){
  const button=(act,s,label,style='primary')=>'<button data-action="'+act+'" class="'+style+'">'+icon(s)+label+'</button>'
  if(!bench.loaded)return '<button class="primary" disabled>'+tr('Loading','正在准备')+'</button>'
  if(bench.demo){
    return button('watch',bench.running?'pause':'play',bench.running?tr('Pause demo','暂停演示'):bench.state==='paused'?tr('Resume demo','继续演示'):bench.state==='done'?tr('Play again','再次播放'):tr('Play demo','播放演示'))
  }
  if(bench.isTank)return '<div class="pair">'+button('drop','drop',bench.sim.active?tr('Drop again','重新放球'):tr('Drop balls','释放小球'),'secondary')+
    button('motor',bench.motor?'stop':'water',bench.motor?tr('Stop waves','停止造浪'):tr('Start waves','开始造浪'),bench.motor?'secondary stop':'primary')+'</div>'
  const onDeck=bench.state==='ready'
  const hint=bench.index===1?tr('Try the default target at 90 J/m².','默认落点下，可试着将结实度降到 90。'):tr('Choose a target jelly above.','可在上方选择重球对准的果冻。')
  const caption=bench.index===1?tr('Drop three balls','释放三颗球'):onDeck?tr('Drop ball','释放重球'):tr('Add a ball','追加重球')
  return note(onDeck?hint:tr('Replay restarts with the current settings.','重播会从当前参数的初始状态开始。'))+button('drop','drop',caption)
}
function englishGuide(isTank){
  const jelly='<h3>Test stiffness and toughness separately</h3><p>Choose Berry and Center. Keep stiffness at 16 kPa, mass at 4.6 kg and drop height at 34 cm. Replay with toughness at 190, 106 and 54 J/m². Compare the cracks and check whether the jelly stays in one piece. Changing toughness leaves existing breaks intact.</p>'+
    '<p>Mint, Berry and Orange use 1.72, 1 and 0.69 times the base stiffness. Offset scales with the mold. Triple drops three increasingly heavy balls based on the chosen mass.</p>'+
    '<h3>Read the instruments</h3><p>The graph tracks how far the center of the top surface moves down. Peak dent records the largest downward displacement at the impact site. The undeformed mesh has a volume of 100%. Breaks count failed interfaces between cells. A crack can form while the rest stays connected.</p>'
  const tank='<h3>Reverse buoyancy</h3><p>Drop the balls into still water. Once they settle into layers, choose Swap densities. Red changes to 2.30, yellow stays at 1.00 and purple changes to 0.40. The sliders also work while the balls move.</p>'+
    '<h3>Run the paddle alone</h3><p>Reset and start the waves. The balls stay above the water until you drop them. Set the frequency to 0.37 Hz and compare amplitudes of 15 and 76 cm. Then hold the amplitude steady and vary the frequency to compare crest spacing and reflections.</p>'+
    '<h3>Read the instruments</h3><p>Each color shows the mean height of the ball centers above the floor. The graph tracks the difference between the highest and lowest points of the main surface along the tank, excluding balls and isolated droplets. Dropping the same balls again preserves the water flow.</p>'
  return (isTank?tank:jelly)+
    '<h3>Controls and camera</h3><p>In Manual, use the sliders or enter numbers directly. Reset clears the scene and keeps your settings. Replay starts a fresh run with them. Demos have separate settings and camera paths.</p>'+
    '<p>Compare overlays the three latest manual runs. Hover over a graph for readings or save the data as CSV. The preset buttons start a fresh run using the settings shown.</p>'+
    '<p>Drag to rotate, scroll to zoom and double-click to reset the camera. Press <kbd>Space</kbd> to pause or resume, <kbd>→</kbd> to step while paused, <kbd>R</kbd> to replay, and <kbd>1</kbd> or <kbd>2</kbd> to switch labs.</p>'+
    '<p>The scale bar applies at the camera target. The simulation uses fixed time steps, so playback can slow down under load. The settings are for comparing simulations and have no calibration to specific real materials.</p>'
}
export function guide(isTank){
  if(!chinese)return englishGuide(isTank)
  const general='<h3>控制与镜头</h3><p>手动实验可以逐项调参，滑块右侧的数字可直接输入。重置保留参数，重播用当前参数从头运行。预设演示有独立条件与自动镜头。</p>'+
   '<p>点击「实验对照」可叠加最近三次手动实验，移入曲线可看数值，也能保存 CSV。快捷对照会按所列条件重新开始。</p>'+
   '<p>拖动旋转，滚轮缩放，双击恢复镜头。<kbd>空格</kbd> 暂停或继续，<kbd>→</kbd> 在暂停时步进，<kbd>R</kbd> 重播，<kbd>1</kbd> 和 <kbd>2</kbd> 切换实验台。</p>'
  const jelly='<h3>把硬度和结实度分开测</h3><p>选莓果、正中，固定 16 kPa、4.6 kg 和 34 cm。在 190、106 和 54 J/m² 下分别重播。比较裂口是否出现、材料是否仍连成一块。改变结实度不会修复已经断开的连接。</p>'+
    '<p>硬度调节三块果冻的基准值。薄荷、莓果和蜜橙的硬度倍率分别为 1.72、1 和 0.69。偏心距离按模具尺寸缩放，连击按所选基准依次释放三颗越来越重的球。</p>'+
    '<h3>如何看读数</h3><p>曲线记录目标果冻上表面中心材料点下移，峰值记录实际受压点的最大下移。体积以未加载的参考网格为 100%。断面计数来自已失效的体素界面，尚未分离时也可能出现断面。</p>'
  const water='<h3>交换浮沉</h3><p>先在静水里释放小球，等球分层后点击「对调浮沉」。红组调到 2.30，黄组维持 1.00，紫组调到 0.40。也可以用滑块直接改变水中球的密度。</p>'+
    '<h3>单独造浪</h3><p>重置后只开造浪，球会悬停在水面上方，点击放球才会参与求解。先固定频率 0.37 Hz，分别试 15 cm 和 76 cm 幅度。再固定幅度改变频率，比较波峰间距和反射。</p>'+
    '<h3>如何看读数</h3><p>三组平均球心高度从槽底水平基准面计量。波动曲线取不同纵向位置的主水面高差，避开球体和孤立水滴。再次放球会把同一批球提回起点，保留已有水流。</p>'
  return (isTank?water:jelly)+general+'<p>比例尺以镜头目标点所在深度为准。动画按固定物理步长计算，机器负载较高时会减慢播放。所有参数用于模拟对照，未按具体实物标定。</p>'
}
