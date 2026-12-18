import {icon} from './icons.js'
import {titles,preset,runs} from './director.js'
import {molds} from './lattice.js'

export const gelColors=['#ed2c58','#16bfaf','#ff8919']
export const ballColors=['#f6532f','#f2b608','#783eec']
export const dot=c=>'<i class="dot" style="--dot:'+c+'"></i>'

const options={
  modulus:['硬度',8,36,1,'kPa',0,'控制弹性约束。不同模具的实际硬度见实验指南。'],
  toughness:['结实度',35,330,1,'J/m²',0,'单位裂面所需的有效断裂能。数值越小越容易断裂。'],
  mass:['重球质量',.8,8,.1,'kg',1,'连击时以此为基准质量。'],
  height:['下落高度',6,52,1,'cm',0,'从球底到未受击果冻顶面的竖直距离。',100],
  offset:['偏心距离',1,13,.1,'cm',1,'按莓果模具的半径标定，另外两块按比例缩放。',100],
  rho0:['红球',.16,2.6,.01,'',2,'与水的密度之比。可在运动中调整。'],
  rho1:['黄球',.16,2.6,.01,'',2,'等于 1 时为中性浮力。'],
  rho2:['紫球',.16,2.6,.01,'',2,'球的尺寸与其他两组相同。'],
  amplitude:['推板幅度',3,80,1,'cm',0,'推板从中位向一侧的目标最大行程。',100],
  frequency:['推板频率',.21,.5,.01,'Hz',2,'每秒往复次数。']
}
export const factor=k=>options[k][7]||1
export const btn=(name,label,key,value,on,more='')=>'<button data-'+key+'="'+value+'" aria-pressed="'+(value===on)+'" '+more+'>'+(name?icon(name):'')+label+'</button>'
function slider(k,params){
  const [label,min,max,step,unit,digits,hint]=options[k],rho=k.startsWith('rho')
  const v=+(rho?params.density[k.slice(3)]:params[k]*factor(k)).toFixed(digits)
  const tag=rho?dot(ballColors[k.slice(3)]):''
  const percent=(v-min)/(max-min)*100
  const fields=' min="'+min+'" max="'+max+'" step="'+step+'" value="'+v.toFixed(digits)+'"'
  return '<div class="setting" data-key="'+k+'"><div class="setting-line"><label for="'+k+'" title="'+hint+'">'+tag+label+'</label>'+
   '<div class="value"><input type="number" aria-label="'+label+'数值" data-digits="'+digits+'"'+fields+'>'+(unit?'<em>'+unit+'</em>':'')+'</div></div>'+
   '<input id="'+k+'" type="range" style="--val:'+percent+'%"'+fields+'></div>'
}
const section=(name,note,body)=>'<section class="group"><div class="panel-title"><h2>'+name+'</h2>'+note+'</div>'+body+'</section>'
const extra=(s,label,act)=>'<button class="small" data-action="'+act+'">'+icon(s)+label+'</button>'
const note=s=>'<p class="guide-note">'+s+'</p>'
const restore=()=>extra('refresh','恢复默认','default')
const details=[
 '一次正中落球，近看压陷、包裹和回弹时向外传播的形变。',
 '三次冲击逐渐加重，追踪最后一击的裂口与碎块。',
 '重球掠过莓果右侧，再撞向蜜橙，沿台面滚动。',
 '十五颗球分层，推板从小幅加到强浪，观察翻卷、拍壁和余波。'
]
function demos(bench){
  const {index}=bench
  const info=preset(runs[index])
  const p=info.params
  const cards=(bench.isTank?[3]:[0,1,2]).map(i=>
    btn('','<span><b class="id">0'+(i+1)+'</b><strong>'+titles[i]+'</strong><em>'+preset(runs[i]).duration+' s</em></span><p>'+details[i]+'</p>','reel',i,index,'class="reel"')
  ).join('')
  const summary=bench.isTank?
    '同径球的相对密度为 <b>'+p.density.join(' / ')+'</b>，推板频率 <b>'+p.frequency+' Hz</b>，目标幅度逐步增至 <b>'+Math.round(p.amplitude*100)+' cm</b> 后减速回中。':
    '中央果冻硬度 <b>'+p.modulus+' kPa</b>，结实度 <b>'+p.toughness+' J/m²</b>。'+
    (index===1?'三颗球依次约为 <b>1.93 / 3.13 / 6.35 kg</b>。':'重球 <b>'+p.mass+' kg</b>，半径 <b>'+Math.round((p.r??.064)*1000)+' mm</b>，下落高度 <b>'+Math.round(p.height*100)+' cm</b>。')
  return section('选择演示','<small>自动运镜</small>',cards)+section('本段条件','','<p class="desc">'+summary+'</p>'+note('关键动作自动慢放。拖动可接管镜头，双击恢复自动运镜。'))
}
export function settings(bench){
  if(bench.demo)return demos(bench)
  const p=bench.params,sl=k=>slider(k,p)
  if(bench.isTank){
    return section('小球相对密度',restore(),sl('rho0')+sl('rho1')+sl('rho2')+
     '<div class="pair" style="margin-top:8px"><small style="color:#687f94">水 = 1.00　每组 5 颗</small>'+extra('swap','对调浮沉','swap')+'</div>')+
     section('造浪推板','<small>水平往复</small>',sl('amplitude')+sl('frequency')+
     note('试着固定频率，只增大幅度，观察浪顶何时向前翻卷。'))
  }
  const where=[1,0,2].map(i=>btn('',dot(gelColors[i])+molds[i].name,'target',i,p.target,'title="将重球对准'+molds[i].name+'"')).join('')
  const way=[0,2,1].map(i=>btn('',['正中','连击','偏心'][i],'shot',i,bench.index)).join('')
  const hard=Math.round(p.modulus*molds[p.target].hard*10)/10
  return section('冲击方式',restore(),'<div class="choice">'+way+'</div><div class="choice select" aria-label="目标果冻">'+where+'</div>'+(bench.index===2?sl('offset'):''))+
    section('果冻材料','<small id="hardness">目标 '+hard+' kPa</small>',sl('modulus')+sl('toughness'))+
    section('金属重球',bench.index===1?'<small>三球的基准值</small>':'<small>半径 64 mm</small>',sl('mass')+sl('height'))
}
export function launch(bench){
  const button=(act,s,label,style='primary')=>'<button data-action="'+act+'" class="'+style+'">'+icon(s)+label+'</button>'
  if(!bench.loaded)return '<button class="primary" disabled>正在准备</button>'
  if(bench.demo){
    return button('watch',bench.running?'pause':'play',bench.running?'暂停演示':bench.state==='paused'?'继续演示':bench.state==='done'?'再次播放':'播放演示')
  }
  if(bench.isTank)return '<div class="pair">'+button('drop','drop',bench.sim.active?'重新放球':'释放小球','secondary')+
    button('motor',bench.motor?'stop':'water',bench.motor?'停止造浪':'开始造浪',bench.motor?'secondary stop':'primary')+'</div>'
  const onDeck=bench.state==='ready'
  const hint=bench.index===1?'默认落点下，可试着将结实度降到 90。':'可在上方选择重球对准的果冻。'
  const caption=bench.index===1?'释放三颗球':onDeck?'释放重球':'追加重球'
  return note(onDeck?hint:'重播会从当前参数的初始状态开始。')+button('drop','drop',caption)
}
export function guide(isTank){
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
