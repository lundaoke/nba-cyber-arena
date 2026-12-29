// The player manages a career. Games are owned by the shared engine.
// Years always mean the year in which the NBA season ends.
import {gameMvp} from './mode-awards.mjs';
import {playGame} from './simulate.mjs';
import {seasonLeague} from './career-league.mjs';
import {schedule,standings,processResult,roundNames} from './career-competition.mjs';
import {validatePlan} from './coach.mjs';
import {canCallPlays,authorizedBook} from './playbook.mjs';
import {newGrowth,growthOffers,signOffer,beginSeason,growthOptions,applyGrowth,careerCard} from './career-growth.mjs';

const check=(ok,message)=>{if(!ok)throw Error(message)};
const clamp=(n,low=0,high=100)=>Math.min(high,Math.max(low,n));
const option=(id,label,detail)=>({id,label,detail});
const round=n=>Math.round(n*10)/10;
const mean=(rows,key)=>rows.length?round(rows.reduce((s,p)=>s+p[key],0)/rows.length):null;
function random(s){
 let x=s.random;x^=x<<13;x^=x>>>17;x^=x<<5;s.random=x>>>0;
 return s.random/4294967296;
}
function record(s,note){
 s.note=note;
 s.log.push(s.yearEnd+' · '+note);
}
const phases={
 2004:['家乡的状元','球队愿意把球交给新人。多拍广告能扩大影响，额外合练能让队友更快熟悉你的传球。'],
 2005:['季后赛门槛','赛程进入冲刺期。是继续扛起得分，还是给队友更多磨合机会？'],
 2006:['第一次站上大舞台','录像室里摆着下一轮对手的防守剪辑。决定由谁先发起进攻。'],
 2007:['冲出东部','马刺的内线防守和底特律的对抗都将考验你的进攻。这个赛季能从东部突围吗？'],
 2008:['重组后的更衣室','赛季中段阵容变动。队友需要找到新的接应位置。'],
 2009:['聚光灯','联盟在讨论你的个人奖项，球队更担心关键时刻的进攻停滞。'],
 2010:['合同年','家乡球迷关心你的未来。选择本赛季最后阶段的备战方式。'],
 2011:['重新分工','重新安排谁持球、谁空切。面对收缩防守时，强攻和转移都需要支援。'],
 2012:['低位教室','内线脚步训练可以换来新的终结选择，但会占用夏天的恢复时间。'],
 2013:['卫冕压力','越到关键时刻，越需要判断什么时候出球，什么时候自己攻。'],
 2014:['面对转移球','对手靠传切拉动整条防线。你要带动队友轮转还是专注自己的投篮？'],
 2015:['阵容的代价','队友的负荷加重。你需要决定自己多扛多少。'],
 2016:['追赶新王朝','对方的远投和换防逼你选择新的攻击方向。是追着投三分，还是打到篮下？'],
 2017:['超级球队','争冠对手有了更多进攻武器。你能否在防守和进攻之间找到平衡？'],
 2018:['一个人的持球压力','赛季很长，合同很快到期。如何分配有限的力量？'],
 2019:['新的训练计划','年龄开始影响第一步。选择保持对抗还是把更多进攻交给外线。'],
 2020:['封闭赛场','漫长休赛后进入园区。配合、节奏和恢复速度变得重要。'],
 2021:['缩短的休赛期','短暂的休息之后又是密集赛程。体能团队建议减少额外的商业活动。'],
 2022:['适应新位置','当球队需要小阵容时，你可以更多参与篮板，也可以把精力留给进攻。'],
 2023:['得分里程碑','媒体在回顾生涯总得分。你可以录制访谈，也可以关掉手机继续训练。'],
 2024:['两条战线','赛季中锦标赛带来新的关注，常规赛的负荷还在上升。'],
 2025:['下一代','年轻队员在争取机会。给他们多一些球权，或用熟练的低位脚步控制比赛。'],
 2026:['最后一季','这是本篇三队生涯的最后一年。选择最后一次备战方式，给自己的版本留下结局。']
};
function chapters(s){
 const {yearEnd:y,club,flags}=s;
 if(y===2007&&s.titles)return ['再战强敌','冠军经历改变了期待。准备面对新赛季的挑战。'];
 if(y===2011&&club==='MIA')return ['迈阿密的决定','跟韦德、波什一起打球，需要重新分配持球权。你可以牺牲个人机会，争取更快磨合。'];
 if(y===2011&&flags.homeCrown)return ['家乡已经圆梦','提前为克利夫兰赢下冠军，你的合同选择和球迷期待都改变了。'];
 if(y===2015&&flags.returned)return ['回到克利夫兰','与欧文、乐福合作，夺回家乡的信任。兑现承诺需要新的比赛方式。'];
 if(y===2016&&flags.returned&&!flags.homeCrown)return ['克利夫兰的救赎','这一次，你能为家乡赢下承诺中的冠军吗？'];
 if(y===2019&&club==='LAL')return ['西行洛杉矶','签约湖人后你要融入年轻阵容，重新选择以哪种方式带队。'];
 if(y===2020&&club==='LAL')return ['园区的双核','和戴维斯分担攻防压力，保留体力用于攻坚，还是更多参与挡拆？'];
 if(y===2025&&club==='LAL')return ['父子同队','与布朗尼同在一支球队。向年轻队友传授经验，还是把时间留给个人训练？'];
 return phases[y];
}
export function newCareer(seed){
 check(Number.isSafeInteger(seed)&&seed>0&&seed<=0xffffffff,'种子须为正整数');
 return {schema:1,revision:0,phase:'contract',club:'CLE',seed,random:seed,yearEnd:2004,
  growth:newGrowth(),titles:0,chemistry:50,flags:{homeCrown:false,miami:false,returned:false},
  actionsLeft:0,last:null,history:[],log:[],note:'2003 年选秀，克利夫兰选中了你。',games:[],series:null,opponent:null};
}
export function eligibleClubs(s){
 const list=new Set([s.club,'CLE']);
 if(s.yearEnd>=2011&&!s.flags.earlyTitle)list.add('MIA');
 if(s.yearEnd>=2019)list.add('LAL');
 return [...list];
}
function offers(s){return growthOffers(s.growth,s.yearEnd,eligibleClubs(s))}
const approaches={
 score:['持球攻坚','主动要球，冲击篮筐。增加体力负担，包夹时需要及时分球。'],
 create:['组织带队','利用传球与队友的接应，自己会让出部分终结机会。'],
 defend:['盯防对方核心','主动承担更重防守任务，队友分担持球。'],
 conserve:['控制负荷','节奏放慢，保留体力。替补可能需要多撑一段时间。']
};
function choices(s,deck){
 switch(s.phase){
 case 'contract':return offers(s).map(p=>option(p.id,deck.names[p.club]+' · '+p.label,
   p.years+' 年，每季 '+p.annual+' 百万美元。'+p.detail));
 case 'event':{
  const y=s.yearEnd;
  const focus=y===2012?'post':y===2016?'three':y===2022?'reb':y>=2021?'mid':y%2?'pass':'rim';
  const label={post:'低位脚步',three:'远投',reb:'篮板',mid:'中投',pass:'传球',rim:'终结'}[focus];
  return [
   {...option('practice','加练'+label,label+'提升 2 点，超过 100 后实战收益递减。'),skill:focus},
   option('team',s.flags.returned&&y===2015?'组织全队合练':'磨合阵容','配合度 +12，影响场上接应与传球选择。'),
   option('press','出席品牌活动','名声 +4，增加本季预算 8 点。'),
   option('ease','长期恢复计划','恢复能力提升 1 点。')
  ];
 }
 case 'training':return [...growthOptions(s.growth,s.yearEnd),s.postSeasonAction?option('ready','返回赛季回顾','放弃这次赛后安排。'):option('ready','进入比赛','跳过本次安排，每场都满体力开局。')];
 case 'match':return Object.entries(approaches).map(([id,[label,detail]])=>option(id,label,detail));
 case 'recap':return [...(s.actionsLeft?[option('offseason','赛后安排','使用本季最后一次训练、商演或恢复机会。')]:[]),option('next',s.yearEnd===2026?'回顾生涯':'进入下一季',s.yearEnd===2026?'结束三队生涯篇章。':'年龄、合同和球队阵容将进入新赛季。')];
 default:return [];
 }
}
function prepare(s){
 beginSeason(s.growth,s.yearEnd);
 s.phase='event';s.actionsLeft=1;s.growth.energy=100;s.startSkills={...s.growth.skills};
 s.chemistry=clamp(s.chemistry+3);
}
function sign(s,id){
 const offer=offers(s).find(x=>x.id===id),club=offer.club;
 if(s.club!==club)s.chemistry=32;
 if(club==='MIA')s.flags.miami=true;
 if(s.club==='MIA'&&club==='CLE'&&s.flags.miami&&!s.flags.earlyTitle)s.flags.returned=true;
 if(club!=='CLE')s.flags.returned=false;
 signOffer(s.growth,s.yearEnd,offer);
 s.club=club;
 prepare(s);
 record(s,offer.label+'，'+offer.years+' 年合同已生效，本季训练预算 '+s.growth.budget+' 点。');
}
function leagueOf(s,deck){
 return seasonLeague(deck,s.yearEnd,s.seed);
}
function startCompetition(s,deck){
 s.actionsLeft=0;s.phase='match';
 if(!s.regular){
  schedule(s,leagueOf(s,deck),deck.rivals[s.yearEnd][s.club]);
  s.games=[];
 }
 record(s,matchTitle(s)+'，选择你的个人打法。');
}
// Earlier review builds saved a single elimination game and no standings.
// Keep past reports and training, starting a proper schedule only for the
// active season. Never label an old exhibition as a regular-season win.
export function resumeCareer(s,deck){
 if(!s)return s;
 delete s.growth.potential;
 s.growth.energy=100;
 if(s.phase==='training')s.actionsLeft=1;
 if(s.phase==='match'&&!s.regular){
  if(s.games.length)s.exhibitions=structuredClone(s.games);
  startCompetition(s,deck);
  record(s,'已沿用合同和培养进度，本季从十场常规赛开始。');
 }
 return s;
}
function matchTitle(s){
 return s.series?roundNames[s.bracket?.round??3]+' · 第 '+(1+s.series[0]+s.series[1])+' 场':
   '常规赛 · 第 '+((s.regular?.played??0)+1)+' / 10 场';
}

export function careerSupport(s,deck){
 const support=deck.teams[s.yearEnd][s.club].slice();
 // Larry Hughes sat out after the first two Finals games with a foot
 // injury. Carry that availability forward if the series goes past G4.
 if(s.yearEnd===2007&&s.opponent==='SAS'&&s.bracket?.round===3&&s.series&&s.series[0]+s.series[1]>=2){
  const guard=support.findIndex(p=>p.n==='daniel_gibson');
  const out=support.findIndex(p=>p.n==='larry_hughes');
  if(out>=0&&guard>=5){support[out]=support[guard];support.splice(guard,1)}
 }
 return support;
}
function lineups(s,deck,league){
 const support=careerSupport(s,deck);
 const lebron=careerCard(s.growth,s.yearEnd);
 const first=support.slice(0,5),starter=first.splice(2,1,lebron)[0];
 const team=[...first,starter,...support.slice(5)];
 const identity=p=>p.canonicalId??p.n;
 const onTeam=new Set(team.map(identity));
 const names=new Set(team.map(p=>p.n));
 const rival=league.teams[s.opponent]?.filter(p=>!onTeam.has(identity(p))&&!names.has(p.n));
 check(rival?.length>=5,'时间线上的对手阵容不足');
 return [team,rival];
}
const ability=p=>Math.max(...p.r)+.45*p.pass+.2*p.handle+.25*Math.max(...p.d);
function careerCoach(s,style){
 return view=>{
  const energy=p=>view.ownEnergy[view.ownRoster.indexOf(p)];
  const eligible=view.ownRoster.filter(p=>view.eligibleOwnNames.includes(p.n));
  const user=view.side===0;
  const margin=view.score[view.side]-view.score[1-view.side],late=view.quarter>=4&&view.clock<=300;
  // Assign all five positions jointly. A great forward should not take
  // the guard slot before his real matchup has even been considered.
  const lineupScore=eligible.map(p=>{
   const idx=view.ownRoster.indexOf(p);
   const rest=user&&p.n==='LeBron'&&style==='conserve'&&!late&&energy(p)<64;
   const common=.72*ability(p)+energy(p)*(late?.30:.57)-
     (view.ownStats[idx].pf>=5&&!late?20:0)-(rest?42:0);
   return [0,1,2,3,4].map(slot=>common+(idx===slot?7:0)+(p.pos.includes(slot)?39:0)+
    .36*[p.pass,p.r[2],p.d[0],p.reb,p.d[2]][slot]);
  });
  let sets=new Map([[0,{score:0,line:[]}]]);
  for(let slot=0;slot<5;slot++){
   const next=new Map();
   for(const [mask,row] of sets)for(const [i,p] of eligible.entries()){
    if(mask&(1<<i))continue;
    const key=mask|(1<<i),score=row.score+lineupScore[i][slot];
    if(!next.has(key)||score>next.get(key).score)next.set(key,{score,line:[...row.line,p]});
   }
   sets=next;
  }
  const line=[...sets.values()].sort((a,b)=>b.score-a.score)[0].line;
  const star=line.find(p=>p.n==='LeBron');
  const creators=[...line].sort((a,b)=>b.handle+b.pass-a.handle-a.pass);
  const feed=user&&star&&(style==='create'||style==='score');
  const handler=feed?star:creators[0];
  const finish=[...line].sort((a,b)=>b.r[3]+b.r[0]-a.r[3]-a.r[0])[0];
  const shooters=line.filter(p=>p.w[2]>=15&&p.r[2]>=80);
  const trailing=late&&margin< -5;
  const pace=trailing?1:user&&style==='conserve'?-1:0;
  const recent=view.recent.filter(r=>r.team===view.side&&r.events).slice(-4);
  const actions=recent.map(r=>r.events);
  const denied=actions.filter(list=>list.some(e=>e.event==='front'||e.event==='to'||e.event==='double')).length;
  const postLoads=actions.filter(list=>list.some(e=>e.event==='postMove'||e.event==='shot'&&e.p===finish.n)).length;
  const needRelief=denied>=2||postLoads>=3||energy(finish)<45;
  const perimeterStar=line.filter(p=>p!==handler&&p.pos.some(k=>k<3)).sort((a,b)=>ability(b)-ability(a))[0];
  const creatorDrive=handler.r[0]>=89&&handler.handle>=85;
  const twoMan=creatorDrive&&finish!==handler&&finish.r[0]>=90;
  const book=trailing?['offball','pop','roll']:user&&style==='score'?['isolation','roll','post']:
    needRelief&&perimeterStar?.r[2]>=80?['offball','handoff','roll']:
    twoMan?['roll','post','handoff']:
    finish.r[3]>=93&&finish.w[3]>=28?['post','roll','offball']:shooters.length>=3?['offball','pop','roll']:['roll','handoff','offball'];
  const focus=book[0],orders={};
  if(canCallPlays(handler))orders[handler.n]={role:'organize',usage:'normal',playbook:authorizedBook(handler,book)};
  if(finish!==handler&&focus==='post')orders[finish.n]={role:'post',usage:'normal'};
  if(focus==='offball'&&perimeterStar?.r[2]>=80)
   orders[perimeterStar.n]={role:'cutter',usage:'high'};
  if(twoMan&&focus==='roll')orders[finish.n]={role:'roller',usage:'normal'};
  const matchups={};
  const likely=view.lineups?.[1-view.side]??view.opponentRoster.slice(0,5).map(p=>p.n);
  const perimeter=view.opponentRoster.filter(p=>likely.includes(p.n)&&p.pos.some(k=>k<=2));
  const creator=perimeter.sort((a,b)=>ability(b)-ability(a))[0];
  const stopper=[...line].sort((a,b)=>b.d[0]+b.d[3]-a.d[0]-a.d[3])[0];
  if(creator&&stopper.d[0]>=90)matchups[creator.n]=stopper.n;
  const opponent=[...view.opponentStats].sort((a,b)=>b.pts-a.pts)[0];
  if(user&&star){
   orders[star.n]={...orders[star.n],role:feed?'organize':'balanced',
    usage:style==='score'?'high':style==='conserve'?'low':'normal'};
   if(style==='defend'){
    if(creator)delete matchups[creator.n];
    const target=[...view.opponentRoster.slice(0,5)].sort((a,b)=>ability(b)-ability(a))[0];
    matchups[target.n]=star.n;
   }
   if(style==='create'&&s.chemistry>=55){
    for(const p of shooters)if(p!==star&&!orders[p.n])orders[p.n]={role:'spacer',usage:'normal'};
   }
  }
  const outsidePressure=perimeter.filter(p=>p.w[2]>=20&&p.r[2]>=80).length>=2;
  const defense=trailing&&view.clock<=75?'press':
   opponent.pts>=15&&opponent.pts>.40*view.score[1-view.side]?'double':
   user&&style==='defend'?'switchAll':outsidePressure?'stay':line.some(p=>p.d[2]>=94)?'help':'stay';
  return validatePlan({lineup:line.map(p=>p.n),handler:handler.n,secondary:creators.find(p=>p!==handler).n,
   playerTactics:orders,matchups,defense,...(defense==='double'?{doubleTarget:opponent.n}:{}),
   pace,emphasis:trailing?'perimeter':focus==='post'?'post':focus==='roll'?'rim':'balanced',
   crash:margin>9?'retreat':trailing?'crash':'balanced',playFocus:focus,
   lateFoul:late&&margin<0&&margin>=-6,reason:'结合当季阵容、比分和负荷调整'},view);
 };
}
function conclude(s,league,won){
 const season=s.yearEnd,name=league.names[s.club];
 if(won){
  s.titles++;
  if(s.club==='CLE'){
   s.flags.homeCrown=true;
   if(season<=2010)s.flags.earlyTitle=true;
  }
 }
 const ending=won?'总冠军':s.regular.rank>8?'无缘季后赛':roundNames[s.bracket.eliminated]+'止步';
 const {wins,losses,rank,playedGames}=s.regular;
 s.history.push({yearEnd:season,club:s.club,team:name,champion:won,opponent:league.names[s.opponent],
  pts:mean(playedGames,'pts'),reb:mean(playedGames,'reb'),ast:mean(playedGames,'ast'),
  wins,losses,rank,championName:league.names[s.bracket.champion],bracket:s.bracket,startSkills:s.startSkills,
  salary:s.growth.contract.annual,ending,games:[...s.games],skills:{...s.growth.skills}});
 s.phase='recap';s.actionsLeft=1;
 s.growth.fame=clamp(s.growth.fame+(won?10:s.series?5:1));
 record(s,ending+(won&&s.flags.earlyTitle&&season===2007?'。骑士提前夺冠，迈阿密追冠与回乡救赎故事线关闭。':'。'));
}
async function play(s,style,deck,onFilm){
 const league=leagueOf(s,deck),teams=lineups(s,deck,league);
 const coach=careerCoach(s,style);
 const seed=Math.floor(random(s)*0xffffffff)+1;
 const result=await playGame({teams,seed,simulation:'spatial',coaches:[coach,coach],keepHistory:!!onFilm});
 const p=result.stats[0].find(x=>x.n==='LeBron'),won=result.winner===0;
 s.last={title:matchTitle(s),teams:[league.names[s.club],league.names[s.opponent]],seed,style,won,
  score:result.score,mvp:gameMvp({result,teams}),pts:p.pts,reb:p.orb+p.drb,ast:p.ast,minutes:round(result.secondsByPlayer.LeBron/60),
  fga:p.fga,fgm:p.fgm,tpa:p.tpa,tpm:p.tpm,stl:p.stl,blk:p.blk,to:p.to,
  endEnergy:round(result.finalEnergyByPlayer.LeBron),round:s.bracket?.round??null,
  filmId:s.yearEnd+'-'+s.games.length,startEnergy:result.initialEnergyByPlayer.LeBron};
 if(onFilm)onFilm({teams,style,chemistry:s.chemistry,seed,score:result.score,
    pts:p.pts,title:s.last.title,teamNames:s.last.teams},result.history);
 s.games.push(s.last);
 if(style==='create')s.chemistry=clamp(s.chemistry+3);
 record(s,approaches[style][0]+' · '+(won?'取胜':'失利')+'，'+s.last.pts+' 分，终场体力 '+s.last.endEnergy+'%。');
 const complete=await processResult(s,league,s.last);
 if(complete)conclude(s,league,s.bracket.champion===s.club);
 else{
  s.phase='training';s.actionsLeft=1;
  if(s.yearEnd===2007&&s.opponent==='SAS'&&s.bracket?.round===3&&s.series[0]+s.series[1]===2)
   record(s,'休斯因足伤缺阵，吉布森接替。');
 }
}
export async function careerFilm(input,history){
 const {teams,style,chemistry,seed,teamNames,title}=input;
 if(!history){
  const coach=careerCoach({chemistry},style);
  const replay=await playGame({teams,seed,simulation:'spatial',coaches:[coach,coach]});
  check(replay.score.every((v,t)=>v===input.score[t])&&replay.stats[0].find(p=>p.n==='LeBron').pts===input.pts,
    '比赛版本已变化，无法原样回放，历史战报保留');
  history=replay.history;
 }
 return {simulation:'spatial',history,teams:teamNames,title,seed,
  names:Object.fromEntries(teams.flat().map(x=>[x.n,x.cn??x.n]))};
}
export async function careerAction(state,request,deck,onFilm=null){
 check(state?.schema===1&&request.revision===state.revision,'生涯进度已变化，请重新读取');
 const selected=choices(state,deck).find(x=>x.id===request.id&&!x.disabled);
 check(selected,'该选择不可用');
 const s=structuredClone(state),g=s.growth,{id}=selected;
 switch(s.phase){
 case 'contract':sign(s,id);break;
 case 'event':
  if(id==='practice'){
   const key=selected.skill;
   g.skills[key]+=2;
  }else if(id==='team')s.chemistry=clamp(s.chemistry+12);
  else if(id==='press'){g.fame=clamp(g.fame+4);g.budget+=8}
  else g.skills.recovery++;
  record(s,chapters(s)[0]+' · '+selected.label);
  s.phase='training';break;
 case 'training':
  if(id!=='ready'){
   applyGrowth(g,s.yearEnd,id);record(s,selected.label+' · '+selected.detail);
  }
  if(s.postSeasonAction){
   s.history.at(-1).skills={...g.skills};
   s.postSeasonAction=false;s.phase='recap';s.actionsLeft=0;
  }else startCompetition(s,deck);
  break;
 case 'match':await play(s,id,deck,onFilm);break;
 case 'recap':
  if(id==='offseason'){
   s.phase='training';s.postSeasonAction=true;
   record(s,'本季最后一个赛后窗口，安排后返回赛季回顾。');break;
  }
  s.actionsLeft=0;
  if(s.yearEnd===2026){
   s.phase='retired';record(s,'三队篇结束。你的 23 个赛季已经存档。');
  }else{
   s.yearEnd++;s.last=null;s.opponent=null;s.series=null;s.games=[];s.regular=null;s.bracket=null;s.startSkills=null;
   if(g.contract.until<s.yearEnd)s.phase='contract';
   else prepare(s);
  }
  break;
 default:throw Error('生涯已结束');
 }
 s.revision++;
 return s;
}

export function careerView(s,deck){
 if(!s)return {phase:'intro'};
 const {phase,revision,seed,yearEnd,club,titles,actionsLeft,note,series,last,log,history,growth}=s;
 const league=leagueOf(s,deck),teams=league.names,opponent=teams[s.opponent]??null;
 const team=careerSupport(s,deck);
 const roster=[careerCard(growth,yearEnd),...team].map((p,i)=>({
  id:p.n,name:p.cn??p.n,no:i?p.number??'—':club==='MIA'||club==='LAL'&&[2022,2023].includes(yearEnd)?6:23,
  pos:p.pos.map(x=>['控卫','分卫','小前','大前','中锋'][x]).join(' / '),fictional:!!p.fictional}));
 const landing=yearEnd===2011&&s.flags.earlyTitle?'你已经带骑士夺冠，不再启动迈阿密追冠路线。':
    yearEnd===2011?'骑士可以续约，迈阿密也愿意给你一份合同。':
    yearEnd===2015&&club==='MIA'?'继续留在迈阿密，或回到克利夫兰。':
    yearEnd===2019?'西部向你敞开大门。':'年薪会影响每季训练预算。签长约能确保收入，短约保留明年的选择权。';
 const regular=s.regular?{played:s.regular.played,wins:s.regular.wins,losses:s.regular.losses,
  rank:s.regular.rank,playedGames:s.regular.playedGames,
  standings:[league.east,league.west].map(codes=>standings(s,codes).map(code=>({code,...s.regular.table[code]})))}:null;
 const titleMap={
  contract:['合同谈判',landing],
  event:chapters(s),
  training:s.postSeasonAction?['赛季最后一次安排','剩余预算不结转。']:[s.last?'赛间安排':'开季准备','配合度 '+s.chemistry+'。本次可安排一项，'+
   (opponent?'下场对阵'+opponent+'。':'本季精选十场常规赛。')],
  match:[matchTitle(s),'对阵'+opponent+'。选择个人打法，教练负责轮换。'+
    (series?'本轮七场四胜。':'分区前八晋级季后赛。')],
  recap:[history.at(-1)?.ending??'赛季回顾','共打 '+s.games.length+' 场，常规赛 '+(regular?.wins??0)+
    ' 胜 '+(regular?.losses??0)+' 负。总冠军 · '+(teams[s.bracket?.champion]??'—')],
  retired:['三队生涯 · 2003–2026','本篇结局是你的模拟结果。']
 };
 const [title,description]=titleMap[phase];
 return {phase,revision,seed,yearEnd,age:yearEnd-1985,club,clubName:teams[club],teams,growth,titles,
  actionsLeft,title,description,note,options:choices(s,deck),roster,opponent,series,last,history,log,
  regular,bracket:s.bracket??null,fixtures:s.regular?.games??[],games:s.games,startSkills:s.startSkills,postSeasonAction:!!s.postSeasonAction};
}
