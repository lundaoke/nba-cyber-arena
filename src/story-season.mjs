// Scenario setup and coach decisions only. The shared engine owns all play.
import {gameMvp} from './mode-awards.mjs';
import {createEngine} from './engine.mjs';
import {advanceGame} from './simulate.mjs';
import {validatePlan} from './coach.mjs';
import {leadRisk} from './spatial-scenario.mjs';

export const stories={
 farewell:{codes:['LAL','UTA'],title:'最后一舞 · 科比告别战'},
 '2016':{codes:['CLE','GSW'],title:'骑勇对决',series:true},
 '2026':{codes:['NYK','SAS'],title:'纽约与圣安东尼奥',series:true},
 '2011':{codes:['DAL11','MIA11'],title:'末节追击 · 2011 总决赛 G2',clock:434,score:[73,88]},
 '2013':{codes:['MIA13','SAS13'],title:'最后一投 · 2013 总决赛 G6',clock:19.4,score:[92,95]}
};
const names={LAL:'湖人',UTA:'爵士',CLE:'骑士',GSW:'勇士',NYK:'尼克斯',SAS:'马刺',
 DAL11:'小牛',MIA11:'热火',MIA13:'热火',SAS13:'马刺'};
const stars={LAL:'Kobe',GSW:'Curry',CLE:'LeBron',NYK:'jalen_brunson',SAS:'victor_wembanyama',
 DAL11:'Dirk',MIA11:'Dwyane Wade',MIA13:'LeBron',SAS13:'Duncan'};
const plans={
 trust:['交给主教练','根据阵容、体力和对手最近的防守调整。'],
 star:['核心持球','拉开强侧，增加核心单打。面对包夹时需要及时出球。'],
 curl:['无球接应','通过无球掩护让后卫分担核心的持球压力。'],
 handoff:['高位手递手','让后卫在高位接应科比，近距离交球后转身掩护。遇到换防可改打错位。'],
 inside:['挡拆打内线','掩护后争取顺下，换到小个时优先利用错位。'],
 three:['争取三分','拉开两翼并争抢前板，代价是退防人数减少。'],
 safe:['稳住球权','放慢节奏，组织者接应，减少冒险。'],
 press:['紧逼抢断','提高压迫强度，防守消耗增加，失位会露出空当。'],
 trap:['包夹核心','夹击对方主要得分手，弱侧可能出现空位。'],
 rest:['保护核心','给替补更多时间，留力决胜阶段。'],
 glass:['保护篮板','保留大个子并沉退护筐，外线换防能力下降。'],
 switch:['换防守三分','外线换防并控制转换，可能让对手在篮下形成错位。']
};
const named=(list,n)=>list.find(p=>p.n===n);
const farewellOrders={
 star:['科比持球单打','科比从弧顶持球，拉开突破空间，内线冲抢前板。持球消耗较大，失手后要防快攻。'],
 curl:['无球掩护','组织后卫运球，利用前场掩护给科比找接球投篮。爵士连续换防时，外线空间会变小。'],
 handoff:['高位手递手','科比绕到持球人身边接应，借交球挡住追防人。换防或夹击时仍需及时传出。']
};
const valid=(value,msg)=>{if(!value)throw Error(msg)};
function optionsFor(s,g){
 const team=g.codes[0],a=g.snapshot?.s,score=a?.score??g.startScore;
 const energy=a?.energy[0][g.teams[0].findIndex(p=>p.n===stars[team])]??100;
 const last=a?.q>=4&&a.clock<=120||s.chapter==='2013';
 const keys=s.chapter==='2013'?(team==='MIA13'?['three','curl','star','glass']:['switch','glass','trap','press']):
  s.chapter==='farewell'?['star','curl','handoff',last?'three':'rest',score[0]<score[1]?'press':'safe','inside']:
  ['inside','star','three',score[0]>=score[1]?'safe':'press',energy<58&&!last?'rest':'switch','trap'];
 return ['trust',...keys].map(id=>{
  const [label,detail]=s.chapter==='farewell'?farewellOrders[id]??plans[id]:plans[id];
  return {id,label,detail};
 });
}
function seedFor(seed,k){return ((seed-1+Math.imul(2654435761,k)>>>0)%0xffffffff)+1}

export function storyGame(s,deck){
 const config=stories[s.chapter],codes=[s.side,config.codes.find(c=>c!==s.side)];
 const index=config.series?s.reports.length:0,events=[];
 const rally=s.chapter==='2016'&&s.wins.GSW===3&&s.wins.CLE===1;
 if(rally)events.push('勇士 3 比 1 领先，本场格林停赛。詹姆斯和欧文本场强化，赛后恢复。');
 if(s.chapter==='2026'){
  events.push('故事规则 · 马刺领先后传控压力上升，放慢节奏或暂停调整可以缓解。');
  if(index>=5)events.push('模拟延伸 · 两队沿用第五场出场名单。');
 }
 if(config.clock)events.push('从历史比分接手，技术统计只计算接手后的表现。体力和剩余暂停为情境估计。');
 const teams=codes.map(code=>{
  const {cards,lineups}=deck[code];
  const ids=[...lineups[Math.min(index,lineups.length-1)]];
  if(code==='GSW'&&index===4&&!rally){
   if(!ids.includes('draymond_green'))ids.splice(3,0,'draymond_green');
   events.push('未触发 3 比 1，格林本场可以出战。');
  }
  return ids.filter(n=>!(rally&&n==='draymond_green')).map(n=>{
   const card=structuredClone(named(cards,n));
   valid(card,'历史阵容缺少 '+n);
   if(rally&&code==='CLE'&&['LeBron','kyrie_irving'].includes(n)){
    card.r=card.r.map(x=>Math.min(100,x+5));
    card.handle=Math.min(100,card.handle+4);card.pass=Math.min(100,card.pass+3);
   }
   return card;
  });
 });
 const score=codes.map(code=>config.score?.[config.codes.indexOf(code)]??0);
 const scenario=config.clock?{start:{clock:config.clock,score,ball:codes.indexOf(config.codes[0])}}:
   s.chapter==='2026'?{pressureTeam:codes.indexOf('SAS')}:null;
 const game={teams,codes,events,scenario,seed:seedFor(s.seed,s.reports.length),title:config.title+
  (config.series?' · 第 '+(index+1)+' 场':''),offset:0,snapshot:null,result:null,choice:'trust',startScore:score};
 if(config.clock)game.energy=Object.fromEntries(teams.flatMap(t=>t.map((p,i)=>[p.n,i<5?57:77])));
 return game;
}

// A featured wing and an organizer use the frontcourt for screens and
// second chances. More size costs perimeter spacing and transition defense.
function farewellUnit(eligible,star,energy,box){
 const other=eligible.filter(p=>p!==star);
 const readiness=p=>energy(p)-(box(p).pf>=5?25:0);
 const ranked=(pool,score)=>pool.sort((a,b)=>score(b)-score(a));
 const guard=ranked(other.filter(p=>p.pos.includes(0)),p=>p.pass+.12*readiness(p))[0];
 const bigs=ranked(other.filter(p=>p!==guard&&p.pos.some(k=>k>=3)),
  p=>p.reb+p.d[2]+.65*readiness(p));
 return guard&&bigs.length>=3?[guard,star,...bigs.slice(0,3)]:null;
}

// Utah reacts to the latest possessions. Trapping a hot scorer gives up
// open teammates, so stop sending two when the supporting cast converts.
function jazzCoverage(view,threat,concern,late,margin){
 const plays=view.recent.filter(r=>r.team!==view.side&&r.events);
 const baskets=plays.flatMap(r=>r.events).filter(e=>e.event==='shot'&&e.made);
 const scorer=baskets.filter(e=>e.p===threat.n).length;
 const screens=plays.filter(r=>r.events.some(e=>e.event==='call'&&['offball','handoff'].includes(e.action)));
 if(concern&&scorer>=2&&baskets.length-scorer<2)return 'double';
 if(late&&margin<=-5)return 'press';
 return screens.length>=2||late&&margin>=3?'switchAll':'drop';
}
function storyCoach(g,t){
 return view=>{
  const code=g.codes[t],opp=g.codes[1-t],order=t?'trust':g.choice;
  const eligible=view.ownRoster.filter(p=>view.eligibleOwnNames.includes(p.n));
  const margin=view.score[t]-view.score[1-t],late=view.quarter>=4&&view.clock<=120;
  const star=named(eligible,stars[code]),idx=p=>view.ownRoster.indexOf(p);
  const energy=p=>view.ownEnergy[idx(p)],box=p=>view.ownStats[idx(p)];
  const last=view.recent.filter(r=>!r.event&&r.team===t);
  const trapped=last.filter(r=>r.events.some(e=>e.event==='double'&&e.p===star?.n)).length>=2;
  const losingBall=last.filter(r=>r.events.some(e=>['to','violation'].includes(e.event))).length>=2;
  const threat=named(view.opponentStats,stars[opp])??[...view.opponentStats].sort((a,b)=>b.pts-a.pts)[0];
  const concern=threat.pts>=14&&threat.pts>=.38*view.score[1-t];
  const rest=star&&eligible.length>5&&!late&&(order==='rest'||energy(star)<28||box(star).pf>=5&&view.quarter<4);
  const automaticStyle=late&&margin<=-3?'three':losingBall?'safe':
    trapped?'curl':code==='LAL'?'star':code==='GSW'?'curl':code==='SAS'||code==='CLE'?'inside':'trust';
  // Requests about defense or rotation should not silently reset the
  // offensive playbook. The coach still chooses offense from the situation.
  const style=['star','curl','handoff','inside','three','safe'].includes(order)?order:automaticStyle;
  const protect=order==='glass';
  const line=[];
  for(let k=0;k<5;k++){
   const score=p=>{
    const skill=Math.max(...p.r)+p.d[0]*.24+p.d[2]*.21+p.pass*.19;
    const starter=idx(p)===k?16:idx(p)<5?6:0;
    const role=style==='three'?p.r[2]*.24:protect?p.reb*.35:0;
    return skill+starter+role+(p.pos.includes(k)?28:0)+energy(p)*(late?.19:.49)
     +(p===star?rest?-110:45:0)-(box(p).pf>=5&&!late?18:0);
   };
   line.push(eligible.filter(p=>!line.includes(p)).sort((a,b)=>score(b)-score(a))[0]);
  }
  const active=star&&line.includes(star);
  const featured=active&&['star','curl','three','handoff'].includes(style);
  const featureSet=active&&code==='LAL'&&['star','curl','handoff'].includes(order);
  const unit=featureSet&&farewellUnit(eligible,star,energy,box);
  if(unit)line.splice(0,5,...unit);
  const skill=p=>p.handle+p.pass;
  const ball=[...line].sort((a,b)=>skill(b)-skill(a));
  const isolating=active&&style==='star';
  const handler=isolating?star:unit?unit[0]:featured?ball.find(p=>p!==star):ball[0];
  if(isolating){const j=line.indexOf(star);[line[0],line[j]]=[star,line[0]]}
  const playerTactics={};
  if(featured&&code==='LAL')for(const p of line)if(p!==star)
   playerTactics[p.n]={role:p.r[2]>=78?'spacer':'balanced',usage:p===handler?'normal':'low'};
  if(active)playerTactics[star.n]={role:isolating?'organize':star.r[2]>=80?'spacer':'cutter',usage:'high'};
  const green=named(line,'draymond_green');
  if(green)playerTactics[green.n]={role:'organize',usage:'normal'};
  const primary=green&&style==='curl'&&green!==star?green:handler;
  const defense=code==='UTA'?jazzCoverage(view,threat,concern,late,margin):
    order==='press'?'press':protect?'drop':order==='switch'?'switchAll':
    order==='trap'||order==='trust'&&concern&&!trapped?'double':
    code==='GSW'||late&&margin>=3?'switchAll':'stay';
  const playFocus=isolating?'isolation':style==='handoff'?'handoff':style==='three'||style==='curl'?'offball':
    style==='inside'||style==='safe'?'roll':'auto';
  const plan={lineup:line.map(p=>p.n),handler:primary.n,secondary:unit?line[1].n:ball.find(p=>p!==primary).n,
   emphasis:style==='three'||style==='curl'||style==='handoff'?'perimeter':style==='inside'||featureSet&&isolating?'rim':'balanced',
   pace:style==='safe'?-1:style==='three'||late&&margin<0||isolating||featureSet?1:0,
   crash:style==='three'||protect||featureSet?'crash':margin>7?'retreat':'balanced',
   defense,...(defense==='double'?{doubleTarget:threat.n}:{}),lateFoul:late&&margin<0&&view.clock<36,
   timeoutRun:10,timeoutDeficit:18,timeoutCooldown:180,playFocus,playerTactics,
   reason:(order!=='trust'?'总经理建议：'+plans[order][0]+' · ':'')+(rest?'核心轮休':plans[style][0])+(unit?(isolating?' · 拉开冲抢':' · 掩护冲抢'):'')+' · '+(primary.cn??primary.n)+'持球 · '+
    ({switchAll:'无限换防',press:'全场紧逼',stay:'盯人',double:'包夹主攻手',drop:'沉退'})[defense]};
  return validatePlan(plan,view);
 };
}
function timeoutBudget(a){
 if(!a)return 0;
 if(a.q>4)return Math.max(0,2-a.otTimeouts[0]);
 return Math.max(0,Math.min(7-a.timeouts[0],a.q===4?4-a.q4Timeouts[0]:7,
   a.q===4&&a.clock<=180?2-a.lateTimeouts[0]:7));
}
function makeEngine(g){return createEngine(g.teams,{}, {simulation:'spatial',scenario:g.scenario})}
function open(s,deck){
 s.phase='live';s.game=storyGame(s,deck);
 const g=s.game,G=makeEngine(g);
 const a=G.start(G.make(g.seed,g.energy));
 if(g.scenario?.start){
  a.timeouts=[5,5];a.q4Timeouts=[1,1];
  if(s.chapter==='2013'){
   a.qf=g.codes.map(c=>c==='MIA13'?6:4);
   a.lateF=g.codes.map(c=>c==='MIA13'?2:0);
   a.timeouts=g.codes.map(c=>c==='MIA13'?7:6);
  }
 }
 g.snapshot={s:a,before:g.startScore,pending:'opening'};
}
export function newStory(chapter,seed,deck){
 valid(Object.hasOwn(stories,chapter),'不存在的故事');
 valid(Number.isSafeInteger(seed)&&seed>0&&seed<=0xffffffff,'种子需要是有效正整数');
 const s={schema:1,chapter,phase:'choose',revision:0,seed,side:null,easter:false,reports:[],
  wins:Object.fromEntries(stories[chapter].codes.map(code=>[code,0])),game:null};
 if(chapter==='farewell'){s.side='LAL';open(s,deck)}
 return s;
}
export async function storyAction(s,a,deck){
 valid(s&&s.schema===1&&a.revision===s.revision,'存档已更新，请重新打开故事');
 const cfg=stories[s.chapter],g=s.game;
 if(a.type==='choose'){
  valid(s.phase==='choose'&&cfg.codes.includes(a.side),'请选择本场可用球队');
  s.side=a.side;open(s,deck);
 }else if(a.type==='advance'){
  valid(s.phase==='live'&&optionsFor(s,g).some(o=>o.id===a.choice),'请选择有效建议');
  const snap=g.snapshot,state=snap.s;
  const changed=a.choice!==g.choice;
  const offset=state.history.length;
  if(a.timeout){
   valid(timeoutBudget(state)&&state.history.length&&state.dead&&snap.pending!=='period-break'&&
     makeEngine(g).timeout(state,0,'主动暂停'),'当前不能叫暂停');
   snap.pending='team-timeout-0';
   (snap.lastTimeout??=[null,null])[0]={q:state.q,clock:state.clock};
  }
  g.choice=a.choice;g.offset=offset;
  const step=await advanceGame({teams:g.teams,seed:g.seed,simulation:'spatial',
   coaches:[storyCoach(g,0),storyCoach(g,1)]},snap,
   {scenario:g.scenario,interactive:true,changed,finishPeriod:!!a.fast,segmentLength:12});
  if(step.snapshot)g.snapshot=step.snapshot;
  else{
   g.result=step.result;g.snapshot=null;
   const result=g.result,kobe=named(result.stats[0],'Kobe')?.pts??null;
   const won=result.winner===0;
   if(cfg.series)s.wins[g.codes[result.winner]]++;
   if(s.chapter==='farewell'&&won&&kobe>=60)s.easter=true;
   g.endEnergy=state.energy;
   s.phase='report';
   s.reports.push({id:s.reports.length,title:g.title,teams:g.codes.map(c=>names[c]),
    score:result.score,kobe,won,events:g.events,seed:g.seed,mvp:gameMvp({result,teams:g.teams}),mvpScope:cfg.clock?'segment':'game'});
  }
 }else if(a.type==='continue'){
  valid(s.phase==='report'&&cfg.series,'当前不能进入下一场');
  if(Object.values(s.wins).includes(4))s.phase='champion';
  else open(s,deck);
 }else if(a.type==='retry'){
  valid(!cfg.series&&s.phase==='report','当前不能重试');
  open(s,deck);
 }else throw Error('未知故事操作');
 s.revision++;
 return s;
}
function context(s,g){
 const a=g.snapshot?.s;
 if(!a)return '比赛已结束，回看每次调整和场上执行。';
 const observations=[];
 if(s.chapter==='farewell'){
  const row=named(a.stats[0],'Kobe');
  observations.push('科比还差 '+Math.max(0,60-row.pts)+' 分达标，湖人还需取胜');
 }
 if(g.scenario?.pressureTeam!=null){
  const side=g.scenario.pressureTeam;
  observations.push(leadRisk(a,side,g.snapshot.plans?.[side]?.pace)>1?'马刺带着领先优势，传控失误风险上升':'马刺未领先，传控压力正常');
 }
 const last=a.history.slice(-8).filter(h=>h.team===0&&h.events);
 const lost=last.filter(h=>h.events.some(e=>e.event==='to'||e.event==='violation')).length;
 const traps=last.filter(h=>h.events.some(e=>e.event==='double')).length;
 if(traps)observations.push('最近遭遇 '+traps+' 次包夹，可尝试无球接应');
 if(lost>1)observations.push('最近 '+last.length+' 次进攻有 '+lost+' 次失误，注意保护球');
 if(a.q>=4&&a.clock<=30&&a.score[0]-a.score[1]===3)observations.push('领先三分，换防外线与保住后场板需要取舍');
 if(!observations.length)observations.push(a.score[0]<a.score[1]?'落后时可提速追分，注意体力':'观察对位，选择下一段节奏');
 return observations.join('。');
}
function objective(s,g,a){
 const score=a.score,retirement=s.chapter==='farewell',series=stories[s.chapter].series;
 const kobe=retirement?named(a.stats[0],'Kobe')?.pts??0:null;
 const own=names[g.codes[0]],away=names[g.codes[1]],finished=!!g.result;
 const won=finished&&g.result.winner===0;
 return {title:retirement?'最后一舞':series?'争夺总冠军':(g.startScore[0]<g.startScore[1]?'逆转挑战':'守住领先'),
  text:retirement?'科比至少60分，且湖人赢球':series?own+'率先取得4胜':own+(g.startScore[0]<g.startScore[1]?'逆转':'击败')+away+'赢下比赛',
  progress:retirement?'科比 '+kobe+'/60 分':series?'系列赛 '+s.wins[g.codes[0]]+' : '+s.wins[g.codes[1]]:'历史起点 '+g.startScore.join(' : '),
  success:finished?(retirement?won&&kobe>=60:series?Object.values(s.wins).includes(4)?s.wins[g.codes[0]]===4:null:won):null,
  matchWon:finished?won:null};
}
export function storyView(s,full=false){
 const g=s.game;
 const {revision,seed,phase,chapter,side,easter,wins,reports}=s;
 const view={revision,seed,phase,chapter,side:chapter==='farewell'?null:side,easter,wins,reports,game:null};
 if(!g)return view;
 const snap=g.snapshot,a=snap?.s??g.result;
 const log=a.history??[],time=timeoutBudget(snap?.s);
 const players=a.stats.map((t,k)=>t.map((p,i)=>({
  id:p.n,name:g.teams[k][i].cn??p.n,pts:p.pts,reb:p.orb+p.drb,ast:p.ast,pf:p.pf,
  fga:p.fga,fgm:p.fgm,seconds:a.seconds[k][i],
  energy:Math.round((a.energy??g.endEnergy)[k][i])
 })));
 view.game={title:g.title,teams:g.codes.map(code=>names[code]),players,
  names:Object.fromEntries(players.flat().map(p=>[p.id,p.name])),events:g.events,seed:g.seed,
  q:a.q??a.quarters.at(-1).quarter,clock:a.clock??0,score:a.score,timeoutsLeft:time,
  canTimeout:!!(time&&log.length&&a.dead&&snap.pending!=='period-break'),
  plan:(snap?.plans??a.decisions?.at(-1)?.plans)?.[0]?.reason??'赛前布置',
  coachPlans:snap?.plans??a.decisions?.at(-1)?.plans??[],
  decisions:(snap?.actions??a.decisions??[]).map(d=>({quarter:d.quarter,clock:d.clock,score:d.score,reason:d.reason,plans:d.plans})),
  objective:objective(s,g,a),choice:g.choice,checkpoint:snap?.pending??null,
  context:context(s,g),options:snap?optionsFor(s,g):[],
  segment:{simulation:'spatial',history:full?log:log.slice(g.offset)},quarters:snap?.quarters??a.quarters??[]};
 return view;
}
