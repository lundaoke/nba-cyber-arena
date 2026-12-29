/** Presentation only. The radar uses coarse qualitative bands, not engine inputs. */
import {abilityLevel} from './scouting.js';
const axes=[
 ['内线进攻',p=>mean([p.skills?.rim,p.skills?.post])],
 ['外线投射',p=>mean([p.skills?.three,p.skills?.mid])],
 ['组织控球',p=>mean([p.skills?.pass,p.handle])],
 ['外线防守',p=>p.skills?.perimeter],
 ['内线护筐',p=>p.skills?.rimDefense],
 ['篮板争抢',p=>p.skills?.reb],
];
export const POSITION_NAMES=['控卫','分卫','小前','大前','中锋'];
const tiers=['未知','一般','良好','优秀','精通','顶尖'];
function mean(xs){const a=xs.filter(x=>typeof x==='number'&&Number.isFinite(x));return a.length?a.reduce((s,x)=>s+x,0)/a.length:null}
function grade(v){if(v==null)return 0;return {ordinary:1,good:2,excellent:3,expert:4,elite:5,unknown:0}[abilityLevel(Math.max(0,Math.min(100,v))).id]??0}
export function rosterChartData(roster=[]){
 const rows=roster.filter(Boolean);
 const primary=POSITION_NAMES.map((_,i)=>rows.filter(p=>p.positions?.[0]===i).length);
 const coverage=POSITION_NAMES.map((_,i)=>rows.filter(p=>p.positions?.includes(i)).length);
 // Distinct players, not independent counts: one versatile player cannot
 // occupy two positions in the same five.
 const owner=new Map();
 const augment=(slot,seen)=>rows.some((p,i)=>{
  if(!p.positions?.includes(slot)||seen.has(i))return false;seen.add(i);
  if(!owner.has(i)||augment(owner.get(i),seen)){owner.set(i,slot);return true}
  return false;
 });
 for(let slot=0;slot<5;slot++)augment(slot,new Set());
 const filled=new Set(owner.values()),missing=POSITION_NAMES.filter((_,i)=>!filled.has(i));
 const dimensions=axes.map(([label,get])=>{
  const best=rows.map(get).filter(x=>typeof x==='number'&&Number.isFinite(x)).sort((a,b)=>b-a).slice(0,3);
  const level=grade(mean(best));return {label,level,grade:tiers[level],contributors:best.length};
 });
 return {count:rows.length,dimensions,primary,coverage,filled:filled.size,missing};
}
// Decision cues describe only the visible roster's modeled qualitative
// dimensions and legal positions. No historical knowledge or win prediction.
export function draftCandidateCue(roster,player,draftSlot=null){
 const before=rosterChartData(roster),after=rosterChartData([...roster,player]);
 const card=rosterChartData([player]),ranked=card.dimensions.filter(d=>d.level>0).sort((a,b)=>b.level-a.level);
 const strong=ranked.slice(0,2),low=ranked.at(-1),weak=low&&low.level<ranked[0]?.level?low:null;
 const position=player.positions?.[0],depth=before.primary[position]??0;
 const fit=draftSlot==null?'':player.positions?.[0]===draftSlot?'主位置符合':player.positions?.includes(draftSlot)?'可兼任本轮位置':'不同位置';
 const coverageGain=after.filled-before.filled;
 const improvements=after.dimensions.filter((d,i)=>d.level>before.dimensions[i].level);
 const improvement=roster.length?improvements.sort((a,b)=>b.level-before.dimensions.find(x=>x.label===b.label).level-(a.level-before.dimensions.find(x=>x.label===a.label).level))[0]:null;
 const contribution=!roster.length?'首位核心':coverageGain>0?'首发覆盖 +1':improvement?'补强 '+improvement.label:POSITION_NAMES[position]?POSITION_NAMES[position]+'已有'+depth+'人 · 增加轮换':'增加阵容深度';
 return {strong,weak,fit,contribution,coverageGain,depth};
}
export function rosterMatchup(own,opponent){
 const a=rosterChartData(own),b=rosterChartData(opponent);
 return a.dimensions.flatMap((d,i)=>d.level&&b.dimensions[i].level?[{label:d.label,own:d.grade,opponent:b.dimensions[i].grade,gap:d.level-b.dimensions[i].level}]:[])
   .sort((x,y)=>Math.abs(y.gap)-Math.abs(x.gap));
}
const coachGrades=['一般','良好','优秀','精通','顶尖'];
export function coachDecisionCue(coach){
 const ranked=(coach.abilities??[]).filter(a=>coachGrades.includes(a.grade)).sort((a,b)=>coachGrades.indexOf(b.grade)-coachGrades.indexOf(a.grade));
 const strengths=ranked.slice(0,2),low=ranked.at(-1);
 return {strengths,weak:low&&coachGrades.indexOf(low.grade)<coachGrades.indexOf(ranked[0]?.grade)?low:null,special:coach.specialAbility??null};
}
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const point=(i,r)=>[100+Math.sin(i*Math.PI/3)*r,88-Math.cos(i*Math.PI/3)*r];
const pts=rs=>rs.map((r,i)=>point(i,r).map(x=>x.toFixed(1)).join(',')).join(' ');
const barSvg=(n,max,reverse=false)=>{const w=Math.max(0,Math.min(100,Math.round((n??0)/max*100)));return '<svg viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="8" rx="2" class="bar-bg"/><rect x="'+(reverse?100-w:0)+'" width="'+w+'" height="8" rx="2" class="bar-fill"/></svg>'};
function radarSVG(data){
 return '<svg class="roster-radar" viewBox="0 0 200 183" role="img" aria-label="球队六项能力雷达图">'+[1,2,3,4,5].map(n=>'<polygon points="'+pts(Array(6).fill(n*12))+'" fill="none" stroke="#405452" stroke-width=".8"/>').join('')+data.dimensions.map((d,i)=>{const [x,y]=point(i,61),[tx,ty]=point(i,76);return '<line x1="100" y1="88" x2="'+x+'" y2="'+y+'" stroke="#405452"/><text x="'+tx+'" y="'+ty+'" text-anchor="middle" dominant-baseline="middle">'+['内攻','投射','组织','外防','护筐','篮板'][i]+'</text>'}).join('')+(data.count?'<polygon points="'+pts(data.dimensions.map(d=>d.level*12))+'" fill="#ffb35b40" stroke="#ffb35b" stroke-width="2"/>':'')+'</svg>';
}
export function rosterCharts(data){
 const radar=radarSVG(data);
 const dims=data.dimensions.filter(x=>x.level).sort((a,b)=>b.level-a.level),low=dims.at(-1),summary=dims.length?'强 '+dims[0].label+' '+dims[0].grade+(low.level<dims[0].level?' · 相对弱 '+low.label+' '+low.grade:''):'';
 const max=Math.max(3,...data.primary);
 const bars=data.primary.map((n,i)=>'<span class="pos-bar"><span>'+POSITION_NAMES[i]+'</span>'+barSvg(n,max)+'<strong>'+n+'</strong></span>').join('');
 return '<button type="button" class="draft-charts" data-empty="'+(!data.count)+'" data-act="draftCharts" aria-label="展开球队能力与位置配比"><span class="chart-heading"><strong>阵容分析</strong><small>'+data.count+' 人 · '+data.filled+'/5 位可组成首发　›</small></span><span class="draft-chart-grid">'+radar+'<span class="position-chart"><small>主位置人数</small>'+bars+'</span></span><span class="chart-hint">'+(data.count?(data.missing.length?'待补位置：'+data.missing.join('、'):'五个位置已有可用搭配'):'选人后实时更新')+' · 点击看详情</span>'+(summary?'<span class="chart-decision-summary">'+esc(summary)+'</span>':'')+'</button>';
}
export function playerRadar(player,source='roster'){
 const data=rosterChartData([player]),ranked=[...data.dimensions].sort((a,b)=>b.level-a.level),strong=ranked.slice(0,2),weak=ranked.at(-1);
 return '<button type="button" class="player-radar-button" data-act="playerChart" data-source="'+esc(source)+'" data-id="'+esc(player.id)+'" aria-label="查看 '+esc(player.name)+' 能力详情">'+radarSVG(data)+'<span class="player-radar-labels">'+strong.map(x=>'<span>'+esc(x.label)+' <b>'+esc(x.grade)+'</b></span>').join('')+'<span class="player-radar-weak">'+esc(weak.label)+' '+esc(weak.grade)+'</span><small>能力详情 ›</small></span></button>';
}
export function rosterChartDetails(d,individual=false){
 return '<section class="chart-detail"><h4>'+(individual?'六维能力':'球队能力构成')+'</h4>'+d.dimensions.map(x=>'<div class="chart-level"><span>'+esc(x.label)+'</span><span class="level-track">'+Array.from({length:5},(_,i)=>'<i class="'+(i<x.level?'filled':'')+'"></i>').join('')+'</span><b>'+esc(x.grade)+'</b></div>').join('')+(individual?'<small>按球员游戏能力估计；外线、内线及组织维度由相关专项综合确定。</small>':'<small>按已选球员每项最多三名最强贡献者的能力档位估计，不代表实际比赛效率。</small><h4>人员配比</h4>'+POSITION_NAMES.map((n,i)=>'<p>'+n+'：主位置 '+d.primary[i]+' 人，可打该位置 '+d.coverage[i]+' 人</p>').join('')+'<small>首发覆盖 '+d.filled+'/5，按不同球员匹配位置；多位置球员不能重复计入首发。</small>')+'</section>';
}
const fmt=(n,unit='')=>n==null?'—':String(n)+unit;
const families={rhythm:['eff','to','energy'],chase:['fg','to','run'],protect:['to','energy','run'],tired:['energy','benchEnergy','foulRisk'],foul:['qf','foulRisk','energy'],cold:['fg','three','to'],bench:['benchPts','energy','fg'],arc:['three','fg','reb'],rebound:['reb','orb','energy'],turnovers:['to','ast','fg'],rally:['run','fg','to'],surge:['run','fg','energy'],assist:['ast','to','fg'],clutch:['fg','energy','foulRisk'],brain:['ast','to','fg'],mamba:['fg','energy','to'],stone:['reb','to','energy'],splash:['three','fg','to'],captain:['run','energy','ast'],rotation:['energy','benchPts','foulRisk'],scout:['fg','reb','to'],pressure:['fg','to','foulRisk'],leadership:['run','energy','fg'],insideout:['three','reb','fg'],freshlegs:['energy','benchEnergy','foulRisk']};
const metricDefs={
 eff:['百回合得分',s=>s.poss>0?Math.round(100*s.points/s.poss):null,''],fg:['投篮命中率',s=>s.fga?Math.round(100*s.fgm/s.fga):null,'%'],three:['三分命中率',s=>s.tpa?Math.round(100*s.tpm/s.tpa):null,'%'],
 reb:['篮板',s=>s.reb,''],orb:['进攻篮板',s=>s.orb,''],ast:['助攻',s=>s.ast,''],to:['失误',s=>s.to,''],
 energy:['场上体力',s=>s.energy,'%'],benchEnergy:['替补体力',s=>s.benchEnergy,'%'],foulRisk:['犯规偏多人',s=>s.foulRisk,''],qf:['本节球队犯规',s=>s.qf,''],
 run:['连续得分',s=>s.run,''],benchPts:['当前替补累计得分',s=>s.benchPts,''],
};
export function comparisonMetrics(brief,event,all=false){
 if(!brief?.teams||brief.teams.length!==2)return [];
 return (all?Object.keys(metricDefs):(families[event]??families.rhythm)).map(k=>{
 const [label,get,unit]=metricDefs[k],values=brief.teams.map(get);return {key:k,label,unit,values};});
}
function compareBar(m){
 const [a,b]=m.values,max=m.unit==='%'?100:Math.max(a??0,b??0,1);
 return '<span class="compare-row"><strong>'+fmt(a,m.unit)+'</strong><span class="compare-left">'+barSvg(a,max,true)+'</span><small>'+esc(m.label)+'</small><span class="compare-right">'+barSvg(b,max)+'</span><strong>'+fmt(b,m.unit)+'</strong></span>';
}
function trendSvg(trend){
 if(!trend?.length)return '';
 const max=Math.max(1,...trend.flatMap(x=>x.score)),end=Math.max(1,trend.at(-1).elapsed);
 const line=t=>trend.map((x,i)=>(i?'L':'M')+(4+192*x.elapsed/end).toFixed(1)+' '+(36-31*x.score[t]/max).toFixed(1)).join(' ');
 return '<svg class="decision-trend" viewBox="0 0 200 40" preserveAspectRatio="none" role="img" aria-label="双方累计比分走势"><path d="M4 36H196" stroke="#405452" fill="none"/><path d="'+line(0)+'" stroke="#ffb35b" fill="none" vector-effect="non-scaling-stroke" stroke-width="1.7"/><path d="'+line(1)+'" stroke="#79d5d4" fill="none" vector-effect="non-scaling-stroke" stroke-width="1.7"/></svg>';
}
export function decisionChart(brief,event,opponent){
 if(!brief)return '';
 const score=event.score??[0,0],period=event.stage==='end'?'第 '+event.quarter+' 节结束':'第 '+event.quarter+' 节 '+Math.floor(event.clock/60)+':'+String(Math.floor(event.clock%60)).padStart(2,'0');
 return '<button type="button" data-act="decisionCharts" class="decision-chart" aria-label="展开比赛技术统计"><span class="decision-meta">'+esc(period)+'　·　'+(score[0]===score[1]?'持平':score[0]>score[1]?'领先 '+(score[0]-score[1])+' 分':'落后 '+(score[1]-score[0])+' 分')+'　›</span><span class="decision-score"><span>我方</span><b>'+score[0]+' <em>:</em> '+score[1]+'</b><span class="team-name-scroll" title="'+esc(opponent)+'"><span>'+esc(opponent||'对方')+'</span></span></span>'+(brief.recent?'<span class="recent-score">近 '+brief.recent.count+' 个球权 · '+brief.recent.score.join(' : ')+' 分</span>':'')+comparisonMetrics(brief,event.id).map(compareBar).join('')+'<span class="chart-hint">完整技术统计与比分走势 ›</span></button>';
}
export function decisionChartDetails(brief,event){
 if(!brief)return '';
 return '<section class="chart-detail"><h4>比分走势</h4>'+trendSvg(brief.trend)+'<h4>双方累计数据 · 我方 / 对方</h4>'+comparisonMetrics(brief,event.id,true).map(compareBar).join('')+'<p>投篮命中 / 出手：'+brief.teams.map(t=>t.fgm+'/'+t.fga).join(' · ')+'</p><p>三分命中 / 出手：'+brief.teams.map(t=>t.tpm+'/'+t.tpa).join(' · ')+'</p><p>罚球命中 / 出手：'+brief.teams.map(t=>t.ftm+'/'+t.fta).join(' · ')+'</p>'+'<small>命中率无出手时显示“—”；场上/替补体力取当前快照；节末为休息前读数。</small></section>';
}
