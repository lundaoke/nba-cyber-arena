import {pregameEventMarkup} from './expedition-events.js';
import { gameMvpCard } from './mvp-ui.js';
import {coreSummary,corePicker,readCorePicker} from './core-ui.js';
import {rosterChartData,rosterCharts,rosterChartDetails,playerRadar,decisionChart,decisionChartDetails,draftCandidateCue,rosterMatchup,coachDecisionCue} from './expedition-charts.js';
import {createCourt,durationMs,mountReplay,describeCourtEvent,rosterAtFrame} from './spatial-court.js';
import {initSound,soundEffect} from './sound-ui.js';
import {visibleTraits,pairingOptions,candidatePairings,abilityDisplay,ROLES} from './scouting.js';
import {avatarMarkup,installAvatarFallback} from './avatar-ui.js';
const $=id=>document.getElementById(id);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const matchAbility=v=>abilityDisplay(Number.isFinite(v)?Math.min(100,v):v);
const positions=['控卫','分卫','小前锋','大前锋','中锋'];
const valueBadge=p=>'<span class="exp-value" data-value="'+esc(p.coreDraftValue??p.valueScore)+'">'+(p.coreDraftValue!=null?'核心占用':'身价')+' <b>'+esc(p.coreDraftValue??p.valueScore??'未知')+'</b></span>';
const labels={recruit:'招募卡',refresh:'招募刷新卡',summon:'传奇征召',legendAlly:'顶级搭档',oldAlly:'故友重逢',seat:'席位恢复',revive:'复活卡',shield:'球员保护卡',scout:'球探扩展卡',real:'真身印记',rest:'全队休整卡'};
const cardLabel=k=>(state?.heartMode&&k==='revive'?'S · 心之复苏':(state?.cardGrades?.[k]?state.cardGrades[k]+' · ':'')+(labels[k]??state?.trainingCards?.find(c=>c.id===k)?.label??k));
const descriptions={recruit:'针对位置和能力短板推荐三人，任选一人签约',refresh:'重抽招募候选',summon:'常规 Boss 战前，随机征召对方一人',legendAlly:'S：从当前TOP15中随机抽一名与核心不同主位置的合法球星；确认签约才消耗。',oldAlly:'A：从核心真实昔日队友中随机召回一人；确认签约才消耗。',seat:'永久恢复1个阵容席位（最多12席），之后可招募补齐',revive:'复活一名淘汰球员',shield:'本场保护一人免于淘汰',scout:'招募候选增至五人',real:'镜像战中锁定真身',rest:'本场开局体力 +15'};
const cardDescription=k=>state?.heartMode&&k==='revive'?'恢复一颗心（最多3颗）；非最终对手后生命耗尽时自动消耗一张救命':state?.trainingCards?.find(c=>c.id===k)?.description??descriptions[k]??'';
const skills={rim:'篮下',mid:'中投',three:'三分',post:'低位',pass:'传球',reb:'篮板',perimeter:'外防',rimDefense:'护筐'};
const phaseName=p=>({coach:'签约教练',draft:'开局选秀',ready:'赛前调整',live:'比赛中',review:'终场技术统计',postgame:'赛后奖励',conquest:'胜者夺将',reward:'领取奖励',won:'征途通关',lost:'征途结束'}[p]??p);
const difficulty={easy:'轻松',normal:'标准',hard:'挑战'};
let celebrationKey='',revealKey='',revealCards=false,deferred=false,state=null,busy=false,catalog=new Map(),byCanonical=new Map();
const dialog=$('exp-dialog');initSound();
const expDock=$('exp-action-dock'),expMain=document.querySelector('main.expedition');
const dockMeasure=()=>expMain.style.setProperty('--action-dock-height',expDock.hidden?'0px':expDock.getBoundingClientRect().height+'px');
if(window.ResizeObserver)new ResizeObserver(dockMeasure).observe(expDock);
window.addEventListener('resize',dockMeasure);
function dockActions(phase){
 const homeButton=$('exp-new');if(homeButton?.parentElement===expDock)document.querySelector('#exp-home .start').append(homeButton);
 expDock.replaceChildren();
 const section=$('exp-decision'),find=act=>section.querySelector('[data-act="'+act+'"]');
 const move=act=>{const b=find(act);if(b){const parent=b.parentElement;expDock.append(b);if(parent?.classList.contains('actions')&&!parent.children.length)parent.hidden=true;}};
 if(phase==='home'){expDock.append(homeButton);}
 else if(phase==='draft'){move('refresh');}
 else if(phase==='ready'){
  if(state?.recruitOffer&&!deferred){move('recruitRefresh');move('defer');}
  else {const b=find('play');if(b){const group=b.closest('.actions');if(group)expDock.append(group);else expDock.append(b);}}
 }else if(phase==='live'){
  if(state.live?.decision){for(const b of section.querySelectorAll('.gm-event .actions button'))expDock.append(b);}
  else if(state.live?.intermission){const b=find('nextPeriod');if(b){expDock.append(b.closest('.actions')??b);}}
  else {const control=section.querySelector('.controls');if(control)expDock.append(control);}
 }else if(phase==='review'){move('replay');move('reviewContinue');}
 else if(phase==='postgame'){move('postSkip');}
 else if(phase==='conquest'){move('conquestSkip');}
 else if(phase==='won'||phase==='lost'){move('hall');move('endExpedition');}
 expDock.hidden=!expDock.children.length;expMain.classList.toggle('has-action-dock',!expDock.hidden);dockMeasure();
}

let templates=[],poolOptions=[],challenges=[];

function challengeDescription(c){
 if(!c)return '';
 const goals=Array.isArray(c.goals)?c.goals: c.goals?[c.goals]:[];
 return '<p>'+esc(c.description)+'</p>'+goals.map(g=>'<small>· '+esc(typeof g==='string'?g:g.label??g.title??g.description)+'</small>').join('')+(c.hint?'<small class="challenge-hint">'+esc(c.hint)+'</small>':'');
}
function challengePreview(){
 const c=challenges.find(x=>x.id===$('exp-challenge').value&&x.id!=='none');
 $('exp-challenge-info').hidden=!c;$('exp-challenge-info').innerHTML=c?'<summary>挑战规则</summary>'+challengeDescription(c):'';$('exp-challenge-info').open=false;
 const locked=c?.id==='no-superstar';
 if(locked){$('template-picker').open=false;$('core-template').value='';corePreview()}
 $('template-picker').hidden=locked;
}
function renderChallenges(rows){
 const prior=$('exp-challenge').value;
 challenges=(rows??[]).filter(x=>x?.id&&x.id!=='none');
 $('exp-challenge').replaceChildren(new Option('自由征途 · 不设挑战','none'),...challenges.map(x=>new Option(x.label,x.id)));
 $('exp-challenge').value=challenges.some(c=>c.id===prior)?prior:'none';challengePreview();
}
function draftBudgetMarkup(b){
 if(!b)return '';
 const remain=b.remainingSlots??Math.max(0,5-b.selectedCount);
 return '<section class="draft-budget" aria-label="初选五人身价规划"><div><small>初选五人总身价'+(b.complete?' · 已完成':'')+'</small><strong>'+esc(b.selectedValue??0)+' <small>/ 目标 '+esc(b.min)+'–'+esc(b.max)+'</small></strong>'+(b.adjusted?'<small>已按所选球员池调整区间</small>':'')+'</div>'+
 (b.complete?'<span class="budget-ok">达到规划范围</span>':'<div class="budget-remain"><small>剩余 '+esc(remain)+' 人</small><b>'+esc(b.remainingMin)+'–'+esc(b.remainingMax)+' 分</b></div>')+'</section>';
}
function challengeMarkup(c){
 if(!c)return '';
 const p=c.progress??{},name=({active:'挑战进行中',achieved:'挑战达成',failed:'挑战未达成'}[c.status]??'挑战进行中');
 const count=Number.isFinite(p.qualifiedWins)&&Number.isFinite(p.target)?'<div class="challenge-counter"><b>'+esc(p.qualifiedWins)+' / '+esc(p.target)+'</b><small>合格常规胜场</small></div>':'';
 const e=p.latest;
 const latest=e?(e.verified===false?(e.reason??'上场证据不足'):(e.qualified?'上一场符合挑战并获胜':e.conditionMet?'上一场满足条件但未获胜':'上一场未满足挑战条件')+(e.reason?' · '+e.reason:Number.isFinite(e.metrics?.share)?' · 合格比例 '+Math.round(e.metrics.share*100)+'%':'')):'';
 return '<section class="challenge-progress"><div class="challenge-head"><div><div class="kicker">'+esc(name)+'</div><strong>'+esc(c.label)+'</strong></div>'+count+'</div><details><summary>挑战目标与规则</summary>'+challengeDescription(c)+'</details>'+(latest?'<details class="inline-help"><summary>上次挑战结果</summary><small>'+esc(latest)+'</small></details>':'')+(p.permanentViolation?'<small class="challenge-hint">本次挑战已因超巨参赛失效，仍可继续完成普通征途。</small>':'')+'</section>';
}
function insightPanel(title,rows,notice='',cls=''){
 if(!rows?.length&&!notice)return '';
 return '<details class="insight-panel '+cls+'"><summary>'+esc(title)+'</summary><div class="insight-content">'+
 (rows??[]).map(row=>{const d=cls==='scout-panel'&&state?.phase==='ready'?state.gmDirectives?.find(d=>d.id===row.directive):null;return '<article class="insight"><strong>'+esc(row.title)+'</strong><p>'+esc(row.detail)+'</p>'+(row.advice?'<small>建议 · '+esc(row.advice)+'</small>':'')+(d?'<small data-recommended-directive="'+esc(d.id)+'">'+esc((state.directive===d.id?'当前指令 · ':'推荐指令 · ')+d.name)+'</small>':'')+'</article>'}).join('')+
 (notice?'<small class="insight-note">'+esc(notice)+'</small>':'')+'</div></details>';
}
function scoutPanel(s){
 if(!s)return '';
 return insightPanel('赛前球探',s.threats,s.notice,'scout-panel');
}
function reviewPanel(r){return r?insightPanel('赛后复盘',r.findings,r.notice,'review-insights'):''}
function hallLink(r,label='查看比赛'){
 return r?.runId!=null&&Number.isInteger(r?.matchIndex)?button(label,'hallMatch','data-run="'+esc(r.runId)+'" data-index="'+esc(r.matchIndex)+'" class="quiet"'):'';
}
function hallPlayer(p){return p?esc(p.name??p.cn??p.id??p.canonicalId):'暂无记录'}
function hallRecord(title,row){
 if(!row)return '<article class="hall-record"><small>'+esc(title)+'</small><strong>暂无</strong></article>';
 return '<article class="hall-record"><small>'+esc(title)+'</small><b>'+esc(row.value)+'</b><strong>'+hallPlayer(row.player)+'</strong><small>第 '+esc(row.round)+' 关 · '+esc(row.opponent)+'</small>'+hallLink(row)+'</article>';
}
function hallGroup(title,g){
 if(!g)return '';
 const unit=g.bestLineup,players=(unit?.players??[]).map(p=>typeof p==='string'?esc(p):hallPlayer(p));
 return '<section class="hall-section"><h4>'+esc(title)+'</h4><div class="hall-records">'+hallRecord('单场得分',g.points)+hallRecord('单场助攻',g.assists)+hallRecord('单场篮板',g.rebounds)+(Object.hasOwn(g,'steals')?hallRecord('单场抢断',g.steals)+hallRecord('单场盖帽',g.blocks)+hallRecord('单场三分',g.threeMade):'')+'</div>'+
 (unit?'<article class="hall-unit"><small>'+esc(unit.basis==='possession-start'?'实际球权起始五人阵容 · 单场至少10球权':'五人阵容')+'</small><strong>'+players.join(' · ')+'</strong><small>'+esc(unit.basis==='possession-start'?(unit.possessions+' 球权 · 净分 '+(unit.netPoints>0?'+':'')+unit.netPoints+' · 每百球权 '+(unit.netPer100>0?'+':'')+unit.netPer100):(unit.detail??''))+'</small>'+hallLink(unit)+'</article>':'<small>暂无达到统计要求的五人阵容。</small>')+'</section>';
}
function hallRank(title,rows,stat){
 return '<section class="hall-section"><h4>'+esc(title)+'</h4>'+
 (rows?.length?'<div class="hall-rank">'+rows.slice(0,20).map((r,i)=>'<div><span>'+String(i+1).padStart(2,'0')+'</span><strong>'+hallPlayer(r.player)+'</strong><b>'+esc(r[stat])+'</b></div>').join('')+'</div>':'<small>暂无记录</small>')+'</section>';
}
function hallMarkup(h){
 const s=h.summary??{},m=s.main??{},hidden=s.hidden??{};
 const metric=(name,value)=>'<div><b>'+esc(value??0)+'</b><small>'+esc(name)+'</small></div>';
 return '<div class="hall-banner"><div class="kicker">传奇征途 · 本机累计</div><h2>你的篮球遗产</h2><div class="hall-metrics">'+metric('征途次数',s.runs)+metric('通关次数',s.champions)+metric('常规胜场',m.wins)+metric('最长连胜',m.longestWinStreak)+'</div></div>'+
 '<p class="muted">历史汇总（含热身） '+esc(m.games??0)+' 场 · '+esc(m.wins??0)+' 胜 '+esc(m.losses??0)+' 负　|　隐藏加赛 '+esc(hidden.games??0)+' 场（单独记账）</p>'+
 hallGroup('历史常规与热身纪录',h.records?.main)+((hidden.games??0)>0?hallGroup('隐藏加赛纪录',h.records?.hidden):'')+
 '<div class="hall-rank-grid">'+hallRank('单场 MVP 次数',h.gameMvp,'games')+hallRank('征途 MVP 次数',h.campaignMvp,'runs')+'</div>'+
 '<section class="hall-section"><h4>传奇收藏 · '+esc(h.legends?.length??0)+' 人</h4>'+
 (h.legends?.length?'<div class="hall-collection">'+h.legends.map(row=>'<article>'+hallPlayer(row.player)+'<small>'+esc(row.runs)+' 次征途 · '+esc(row.playedGames)+' 场出战</small></article>').join('')+'</div>':'<small>完成选秀，积累传奇收藏。</small>')+'</section>'+
 (h.champions?.length?'<section class="hall-section"><h4>通关档案</h4><div class="hall-collection">'+h.champions.slice(0,12).map(r=>'<article><strong>'+esc(difficulty[r.difficulty]??r.difficulty??'征途')+'冠军</strong><small>'+esc(r.lastSavedAt?'存档 '+r.lastSavedAt.slice(0,10):'')+'</small>'+button('查看征途','resume','data-id="'+esc(r.runId)+'" class="quiet"')+'</article>').join('')+'</div></section>':'')+

 (s.unreadableRuns||s.skippedMatches||s.missingStatsGames?'<p class="insight-note">有 '+esc(s.unreadableRuns??0)+' 份存档无法读取、'+esc(s.skippedMatches??0)+' 场不可核对、'+esc(s.missingStatsGames??0)+' 场缺少部分技术统计；原存档保留。</p>':'')+
 '<small class="note">仅统计本机已保存的征途比赛；未结束的实时比赛不计入。历史纪录不影响比赛引擎。</small>';
}
let hallData=null,hallTab='achievements',hallScope='regular';
const achievementGroups={journey:'征途里程碑',record:'球场纪录',collection:'传奇收藏',challenge:'专题挑战',hidden:'隐藏挑战'};
function milestoneView(h){
 const milestones=h.milestones??[],unlocked=milestones.filter(m=>m.earned),earned=unlocked.length;
 return '<div class="achievement-overview"><div><small>已解锁</small><b>'+earned+' / '+milestones.length+'</b></div><progress max="'+Math.max(1,milestones.length)+'" value="'+earned+'" aria-label="成就解锁进度"></progress><small>按真实已保存的征途记录自动计算</small>'+(earned?'<div class="earned-summary">'+unlocked.slice(0,4).map(m=>'<span>✓ '+esc(m.label)+'</span>').join('')+(earned>4?'<small>另 '+(earned-4)+' 项</small>':'')+'</div>':'')+'</div>'+
 Object.entries(achievementGroups).map(([key,label])=>{const rows=milestones.filter(x=>x.category===key);return rows.length?'<section class="achievement-group"><h4>'+esc(label)+' <small>'+rows.filter(x=>x.earned).length+'/'+rows.length+'</small></h4><div class="achievement-grid">'+rows.map(m=>'<article class="achievement-card '+(m.earned?'earned':'locked')+'"><div><strong>'+esc(m.label)+'</strong><span>'+(m.earned?'✓ 已解锁':'未达成')+'</span></div><p>'+esc(m.description)+'</p><progress max="'+Math.max(1,m.target)+'" value="'+Math.min(m.current,m.target)+'" aria-label="'+esc(m.label)+'进度"></progress><small>'+esc(m.current)+' / '+esc(m.target)+' '+esc(m.unit)+'</small></article>').join('')+'</div></section>':''}).join('')+
 (!milestones.length?'<p class="muted">暂无可用成就资料。</p>':'');
}
const fmtStat=n=>Number.isFinite(n)?new Intl.NumberFormat('zh-CN',{maximumFractionDigits:1}).format(n):'—';
const fmtRate=n=>Number.isFinite(n)?(n*100).toFixed(1)+'%':'—';
function hallStatsMarkup(h){
 const data=h.statistics??{},s=data[hallScope]??{},hasBox=s.completeBoxGames>0,hasThree=s.threeBoxGames>0;
 const metric=(name,value)=>'<div><b>'+esc(value)+'</b><small>'+esc(name)+'</small></div>';
 const ratio=(made,attempt,rate,available)=>available?fmtStat(made)+'/'+fmtStat(attempt)+' · '+fmtRate(rate):'—';
 const players=(data.players??[]).slice(0,20);
 return '<div class="hall-scope" role="group" aria-label="比赛范围">'+[['regular','正式'],['warmup','热身'],['hidden','隐藏'],['all','全部']].map(([id,label])=>button(label,'hallScope','data-scope="'+id+'" aria-pressed="'+(id===hallScope)+'"')).join('')+'</div>'+
 '<div class="hall-metrics">'+metric('比赛',fmtStat(s.games??0))+metric('胜 / 负',fmtStat(s.wins??0)+' / '+fmtStat(s.losses??0))+metric('胜率',fmtRate(s.winRate))+metric('最长连胜',fmtStat(s.longestWinStreak??0))+'</div>'+
 '<section class="hall-section"><h4>球队累计表现</h4><div class="hall-metrics hall-stat-grid">'+metric('累计得分',fmtStat(s.points??0))+metric('场均得分',fmtStat(s.pointsPerGame))+metric('累计失分',fmtStat(s.pointsAgainst??0))+metric('场均失分',fmtStat(s.pointsAgainstPerGame??(s.games>0?s.pointsAgainst/s.games:null)))+metric('篮板',hasBox?fmtStat(s.rebounds):'—')+metric('助攻',hasBox?fmtStat(s.assists):'—')+metric('抢断',hasBox?fmtStat(s.steals):'—')+metric('盖帽',hasBox?fmtStat(s.blocks):'—')+metric('失误',hasBox?fmtStat(s.turnovers):'—')+metric('两双 / 三双',hasBox?fmtStat(s.doubleDoubles)+' / '+fmtStat(s.tripleDoubles):'—')+metric('己方MVP次数',hasBox?fmtStat(s.mvpAwards):'—')+'</div><div class="hall-shooting"><p>投篮 '+ratio(s.fgm,s.fga,s.fieldGoalRate,hasBox)+'</p><p>三分 '+ratio(s.threeMade,s.threeAttempts,s.threePointRate,hasThree)+'</p><p>罚球 '+ratio(s.ftm,s.fta,s.freeThrowRate,hasBox)+'</p></div><small>完整己方技术统计 '+fmtStat(s.completeBoxGames??0)+' / '+fmtStat(s.games??0)+' 场；三分资料 '+fmtStat(s.threeBoxGames??0)+' 场。缺失数据不计入技术统计。</small></section>'+
 (hallScope!=='all'?hallGroup('本范围个人纪录',data.records?.[hallScope]):'')+
 '<section class="hall-section"><h4>球员累计数据 · 全部比赛</h4><small>按已完整记账且实际出场的球员统计，展示累计得分前20名。</small>'+
 (players.length?statTable(['球员','场','总分','场均分','板','助','断','帽','分钟'],players.map(p=>[statPlayer(p.player?.name??'未知球员'),fmtStat(p.games),fmtStat(p.points),fmtStat(p.pointsPerGame),fmtStat(p.rebounds),fmtStat(p.assists),fmtStat(p.steals),fmtStat(p.blocks),fmtStat(p.minutes)])):'<p class="muted">暂无已记账球员数据。</p>')+'</section>'+
 ((h.summary?.unreadableRuns||h.summary?.skippedMatches||h.summary?.missingStatsGames)?'<p class="insight-note">有 '+esc(h.summary.unreadableRuns??0)+' 份存档无法读取、'+esc(h.summary.skippedMatches??0)+' 场无法核对、'+esc(h.summary.missingStatsGames??0)+' 场统计不完整，原记录保留。</p>':'');
}
function renderHall(){
 if(!hallData)return;
 show('成就与统计 · 传奇征途','<div class="hall-tabs" role="group" aria-label="名人堂分页">'+[['achievements','成就'],['statistics','数据统计'],['records','历史荣誉']].map(([id,label])=>button(label,'hallTab','data-tab="'+id+'" aria-pressed="'+(hallTab===id)+'"')).join('')+'</div>'+
 (hallTab==='achievements'?milestoneView(hallData):hallTab==='statistics'?hallStatsMarkup(hallData):hallMarkup(hallData)));
}
async function showHall(){
 busy=true;error(null);try{hallData=await api('/api/expedition-hall');hallTab='achievements';hallScope='regular';renderHall()}catch(e){error(e)}finally{busy=false}
}
async function hallMatch(run,index){
 busy=true;error(null);try{
  state=await api('/api/expeditions/'+encodeURIComponent(run));render();
  await replay(index);
 }catch(e){error(e)}finally{busy=false}
}

function corePreview(){
 const selected=templates.find(p=>p.id===$('core-template').value);
 $('core-summary').textContent=selected?'建队核心 · '+selected.name:'建队核心 · 默认随机';
 for(const b of $('featured-cores').querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.id===selected?.id));
 $('core-info').hidden=!selected;
 if(!selected)return;
 const p=selected;
 $('core-info').innerHTML='<small>'+esc(p.season)+' · '+positions[p.slot]+' · 默认单核，可调整 · 选满15人 '+badges(p)+'</small>'+valueBadge({...p,coreDraftValue:8})+
  '<div class="skills">'+Object.entries(skills).map(([k,label])=>'<span>'+label+' <b>'+esc(matchAbility(p.skills[k]).label)+'</b></span>').join('')+
  '<span>控球 <b>'+esc(matchAbility(p.handle).label)+'</b></span></div>';
}
function renderCores(cards){
 const prior=$('core-template').value;
 templates=cards;
 const featured=[['Jordan','乔丹'],['Kobe','科比'],['LeBron','詹姆斯']];
 $('featured-cores').innerHTML=featured.map(([id,name])=>{
  const p=cards.find(card=>card.id===id);
  return p?'<button type="button" data-act="core" data-id="'+id+'">'+avatar(p)+name+'</button>':'';
 }).join('');
 $('core-template').innerHTML='<option value="">本池高身价核心三选一 · 选满15人</option>'+cards.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+' · '+positions[p.slot]+'</option>').join('');
 if(cards.some(p=>p.id===prior))$('core-template').value=prior;
 corePreview();
}
function refreshPool(){
 const selected=poolOptions.find(p=>p.id===$('exp-player-pool').value);
 if(!selected)return;
 renderCores(selected.templates);
 $('exp-pool-info').textContent=selected.playerCount+' 人 · 可招募 '+selected.ordinaryCount+' 人';
}
function renderPools(options,legacyTemplates){
 poolOptions=options??[];
 if(!poolOptions.length){renderCores(legacyTemplates??[]);return}
 const prior=$('exp-player-pool').value;
 $('exp-player-pool').replaceChildren(...poolOptions.map(p=>new Option(p.label,p.id)));
 $('exp-player-pool').value=poolOptions.some(p=>p.id===prior)?prior:'all';
 refreshPool();
}
const api=async(path,data)=>{
 const res=await fetch(path,data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 const obj=await res.json();if(!res.ok)throw Error(obj.error||obj.message||'操作失败');return obj;
};
function error(e){$('exp-error').hidden=!e;$('exp-error').textContent=e?.message??''}
function avatar(p){
 const raw=catalog.get(p.portraitId??p.id)??(p.id.startsWith('lebron@')?catalog.get('LeBron'):null)??byCanonical.get(p.canonicalId);
 return avatarMarkup(raw??{id:p.id},raw?.id??p.id);
}
function button(text,action,attrs=''){
 return '<button type="button" data-act="'+esc(action)+'" '+attrs+'>'+esc(text)+'</button>';
}
const swappable=mode=>['draft','postPick','recruit'].includes(mode)&&!(state?.heartMode&&!state?.fullDraft&&mode==='postPick')&&!(mode==='recruit'&&state?.recruitSource);
function badges(p){
 return (p.courtBrain?'<span class="brain" title="'+esc(p.courtBrain.description)+'">'+esc(p.courtBrain.label)+'</span>':p.playmaker?'<span class="brain">球场大脑</span>':'')+
  (p.temporary?'<span class="temporary">临时</span>':'')+(p.id===state?.boundGift?'<span class="brain">教练绑定奖励</span>':'')+visibleTraits(p).map(t=>'<span class="trait-chip" title="'+esc(t.description)+'">'+esc(t.label)+'</span>').join('');
}
function positionMix(outgoing=null,incoming=null){
 const before=rosterChartData(state.roster).primary;
 const after=incoming?rosterChartData([...state.roster.filter(p=>p.id!==outgoing?.id),incoming]).primary:before;
 const mix=positions.map((name,i)=>{
  const count=before[i],next=after[i];
  return '<span>'+name+' <b>'+count+(count!==next?' → '+next:'')+'</b></span>';
 });
 return '<div class="position-mix" aria-label="位置分配">'+mix.join('')+'</div>';
}
function pairHint(candidate,roster=state.roster,label='可搭配羁绊'){
 const combos=candidatePairings(candidate,roster,state.synergyCatalog??[]);
 if(!combos.length)return '';
 return '<section class="candidate-synergies"><b>'+esc(label)+'</b>'+combos.map(x=>'<div class="pair-row"><span>'+esc(x.label)+'</span><strong>'+esc(x.partners.map(p=>p.name).join('、'))+'</strong></div>').join('')+'<details><summary>触发条件</summary>'+combos.map(x=>'<p><b>'+esc(x.label)+'</b>：'+esc(x.summary)+'</p>').join('')+'<small>须相关球员同场完成对应动作，不是常驻能力加成。</small></details></section>';
}
function playerBio(p){
 const card=catalog.get(p.portraitId??p.id)??byCanonical.get(p.canonicalId)??{};
 const profile=p.profile??card.profile??{},nick=p.nickname??card.nickname;
 const role=ROLES[profile.role??p.role]??'阵容角色球员',nationalities=p.nationalities??card.nationalities??[];
 const honors=p.awardHonors??card.awardHonors??[],honorNames={all_star:'全明星',all_nba_1:'最佳一阵',all_nba_2:'最佳二阵',all_nba_3:'最佳三阵',all_defensive_1:'最佳防守一阵',all_defensive_2:'最佳防守二阵'};
 const known=honors.filter(h=>honorNames[h.kind]&&h.season).slice(-6);
 const info=[profile.context?'参考球队：'+profile.context:null,role,nationalities.length?'国籍 '+nationalities.join(' / '):null].filter(Boolean);
 const ranked=rosterChartData([p]).dimensions.filter(d=>d.level>0).sort((a,b)=>b.level-a.level);
 const templates={creator:'适合承担推进和组织任务，搭配终结者与射手使用。',pointwing:'适合从锋线发起进攻，兼顾传球和突破。',pointbig:'适合作为内线策应支点，连接外线射手与切入球员。',range:'适合围绕外线火力建立空间。',shooter:'适合无球跑动和接球投篮，为持球人拉开空间。',stretch:'适合外弹和高位空间配合。',defbig:'适合内线护筐、卡位和协防。',mobilebig:'适合换防、顺下和快速回防。',defwing:'适合承担外线领防和协防任务。',post:'适合低位进攻、篮下终结与内线配合。'};
 const fallback=templates[profile.role??p.role]??(ranked.length?'游戏定位偏向'+ranked.slice(0,2).map(d=>d.label).join('、')+'，需要根据阵容补充其他专项。':'资料暂缺，能力特点以游戏卡片为准。');
 return '<section class="player-bio"><h4>球员简介</h4>'+(nick?'<p class="bio-name">'+esc(nick.zh)+(nick.en?' · '+esc(nick.en):'')+(nick.kind==='game_original'?' <small>游戏称号</small>':'')+'</p>':'')+'<p>'+esc(info.join(' · '))+'</p>'+(profile.strengths?'<p><b>打法特点：</b>'+esc(profile.strengths)+'</p>':'<p><b>游戏定位：</b>'+esc(fallback)+'</p>')+(profile.weaknesses?'<p><b>阵容短板：</b>'+esc(profile.weaknesses)+'</p>':'')+((p.nba75??card.nba75)||known.length?'<p><b>已收录荣誉：</b>'+esc([(p.nba75??card.nba75)?'NBA 75周年最佳阵容':null,...known.map(h=>h.season+' '+honorNames[h.kind])].filter(Boolean).join('、'))+'</p>':'')+(p.ratingNotice?'<small>'+esc(p.ratingNotice)+'</small>':'')+'</section>';
}
function playerSkills(p){
 return Object.entries(skills).map(([key,label])=>{
  const grade=matchAbility(p.skills?.[key]);
  return '<span>'+label+' <b class="'+(grade.id==='elite'?'elite':'')+'" title="'+esc(grade.description)+'">'+esc(grade.label)+'</b></span>';
 }).join('');
}
function player(p,mode='',hint='',source=({draft:'offer',postPick:'postOffer',recruit:'recruitOffer',restore:'eliminated',conquestClaim:'conquestOffer'})[mode]??'roster'){
 const fit=mode==='recruit'?p.recruitFit:null;
 const replacement=fit&&state.roster.find(row=>row.id===fit.replaceId);
 const recommendation=fit?'<small class="recruit-fit">'+esc(fit.reason)+(replacement?' 可考虑换下'+esc(replacement.name)+'。':'')+'</small>':'';
 const star=(state.top15??[]).includes(p.id),core=source==='roster'?(state.teamCores?.primary?.includes(p.id)?'核心':state.teamCores?.auxiliary===p.id?'辅助核心':''):'',tag=[p.mirrorRole==='clone'?'🕶 分身':p.mirrorRole==='real'?'真身':star?'本池高身价':hint,core].filter(Boolean).join(' · ');

 const name=esc(p.name);
 const q=source==='roster'&&state.phase==='ready'?state.openingLineup:null;
 const role=q?.rotation?(q.lineup.includes(p.id)?'首发':q.rotation.includes(p.id)?'轮换':'预备'):null;
 const meta=[role,p.assignedPosition!=null?'分配到'+positions[p.assignedPosition]:p.positions.map(i=>positions[i]).join('/'),p.season,p.ageAtEvent!=null?p.ageAtEvent+'岁（奥运）':null].filter(Boolean);
 const energy=!swappable(mode)&&p.openingEnergy!=null?'<span class="exp-card-energy">体力 '+esc(p.openingEnergy)+'</span>':'';
 const pick=mode?button(({draft:'选择',postPick:'对比签约',recruit:'对比招募',restore:'对比复活',shield:'保护',conquestClaim:'对比招募'})[mode],mode,'data-id="'+esc(p.id)+'" class="primary"'):'';
 const swap=swappable(mode)?button('换此人','refreshOne','data-id="'+esc(p.id)+'" aria-label="换此人，随机替换'+name+'" '+(state.singleRefreshes?'':'disabled')):'';
 return '<article class="exp-pick'+(['recruit','conquestClaim','postPick'].includes(mode)?' recruit-card':'')+(star?' legend'+(revealCards&&swappable(mode)?' reveal':''):'')+'"><div class="identity"><button type="button" class="portrait-detail" data-act="playerChart" data-source="'+esc(source)+'" data-id="'+esc(p.id)+'" aria-label="查看 '+name+' 详情">'+avatar(p)+'</button><div class="identity-meta"><strong title="'+name+'">'+name+'</strong><small class="player-meta">'+esc(meta.join(' · '))+'</small><div class="identity-facts">'+valueBadge(p)+energy+'</div></div></div>'+
  (['postPick','recruit','conquestClaim'].includes(mode)?candidateCueMarkup(p,null,false):'')+playerRadar(p,source)+'<div class="traits">'+(tag?'<em>'+esc(tag)+'</em>':'')+badges(p)+'<span>控球 '+esc(matchAbility(p.handle).label)+'</span>'+recommendation+'</div>'+
  (['draft','postPick','recruit','conquestClaim'].includes(mode)?pairHint(p):'')+(swap?'<div class="pick-buttons">'+pick+swap+'</div>':pick)+'</article>';
}
const dimShort={'内线进攻':'内攻','外线投射':'投射','组织控球':'组织','外线防守':'外防','内线护筐':'护筐','篮板争抢':'篮板'};
function candidateCueMarkup(p,slot=null,compact=false){
 const cue=draftCandidateCue(state.roster,p,slot);
 return '<div class="candidate-cue '+(compact?'compact-cue':'')+'"><strong class="candidate-fit">'+esc(!compact&&state.roster.length>=(state.rosterLimit??12)?'候选强项 · 换人后以对比为准':cue.contribution)+'</strong>'+(cue.fit?'<small class="position-fit">'+esc(cue.fit)+'</small>':'')+
 '<div class="candidate-strengths">'+cue.strong.map(d=>'<span>'+esc(compact?dimShort[d.label]:d.label)+' <b>'+esc(d.grade)+'</b></span>').join('')+'</div>'+
 (cue.weak?'<small class="candidate-weak">相对弱 · '+esc(compact?dimShort[cue.weak.label]:cue.weak.label)+' '+esc(cue.weak.grade)+'</small>':'')+'</div>';
}
function compactDraftCard(p,index){
 const used=state.draftRefreshUsed?.[index];
 const redraw=button(used?'已更换':'换此人','refreshOne','data-id="'+esc(p.id)+'" aria-label="'+(used?'该位置已换为':'换此人，随机替换')+esc(p.name)+'" '+(used||!state.singleRefreshes?'disabled':''));
 const name=esc(p.name),star=(state.top15??[]).includes(p.id);
 const combos=candidatePairings(p,state.roster,state.synergyCatalog??[]);
 const links=combos.length?'<span class="candidate-synergies compact-pair" title="'+esc(combos.map(x=>x.label+'：'+x.partners.map(y=>y.name).join('、')).join('；'))+'"><span class="pair-row">'+esc(combos[0].label)+' · '+esc(combos[0].partners[0]?.name.split('·').at(-1)??'')+(combos.length>1?' +'+(combos.length-1):'')+'</span></span>':'<small class="compact-pair">暂无羁绊</small>';
 const pos=p.positions.map(i=>['控','分','小','大','中'][i]).join('/');
 const value=p.coreDraftValue??p.valueScore??'—';
 return '<article class="exp-pick draft-card'+(star?' legend':'')+'"><button type="button" class="portrait-detail" data-act="playerChart" data-source="offer" data-id="'+esc(p.id)+'" aria-label="查看 '+name+' 详情">'+avatar(p)+'</button><strong class="draft-name" title="'+name+'">'+name+'</strong><span class="draft-player-meta">'+esc(pos)+' · '+esc(p.season??'')+'</span><span class="draft-card-value" data-value="'+esc(value)+'">'+(p.coreDraftValue!=null?'核心':'身价')+' <b>'+esc(value)+'</b>'+(index===2?'<small>自由位</small>':'')+'</span>'+candidateCueMarkup(p,state.draftSlot,true)+playerRadar(p,'offer')+links+'<div class="pick-buttons">'+button('选择','draft','data-id="'+esc(p.id)+'" class="primary" aria-label="选择 '+name+'"')+redraw+'</div></article>';
}
function compactDraftBudget(b){
 if(!b)return '';
 const remain=b.remainingSlots??Math.max(0,5-b.selectedCount);
 return '<div class="compact-budget" aria-label="初选五人身价规划"><span>首发身价 <b>'+esc(b.selectedValue??0)+'</b> / '+esc(b.min)+'–'+esc(b.max)+'</span><span>'+(b.complete?'已达目标':'余'+esc(remain)+'人 · '+esc(b.remainingMin)+'–'+esc(b.remainingMax))+'</span></div>';
}
function choices(players,action,source){
 if(action==='draft')return '<div class="choices compact-candidates">'+players.map(compactDraftCard).join('')+'</div>';
 const hint=swappable(action)?(action==='draft'?'单人和整批共用':state.fullDraft&&action==='postPick'?'胜场累计换人':'单人免费换')+' · 剩 '+state.singleRefreshes+' 次　':'';
 return '<div class="choices">'+players.map((p,i)=>player(p,action,action==='draft'&&i===2?'自由位':'',source)).join('')+'</div>'+(hint?'<small class="note">'+hint+'</small>':'');
}
function show(title,html){
 $('exp-dialog-title').textContent=title;$('exp-detail').innerHTML=html;
 dialog.classList.toggle('team-management-dialog',!!$('exp-detail').querySelector('.team-management'));
 if(!dialog.open)dialog.showModal();
 dialog.scrollTop=0;
}
function pairingMarkup(cards){
 const combos=pairingOptions(cards,state.synergyCatalog??[]);
 return combos.length?'<details class="candidate-synergies synergy-list"><summary>可用羁绊（同场动作触发） · '+combos.map(x=>esc(x.label)).join('、')+'</summary>'+combos.map(x=>'<p><b>'+esc(x.label)+'</b>：'+esc(x.summary)+'</p>').join('')+'</details>':'';
}
const pairingText=(rows,display)=> (rows??[]).map(x=>'羁绊 '+(x.label??x.id)+'：'+display(x.actor)+' + '+display(x.partner)).join('；');
function coachBondMarkup(rows,caption='师徒羁绊 · 战术倾向'){
 return rows?.length?'<div class="coach-bond-list"><small>'+esc(caption)+'</small>'+rows.map(b=>'<details class="coach-bond"><summary>'+esc(b.label)+(b.playerNames?.length?' · '+esc(b.playerNames.join('、')):'')+(Number.isInteger(b.decisions)?' · 实际采用 '+b.decisions+' 次':'')+'</summary><p>'+esc(b.description)+'</p></details>').join('')+'</div>':'';
}
function coachChoices(){
 const remaining=state.coachRefreshes;
 const cards=state.coachOffer.map((c,i)=>{
  const used=state.coachRefreshUsed[i];
  const swap=button(used?'已更换':'换此教练','refreshCoach','data-id="'+esc(c.id)+'" aria-label="'+(used?'该位置已换为':'更换教练 ')+esc(c.name)+'" '+(used?'disabled':''));
  const cue=coachDecisionCue(c);
  const evidence='<div class="coach-choice-evidence"><div class="coach-strengths">'+cue.strengths.map(a=>'<span>'+esc(a.name)+' <b>'+esc(a.grade)+'</b></span>').join('')+'</div>'+(c.tacticalSkills?.length>4?'<small class="coach-signatures">特色技能 · '+esc(c.tacticalSkills.slice(4).map(x=>x.name).join(' / '))+'</small>':'')+(cue.weak?'<small>相对弱项 · '+esc(cue.weak.name)+' '+esc(cue.weak.grade)+'</small>':'')+(cue.special?'<div class="coach-special"><b>'+esc(cue.special.name)+'</b><small>'+esc(cue.special.description)+'</small></div>':'')+'</div>';
  return '<article class="pick coach-choice" tabindex="-1"><div class="coach-choice-title"><h3>'+esc(c.name)+'</h3><small>'+esc(c.tag)+' · '+esc(c.rotation)+'</small></div>'+evidence+
   '<div class="coach-choice-actions">'+button('签约','hireCoach','data-id="'+esc(c.id)+'" class="primary"')+swap+button('详情','coachOfferDetail','data-id="'+esc(c.id)+'" class="quiet"')+'</div></article>';
 });
 return '<p class="coach-choice-hint" role="status">签约前每个位置可换一次，不占选秀次数。<b>剩余 '+remaining+' 次</b></p><div class="choices">'+cards.join('')+'</div>';
}
function coachSkills(coach){
 if(!coach?.abilities?.length)return '';
 return '<details class="coach-abilities"><summary>主教练详情</summary>'+(coach.description?'<p>'+esc(coach.description)+'</p>':'')+(coach.specialAbility?'<p>'+esc(coach.specialAbility.name)+' · '+esc(coach.specialAbility.description)+'</p>':'')+'<div>'+coach.abilities.map(a=>'<span title="'+esc(a.description)+'">'+esc(a.name)+' <b>'+esc(a.grade)+'</b>'+(a.focused?' <em>机动加强'+(a.baseGrade!==a.grade?'（'+esc(a.baseGrade)+'→'+esc(a.grade)+'）':'')+'</em>':'')+'</span>').join('')+'</div>'+(coach.tacticalSkills?.length?'<h4>临场技能</h4>'+coach.tacticalSkills.map(x=>'<p><b>'+esc(x.name)+'</b> · '+esc(x.description)+'（冷却 '+x.cooldown+' 球权）</p>').join(''):'')+coachBondMarkup(coach.bonds)+'</details>';
}
function coreControl(){return state.teamCores?.primary?.length?'<div class="core-overview"><small>'+esc(state.teamCores.automatic?'教练推荐':'经理指定')+'</small><strong>'+esc(coreSummary(state.teamCores,state.roster))+'</strong></div>':'';}
function teamOverviewMarkup(){
 const entries=Object.entries(state.cards).filter(([,n])=>n),cards=entries.map(([k,n])=>'<span>'+cardLabel(k)+' × '+n+'</span>').join('');
 return '<p>'+esc(state.coach?.name)+' · '+esc(state.coach?.tag)+(state.openingLineup?.rotation?' · 预计轮换 '+state.openingLineup.rotation.length+' 人':'')+'</p>'+coreControl()+coachSkills(state.coach)+coachBondMarkup(state.coachBonds,'已具备师徒组合（待战术采用）')+positionMix()+pairingMarkup(state.roster)+
  (cards?'<div class="inventory">'+cards+'</div><details class="inline-help"><summary>库存卡片效果</summary>'+entries.map(([k])=>'<p><b>'+cardLabel(k)+'</b>：'+esc(cardDescription(k))+'</p>').join('')+'</details>':'')+
  choices([...state.roster,...(state.guest?[state.guest]:[])],'')+
  (!state.heartMode&&state.eliminated.length?'<p>已淘汰　'+esc(state.eliminated.map(p=>p.name).join('、'))+'</p>':'')+
  '<small>种子 '+state.seed+' · 引擎 '+esc(state.engineVersion)+'</small>';
}
function team(){
 if(state.phase==='ready'&&lineupConfig()?.roles)return starterMenu(lineupConfig());
 show('球队管理 · '+state.roster.length+'/'+(state.rosterLimit??12),'<small class="muted">当前阶段仅查看名单；核心、首发和职责在赛前设置。</small>'+teamOverviewMarkup());
}
function seriesCaption(m){
 if(m?.warmup)return '热身赛 · 不扣心';
 if(!m?.seriesBestOf)return '';
 const score=Array.isArray(m.seriesScore)?m.seriesScore.join(' : '):m.seriesScore??'';
 return 'BO'+m.seriesBestOf+' · 第 '+(m.seriesGame??1)+' 场'+(score?' · 系列 '+score:'')+(m.seriesComplete?' · '+(m.seriesWinner===0?'晋级':'系列失利'):'')+(m.heartLoss?' · −'+Number(m.heartLoss.count??m.heartLoss)+' 心':'')+(m.heartRevived?' · 自动复苏 +1心':'');
}
function history(){
 show('征途战绩',state.matches.slice().reverse().map(m=>'<div class="summary-row"><div>第 '+m.round+' 关　'+esc(m.opponent)+'<small>'+esc([state.heartMode?seriesCaption(m):m.seatLoss?'减 '+m.seatLoss.count+' 席 · '+(m.eliminatedPlayers??[]).map(p=>p.name).join('、'):m.eliminated?'淘汰 '+m.eliminated.name:null,m.mvp?'MVP '+m.mvp.name+' · '+m.mvp.points+'分 '+m.mvp.rebounds+'板 '+m.mvp.assists+'助':null].filter(Boolean).join(' · '))+'</small></div><b>'+m.score.join(' : ')+'</b>'+button('回放','replay','data-index="'+m.index+'"')+'</div>').join(''));
}
let transfer=null,lastSwap=null,lastSwapRevision=null;
function comparison(left,right,labels){
 const head=(p,i)=>'<div><small>'+labels[i]+'</small>'+avatar(p)+'<b title="'+esc(p.name)+'">'+esc(p.name)+'</b><small>'+esc(p.positions.map(j=>positions[j]).join('/')+' · '+p.season)+'</small>'+badges(p)+'</div>';
 function metric(name,a,b,qualitative=false){
  if(qualitative){const l=matchAbility(a),r=matchAbility(b);const order=['elite','expert','excellent','good','ordinary'];const mod={'+':-1,'':0,'−':1},x=order.includes(l.id)?order.indexOf(l.id)*3+(mod[l.modifier]??0)+1:-1,y=order.includes(r.id)?order.indexOf(r.id)*3+(mod[r.modifier]??0)+1:-1;const comparison=x<0||y<0?'未知':x===y?'同档':y<x?'更强':'较弱';return '<div class="metric"><b>'+esc(l.label)+'</b><span>'+esc(name)+'</span><b>'+esc(r.label)+'</b><em class="'+(comparison==='更强'?'gain':comparison==='较弱'?'danger':'')+'">'+comparison+'</em></div>';}
  const diff=Number.isFinite(a)&&Number.isFinite(b)?Number((b-a).toFixed(1)):null;
  return '<div class="metric"><b>'+esc(a??'–')+'</b><span>'+name+'</span><b>'+esc(b??'–')+'</b><em class="'+(diff>0?'gain':diff<0?'danger':'')+'">'+
   (diff==null?'–':diff>0?'+'+diff:diff===0?'持平':diff)+'</em></div>';
 }
 return '<div class="comparison"><div class="compare-head">'+head(left,0)+head(right,1)+'</div>'+
  metric('价值',left.valueScore,right.valueScore)+metric('预计体力',left.openingEnergy,right.openingEnergy)+
  metric('控球',left.handle,right.handle,true)+
  Object.entries(skills).map(([key,label])=>metric(label,left.skills?.[key],right.skills?.[key],true)).join('')+
  '</div>';
}
function compareSigning(mode,id,release){
 const incoming=({postPick:state.postOffer,recruit:state.recruitOffer,restore:state.eliminated,conquestClaim:Array.isArray(state.conquestOffer)?state.conquestOffer:state.conquestOffer?[state.conquestOffer]:[]})[mode]?.find(p=>p.id===id);
 const rank=p=>incoming.positions.includes(p.assignedPosition)?0:p.positions.some(k=>incoming.positions.includes(k))?1:2;
 const players=state.roster.filter(p=>p.id!==state.shielded&&p.id!==state.boundGift).sort((a,b)=>rank(a)-rank(b)||Number(b.temporary)-Number(a.temporary)||a.valueScore-b.valueScore);
 const outgoing=players.find(p=>p.id===(release??incoming.recruitFit?.replaceId))??players[0];
 transfer={mode,id,release:outgoing.id};
 const list=players.map(p=>button(['同位 · ','兼任 · ',''][rank(p)]+positions[p.assignedPosition]+' '+p.name+(p.temporary?' · 临时':'')+' · '+p.valueScore,'compareOut','data-id="'+esc(p.id)+'" aria-pressed="'+(outgoing.id===p.id)+'"')).join('');
 const direct=state.roster.length<(state.rosterLimit??12)?button(mode==='restore'?'直接复活':'直接加入','signDirect','class="primary"'):'';
 show('换人对比 · '+state.roster.length+'/'+(state.rosterLimit??12),positionMix(outgoing,incoming)+'<div class="trade-view"><div class="team-options"><h4>选择队内球员</h4><div>'+list+'</div></div>'+
  comparison(outgoing,incoming,['队内','候选'])+'</div>'+pairHint(incoming,state.roster.filter(p=>p.id!==outgoing.id),'换人后可搭配')+'<div class="actions transfer-actions">'+direct+
  (state.roster.length>=5?button('确认换人','signReplace',direct?'':'class="primary"'):'')+'</div>');
 $('exp-detail').querySelector('[aria-pressed=true]').scrollIntoView({block:'nearest',inline:'nearest'});
}
// Each menu choice maps to a single coach directive.
const directiveGroups=[
 {title:'常用方向',ids:['trust','rest','control','tempo']},
 {title:'进攻',ids:['star','paint','three','adaptive']},
 {title:'防守',ids:['defensive','arc']},
 {title:'团队',ids:['teamwork','morale']}
];
let periodDirective=null,periodReissue=false;
function currentDirective(){return playback?.directive??periodDirective??state.directive}
function directives(){
 const value=currentDirective(),d=state.gmDirectives.find(x=>x.id===value);
 return '<button type="button" class="directive-trigger" id="exp-directive" data-act="directiveMenu" value="'+esc(value)+'" aria-haspopup="dialog" aria-label="教练指令：'+esc(d?.name??'信任主教练')+'">'+esc(d?.name??'信任主教练')+' ▾</button>';
}
function tacticalMarkup(){
 const t=state.live?.tactical;
 if(!t)return '';
 const skill=x=>'<button type="button" data-act="coachSkill" data-id="'+esc(x.id)+'" '+(t.mode!=='manual'||!x.available?'disabled':'')+'><b>'+esc(x.name)+'</b><small>'+esc(x.description)+' · '+esc(x.bonusLabel??('专项能力+'+x.bonus))+' · '+x.duration+' 球权 / 冷却 '+x.cooldown+' 球权</small><small>'+esc(t.pending===x.id?'已排队':t.active?.id===x.id?'生效中，剩 '+t.active.remaining+' 球权':x.blocked?x.blocked:x.remaining?'冷却 '+x.remaining+' 球权':x.available?'可释放':'等待现有技能结束')+'</small></button>';
 const groups=[['进攻','attack'],['防守','defense'],['激励','support']];
 return '<section class="directive-group"><h4>教练临场技能 · '+(t.mode==='auto'?'自动':'手动')+'</h4><div class="directive-tabs">'+button('手动释放','tacticalMode','data-mode="manual" aria-pressed="'+(t.mode==='manual')+'"')+button('教练自动','tacticalMode','data-mode="auto" aria-pressed="'+(t.mode==='auto')+'"')+'</div>'+(t.pending?button('取消待释放技能','cancelCoachSkill','class="quiet"'):'')+'<small class="directive-note">下段首个适用球权生效，已生成的画面不重算。释放后持续指定球权，冷却不随播放倍速改变；球员技能自动触发。</small>'+groups.map(([label,kind])=>{const xs=t.skills.filter(x=>x.kind===kind);return xs.length?'<h4>'+label+'</h4><div class="directive-grid">'+xs.map(skill).join('')+'</div>':''}).join('')+'</section>';
}
function directiveMenu(advanced=state.live?.tactical?'skills':false){
 const value=currentDirective();
 const group=g=>'<section class="directive-group"><h4>'+esc(g.title)+'</h4><div class="directive-grid">'+g.ids.map(id=>state.gmDirectives.find(x=>x.id===id)).filter(Boolean).map(d=>'<button type="button" data-act="chooseDirective" data-directive="'+esc(d.id)+'" aria-pressed="'+(d.id===value)+'"><b>'+esc(d.name)+'</b><small>'+esc(d.description)+'</small></button>').join('')+'</div></section>';
 const known=new Set(directiveGroups.flatMap(g=>g.ids)),extra=state.gmDirectives.filter(d=>!known.has(d.id));
 if(state.live?.decision)return show('教练临场技能',tacticalMarkup());
 show('教练指令与技能','<div class="directive-tabs'+(state.live?.tactical?' three':'')+'">'+(state.live?.tactical?button('临场技能','directiveCategory','data-advanced="skills" aria-pressed="'+(advanced==='skills')+'"'):'')+button('通用策略','directiveCategory','data-advanced="0" aria-pressed="'+(advanced===false)+'"')+button('攻防侧重','directiveCategory','data-advanced="1" aria-pressed="'+(advanced===true)+'"')+'</div>'+(advanced==='skills'?tacticalMarkup():advanced?directiveGroups.slice(1).map(group).join('')+(extra.length?group({title:'其他指令',ids:extra.map(d=>d.id)}):''):group(directiveGroups[0]))+'<small class="directive-note">临场指令从下段首个适用球权生效；球员技能只能自动触发。</small>');
}
function heartMarkup(){
 const limit=Number(state.heartLimit??3),hearts=Number(state.hearts??limit),series=state.series;
 const score=series?.wins??[0,0],target=series?.target??Math.ceil((series?.bestOf??1)/2);
 return '<div class="heart-panel"><div class="heart-health"><small>征途生命</small><div class="heart-icons" aria-label="'+hearts+' / '+limit+' 颗心">'+Array.from({length:limit},(_,i)=>'<span aria-hidden="true" class="'+(i<hearts?'filled':'empty')+'">♥</span>').join('')+'</div><b>'+hearts+' / '+limit+'</b></div>'+(series?'<div class="series-panel"><small>BO'+esc(series.bestOf)+' · '+(series.complete?'系列结束':'第 '+esc(series.game??1)+' 场 · '+target+' 胜晋级')+'</small><div class="series-tallies"><span>我方 <b>'+esc(score[0]??0)+'</b></span><span>:</span><span><b>'+esc(score[1]??0)+'</b> 对手</span></div></div>':'')+'</div>';
}
function trainingMarkup(){
 const cards=state.trainingCards??[], chosen=state.trainingCard;
 if(chosen){const card=cards.find(c=>c.id===chosen);return '<section class="training-panel"><div class="kicker">赛前训练 · 已锁定</div><strong>'+esc(card?.label??labels[chosen]??chosen)+'</strong><p>'+esc(card?.description??'仅本场生效')+'</p></section>';}
 const available=cards.filter(c=>(state.cards?.[c.id]??0)>0);
 if(!available.length)return '';
 return '<section class="training-panel"><div class="kicker">赛前训练 · 本场强化</div><small>本场限1张</small><div class="choices training-choices">'+available.map(c=>'<article class="pick"><span class="kicker">'+esc(c.grade??'')+' · 库存 '+esc(state.cards[c.id])+'</span><h3>'+esc(c.label)+'</h3><p>'+esc(c.description)+'</p>'+button('使用训练','train','data-card="'+esc(c.id)+'" class="primary"')+'</article>').join('')+'</div></section>';
}
function shortRewardPair(p){
 const combos=candidatePairings(p,state.roster,state.synergyCatalog??[]);
 return combos.length?'<div class="reward-pair-summary"><small>可搭配 '+combos.length+' 类羁绊</small>'+combos.slice(0,2).map(c=>'<span>'+esc(c.label)+' · '+esc(c.partners[0]?.name.split('·').at(-1)??'')+(c.partners.length>1?' 等'+c.partners.length+'人':'')+'</span>').join('')+button('全部羁绊','playerChart','data-source="postOffer" data-id="'+esc(p.id)+'" class="quiet"')+'</div>':'<small class="reward-pair-summary">暂无可搭配羁绊</small>';
}
function postgameHeart(){
 const card=state.postCard,data=rosterChartData(state.roster);
 const cards=(state.postOffer??[]).map(p=>'<article class="reward-player"><div class="reward-identity"><button type="button" data-act="playerChart" data-source="postOffer" data-id="'+esc(p.id)+'" class="portrait-detail" aria-label="查看 '+esc(p.name)+'">'+avatar(p)+'</button><div><strong>'+esc(p.name)+'</strong><small>'+esc(p.positions.map(i=>positions[i]).join('/')+' · '+p.season)+'</small>'+valueBadge(p)+'</div></div>'+candidateCueMarkup(p,null,false)+shortRewardPair(p)+'<div class="reward-player-actions">'+button('对比签约','postPick','class="primary" data-id="'+esc(p.id)+'"')+(swappable('postPick')?button('换此人','refreshOne','data-id="'+esc(p.id)+'" '+(state.singleRefreshes?'':'disabled')):'')+'</div></article>').join('');
 return '<div class="reward-top"><strong>本轮任选一项</strong><small>球员需先对比换人 · 随机换人 '+esc(state.winRefreshes??0)+' 次</small></div>'+
 '<button type="button" class="reward-roster" data-act="draftCharts"><strong>当前阵容 · '+data.count+' 人</strong>'+positionMix()+'<small>查看能力与羁绊 ›</small></button>'+
 '<div class="reward-player-grid">'+cards+'</div>'+
 (card?'<article class="pick skill-reward reward-card '+(state.cardGrades?.[card]==='S'?'legend':'')+'"><div><small>技能卡 · '+esc(state.cardGrades?.[card]??'')+'</small><h3>'+esc(cardLabel(card))+'</h3><p>'+esc(cardDescription(card))+'</p></div>'+button('领取技能卡','postCard','class="primary" data-card="'+esc(card)+'"')+'</article>':'')+
 '<div class="actions">'+button(state.fullDraft?'跳过奖励 · 结束本轮 →':'跳过奖励','postSkip','class="secondary"')+'</div>';
}
function conquestMarkup(){
 const offer=Array.isArray(state.conquestOffer)?state.conquestOffer:state.conquestOffer?[state.conquestOffer]:[];
 return summary()+'<div class="conquest-banner"><div class="kicker">胜者夺将</div><h3>额外招募对方精英</h3><small>额外奖励 · 可放弃</small></div>'+choices(offer,'conquestClaim')+'<div class="actions">'+button('跳过夺将','conquestSkip')+'</div>';
}
function lineupConfig(){
 if(state.phase==='ready'&&state.openingLineup)return {...state.openingLineup,players:[...state.roster,...(state.guest?[state.guest]:[])]};
 return state.decisionLineup;
}
function lineupSummary(){
 const q=lineupConfig();if(!q)return '';
 const label=q.choices.find(x=>x.id===q.strategy)?.name??'教练推荐';
 return '<section class="lineup-overview"><div><strong>'+esc(state.phase==='ready'?'本场首发':'下次阵容')+'</strong><small>'+esc(label)+(state.phase==='ready'?' · 球队管理可调整':' · 下一合法换人')+'</small>'+(state.phase==='live'?button('临场换人','lineupMenu','class="quiet"'):'')+'</div><div class="lineup-players">'+q.lineup.map((id,slot)=>{const p=q.players.find(x=>x.id===id);return '<span><small>'+positions[slot]+'</small><b>'+esc(p?.name??id)+'</b><small>'+esc(p?.openingEnergy==null?'':Math.round(p.openingEnergy)+'%')+'</small></span>'}).join('')+'</div></section>';
}
const roleLabels={offense:['组织','偏组织','均衡','偏终结','终结'],defense:['协防','偏协防','均衡','偏盯人','盯人']};
let setup=null;
function pointsControls(role,name){
 const slider=(key,label)=>'<label class="load-'+key+'"><span>'+label+' <b>'+role[key]+'</b></span><input type="range" min="0" max="10" step="1" value="'+role[key]+'" data-points="'+key+'" aria-label="'+esc(name+label+'参与点数')+'"></label>';
 return '<div class="point-allocation">'+slider('attackPoints','攻')+
  '<small>余 <b>'+(role.pool-role.attackPoints-role.defensePoints)+'</b> / '+role.pool+'</small>'+slider('defensePoints','守')+'</div>';
}
function renderStarterRows(){
 const players=lineupConfig().players;
 const field=(role,key,name)=>'<select data-role-axis="'+key+'" aria-label="'+esc(name+(key==='offense'?'进攻倾向':'防守倾向'))+'">'+roleLabels[key].map((label,i)=>'<option value="'+(i+1)+'" '+(role[key]===i+1?'selected':'')+'>'+label+'</option>').join('')+'</select>';
 $('starter-lineup-rows').innerHTML=setup.lineup.map((id,slot)=>{
  const p=players.find(x=>x.id===id);
  const choices=players.filter(x=>x.id===id||x.positions.includes(slot)).map(x=>'<option value="'+esc(x.id)+'" '+(x.id===id?'selected':'')+'>'+esc(x.name)+' · '+Math.round(x.openingEnergy)+'%</option>').join('');
  return '<label class="starter-slot"><span>'+positions[slot]+' · '+Math.round(p.openingEnergy)+'%</span><select data-lineup-slot="'+slot+'" aria-label="'+positions[slot]+'">'+choices+'</select></label>';
 }).join('');
 $('starter-rows').innerHTML=setup.lineup.map((id,slot)=>{
  const role=setup.roles.find(x=>x.id===id),p=players.find(x=>x.id===id);
  return '<div class="starter-row" data-starter="'+esc(id)+'"><div class="starter-identity"><small>'+positions[slot]+' · '+Math.round(p.openingEnergy)+'%</small><strong>'+esc(p.name)+'</strong></div>'+field(role,'offense',p.name)+field(role,'defense',p.name)+pointsControls(role,p.name)+'</div>';
 }).join('');
 const saved=lineupConfig(),rotation=saved.rotation??[],others=players.filter(p=>!saved.lineup.includes(p.id));
 const list=ps=>ps.map(p=>'<span>'+esc(p.name)+' <small>'+Math.round(p.openingEnergy)+'%</small></span>').join('、')||'暂无';
 $('starter-rotation').innerHTML='<strong>教练预计轮换（已保存方案）</strong><p>轮换替补：'+list(others.filter(p=>rotation.includes(p.id)))+'</p><p>预备：'+list(others.filter(p=>!rotation.includes(p.id)))+'</p><small>未保存的首发调整以保存后教练重新计算为准。</small>';
 $('starter-strategy').value=setup.strategy;
 $('lineup-error').textContent='';
}
function selectTeamPanel(panel){
 setup.panel=panel;
 for(const b of $('exp-detail').querySelectorAll('[data-team-panel]'))b.setAttribute('aria-pressed',String(b.dataset.teamPanel===panel));
 for(const e of $('exp-detail').querySelectorAll('[data-team-content]'))e.hidden=e.dataset.teamContent!==panel;
}
function coreDraftStatus(){
 const p=$('exp-detail').querySelector('.core-picker'),selected=[...p.querySelectorAll('[data-core-role]')].map(x=>x.value||null);
 setup.coreDraft=selected;setup.coreTouched=true;
 $('team-core-status').textContent=setup.automatic?'教练推荐 · 待保存':'经理指定 · 待保存';
}
function starterMenu(q,resume=false){
 if(!resume)setup={lineup:[...q.lineup],strategy:q.strategy,roles:structuredClone(q.roles),automatic:state.teamCores.automatic,panel:'lineup',coreDraft:[state.teamCores.primary[0],state.teamCores.primary[1],state.teamCores.auxiliary]};
 const tabs=[['roster','球队名单'],['cores','球队核心'],['lineup','首发轮换'],['roles','球员职责']];
 show('球队管理','<section class="starter-setup team-management"><nav class="team-management-tabs" aria-label="球队管理分区">'+tabs.map(([id,label])=>button(label,'teamPanel','data-team-panel="'+id+'" aria-pressed="false"')).join('')+'</nav>'+
  '<section data-team-content="roster">'+teamOverviewMarkup()+'</section>'+
  '<section data-team-content="cores"><h3>球队核心</h3><p class="muted">长期球队配置，区别于开局传奇球员和本场首发。</p><p id="team-core-status" class="muted">'+(setup.automatic?'教练推荐':'经理指定')+'</p>'+corePicker(state.teamCores,state.roster,null,true)+'</section>'+
  '<section data-team-content="lineup"><h3>首发与轮换</h3><div class="starter-top"><label>首发策略<select id="starter-strategy" aria-label="首发方案">'+q.choices.map(c=>'<option value="'+c.id+'">'+esc(c.name)+(c.id==='manual'?'（本场）':'（后续比赛沿用）')+'</option>').join('')+'</select></label></div><small>手动指定五人仅本场有效；预设策略后续比赛沿用。</small><div id="starter-lineup-rows"></div><div id="starter-rotation" class="lineup-note"></div></section>'+
  '<section data-team-content="roles"><div class="starter-role-top"><h3>首发球员职责</h3>'+button('恢复默认倾向','resetRoles','class="quiet"')+'</div><small>攻守共用点数，可留余量。超额会扣减另一端，少防守更省体力。</small><div class="starter-head"><span>球员 · 体力</span><span>进攻打法</span><span>防守打法</span></div><div id="starter-rows"></div><small>替补由教练安排。守 0 仍需对位。核心疲劳时会自动减少参与。</small></section>'+
  '<div class="team-management-save"><p id="lineup-error" class="danger" role="alert"></p><small>保存全部设置后生效；关闭不保存。</small>'+button('保存球队设置','saveStarters','class="primary"')+'</div></section>');
 if(resume){const fields=$('exp-detail').querySelectorAll('[data-core-role]');setup.coreDraft.forEach((id,i)=>{fields[i].value=id??''});if(setup.coreTouched)coreDraftStatus();}
 renderStarterRows();selectTeamPanel(setup.panel);
}
function saveStarters(){
 const panel=$('exp-detail').querySelector('.core-picker');
 let cores;
 try{cores=readCorePicker(panel,setup.automatic)}catch{selectTeamPanel('cores');return}
 const {lineup,strategy}=setup;
 if(new Set(lineup).size!==5){selectTeamPanel('lineup');$('lineup-error').textContent='请为五个位置选择不同球员。';return}
 const tendencies=setup.roles.filter(r=>lineup.includes(r.id)&&(Object.keys(r.defaults).some(k=>r[k]!==r.defaults[k])))
  .map(({id,offense,defense,attackPoints,defensePoints})=>({id,offense,defense,attackPoints,defensePoints}));
 // Changes to the core can alter an automatic recommendation. Keep an
 // explicitly edited five intact if the manager also changed the core.
 const changed=JSON.stringify(cores)!==JSON.stringify(state.teamCores.automatic?null:{primary:state.teamCores.primary,auxiliary:state.teamCores.auxiliary});
 const manual=strategy==='manual'||changed&&tendencies.length>0;
 if(manual&&!lineup.every((id,i)=>lineupConfig().players.some(p=>p.id===id&&p.positions.includes(i)))){
  selectTeamPanel('lineup');$('lineup-error').textContent='手动首发需为每人选择可打的位置。';return;
 }
 return action('openingLineup',{strategy:manual?'manual':strategy,lineup,cores,tendencies});
}
function lineupMenu(){
 const q=lineupConfig();if(!q)return;
 if(state.phase!=='live')return;
 show('临场换人 · 下一次合法换人',
 '<p class="lineup-note">'+'仅影响下一次合法换人，之后仍由教练根据比赛调整。'+'</p><div class="lineup-strategies">'+q.choices.filter(c=>c.id!=='manual').map(c=>'<article>'+button(c.name,'lineupPreset','data-strategy="'+esc(c.id)+'" class="'+(q.strategy===c.id?'primary':'quiet')+'"')+'<small>'+esc(c.description)+'</small></article>').join('')+'</div><h3>手动调整</h3><div class="manual-lineup">'+positions.map((slot,i)=>'<label>'+slot+'<select data-lineup-slot="'+i+'"><option value="">请选择</option>'+q.players.filter(p=>p.positions?.includes(i)).map(p=>'<option value="'+esc(p.id)+'" '+(q.lineup[i]===p.id?'selected':'')+'>'+esc(p.name)+(p.openingEnergy==null?'':' · '+Math.round(p.openingEnergy)+'%')+'</option>').join('')+'</select></label>').join('')+'</div><p id="lineup-error" class="danger" role="alert"></p>'+button('确认手动阵容','lineupSave','class="primary"'));
}
function pregameEvidence(op){
 const matchup=rosterMatchup(state.roster,op.players);
 const important=matchup.filter(x=>x.gap!==0).slice(0,3);
 const rows=important.length?important:matchup.slice(0,3);
 const threats=(state.scout?.threats??[]).slice(0,2);
 return '<section class="pregame-evidence"><div class="pregame-evidence-head"><strong>本场对位与应对</strong></div>'+
 (rows.length?'<div class="matchup-ratings"><small>己方</small><small>专项</small><small>对方</small>'+rows.map(r=>'<b class="'+(r.gap>0?'matchup-advantage':'')+'">'+esc(r.own)+'</b><span>'+esc(r.label)+'</span><b class="'+(r.gap<0?'matchup-advantage':'')+'">'+esc(r.opponent)+'</b>').join('')+'</div>':'')+
 (threats.length?'<div class="pregame-threats">'+threats.map(t=>'<article><strong>'+esc(t.title)+'</strong><p>'+esc(t.detail)+'</p><small>'+esc(t.advice)+'</small>'+(t.directive&&state.gmDirectives?.some(d=>d.id===t.directive)?'<small data-recommended-directive="'+esc(t.directive)+'">'+esc((state.directive===t.directive?'当前指令 · ':'推荐指令 · ')+state.gmDirectives.find(d=>d.id===t.directive).name)+'</small>':'')+'</article>').join('')+'</div>':'<small>尚无足够能力信息判断专项威胁。</small>')+
 '<small class="matchup-basis">能力对照来自双方本场名单，不等于胜率。</small></section>';
}
function preparation(){
 const c=state.cards,op=state.opponent,offer=state.recruitOffer;
 if(offer&&!deferred)return (state.recruitSource?'<h3>'+esc(cardLabel(state.recruitSource))+' · 随机候选</h3>':
  '<h3>针对性补强 · '+(offer.length===5?'五选一':'三选一')+'</h3><p>按位置和专项轮换推荐。可先对比，确认签约才消耗招募卡。</p>')+
  choices(offer,'recruit')+'<div class="actions">'+(c.refresh&&!state.recruitSource?button('刷新 × '+c.refresh,'recruitRefresh'):'')+button('暂不招募','defer')+'</div>';
 const events=[];
 const walton=state.roster.filter(p=>p.coachPerk==='walton-role-boost');if(walton.length)events.push('全民皆兵 · '+esc(walton.map(p=>p.name).join('、'))+' 本场+10%');
 if(state.aiBoost)events.push('对手能力 +'+state.aiBoost+'%');
 if(state.restBoost)events.push('体力 +15');
 if(!state.heartMode&&state.shielded)events.push('已保护 · '+esc(state.roster.find(p=>p.id===state.shielded)?.name));
 const extras=[
  (!state.heartMode||!state.series?.played)&&c.recruit&&button((offer?'继续招募':'针对性招募')+' × '+c.recruit,'recruitOpen'),
  (!state.heartMode||!state.series?.played)&&!offer&&c.scout&&c.recruit&&button('球探招募 · 五选一','recruitOpen','data-scout="1"'),
  c.rest&&!state.restBoost&&button('全队休整','rest'),
  !state.heartMode&&c.shield&&!state.shielded&&button('保护球员','protect'),
  !state.heartMode&&c.revive&&state.eliminated.length&&button('复活球员','revive'),
  !state.heartMode&&c.seat&&state.seatRules&&state.rosterLimit<12&&button('S · 恢复席位 × '+c.seat,'restoreSeat','class="gold"'),
  state.canSummon&&button('S · 随机征召','summonOpen','class="gold"'),...(state.canLegendRecruit??[]).map(k=>!offer&&button(cardLabel(k)+' × '+c[k],'legendRecruitOpen','class="gold" data-card="'+esc(k)+'"'))
 ].filter(Boolean);
 if(state.heartMode&&c.revive&&state.hearts<(state.heartLimit??3))extras.push(button('S · 恢复1心 × '+c.revive,'healHeart','class="gold"'));
 const training=state.heartMode?trainingMarkup():'';
 const mirrors=state.mirrors.map(m=>'<div class="summary-row">'+esc(state.roster.find(p=>p.id===m.ownId)?.name)+' · '+(m.trueSide===0?'我方真身':'对方真身')+
  (c.real&&!m.locked&&!m.forcedByCoach?button('固定真身','real','data-id="'+esc(m.ownId)+'"'):'')+'</div>').join('');
 return '<div class="versus pregame-opponent"><div class="pregame-opponent-head"><div><div class="kicker">'+(state.warmup?'热身赛 · 不扣心':op.kind==='ordinary'?'本场对手':op.kind==='champion'?'冠军队挑战':op.kind==='easter'?'隐藏挑战':'BOSS')+'</div><h2>'+esc(op.name)+'</h2></div>'+button('对手与球探','opponent','class="quiet"')+'</div>'+
  (events.length?'<p class="events">'+events.join('　')+'</p>':'')+
  '<div class="actions"><label>战术 '+directives()+'</label>'+button(state.warmup?'开始热身 →':'开赛 →','play','class="primary"')+(op.kind==='easter'?button('跳过加赛','skipHidden'):'')+'</div><small>'+(state.heartMode?'阵容 '+state.roster.length+'/'+state.rosterLimit+' 人':state.seatRules?'阵容 '+state.roster.length+'/'+state.rosterLimit+' 席':state.roster.length+' 人')+'</small></div>'+
  lineupSummary()+coreControl()+pregameEvidence(op)+
  (state.trainingCard?training:'')+((extras.length||(!state.trainingCard&&training)||mirrors)?'<details class="pregame-resources"><summary>赛前补给与补强'+(extras.length?' · '+extras.length+' 项可用':'')+'</summary>'+(!state.trainingCard?training:'')+(extras.length?'<div class="actions">'+extras.join('')+'</div>':'')+mirrors+'</details>':'');
}
function storyMarkup(story,interactive=false){
 if(!story)return '';
 const text=story.text||story.theme,reply=story.reply;
 return '<section class="legend-story"><span class="kicker">虚构传奇篇章 · '+esc(story.stage)+'</span><h3>'+esc(story.title)+' · '+esc(story.core)+'</h3><p>'+esc(text)+'</p>'+(story.theme!==text?'<details class="inline-help"><summary>人物背景</summary><p>'+esc(story.theme)+'</p></details>':'')+
  (interactive&&!reply?'<div class="story-options">'+story.options.map(o=>button(o.label+' · 开赛','startStory','data-key="'+esc(story.key)+'" data-choice="'+esc(o.id)+'"')).join('')+button('略过 · 直接开赛','startStory','data-key="'+esc(story.key)+'" data-choice="skip" class="quiet"')+'</div>':reply?'<small>回应 · '+esc(reply.line)+'</small>':'')+'</section>';
}
function decisionTactics(plans){
 const own=plans?.[0];if(!own)return '';
 return coachPlanMarkup(plans,state.live.names,'当前教练战术');
}
function gmEventMarkup(event){
 const head=event.stage==='end'?'第 '+event.quarter+' 节结束':'第 '+event.quarter+' 节 · '+elapsed(event.clock);
 return '<section class="gm-event"><div class="gm-decision-head"><h3>'+esc(event.title)+'</h3><small>'+esc(head)+'</small></div>'+(!state.live?.brief?'<strong class="gm-event-score">'+event.score.join(' : ')+'</strong>':'')+'<p class="decision-problem">'+esc(event.description)+'</p>'+decisionChart(state.live.brief,event,state.opponent?.name)+lineupSummary()+(state.live.tactical?'<div class="actions">'+directives()+'</div>':'')+
 '<div class="gm-event-options">'+event.options.filter(o=>o.directive!=='trust'||state.directive!=='trust').map(o=>'<article>'+button(o.label,'gmEventChoice','class="'+(o.directive==='trust'?'quiet':'primary')+'" data-key="'+esc(event.key)+'" data-choice="'+esc(o.id)+'"')+'<small>'+esc(o.tradeoff)+'</small></article>').join('')+'</div><div class="actions">'+button(state.directive==='trust'?'继续由教练判断':'延续当前指令','gmEventChoice','data-key="'+esc(event.key)+'" data-choice="skip"')+button('本场托管教练','gmEventChoice','data-key="'+esc(event.key)+'" data-choice="auto"')+'</div></section>';
}
function gmEventLog(rows){
 return rows?.length?'<details class="inline-help"><summary>总经理决策 · '+rows.length+' 次</summary>'+rows.map(e=>'<p>第 '+esc(e.quarter)+' 节 '+(e.stage==='end'?'节末':elapsed(e.clock))+' · '+esc(e.title)+' · '+esc(e.label)+'</p>').join('')+'</details>':'';
}
function summary(){
 const m=state.matches.at(-1);if(!m)return '';
 return '<div class="summary-row"><div><b>'+(m.winner===0?'胜利':'失利')+'　'+m.score.join(' : ')+'</b>　'+esc(m.opponent)+'<small>'+
  esc([state.heartMode?seriesCaption(m):null,m.trainingCard?'训练 · '+cardLabel(m.trainingCard):null,m.mvp?'MVP '+m.mvp.name:null,m.seatLoss?'减 '+m.seatLoss.count+' 席（'+m.seatLoss.before+'→'+m.seatLoss.after+'） · 淘汰 '+(m.eliminatedPlayers??[]).map(p=>p.name).join('、'):m.eliminated?'淘汰 '+m.eliminated.name:null].filter(Boolean).join(' · '))+'</small></div>'+button('回放','replay','data-index="'+m.index+'"')+'</div>';
}
function celebrationMarkup(){
 const match=state.matches.at(-1),p=state.phase;

 if(p==='review'&&match){const key='review:'+state.id+':'+match.index;if(key===celebrationKey)return '';celebrationKey=key;return '<div class="exp-celebration compact-result '+(match.winner===0?'celebration-win':'celebration-loss')+'" role="status"><strong>'+(match.winner===0?'胜利！':'本场失利')+'</strong><span>'+(match.heartLoss?' · −'+Number(match.heartLoss.count??match.heartLoss)+' 心'+(match.heartRevived?' · 自动复苏 +1心':''):match.seatLoss?' · 永久减 '+match.seatLoss.count+' 席':'')+'</span></div>'}
 if(p==='won'||p==='lost'){const key=p+':'+state.id;if(key===celebrationKey)return '';celebrationKey=key;return '<div class="exp-celebration '+(p==='won'?'celebration-win':'celebration-loss')+'"><strong>'+(p==='won'?'传奇征途通关！':'征途结束')+'</strong></div>'}
 return '';
}
function sizeTeamName(box){
 if(!box?.isConnected)return;const label=box.firstElementChild;if(!label)return;
 const overflow=Math.max(0,label.scrollWidth-box.clientWidth);
 box.classList.toggle('name-overflow',overflow>1);
 label.style.setProperty('--name-shift',-overflow+'px');
 label.style.setProperty('--name-duration',Math.max(4,overflow/20+3)+'s');
}
const nameObserver=window.ResizeObserver?new ResizeObserver(entries=>{
 for(const e of entries)sizeTeamName(e.target.matches('.team-name-scroll')?e.target:e.target.parentElement);
}):null;
function measureTeamNames(){
 nameObserver?.disconnect();
 for(const box of document.querySelectorAll('.team-name-scroll')){
  sizeTeamName(box);nameObserver?.observe(box);
  if(box.firstElementChild)nameObserver?.observe(box.firstElementChild);
 }
}
window.addEventListener('resize',measureTeamNames);
function render(){
 const nextReveal=JSON.stringify([state.id,state.phase,state.offer?.map(p=>p.id),state.postOffer?.map(p=>p.id),state.recruitOffer?.map(p=>p.id),state.reward,state.postCard,state.conquestOffer]);revealCards=nextReveal!==revealKey;revealKey=nextReveal;
 stopPlayback();dialog.close();periodDirective=state.directive;periodReissue=false;
 $('exp-home').hidden=true;$('exp-run').hidden=false;
 const p=state.phase,draft=p==='draft',match=p==='live',interval=state.live?.intermission,decision=state.live?.decision,watching=match&&!interval&&!decision;
 document.body.classList.toggle('compact-live-page',match);$('exp-run').classList.toggle('watching-live',watching);
 $('exp-run').classList.toggle('watching-tracking',match&&!interval&&!decision&&usesTracking());
 $('exp-run').classList.toggle('making-decision',!!decision);
 $('exp-run').classList.toggle('compact-draft',draft);document.body.classList.toggle('compact-draft-page',draft);
 $('exp-title').textContent=draft?(state.starRound?state.challenge?.id==='no-superstar'?'非超巨核心':'传奇核心':(state.draftSlot==null?'轮换球员':(state.fullDraft&&state.draftRound>=5?'轮换 · ':'')+positions[state.draftSlot]))+' · 三选一':
  p==='reward'?(state.rewardKind==='skill'?'额外技能':'胜利奖励')+' · 三选一':
  decision?'临场建议':interval?periodName(interval.at(-1).quarter)+'结束':p==='postgame'?(state.heartMode?'赛后奖励 · 三选一':'赛后选人 · 三选一'):p==='ready'&&!deferred&&state.recruitOffer?'招募球员':phaseName(p);
 $('exp-sub').textContent=draft?'第 '+(state.draftRound+1)+' 轮 / '+(state.draftTarget??5)+(state.fullDraft?' · 已选 '+state.roster.length+'/'+state.draftTarget:''):p==='coach'?difficulty[state.difficulty]+' · 新征途':(state.warmup?'热身赛':'第 '+state.round+' 关')+' / '+state.route.length;
 if(state.template&&(p==='coach'||draft))$('exp-sub').textContent+=' · '+state.template.name;
 else if(draft&&state.draftedStar&&!state.legendStories)$('exp-sub').textContent+=' · 核心 '+(state.roster.find(p=>p.id===state.draftedStar)?.name??'');
 if(state.poolPreset&&(!draft||!state.legendStories))$('exp-sub').textContent+=' · '+state.poolPreset.label;
 if(match)$('exp-sub').textContent+=state.simulation==='spatial'?' · 空间追踪':' · 经典模拟';
 if(match||['ready','review','postgame','conquest','reward'].includes(p)){const series=state.series; $('exp-sub').textContent=(state.warmup?'热身赛':'第 '+state.round+' 关')+(series?.bestOf>1?' · BO'+series.bestOf+' '+series.wins.join(':'):'')+(state.heartMode?' · ♥ '+state.hearts+'/'+state.heartLimit:'');}
 else if(draft&&state.heartMode)$('exp-sub').textContent+=' · ♥ '+state.hearts+'/'+state.heartLimit;
 $('exp-challenge-progress').hidden=match||draft||!state.challenge;$('exp-challenge-progress').innerHTML=challengeMarkup(state.challenge);
 $('exp-team').hidden=!state.coach;$('exp-records').hidden=match||!state.matches.length;
 $('exp-team').textContent=match?'双方状态':'球队管理';
 $('exp-route').hidden=match||['ready','review','postgame','conquest','reward'].includes(p);
 $('exp-route').innerHTML=p==='coach'?'':(draft?(state.draftPath??[0,1,2,3,4]).map(x=>x==='legend'?(state.challenge?.id==='no-superstar'?'非超巨核心':'传奇核心'):x==='reserve'?'轮换选秀':x==null?'待核心确定':positions[x]):state.route).map((r,i)=>{
  const n=draft?state.draftRound:state.round-1;
  return '<i title="'+esc(draft?r:r.label)+'" class="'+(i<n?'done':i===n?'here':'')+(r.kind==='boss'?' boss':r.kind==='champion'?' champion':'')+'"></i>';
 }).join('');
 const notice=state.lastNotice;
 $('exp-heart-series').hidden=match||draft||['coach','ready','review','postgame','conquest','reward'].includes(p)||!state.heartMode; $('exp-heart-series').innerHTML=state.heartMode?heartMarkup():'';
 $('exp-notice').hidden=match||draft||!notice||p==='postgame'&&!state.heartMode&&!state.seatRules&&notice.startsWith('失利')&&!notice.includes('；');
 $('exp-notice').textContent=notice??'';
 $('exp-live-status').hidden=!watching;$('exp-live-status').innerHTML=watching?'<div class="live-status-strip" role="group" aria-label="双方球员体力与犯规摘要">'+[0,1].map(t=>'<span class="live-status-side side-'+t+'"><b>'+(t?'对方':'我方')+'</b>'+Array.from({length:5},(_,i)=>'<span class="live-condition" data-slot="'+(t*5+i)+'"><span class="condition-name">'+(i+1)+'号</span><span class="condition-meter"><meter min="0" max="100" value="0"></meter><b>—</b></span></span>').join('')+'</span>').join('')+'</div>':'';
 let html='';
 if(p==='coach')html=coachChoices();
 else if(draft)html=rosterCharts(rosterChartData(state.roster))+(state.fullDraft&&state.draftRound>=5?'':compactDraftBudget(state.draftBudget))+choices(state.offer,'draft')+'<div class="actions">'+button(state.refreshes?'更换剩余 '+state.refreshes+' 人 · 每位限一次':'本轮已全部更换','refresh',state.refreshes?'':'disabled')+'</div>';
 else if(p==='ready')html=pregameEventMarkup(state)+(state.recruitOffer&&!deferred?rosterCharts(rosterChartData(state.roster)):'')+preparation();
 else if(decision)html=gmEventMarkup(decision)+decisionTactics(state.live.coachPlans);
 else if(interval)html=lineupSummary()+intermission(interval);
 else if(match)html=liveBoard();
 else if(p==='review'){
  const last=state.matches.at(-1);
  html='<div class="actions review-actions">'+button(state.review.next==='postgame'?(state.heartMode?'结束本轮 · 领取奖励 →':'继续选人 →'):state.review.next==='ready'?'下一场系列赛 →':state.review.next==='conquest'?'结束本轮 · 胜者夺将 →':'结束比赛 · 查看结果 →','reviewContinue','class="primary"')+button('比赛回放','replay','data-index="'+last.index+'"')+'</div>'+boxScore({...last,...state.review})+gmEventLog(last.gmDecisions)+coachPlanMarkup(state.review.coachPlans,Object.fromEntries(state.review.teams.flat().map(p=>[p.id,p.name])),'终场教练战术')+reviewPanel(last.scoutingReview??last.review);
 }
 else if(p==='postgame'&&state.heartMode)html=postgameHeart();
 else if(p==='conquest')html=rosterCharts(rosterChartData(state.roster))+conquestMarkup();
 else if(p==='postgame')html=summary()+reviewPanel(state.matches.at(-1)?.scoutingReview)+positionMix()+choices(state.postOffer,'postPick')+'<div class="actions">'+(state.roster.length<5?'需补齐五人':button('跳过选人','postSkip'))+'</div>';
 else if(p==='reward')html='<div class="choices">'+state.reward.map(k=>'<article class="pick '+(state.cardGrades?.[k]==='S'?'legend'+(revealCards?' reveal':''):'')+'"><h3>'+cardLabel(k)+'</h3><p>'+esc(cardDescription(k))+'</p>'+button('领取','reward','class="primary" data-card="'+esc(k)+'"')+'</article>').join('')+'</div>';
 else html=(state.story?storyMarkup(state.story):'')+summary()+(state.campaignMvp?'<div class="versus"><div class="kicker">征途 MVP</div><h2>'+esc(state.campaignMvp.name)+'</h2><p>'+state.campaignMvp.points+' 分 · '+state.campaignMvp.rebounds+' 篮板 · '+state.campaignMvp.assists+' 助攻</p></div>':'');
 if(p==='lost'&&state.heartMode)html+='<p class="danger">'+(state.hearts<=0?'三颗心已耗尽，本次征途结束。':'未赢得最终对手，征途结束（剩余 '+esc(state.hearts)+' 心）。')+'历史战绩仍保留。</p>';
 if(p==='lost'&&!state.heartMode&&state.seatRules&&(state.roster.length<8||state.rosterLimit<8))html+='<p class="danger">阵容不足8人或8席，征途结束。剩余 '+state.roster.length+' 人 / '+state.rosterLimit+' 席。</p>';
 if(p==='won'||p==='lost')html='<div class="actions review-actions">'+button('结束征途 · 返回首页 →','endExpedition','class="primary"')+button('历史荣誉','hall')+'</div>'+html;
 $('exp-decision').innerHTML=celebrationMarkup()+html;
 dockActions(p);
 if(match&&!interval&&!decision)startPlayback();
 requestAnimationFrame(measureTeamNames);
}


const periodName=q=>q>4?'加时 '+(q-4):'第 '+q+' 节';
const elapsed=seconds=>Math.floor(Math.round(seconds)/60)+':'+String(Math.round(seconds)%60).padStart(2,'0');
function teamName(name){
 const compact=name.replace(/^(?:19|20)(\d\d)[–-](\d\d)/,'$1–$2');
 return '<strong title="'+esc(name)+'"><span class="long-team">'+esc(name)+'</span><span class="short-team">'+esc(compact)+'</span></strong>';
}
function scorePanel(opponent,quarters,final=false){
 const last=quarters.at(-1),score=last.score;
 const header=quarters.map(q=>'<th>'+(q.quarter>4?'OT'+(q.quarter-4):'Q'+q.quarter)+'</th>').join('');
 const rows=['我方','对方'].map((name,t)=>'<tr><th>'+name+'</th>'+quarters.map(q=>'<td>'+q.points[t]+'</td>').join('')+'<td><b>'+score[t]+'</b></td></tr>').join('');
 return '<section class="score-panel"><div class="result-line"><strong>我的球队</strong><div><small>'+
  (final?(score[0]>score[1]?'胜利':'失利'):periodName(last.quarter)+'结束')+'</small><b class="exp-score">'+score.join(' : ')+'</b></div>'+teamName(opponent)+'</div>'+
  '<div class="exp-table"><table aria-label="各节比分"><thead><tr><th>分节</th>'+header+'<th>总分</th></tr></thead><tbody>'+rows+'</tbody></table></div></section>';
}
function coachAutoControl(){
 return state.gmDecisionAuto&&!state.live?.finished?button('教练托管中 · 取消托管','gmCancelAuto','class="coach-auto-cancel" aria-label="取消本场教练托管，恢复临场决策"'):'';
}
function intermission(quarters){
 const next=periodName(quarters.at(-1).quarter+1);
 return '<div id="interval">'+scorePanel(state.opponent.name,quarters)+coachPlanMarkup(state.live.coachPlans,state.live.names,'节末执行战术')+
  '<div class="actions">'+directives()+button('开始'+next+' →','nextPeriod','class="primary"')+coachAutoControl()+'</div></div>';
}
function statTabs(items){
 return '<div class="box-score"><div class="stat-tabs">'+items.map(([label],i)=>button(label,'statTab','data-tab="'+i+'" aria-pressed="'+(i===0)+'"')).join('')+
  '</div>'+items.map(([,html],i)=>'<section data-stat-panel="'+i+'" '+(i?'hidden':'')+'>'+html+'</section>').join('')+'</div>';
}
// A name is identity, not a column label to abbreviate; roles are separate.
function statPlayer(name,detail=''){
 return '<span class="stat-player-name">'+esc(name)+'</span>'+(detail?'<small class="stat-player-meta">'+esc(detail)+'</small>':'');
}
function statTable(headers,rows){
 return '<div class="exp-table player-lines" tabindex="0"><table><thead><tr>'+headers.map(h=>'<th>'+h+'</th>').join('')+
  '</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(cell=>'<td>'+cell+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
function liveStatusData(b=playback){
 const live=state.live,i=b?.renderedIndex??b?.index??0,frame=b?.frame??live.frames[0];
 const lineup=b?.lineup??live.lineup??frame?.lineup??live.frames[i-1]?.lineup;
 const snapshot=live.status??live.timeline?.[i+(b?.scored?1:0)];
 if(!snapshot||!lineup)return null;
 return {lineup,status:rosterAtFrame(snapshot,b?.sample)};
}
function updateLiveStatus(b){
 const panel=$('exp-live-status');
 if(!panel||panel.hidden)return;
 const data=liveStatusData(b);
 if(!data){for(const cell of panel.querySelectorAll('.live-condition')){cell.dataset.player='';cell.dataset.energy='';cell.querySelector('meter').hidden=true;cell.querySelector('.condition-meter b').textContent='—';}b.statusKey=null;return;}
 // Use the exact painted lineup and sampled energy, and last completed
 // statistical checkpoint for fouls. Avoid rewriting unchanged DOM each tick.
 const rows=data.lineup.flatMap((five,t)=>five.map((id,i)=>{
  const p=data.status[t].find(x=>x.id===id),name=state.live.names[id]??id;
  return {name,short:name.split('·').at(-1).replace('（分身）',''),id,energy:Number.isFinite(p?.energy)?Math.round(p.energy):null,pf:p?.pf??null};
 }));
 const key=JSON.stringify(rows);
 if(b.statusKey===key)return;b.statusKey=key;
 for(const [i,cell] of [...panel.querySelectorAll('.live-condition')].entries()){
  const r=rows[i],label=cell.querySelector('.condition-name'),meter=cell.querySelector('meter'),value=cell.querySelector('.condition-meter b');
  const energy=r?.energy;
  label.textContent=r?(i%5+1)+' '+r.short:(i%5+1)+'号';cell.title=r?r.name+' · 体力 '+(energy??'—')+'% · 犯规 '+(r.pf??'—'):'暂无记录';
  cell.dataset.player=r?.id??'';cell.dataset.energy=energy??'';meter.hidden=energy==null;if(energy!=null)meter.value=energy;value.textContent=energy==null?'—':energy+'%';
  cell.classList.toggle('low',energy!=null&&energy<40);cell.classList.toggle('foul-risk',r?.pf>=5);
 }
}
function liveRoster(){
 const live=state.live,b=playback,data=liveStatusData(b);
 if(!data)return show('双方状态','<p>旧存档将在下一段更新球员状态。</p>');
 const {lineup,status}=data;
 const teams=status.map((team,t)=>{
  const on=player=>lineup[t].indexOf(player.id);
  function row(p){
   const pos=on(p),role=p.ejected?'驱逐':p.pf>=6&&pos<0?'犯满':pos>=0?(pos+1)+' · '+positions[pos]:'替补';
   const energy='<span class="energy '+(p.energy<40?'low':'')+'"><meter min="0" max="100" value="'+p.energy+'"></meter>'+p.energy+'%</span>';
   const meta=[role,p.movement,live.courtBrains?.[p.id]?.label??(live.playmakers?.includes(p.id)?'大脑':null),state.autoBench.includes(p.id)&&t===0?'临时':null].filter(Boolean).join(' · ');
   return [statPlayer(live.names[p.id]??p.id,meta),energy,p.pf>=5?'<b class="danger">'+p.pf+'</b>':p.pf,p.pts,p.reb,p.ast,elapsed(p.seconds),p.fgm+'/'+p.fga,...(live.decision?[p.tpm==null?'—':p.tpm+'/'+p.tpa,p.ftm==null?'—':p.ftm+'/'+p.fta]:[]),p.stl,p.blk,p.to];
  }
  const section=(title,players)=>players.length?'<h4>'+title+'</h4>'+statTable(['球员','体力','犯规','分','板','助','时间','投篮',...(live.decision?['三分','罚球']:[]),'断','帽','失误'],players.map(row)):'';
  return [t?'对方':'我方',section('场上五人',team.filter(p=>on(p)>=0).sort((a,b)=>on(a)-on(b)))+
   section('替补席',team.filter(p=>on(p)<0))];
 });
 const timing=b?.sample?'<p class="tracking-status-note">场上体力和动作对应当前画面。替补体力与技术统计截至最近完成的回合。</p>':'';
 show('双方状态 · '+(live.decision?(live.decision.stage==='end'?'节末':'临场决策'):live.intermission?'节间':$('game-clock')?.textContent??'比赛中'),'<p class="status-opponent">对方：'+esc(state.opponent?.name??'对方')+'</p>'+(live.decision?decisionChartDetails(live.brief,live.decision):'')+timing+statTabs(teams)+(live.decision?'<details class="inline-help"><summary>教练战术</summary>'+coachPlanMarkup(live.coachPlans,live.names)+'</details>':''));
}
function boxScore(m){
 const labels=['我方球员','对方球员'];
 const shooting=(p,key)=>p[key+'m']+'/'+p[key+'a']+(p[key+'a']?' · '+(p[key+'m']/p[key+'a']*100).toFixed(1)+'%':'');
 const metrics=[['投篮',p=>shooting(p,'fg')],['三分',p=>shooting(p,'tp')],['罚球',p=>shooting(p,'ft')],
  ['篮板',p=>p.rebounds],['助攻',p=>p.ast],['抢断',p=>p.stl],['盖帽',p=>p.blk],['失误',p=>p.to],['犯规',p=>p.pf]];
 const totals='<div class="team-totals">'+metrics.map(([title,value])=>'<div><b>'+value(m.teamStats[0])+'</b><span>'+title+'</span><b>'+value(m.teamStats[1])+'</b></div>').join('')+'</div>';
 const teams=m.stats.map((team,t)=>{
  const cards=new Map(m.teams[t].map(p=>[p.id,p]));
  const rows=team.map((p,i)=>{const card=cards.get(p.n);return [statPlayer(card?.name??p.n,card?.courtBrain?.label??(card?.playmaker?'大脑':'')),p.pts,p.orb+p.drb,p.ast,elapsed(m.seconds[t][i]),p.fgm+'/'+p.fga,p.tpm+'/'+p.tpa,p.ftm+'/'+p.fta,p.stl,p.blk,p.to,p.pf,p.pm>0?'+'+p.pm:p.pm]}).sort((a,b)=>b[1]-a[1]);
  return [labels[t],statTable(['球员','分','板','助','时间','投篮','三分','罚球','断','帽','失误','犯规','+/-'],rows)];
 });
 const a=m.mvp;
 const card=a?m.teams[a.side]?.find(p=>p.id===a.id):null;
 const mvp=gameMvpCard(a,{team:a?(a.side===0?'我方':m.opponent):'',portrait:card?avatar(card):''});
 return '<div class="review">'+scorePanel(m.opponent,m.quarters,true)+mvp+(m.aiBoost?'<small class="note">对手能力 +'+m.aiBoost+'%</small>':'')+statTabs([['球队对比',totals],...teams])+'</div>';
}
async function replay(index){
 try{
  const match=await api('/api/expeditions/'+state.id+'/matches/'+index),r=match.result,c=match.coachReport;
  const names=new Map(match.teams.flat().map(p=>[p.id,p.name]));
  const report=c?'<details><summary>主教练 · '+esc(c.coach.name)+'　'+esc(c.directive?.name)+' · '+c.decisions+' 次决策</summary>'+
   '<p>首发　'+esc(c.starters.join('、'))+'</p>'+(c.rotation?'<p>本场出场 '+c.rotation.filter(p=>p.seconds>0).length+' 人 · 未上场 '+c.rotation.filter(p=>p.seconds===0).length+' 人</p>':'')+coachBondMarkup(c.bonds,'本场师徒羁绊')+
   (c.orders??[]).map(o=>'<small>'+clock(o)+' · '+esc(state.gmDirectives.find(d=>d.id===o.directive)?.name??({depth:'深轮换',offensive:'进攻构建'})[o.directive]??o.directive)+'</small>').join('')+
   ['focuses','defenses'].map(key=>'<p>'+esc(Object.entries(c[key]??{}).map(([k,n])=>k+' × '+n).join('、'))+'</p>').join('')+'</details>':'';
  const history=(r.history??[]).map(h=>'<p>'+clock(h)+'　'+esc(h.score.join(':'))+'　'+(h.event==='timeout'?'暂停':(h.events??[]).map(e=>esc(e.text?describeCourtEvent(e,id=>names.get(id)??id):e.trace?.map(x=>x.replace(/:([^:]+)$/,(_,n)=>':'+(names.get(n)??n))).join(' → ')??(e.reason||e.event))).join('；'))+(h.synergies?.length?' · '+esc(pairingText(h.synergies,n=>names.get(n)??n)):'')+'</p>').join('');
  show('比赛回放','<section id="exp-replay" tabindex="-1"><div id="exp-film"></div>'+boxScore({...match,...r})+reviewPanel(match.scoutingReview??match.review)+report+
   '<details><summary>逐回合记录</summary><div class="exp-match-history">'+history+'</div></details></section>');
  mountReplay($('exp-film'),r,{teams:['我的球队',match.opponent],name:id=>names.get(id)??id});
  $('exp-replay').focus({preventScroll:true});
 }catch(e){error(e)}
}

// Schematic court. Player identities and shot outcomes come from each possession.
// Coordinates only illustrate the action and never feed back into the simulation.
const clock=f=>(f.q>4?'OT'+(f.q-4):'Q'+f.q)+'　'+Math.floor(f.clock/60)+':'+String(Math.floor(f.clock%60)).padStart(2,'0');
function usesTracking(){
 return state.simulation==='spatial'||state.live?.frames?.some(row=>row.spatial);
}
function playbackControls(){
 return '<div class="actions controls">'+button('暂停','pause')+
 '<select id="speed" aria-label="播放速度">'+[.5,1,2,4,8,16].map(v=>'<option value="'+v+'">'+v+'×</option>').join('')+'</select>'+
 directives()+button('快进完成本节','finish')+coachAutoControl()+'</div><small class="note" id="order"></small>';
}
function liveBoard(){
 if(usesTracking())return '<section class="live spatial-live"><div id="exp-tracking"></div><div class="spatial-plan" id="coach-current"><p class="muted">等待主教练赛前布置…</p></div></section>'+playbackControls();
 const half='<rect x="16" y="124" width="136" height="112" fill="#b67b472b"/><circle cx="152" cy="180" r="42"/><path d="M16 124H152V236H16M16 30H85A166 166 0 0 1 85 330H16M43 157V203"/><circle cx="54" cy="180" r="8" stroke="#ffb35b" stroke-width="4"/>';
 return '<section class="live"><div class="scoreline"><strong class="team-name-scroll"><span>我的球队</span></strong><b id="score-a"></b><span id="game-clock"></span><b id="score-b"></b><strong class="team-name-scroll" title="'+esc(state.opponent.name)+'"><span>'+esc(state.opponent.name)+'</span></strong></div>'+
 '<svg viewBox="0 0 680 360" id="floor" aria-label="五对五战术动画"><defs><pattern id="wood" width="104" height="24" patternUnits="userSpaceOnUse"><path d="M0 0H104V12H0ZM51 12V24" stroke="#ffde9d0d" fill="#ffffff03"/></pattern></defs>'+
 '<rect width="680" height="360" fill="url(#wood)"/><g fill="none" stroke="#ddc6a574" stroke-width="2"><rect x="16" y="15" width="648" height="330"/><path d="M340 15V345"/><circle cx="340" cy="180" r="44"/>'+half+'<g transform="translate(680 0) scale(-1 1)">'+half+'</g></g>'+
 Array.from({length:10},(_,i)=>'<g id="dot'+i+'"><title></title><circle r="16" fill="'+(i<5?'#ffbd69':'#79d5d4')+'" stroke="#131b1b" stroke-width="3"/><text y="6" text-anchor="middle">'+(i%5+1)+'</text></g>').join('')+
 '<circle id="ball" r="10" fill="#ff793a" stroke="white" stroke-width="2"/></svg>'+
 '<div id="tactic-read" aria-label="实际战术示意"></div><div id="call"></div><div class="spatial-plan" id="coach-current"><p class="muted">等待主教练赛前布置…</p></div></section>'+playbackControls();
}
let playback=null;
const playbackSpeed={classic:1,spatial:4};
// A bookmark is presentation state only. Never replay a liveNext command
// or send a local clock, score or decision back to the simulation.
function rememberCursor(){
 const b=playback;
 if(!b?.paint||!state?.live||b.revision!==state.revision||!state.live.frames[b.index])return;
 const {revision,index,elapsed,paused}=b;
 try{localStorage.setItem('spatial-cursor:'+state.id,JSON.stringify({revision,index,elapsed,paused,speed:playbackSpeed.spatial}))}catch{}
}
function restoreCursor(b){
 b.revision=state.revision;
 try{
  const cursor=JSON.parse(localStorage.getItem('spatial-cursor:'+state.id));
  if(cursor?.revision!==state.revision||!Number.isSafeInteger(cursor.index))return;
  const f=state.live.frames[cursor.index];
  if(!f||!Number.isFinite(cursor.elapsed)||cursor.elapsed<0||cursor.elapsed>=durationMs(f,true))return;
  b.index=cursor.index;b.elapsed=cursor.elapsed;b.paused=cursor.paused===true;
  if([.5,1,2,4,8,16].includes(cursor.speed))playbackSpeed.spatial=cursor.speed;
  if(b.paused)document.querySelector('[data-act=pause]').textContent='继续';
 }catch{}
}
window.addEventListener('pagehide',rememberCursor);
document.addEventListener('visibilitychange',()=>{if(document.hidden)rememberCursor()});
function stopPlayback(){if(playback){rememberCursor();playback.holdCleanup?.();cancelAnimationFrame(playback.raf)}playback=null}
function describe(f,e){
 if(!e)return (f.team?'对方':'我方')+'暂停';
 const name=state.live.names[e.p]??e.p??'';
 if(e.event==='shot')return name+' · '+e.subtype+(e.block?' 被封盖':e.made?' 命中 +'+e.points:' 未中');
 if(e.event==='ft')return name+' · 罚球 +'+e.points;
 return name+' '+(e.reason??({buzzer:'节末',to:e.steal?'被抢断':'失误',orb:'进攻篮板',drb:'防守篮板',foul:'犯规',offfoul:'进攻犯规'}[e.event]??'回合结束'));
}
const spots=[[405,180],[510,60],[572,300],[516,245],[553,143]];
const tactics={roll:'挡拆顺下',pop:'挡拆外弹',handoff:'手递手',offball:'无球掩护',post:'低位进攻',isolation:'持球单打',transition:'转换进攻'};
const defenses={double:'包夹',switch:'换防',switchAll:'全面换防',hedge:'延误回位',under:'绕下掩护',drop:'沉退',help:'协防',zone23:'2–3联防',press:'紧逼',stay:'原位盯防'};
function coachPlanMarkup(plans,names,label='主教练当前战术'){
 if(!plans?.some(Boolean))return '';
 const resolve=id=>names[id]??id??'自动';
 const line=(p,i)=>{
  if(!p)return '';
  const offense=({balanced:'均衡',perimeter:'外线',post:'低位',rim:'冲筐'})[p.emphasis]??p.emphasis??'均衡';
  const defense=(defenses[p.defense]??p.defense??'自动')+(p.doubleTarget?' · '+resolve(p.doubleTarget):'');
  const focus=tactics[p.playFocus]??(p.playFocus==='auto'?'自动选择':p.playFocus)??'自动选择';
  const review=p.reason?.match(/(?:试行建议|自主调整|效果较好|继续观察|自主安排) · .*?(?= · 专属羁绊|$)/)?.[0];
  const concise=review?(review.length>76?review.slice(0,76)+'…':review):p.reason?.startsWith('NPC ')?'自动按阵容与场面调整':p.reason?.split(' · ')[0];
  return '<div class="coach-current-plan"><strong>'+(['我方','对方'][i])+'</strong><span>进攻 '+esc(offense)+' · '+esc(focus)+'</span><span>防守 '+esc(defense)+'</span>'+(concise?'<small class="coach-review-cue">'+esc(concise)+'</small>':'')+'<details><summary>主控 '+esc(resolve(p.handler))+' ›</summary>'+(p.roles?.length?p.roles.map(r=>'<small>'+esc(resolve(r.id))+' · '+roleLabels.offense[r.offense-1]+' / '+roleLabels.defense[r.defense-1]+(r.attackPoints==null?'':' · 攻 '+r.attackPoints+' 守 '+r.defensePoints+(r.saving?' · 节省体力':''))+'</small>').join(''):'<small>场上：'+esc((p.lineup??[]).map(resolve).join('、'))+'</small>')+'<small>副控：'+esc(resolve(p.secondary))+' · 节奏 '+esc(p.pace===1?'快':p.pace===-1?'慢':'常规')+' · 篮板 '+esc(({crash:'冲抢',retreat:'退防',balanced:'均衡'})[p.crash]??p.crash??'均衡')+'</small>'+ (Object.keys(p.matchups??{}).length?'<small>防守对位：'+esc(Object.entries(p.matchups).map(([o,a])=>resolve(a)+' 防 '+resolve(o)).join('；'))+'</small>':'')+(p.reason?'<small>'+esc(p.reason)+'</small>':'')+'</details></div>';
 };
 return '<section class="coach-current"><b>'+esc(label)+'</b><div>'+plans.map(line).join('')+'</div></section>';
}
function traceLabel(line){const i=line.indexOf(':');if(i<0)return line;const key=line.slice(0,i),v=line.slice(i+1);return key+'：'+(key==='战术'?tactics[v]??v:key==='防守回应'?defenses[v]??v:state.live.names[v]??v);}
function animateFrame(f,t,b){
 if(b.frame!==f){
  const planKey=JSON.stringify(f.coachPlans??[]);if(b.planKey!==planKey){b.planKey=planKey;const panel=$('coach-current');if(panel){const opened=Array.from(panel.querySelectorAll('details'),d=>d.open);panel.innerHTML=coachPlanMarkup(f.coachPlans,state.live.names)||'<p class="muted">等待主教练布置…</p>';panel.querySelectorAll('details').forEach((d,i)=>d.open=!!opened[i]);}}
 }
 if(b.paint){
  b.frame=f;
  const sample=b.paint(f,b.elapsed);
  b.renderedIndex=b.index;
  const score=sample.frame?.score??f.score;
  if(b.lastSpatialScore&&score?.some((value,i)=>value>b.lastSpatialScore[i]))soundEffect('score');
  b.lastSpatialScore=score;
  b.sample=sample.frame;
  b.scored=sample.scored;
  if(sample.lineup)b.lineup=sample.lineup;
  updateLiveStatus(b);return;
 }
 const progress=Math.min(1,t);
 const e=f.events?.findLast(x=>x.event==='shot')??f.events?.find(x=>x.trace?.length)??f.events?.[0];
 const side=f.team,flip=x=>side?680-x:x,direction=side?-1:1;
 const lineup=f.lineup?.[side]??[],opposing=f.lineup?.[1-side]??[];
 const trace=e?.trace??[],hunter=trace.find(x=>x.startsWith('持球:'))?.slice(3)??e?.handler;
 const shooter=Math.max(0,lineup.indexOf(e?.p)),handler=Math.max(0,lineup.indexOf(hunter));
 const partnerId=e?.screener??trace.find(x=>x.startsWith('参与者:'))?.slice(4),partner=lineup.indexOf(partnerId);
 const receiver=lineup.indexOf(e?.receiver??e?.p),action=e?.tactic,shot=e?.event==='shot';
 const base=spots.map(x=>[...x]),play=base.map(x=>[...x]),finish=base.map(x=>[...x]);
 // Schematic positions are not tracking data; use the actual chosen play,
 // participant, defender, helper and receiver, not a fabricated outcome.
 if(partner>=0&&partner!==handler){
  const [hx,hy]=base[handler];
  if(['roll','pop','handoff','offball'].includes(action)){
   play[partner]=[Math.min(565,hx+38),Math.max(40,Math.min(318,hy+(hy<180?32:-32)))];
   finish[partner]=action==='roll'?[578,180]:action==='pop'?[466,70]:action==='offball'?[540,305]:[490,145];
  }else if(action==='post'){play[partner]=[565,205];finish[partner]=[576,195];}
 }
 if(action==='transition')for(let i=0;i<5;i++){play[i]=[base[i][0]+(i===handler?34:12),base[i][1]];finish[i]=play[i];}
 if(action==='isolation'){play[handler]=[Math.min(530,base[handler][0]+38),base[handler][1]];finish[handler]=play[handler];}
 if(shot){
  finish[shooter]=[({'三分':e.subtype.includes('底角')?597:423,'突破/篮下':596,'低位':574,'中距离':506})[e.type]??finish[shooter][0],e.subtype.includes('底角')?32:e.type==='三分'?126:e.type==='中距离'?191:185];
 }
 const lerp=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t],smooth=x=>{x=Math.min(1,Math.max(0,x));return x*x*(3-2*x)};
 const attackPoint=i=>progress<.23?base[i]:progress<.55?lerp(base[i],play[i],smooth((progress-.23)/.32)):lerp(play[i],finish[i],smooth((progress-.55)/.23));
 for(let i=0;i<10;i++){
  const j=i%5,defending=(i<5?0:1)!==side;
  let mark=j;
  if(defending&&progress>.42){
   if(opposing[j]===e?.helper)mark=handler;
   else if(opposing[j]===e?.def)mark=shot?shooter:handler;
   else if(opposing[j]===e?.switchFrom&&partner>=0)mark=partner;
   else if(opposing[j]===e?.switchTo)mark=handler;
  }
  const [px,py]=attackPoint(mark),distance=defending?(e?.contest==='强扰'?23:e?.contest==='空位'?58:39):0;
  const end=[flip(px)+(defending?direction*distance:0),py+(defending?(py<180?16:-16):0)];
  const start=b.previous[i]??[flip((defending?286:115)+j*29),51+j*62];
  const [x,y]=progress<.23?lerp(start,end,smooth(progress/.23)):end;
  if(f.lineup){
   if(b.frame!==f)$('dot'+i).firstElementChild.textContent=state.live.names[f.lineup[Math.floor(i/5)][j]];
   $('dot'+i).setAttribute('transform','translate('+x+' '+y+')');
   b.current[i]=[x,y];
  }
 }
 const h=b.current[side*5+handler],p=b.current[side*5+(receiver>=0?receiver:shooter)];
 if(h&&p&&f.lineup){
  const pass=receiver>=0&&receiver!==handler?smooth((progress-.55)/.18):0,flight=shot?smooth((progress-.77)/.17):0;
  const sx=h[0]+(p[0]-h[0])*pass+direction*13,sy=h[1]+(p[1]-h[1])*pass-10;
  $('ball').setAttribute('cx',sx+(flip(e?.made?626:606)-sx)*flight);
  $('ball').setAttribute('cy',sy+((e?.made?180:209)-sy)*flight-Math.min(64,sy*.6)*4*flight*(1-flight));
 }
 const stage=progress<.23?0:progress<.43?1:progress<.57?2:progress<.77?3:4;
 const stages=[trace.slice(0,2),trace.slice(2,4),trace.slice(4,6),trace.slice(6,8),trace.slice(7,9)];
 const tacticRead=$('tactic-read');
 if(tacticRead){const caption=trace.length?['推进','战术执行','防守回应','机会选择','出手'][stage]+' · '+stages[stage].map(traceLabel).join('　'):'';if(tacticRead.textContent!==caption)tacticRead.textContent=caption;}
 b.scored=progress>=.89||!f.before;
 if(b.scored&&f.before&&b.soundFrame!==f&&f.score.some((v,i)=>v>f.before[i])){b.soundFrame=f;soundEffect('score');}
 const score=b.scored?f.score:f.before;
 $('score-a').textContent=score[0];$('score-b').textContent=score[1];
 $('game-clock').textContent=clock({q:f.q,clock:f.start==null?f.clock:Math.round(f.start+(f.clock-f.start)*progress)}).replace('　',' ');
 b.frame=f;b.renderedIndex=b.index;b.lineup=f.lineup??b.lineup;updateLiveStatus(b);
 const actor=state.live.names[e?.handler]??state.live.names[e?.p];
 const caption=!f.lineup?describe(f):progress<.85?(side?'对方':'我方')+'进攻'+(actor?' · '+actor:''):
  (f.events??[]).map(event=>describe(f,event)).join('　')+(f.synergies?.length?'　'+pairingText(f.synergies,n=>state.live.names[n]??n):'');
 if($('call').textContent!==caption){
  $('call').textContent=caption;$('call').title=caption;$('call').scrollLeft=0;
 }
}
function orderStatus(){
 const b=playback;
 if(!b)return;
 const d=state.gmDirectives.find(d=>d.id===b.directive);
 const cancel=document.querySelector('[data-act=gmCancelAuto]');if(cancel)cancel.disabled=state.live.finished;
 const trigger=$('exp-directive');trigger.disabled=state.live.finished;trigger.value=b.directive;trigger.textContent=(b.directive!==state.directive||b.reissue?'待执行 · '+(d?.name??'教练指令'):state.live.tactical?(state.live.tactical.mode==='auto'?'战术 · 自动':'战术 · 手动'):(d?.name??'信任主教练'))+' ▾';trigger.setAttribute('aria-label','教练指令：'+(d?.name??'信任主教练'));
 $('order').textContent=state.live.finished?'最后一段 · 指令已截止':b.directive===state.directive&&!b.reissue?'已建议 · '+d.name:'待执行 · '+d.name+'（下一段开始）';
}
// Temporary short-video-style fast forward. Never alter the saved speed.
function bindCourtHold(b){
 const surface=$('exp-tracking')?.querySelector('svg')??$('floor');
 if(!surface)return;
 surface.classList.add('hold-speed-surface');surface.setAttribute('aria-label','比赛球场，长按临时快进');
 const badge=document.createElement('div');badge.className='hold-speed-badge';badge.hidden=true;
 surface.parentElement.append(badge);
 let pointer=null,timer=null,x=0,y=0;
 const stop=()=>{if(timer!==null)clearTimeout(timer);timer=null;b.holdFast=false;badge.hidden=true;pointer=null;};
 const down=e=>{
  if(e.button!==0||pointer!==null||b.paused||dialog.open)return;
  pointer=e.pointerId;x=e.clientX;y=e.clientY;
  try{surface.setPointerCapture(pointer)}catch{}
  timer=setTimeout(()=>{if(pointer!==null&&playback===b&&!b.paused&&!dialog.open){b.holdFast=true;badge.textContent='快进 '+holdMultiplier(b)+'×';badge.hidden=false;}},280);
 };
 const move=e=>{if(e.pointerId===pointer&&!b.holdFast&&Math.hypot(e.clientX-x,e.clientY-y)>12)stop()};
 const up=e=>{if(e.pointerId===pointer)stop()};
 const menu=e=>e.preventDefault();
 surface.addEventListener('pointerdown',down);surface.addEventListener('pointermove',move);
 for(const name of ['pointerup','pointercancel','lostpointercapture'])surface.addEventListener(name,up);
 surface.addEventListener('contextmenu',menu);window.addEventListener('blur',stop);
 b.holdCleanup=()=>{stop();surface.removeEventListener('pointerdown',down);surface.removeEventListener('pointermove',move);
  for(const name of ['pointerup','pointercancel','lostpointercapture'])surface.removeEventListener(name,up);
  surface.removeEventListener('contextmenu',menu);window.removeEventListener('blur',stop);badge.remove();};
}
const holdMultiplier=b=>Math.min(32,Math.max(8,playbackSpeed[b.mode]*3));
function startPlayback(){
 const b=playback={paused:false,last:null,elapsed:0,index:0,previous:[],current:[],directive:state.directive};
 b.mode=usesTracking()?'spatial':'classic';
 if(b.mode==='spatial')b.paint=createCourt($('exp-tracking'),{
  teams:['我的球队',state.opponent.name],name:id=>state.live.names[id]??id,live:true
 });
 if(b.paint)restoreCursor(b);
 $('speed').value=String(playbackSpeed[b.mode]);
 animateFrame(state.live.frames[b.index],0,b);
 bindCourtHold(b);orderStatus();b.raf=requestAnimationFrame(tick);
}
function tick(now){
 const b=playback;if(!b)return;
 const delta=Math.min(100,now-(b.last??now));
 b.last=now;
 if(b.paused||dialog.open||document.hidden){b.raf=requestAnimationFrame(tick);return}
 b.elapsed+=delta*(b.holdFast?holdMultiplier(b):playbackSpeed[b.mode]);
 const f=state.live.frames[b.index],duration=b.paint?durationMs(f,true):f.lineup&&f.events?.some(e=>e.trace?.length)?2400:durationMs(f,false);
 animateFrame(f,Math.min(1,b.elapsed/duration),b);
 if(b.elapsed>=duration){
  b.previous=b.current.slice();b.elapsed=b.paint?Math.max(0,b.elapsed-duration):0;b.index++;
  if(!b.paint){b.frame=null;b.scored=false}
  if(b.index>=state.live.frames.length){void advance(false);return}
 }
 b.raf=requestAnimationFrame(tick);
}
async function advance(fast){
 const b=playback;if(!b||busy)return;
 cancelAnimationFrame(b.raf);
 await action('liveNext',{fast,...(state.live.finished?{}:{directive:b.directive,reissueDirective:!!b.reissue})},true);
 if(playback!==b)return;
 b.index=0;b.elapsed=0;b.last=null;b.reissue=false;b.revision=state.revision;orderStatus();
 animateFrame(state.live.frames[0],0,b);
 b.raf=requestAnimationFrame(tick);
}
async function action(type,extra={},segment=false){
 if(busy)return;
 error(null);busy=true;
 const coachSlot=type==='refreshCoach'?state.coachOffer.findIndex(c=>c.id===extra.id):-1;
 const openDetails=coachSlot>=0?[...document.querySelectorAll('.coach-choice .coach-abilities')].map(d=>d.open):[];
 const swapping=type==='refreshOne',oldMatchCount=state.matches.length,wasStar=state.starRound;
 const previous=swapping?(state.postOffer??state.recruitOffer??state.offer).find(p=>p.id===extra.id):null;
 const slot=swapping?[...document.querySelectorAll('[data-act=refreshOne]')].findIndex(b=>b.dataset.id===extra.id):-1;
 try{
  state=await api('/api/expeditions/'+state.id+'/action',{type,revision:state.revision,...extra});
  if(state.matches.length>oldMatchCount)soundEffect(state.matches.at(-1).winner===0?'win':'loss');else if(type==='draft')soundEffect(wasStar?'legend':'pick');else if(['hireCoach','refreshCoach','refreshOne','refresh','postPick','postCard','conquestClaim','train'].includes(type))soundEffect('pick');
  if(!state.recruitOffer)deferred=false;
  if(type==='coachSkill'||type==='tacticalMode'||type==='cancelCoachSkill'){if(playback)playback.revision=state.revision;if(!state.gmDecisionAuto)document.querySelector('[data-act=gmCancelAuto]')?.remove();dockMeasure();return;}
  if(type==='gmCancelAuto'){
   if(playback)playback.revision=state.revision;
   document.querySelector('[data-act=gmCancelAuto]')?.remove();
   dockMeasure();return;
  }
  if(!segment||state.phase!=='live'||state.live.intermission||state.live.decision){
   render();
   if(coachSlot>=0){
    const cards=document.querySelectorAll('.coach-choice');
    cards.forEach((card,i)=>{if(i!==coachSlot&&openDetails[i])card.querySelector('.coach-abilities').open=true});
    cards[coachSlot].classList.add('redrawn');
    cards[coachSlot].focus({preventScroll:true});
    cards[coachSlot].scrollIntoView({block:'nearest'});
   }else if(swapping){
    const card=document.querySelectorAll('#exp-decision .exp-pick')[slot];
    if(card){
     lastSwap=[previous,(state.postOffer??state.recruitOffer??state.offer)[slot]];lastSwapRevision=state.revision;
     card.classList.add('redrawn');card.tabIndex=-1;card.focus({preventScroll:true});
     if(!card.classList.contains('draft-card'))card.insertAdjacentHTML('beforeend',button('对比换前换后','compareSwap','class="quiet swap-details"'));
    }
   }else window.scrollTo(0,0);
  }
 }catch(e){
  dialog.close();error(e);
  try{state=await api('/api/expeditions/'+state.id);render()}catch{stopPlayback()}
  if(playback){playback.paused=true;document.querySelector('[data-act=pause]').textContent='继续'}
 }finally{busy=false}
}
async function home({initial=false}={}){
 stopPlayback();document.body.classList.remove('compact-draft-page','compact-live-page');if(!initial)dialog.close();deferred=false;state=null;error(null);$('exp-heart-series').hidden=true;$('exp-heart-series').replaceChildren();$('exp-live-status').hidden=true;$('exp-live-status').replaceChildren();$('exp-run').hidden=true;$('exp-home').hidden=false;dockActions('home');
 $('template-picker').open=false;$('core-template').value='';corePreview();$('exp-saves').innerHTML='<small>正在读取存档…</small>';
 try{
  const {runs,unreadable,templates,poolOptions,challenges:availableChallenges}=await api('/api/expeditions');
  renderChallenges(availableChallenges);
  renderPools(poolOptions,templates);
  $('exp-saves').innerHTML=runs.map(r=>button(phaseName(r.phase)+(r.simulation==='spatial'?'':' · 旧版经典存档')+' · 第 '+r.round+' 关 '+(r.heartMode?' · '+r.hearts+'/'+(r.heartLimit??3)+' 心':'')+(r.challenge?' · '+(challenges.find(c=>c.id===r.challenge)?.label??r.challenge):'')+'　#'+r.seed,'resume','data-id="'+esc(r.id)+'"')).join('')+
   (unreadable?'<p>'+unreadable+' 份存档无法读取</p>':'')||'<small>暂无存档</small>';
 }catch(e){error(e)}
}
document.addEventListener('click',async e=>{
 const buttonEl=e.target.closest('button[data-act]');if(!buttonEl)return;
 const d=buttonEl.dataset,a=d.act;
 if(a==='close'){dialog.close();return}
 if(a==='pause'&&playback){playback.paused=!playback.paused;buttonEl.textContent=playback.paused?'继续':'暂停';rememberCursor();return}
 if(busy)return;
 if(a==='help')return show('玩法帮助',$('exp-help-template').innerHTML);
 if(a==='endExpedition')return home();
 if(a==='coachOfferDetail'){const c=state?.coachOffer?.find(x=>x.id===d.id);if(c){show(c.name,coachSkills(c));const details=$('exp-detail').querySelector('details');if(details)details.open=true;}return;}
 if(a==='hall')return showHall();
 if(a==='hallTab'&&['achievements','statistics','records'].includes(d.tab)){hallTab=d.tab;renderHall();return;}
 if(a==='hallScope'&&['regular','warmup','hidden','all'].includes(d.scope)){hallScope=d.scope;renderHall();return;}
 if(a==='hallMatch')return hallMatch(d.run,Number(d.index));
 if(a==='core'){
  const select=$('core-template');select.value=select.value===d.id?'':d.id;corePreview();return;
 }
 if(a==='resume'){
  busy=true;error(null);
  try{state=await api('/api/expeditions/'+d.id);render()}catch(err){error(err)}finally{busy=false}
  return;
 }
 if(a==='playerChart'){
  const source=d.source,rows=source==='opponent'?state.opponent?.players:source==='roster'?[...state.roster,...(state.guest?[state.guest]:[])]:['offer','postOffer','recruitOffer','eliminated','conquestOffer'].includes(source)?state[source]:null;
  const p=(Array.isArray(rows)?rows:rows?[rows]:[]).find(p=>p?.id===d.id);
  const back=source==='roster'&&!!$('exp-detail').querySelector('.team-management');
  if(p)return show((source==='opponent'?'对方 · ':source==='roster'?'我方 · ':'')+p.name+' · 球员详情',(back?button('返回球队管理','returnTeam','class="quiet"'):'')+'<div class="detail-player-head">'+avatar(p)+'<div><strong>'+esc(p.name)+'</strong><p>'+esc(p.positions.map(i=>positions[i]).join('/')+' · '+(p.season??''))+'</p>'+valueBadge(p)+(p.effortPool?'<small> · 攻防共用 '+p.effortPool+' 点</small>':'')+(p.mirrorRole?'<span class="brain">'+(p.mirrorRole==='clone'?'🕶 分身':'真身')+'</span>':'')+'</div></div>'+(source!=='opponent'&&lastSwapRevision===state.revision&&lastSwap?.[1]?.id===p.id?button('对比换前换后','compareSwap','class="quiet swap-details"'):'')+playerBio(p)+'<div class="skills">'+playerSkills(p)+'</div><p>控球 '+esc(matchAbility(p.handle).label)+'</p><div class="traits">'+badges(p)+'</div>'+(p.tacticalSkills?.length?'<section class="directive-group"><h4>球员自主技能（自动）</h4>'+p.tacticalSkills.map(x=>'<p><b>'+esc(x.name)+'</b> · '+esc(x.description)+' · 冷却 '+x.cooldown+' 球权</p>').join('')+'</section>':'')+rosterChartDetails(rosterChartData([p]),true)+(source==='opponent'?'':pairHint(p)));
  return;
 }
 if(a==='draftCharts')return show('阵容能力与位置配比',rosterChartDetails(rosterChartData(state.roster))+pairingMarkup(state.roster)+(state.challenge?challengeMarkup(state.challenge):'')+(state.story?storyMarkup(state.story):'')+(state.lastNotice?'<small>'+esc(state.lastNotice)+'</small>':''));
 if(a==='status'||a==='team'&&state.phase==='live')return liveRoster();
 if(a==='team')return team();
 if(a==='teamPanel')return selectTeamPanel(d.teamPanel);
 if(a==='returnTeam')return starterMenu(lineupConfig(),true);
 if(a==='opponent'){
  show(state.opponent.name,scoutPanel(state.scout)+choices(state.opponent.players,'','opponent')+state.opponent.replacements.map(r=>'<small>'+esc(r.from.name)+' → '+esc(r.to.name)+' · '+esc(r.reason)+'</small>').join(''));
  const report=$('exp-detail').querySelector('.scout-panel');if(report)report.open=true;
  return;
 }
 if(a==='history')return history();
 if(a==='replay')return replay(Number(d.index));
 if(a==='statTab'){
  const box=buttonEl.closest('.box-score');
  for(const toggle of box.querySelectorAll('[data-act=statTab]'))toggle.setAttribute('aria-pressed',String(toggle===buttonEl));
  for(const panel of box.querySelectorAll('[data-stat-panel]'))panel.hidden=panel.dataset.statPanel!==d.tab;
  return;
 }
 if(a==='lineupMenu')return lineupMenu();
 if(a==='saveStarters')return saveStarters();
 if(a==='resetRoles'){
  for(const role of setup.roles)Object.assign(role,role.defaults);
  renderStarterRows();return;
 }
 if(a==='lineupPreset')return action('decisionLineup',{strategy:d.strategy});
 if(a==='lineupSave'){
  const ids=[...$('exp-detail').querySelectorAll('[data-lineup-slot]')].map(e=>e.value);
  if(ids.length!==5||ids.some(x=>!x)||new Set(ids).size!==5){$('lineup-error').textContent='请为五个位置选择不同球员。';return;}
  return action('decisionLineup',{strategy:'manual',lineup:ids});
 }
 if(a==='directiveMenu')return directiveMenu(state.live?.tactical?'skills':directiveGroups.slice(1).some(g=>g.ids.includes(currentDirective())));
 if(a==='directiveCategory')return directiveMenu(d.advanced==='skills'?'skills':d.advanced==='1');
 if(a==='coachSkill'||a==='tacticalMode'||a==='cancelCoachSkill'){
  const b=playback;if(b)cancelAnimationFrame(b.raf);
  // Commit only the order/mode. Do not advance or replay the visible segment.
  await action(a,a==='coachSkill'?{id:d.id}:a==='tacticalMode'?{mode:d.mode}:{},true);
  if(b&&playback===b){b.last=null;orderStatus();rememberCursor();b.raf=requestAnimationFrame(tick);}
  if(dialog.open)directiveMenu();return;
 }
 if(a==='chooseDirective'){
  if(!state.gmDirectives.some(x=>x.id===d.directive))return;
  dialog.close();
  if(playback){playback.directive=d.directive;playback.reissue=true;orderStatus();return}
  if(state.phase==='ready')return action('directive',{directive:d.directive});
  if(state.phase==='live'&&state.live.intermission){periodDirective=d.directive;periodReissue=true;const el=$('exp-directive');el.value=d.directive;el.textContent=state.gmDirectives.find(x=>x.id===d.directive).name+' ▾';el.setAttribute('aria-label','教练指令：'+el.textContent);return}
  return;
 }
 if(a==='gmCancelAuto'){
  // Freeze only the visual playback while the revision is committed. Keep
  // the same frame, paused state, speed and locally queued directive.
  const b=playback;if(b)cancelAnimationFrame(b.raf);
  await action('gmCancelAuto');
  if(b&&playback===b){b.last=null;orderStatus();rememberCursor();b.raf=requestAnimationFrame(tick);}
  return;
 }
 if(a==='nextPeriod')return action('liveNext',{directive:currentDirective(),reissueDirective:periodReissue});
 if(a==='play'&&state.story&&!state.story.reply&&!state.series?.played)return show('赛前对话',storyMarkup(state.story,true));
 if(a==='startStory')return action('liveStart',{storyKey:d.key,storyChoice:d.choice});
 if(a==='storyReply'||a==='gmEventChoice')return action(a,{key:d.key,choice:d.choice});
 if(a==='protect')return show('选择保护对象',choices(state.roster.filter(p=>!p.temporary),'shield'));
 if(a==='revive')return show('复活球员',choices(state.eliminated,'restore'));
 if(a==='summonOpen')return show('S · 传奇征召','<p>从 '+esc(state.opponent.name)+' 随机签下一人</p><div class="actions">'+(state.roster.length>=(state.rosterLimit??12)?'<label>换下<select id="exp-release" required><option value="">请选择球员</option>'+state.roster.filter(p=>p.id!==state.shielded&&p.id!==state.boundGift).map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+' · '+p.valueScore+'</option>').join('')+'</select></label>':'')+button('使用征召卡','summon','class="primary"')+'</div>');
 if(a==='compareSwap')return show('刷新对比',comparison(...lastSwap,['换前','换后']));
 if(['postPick','recruit','restore','conquestClaim'].includes(a))return compareSigning(a,d.id);
 if(a==='compareOut')return compareSigning(transfer.mode,transfer.id,d.id);
 if(a==='signDirect'||a==='signReplace')return action(transfer.mode,{id:transfer.id,release:a==='signReplace'?transfer.release:null});
 if(a==='defer'){deferred=true;render();return}
 if(a==='recruitOpen'&&state.recruitOffer){deferred=false;render();return}
 if(a==='finish')return advance(true);
 const extra={};if(d.id)extra.id=d.id;if(d.scout)extra.useScout=true;if(d.card)extra.card=d.card;
 if(a==='summon'){
  extra.release=$('exp-release')?.value||null;
  if(state.roster.length>=(state.rosterLimit??12)&&!extra.release){
   const field=$('exp-release');field.required=true;field.reportValidity();field.focus();return;
  }
 }
 await action(a==='play'?'liveStart':a,extra);
});
document.addEventListener('click',e=>{
 const b=e.target.closest('.starter-setup [data-core-auto]');if(!b||busy)return;
 const rec=state.teamCores.recommended,panel=b.closest('.core-picker');
 const fields=panel.querySelectorAll('[data-core-role]');
 [rec.primary[0],rec.primary[1],rec.auxiliary].forEach((id,i)=>{fields[i].value=id??''});
 panel.querySelector('.core-error').hidden=true;
 setup.automatic=true;coreDraftStatus();
});
function adjustPoints(target){
 const row=target.closest('[data-starter]'),role=setup.roles.find(r=>r.id===row.dataset.starter);
 const key=target.dataset.points,other=key==='attackPoints'?'defensePoints':'attackPoints';
 role[key]=Number(target.value);
 role[other]=Math.min(role[other],role.pool-role[key]);
 for(const input of row.querySelectorAll('[data-points]')){
  input.value=role[input.dataset.points];
  input.closest('label').querySelector('b').textContent=input.value;
 }
 row.querySelector('.point-allocation small b').textContent=role.pool-role.attackPoints-role.defensePoints;
}
document.addEventListener('input',e=>{if(e.target.dataset.points)adjustPoints(e.target)});
document.addEventListener('change',e=>{
 const target=e.target;
 if(target.dataset.points){adjustPoints(target);return}

 if(target.closest('.starter-setup')){
  if(target.id==='starter-strategy'){
   setup.strategy=target.value;
   if(target.value!=='manual')setup.lineup=[...state.openingLineup.presets[target.value]];
   renderStarterRows();
  }else if(target.hasAttribute('data-lineup-slot')){
   const i=Number(target.dataset.lineupSlot),other=setup.lineup.indexOf(target.value);
   if(other>=0&&other!==i&&lineupConfig().players.find(p=>p.id===setup.lineup[i]).positions.includes(other))setup.lineup[other]=setup.lineup[i];
   setup.lineup[i]=target.value;setup.strategy='manual';renderStarterRows();
  }else if(target.dataset.roleAxis){
   const role=setup.roles.find(r=>r.id===target.closest('[data-starter]').dataset.starter);
   role[target.dataset.roleAxis]=Number(target.value);
  }else if(target.dataset.coreRole){
   setup.automatic=false;
   const panel=target.closest('.core-picker');
   panel.querySelector('.core-error').hidden=true;
   coreDraftStatus();
  }
  return;
 }
 if(e.target.id==='exp-challenge')return challengePreview();
 if(e.target.id==='exp-player-pool')return refreshPool();
 if(e.target.id==='core-template')return corePreview();
 if(e.target.id==='speed'&&playback)playbackSpeed[playback.mode]=Number(e.target.value);

});
$('exp-new').addEventListener('click',async()=>{
 if(busy)return;busy=true;error(null);
 try{
  const raw=$('exp-seed').value;
  state=await api('/api/expeditions',{legendStories:true,gmDecisionMode:$('exp-gm-events').checked?'interactive':'off',difficulty:$('difficulty').value,simulation:'spatial',seriesFormat:$('exp-series-format').value,conquestEnabled:$('exp-conquest').checked,opponentBoostEnabled:$('exp-opponent-boost').checked,poolPreset:$('exp-player-pool').value,challenge:$('exp-challenge').value,template:$('exp-challenge').value==='no-superstar'?null:$('core-template').value||null,...(raw?{seed:Number(raw)}:{})});render();
 }catch(e){error(e)}finally{busy=false}
});
$('exp-home-btn').addEventListener('click',()=>{if(!busy)void home()});
window.arenaPageBack=()=>{if(busy)return true;if(!$('exp-run').hidden){$('exp-home-btn').click();return true}return false;};
installAvatarFallback();
try{
 const c=await api('/api/catalog');catalog=new Map(c.players.map(p=>[p.id,p]));
 byCanonical=new Map(c.players.filter(p=>p.canonicalId).map(p=>[p.canonicalId,p]));
}catch(e){error(e)}
await home({initial:true});
if(location.hash==='#achievements'){window.history.replaceState(null,'',location.pathname+location.search);await showHall();}
