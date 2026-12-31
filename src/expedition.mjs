import {participationPool,suggestedPoints,validPoints} from './participation.mjs';
import {suggestedRoles,journeyRolePlan,validRole,automaticPoints} from './expedition-roles.mjs';
import {resolveTeamCores,validateTeamCores,applyTeamCorePlan} from './team-cores.mjs';
import {positionOrder,primaryPosition as coreSlotFor,rosterPositions,positionDepth,depthGain,positionFit} from './positions.mjs';
/** Mode-only state machine. No modifications to the basketball engine or base ratings. */
import { readFileSync } from 'node:fs';
import { MODEL_VERSION,createEngine } from './engine.mjs';
import {publicView} from './coach.mjs';
import {projectedShooter} from './shot-profile.mjs';
import { advanceGame, playGame, summarize, normalizeSimulation } from './simulate.mjs';
import { spatialProjection, spatialEvent } from './spatial-record.mjs';
import { npcCoach } from './npc.mjs';
import { playerTraits,potentialSynergies,synergyCatalog } from './traits.mjs';
import {scoutOpponent,reviewMatch} from './expedition-scout.mjs';
import {recruitEvaluator,recommendRecruits} from './recruit-fit.mjs';
import {initializeTactics,tacticalView,queueCoachSkill,cancelCoachSkill,setTacticalMode,playerSkillCatalog} from './tactical-skills.mjs';
import { canCallPlays, courtBrain } from './playbook.mjs';
import { normalizeRules } from './officiating.mjs';
import { database } from './data.mjs';
import { gameMvp,campaignMvp,openingEnergy } from './mode-awards.mjs';
import { DIRECTIVE_FOCUS,waltonBoostRoster } from './coach-attributes.mjs';
import {createJourneyReview} from './expedition-coach-review.mjs';
import { COACH_POOL,GM_DIRECTIVES,journeyDirective,coachCard,defaultCoachId,OPENING_STRATEGIES,planRotation,recommendOpeningFive,createExpeditionCoach,coachBondsForRoster,coachBondReport } from './expedition-coaches.mjs';
import {newExpeditionChallenge,challengeOfferWeight,evaluateExpeditionChallenge,expeditionChallengeProgress,expeditionChallengeCatalog} from './expedition-challenges.mjs';
export {expeditionChallengeProgress,expeditionChallengeCatalog};
import {createDraftBudget,draftBudgetCandidates,recordDraftBudgetPick,draftBudgetView} from './expedition-draft-budget.mjs';
import {TRAINING_CARDS,applyTrainingCard,trainedRoster} from './expedition-training.mjs';
import {HEART_LIMIT,heartMode,seriesStatus,seriesGames,regularGameNumber} from './expedition-series.mjs';
import {selectChampions,prepareChampionOpponent} from './expedition-champions.mjs';
import {decisionCheckpoint,drawGMEvent,gameAtDecision,decisionBrief} from './expedition-gm-events.mjs';
import {LEGEND_CORE_COST,starterTier,legendChapter,formerTeammates} from './expedition-legend-story.mjs';
const read=name=>JSON.parse(readFileSync(new URL('../data/'+name,import.meta.url),'utf8'));
const historical=read('historical-teams.json'), cohorts=read('award-cohorts.json').cohorts;
export const EXPEDITION_VERSION=1, MAX_ROSTER=15, MIN_ROSTER=8;
export const CARD_COPIES=Object.freeze({S:1,A:3,B:6,C:10});
export const CARD_GRADES=Object.freeze({seat:'S',summon:'S',real:'A',revive:'A',shield:'A',rest:'B',scout:'B',recruit:'C',refresh:'C'});
export const HEART_CARD_GRADES=Object.freeze({...CARD_GRADES,revive:'S',legendAlly:'S',oldAlly:'A',...Object.fromEntries(TRAINING_CARDS.map(c=>[c.id,c.grade]))});
const HEART_CARD_NAMES={recruit:'招募卡',refresh:'刷新卡',revive:'复活卡',scout:'球探卡',rest:'全队休整',real:'真身印记',summon:'传奇征召',legendAlly:'顶级搭档',oldAlly:'故友重逢',...Object.fromEntries(TRAINING_CARDS.map(c=>[c.id,c.label]))};
const LEGACY_ROSTER=12;
const seatRules=s=>Number.isInteger(s.rosterLimit);
export const rosterLimit=s=>seatRules(s)?s.rosterLimit:LEGACY_ROSTER;
export const starterLossChance=round=>Math.min(.4,Math.max(.05,round*.05));
export const lossSeats=(round,margin)=>round>=4&&margin>=10?2:1;
function applySeatLoss(s,record,teams,result,protectedId){
 const round=regularRound(s),count=lossSeats(round,result.score[1]-result.score[0]);
 const openingIds=result.decisions?.[0]?.plans?.[0]?.lineup??teams[0].slice(0,5).map(p=>p.n);
 const starters=new Set(teams[0].filter(p=>openingIds.includes(p.n)).map(identity));
 const before=s.rosterLimit,probability=starterLossChance(round);
 s.rosterLimit=Math.max(0,before-count);
 const removed=[];
 for(let i=0;i<count&&s.roster.length;i++){
  const candidates=s.roster.filter(id=>id!==protectedId);
  if(!candidates.length)break;
  const first=candidates.filter(id=>starters.has(identity(s.pool[id]))),bench=candidates.filter(id=>!starters.has(identity(s.pool[id])));
  // One opportunity to hit the opening five; the second casualty targets bench.
  const targetStarter=i===0&&random(s)<probability;
  const preferred=targetStarter?first:bench, fallback=targetStarter?bench:first;
  const id=sample(s,preferred.length?preferred:fallback);
  s.roster=s.roster.filter(k=>k!==id);s.autoBench=s.autoBench.filter(k=>k!==id);s.eliminated.push(id);removed.push(publicCard(s.pool[id]));
 }
 record.eliminated=removed[0];record.eliminatedPlayers=removed;
 record.seatLoss={before,after:s.rosterLimit,count,starterChance:probability,round};
 s.lastNotice='失利，永久损失 '+count+' 个席位（'+before+' → '+s.rosterLimit+'）；淘汰 '+removed.map(p=>p.name).join('、');
}

export const identity=p=>p.canonicalId||p.n;
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const range=(n)=>Array.from({length:n},(_,i)=>i);
const sum=(a)=>a.reduce((s,x)=>s+x,0);
function insist(ok,message){if(!ok)throw Object.assign(Error(message),{status:409})}
const roles={
 guard:{r:[75,76,75,52],d:[81,59,54,80],pass:84,handle:83,reb:58,ft:.79,stam:86,w:[29,30,38,3],draw:67},
 shooter:{r:[69,77,86,49],d:[73,58,50,72],pass:72,handle:75,reb:55,ft:.85,stam:85,w:[19,28,51,2],draw:62},
 wing:{r:[77,74,74,67],d:[77,74,72,74],pass:68,handle:71,reb:70,ft:.75,stam:83,w:[32,26,27,15],draw:66},
 center:{r:[82,61,43,77],d:[58,82,83,65],pass:62,handle:53,reb:83,ft:.66,stam:82,w:[58,10,1,31],draw:72},
 big:{r:[84,81,57,82],d:[70,82,78,75],pass:77,handle:68,reb:81,ft:.78,stam:83,w:[36,32,4,28],draw:77}
};
const clone=structuredClone;
function random(s){let x=s.random>>>0||1;x^=x<<13;x^=x>>>17;x^=x<<5;s.random=x>>>0;return s.random/4294967296}
function sample(s,arr){insist(arr.length,'候选球员池不足');return arr[Math.floor(random(s)*arr.length)]}
function weighted(s,arr,fn){insist(arr.length,'候选球员池不足');const weights=arr.map(p=>Math.max(.001,fn(p)));let q=random(s)*sum(weights);return arr.find((p,i)=>(q-=weights[i])<0)??arr.at(-1)}
function seatYear(season){const match=String(season).match(/^([0-9]{4})/);return match?Number(match[1])+1:0}
function year(p){return p.yearEnd||seatYear(p.season)}
function publicCard(p){
 p={...projectedShooter(p),pos:positionOrder(p)};
 const skills=p.r&&p.d?{rim:p.r[0],mid:p.r[1],three:p.r[2],post:p.r[3],pass:p.pass,reb:p.reb,perimeter:p.d[0],rimDefense:p.d[2]}:null;
 return {id:p.n,canonicalId:identity(p),name:p.cn||p.fullName||p.n,fullName:p.fullName||p.n,season:p.season,positions:p.pos,role:p.profile?.role||p.role||'',ageAtEvent:p.ageAtEvent??null,valueScore:p.valueScore??.5,skills,handle:p.handle,playmaker:canCallPlays(p),courtBrain:courtBrain(p),tacticalSkills:playerSkillCatalog(p),traits:playerTraits(p),ratingNotice:p.ratingNotice??null,sourceSeason:p.sourceSeason??null,profile:p.profile?{...p.profile}:null,nickname:p.nickname?{...p.nickname}:null,nba75:p.nba75===true,awardHonors:(p.awardHonors??[]).map(h=>({season:h.season,kind:h.kind})),nationalities:[...(p.nationalities??[])],mirrorRole:p.mirrorRole??null,portraitId:p.portraitId??null,coachPerk:p.coachPerk??null}
}
function validatePlayers(array,easter=false,extra=false){
 const guest=array.filter(p=>p.n==='favor-lebron-michael-curry').length;
 insist(array.length>=5&&array.length<=MAX_ROSTER+(guest===1?1:0),'阵容人数异常（临时来宾可额外一人）');
 insist(new Set(array.map(p=>p.n)).size===array.length,'同一球员版本重复');
 if(!easter)insist(new Set(array.map(identity)).size===array.length,'同一人物重复');
}
function assertMatch(own,opp,easter=false,mirror=false,preview=false,extra=false){
 validatePlayers(own,false,extra);validatePlayers(opp,easter);
 const seen=new Set(own.map(identity));
 if(!mirror)insist(opp.every(p=>!seen.has(identity(p))),'对手中存在玩家已经拥有的球员');
 if(!mirror||!preview)insist(new Set([...own,...opp].map(p=>p.n)).size===own.length+opp.length,'比赛球员版本重复');
}
function makePool(stock,duels=false){
 const pool=clone(stock);
 for(const [id,fullName,cn,season,role,pos,valueScore] of [...historical.extraPlayers,...(duels?(historical.duelExtraPlayers??[]):[])]){
  if(!pool[id])pool[id]={n:id,canonicalId:id,fullName,cn,season,pos,valueScore,...clone(roles[role]),profile:{role},yearEnd:seatYear(season),ratingNotice:'历史角色能力为游戏估计，非统计拟合'};
 }
 const base=pool.LeBron;
 const editions=[['2003–04',-12,-12,-9, 0,0,[1,2,0]],['2005–06',-5,-7,-6,0,1,[2,1,0]],['2008–09',0,-3,-4,0,3,[2,3]],['2011–12',-1,-2,0,0,1,[2,3]],['2012–13',0,0,0,0,0,[2,3]],['2015–16',-1,-4,0,4,0,[2,3]],['2017–18',0,1,-3,3,-2,[0,2,3]],['2019–20',-2,-1,-4,5,-3,[0,3]],['2022–23',-5,-1,-6,3,-8,[2,3,4]],['2025–26',-9,-2,-10,2,-14,[2,3,4]]];
 if(base)for(const [season,rim,three,def,pass,stam,pos] of editions){
  const n='lebron@'+season;
  pool[n]={...clone(base),n,canonicalId:identity(base),cn:'詹姆斯 '+season,season,yearStart:seatYear(season)-1,yearEnd:seatYear(season),decade:Math.floor((seatYear(season)-1)/10)*10,pos,
   r:[clamp(base.r[0]+rim,40,99),base.r[1],clamp(base.r[2]+three,40,99),base.r[3]],
   d:base.d.map(v=>clamp(v+def,40,99)),pass:clamp(base.pass+pass,40,99),stam:clamp(base.stam+stam,40,100),
   ratingNotice:'彩蛋赛季能力：按生涯阶段人工估计，不是实测数据'};
 }
 return pool;
}
const bossById=Object.fromEntries(historical.teams.map(x=>[x.id,x]));
function historicalCard(p,boss){
 if(boss.kind!=='historical')return clone(p);
 if(boss.olympicDate||boss.rosterDate){
  const edition=boss.editions?.[p.n];
  insist(edition,'缺少历史赛季能力：'+p.n);
  const date=boss.olympicDate??boss.rosterDate,stage=boss.olympicDate?'奥运开赛':'总决赛开赛';
  return {...clone(p),...clone(edition.patch),season:boss.season,sourceSeason:p.season,ageAtEvent:edition.age,yearStart:seatYear(boss.season)-1,yearEnd:seatYear(boss.season),decade:Math.floor((seatYear(boss.season)-1)/10)*10,
    ratingNotice:`${date.slice(0,4)}${stage}时${edition.age}岁 · ${edition.note}；游戏估计，非官方能力数据`};
 }
 if(p.season===boss.season)return clone(p);
 const estimates={
  'celtics-1986':{'Bill Walton':{r:[83,75,45,83],d:[65,85,90,72],pass:88,handle:65,reb:89,stam:74,w:[42,22,1,35]},'Kevin McHale':{stam:91}},
  'bulls-1996':{Jordan:{r:[91,98,86,96],stam:96,w:[31,35,16,18]},Pippen:{stam:93}},
  'lakers-2001':{Kobe:{r:[95,92,82,79],pass:85,handle:94,stam:95,w:[39,32,17,12]},Shaq:{stam:94}},
  'spurs-2014':{Duncan:{r:[87,78,50,90],d:[69,92,92,75],stam:82,w:[36,25,2,37]},Kawhi:{r:[85,79,82,65],pass:72,handle:80,stam:88,w:[37,20,36,7]},tony_parker:{stam:86},manu_ginobili:{stam:80}},
  'warriors-2017':{Curry:{stam:94},draymond_green:{r:[81,72,78,65],pass:92,stam:94}}
 };
 const patch=estimates[boss.id]?.[p.n];
 return {...clone(p),...clone(patch??{}),season:boss.season,sourceSeason:p.season,ratingNotice:patch?'按真实赛季角色和生涯阶段估计（非官方数值）':'历史阵容赛季真实；能力暂以代表赛季估计代用'};
}
// The selected representative-season range is frozen at creation. Boss and
// special guest snapshots are not restricted by it; ordinary roster choices are.
const POOL_PRESETS=Object.freeze([
 {id:'all',label:'全历史球员',from:null,to:null},
 {id:'1980-now',label:'1980 年至今',from:1980,to:null},
 {id:'1990-now',label:'1990 年至今',from:1990,to:null},
 {id:'1980-2019',label:'1980–2019 · 经典年代',from:1980,to:2019},
 {id:'1990-2019',label:'1990–2019 · 熟悉年代',from:1990,to:2019},
 {id:'2000-2019',label:'2000–2019 · 千禧至现代',from:2000,to:2019}
]);
function poolPreset(id='all'){
 const found=POOL_PRESETS.find(x=>x.id===id);
 insist(found,'未知球员年代池');return found;
}
const seasonStart=p=>Number.isInteger(p.yearStart)?p.yearStart:Number(String(p.season).match(/^([0-9]{4})/)?.[1]);
function inPool(p,preset='all'){
 const {from,to}=poolPreset(preset);
 if(from==null&&to==null)return true;
 const y=seasonStart(p);
 return Number.isInteger(y)&&(from==null||y>=from)&&(to==null||y<=to);
}
function listCandidates(s,exclude=new Set()){
 const unavailable=new Set([...s.locked,...s.roster.map(k=>identity(s.pool[k])),...s.eliminated.map(k=>identity(s.pool[k])),...(s.boundGift?[identity(s.pool[s.boundGift])]:[]),...exclude]);
 return Object.values(s.pool).filter(p=>!p.conquestOnly&&inPool(p,s.poolPreset)&&!unavailable.has(identity(p)));
}
const value=p=>p.valueScore??.5;
const fit=(p,slot)=>p.pos.includes(slot);
const power=p=>.35*sum(p.r)/4+.30*sum(p.d)/4+.2*(p.pass+p.handle)/2+.1*p.reb+.05*p.stam;
function scoreSupport(p,own){
 const maxes=[Math.max(...own.map(x=>x.pass)),Math.max(...own.map(x=>x.r[2])),Math.max(...own.map(x=>x.reb)),Math.max(...own.map(x=>x.d[0])),Math.max(...own.map(x=>x.d[2]))];
 const depth=positionDepth(own),n=sum(p.pos.map(k=>depthGain(depth,p,k,45,15)));
 const skills=[p.pass,p.r[2],p.reb,p.d[0],p.d[2]];
 return 1+n+sum(skills.map((v,i)=>Math.max(0,v-maxes[i]+8)*.8))+Math.max(0,3-value(p))*3;
}
function positionalCoverage(players){
 const filled=new Map();
 function place(index,seen){
  for(const pos of players[index].pos){if(seen.has(pos))continue;seen.add(pos);
   if(!filled.has(pos)||place(filled.get(pos),seen)){filled.set(pos,index);return true}
  }return false
 }
 for(let i=0;i<players.length;i++)place(i,new Set());
 return filled.size;
}
function autoBench(s){
 while(s.roster.length<(seatRules(s)?rosterLimit(s):8+(s.giftedShaq?1:0))){
  const own=s.roster.map(k=>s.pool[k]),pool=listCandidates(s).filter(p=>value(p)<=2.5);
  const before=positionalCoverage(own),improving=pool.filter(p=>positionalCoverage([...own,p])>before);
  const p=weighted(s,improving.length?improving:pool,q=>scoreSupport(q,own)*challengeOfferWeight(s.challenge,q));s.roster.push(p.n);if(!seatRules(s))s.autoBench.push(p.n);
 }
}
function starRound(s){
 return Boolean(s.top15&&!s.draftedStar&&(s.draftOrder==='legend-first'?s.draftRound===0:s.draftRound===4));
}
function draftPool(s,exclude){
 if(starRound(s)&&s.challenge?.id==='no-superstar')return starterPool(s,exclude).filter(p=>value(p)<6);
 return starRound(s)?s.top15.map(id=>s.pool[id]).filter(p=>!exclude.has(identity(p))&&!owns(s,p.n)&&(!s.boundGift||identity(p)!==identity(s.pool[s.boundGift]))):reserveDraft(s)?listCandidates(s,exclude):starterPool(s,exclude);
}
const storyMode=s=>s.legendStories===true;
const coreBudgetCard=(s,p)=>storyMode(s)&&s.challenge?.id!=='no-superstar'?{...p,valueScore:LEGEND_CORE_COST}:p;
const starterPool=(s,exclude=new Set())=>listCandidates(s,exclude).filter(p=>!storyMode(s)||starterTier(p));
const draftWeight=p=>1+Math.min(7,value(p))*1.8;
const draftWeightFor=(s,p)=>storyMode(s)?1+Math.min(10,value(p))*.18:draftWeight(p);
const fullDraft=s=>s.fullDraft===true;
const BOUND_COACH_GIFTS=Object.freeze({grandma:'Shaq'});
const boundExtra=s=>fullDraft(s)&&Boolean(s.boundGift);
const permanentLimit=s=>fullDraft(s)&&s.rosterLimit===MAX_ROSTER?MAX_ROSTER:LEGACY_ROSTER+Number(boundExtra(s));
const draftTarget=s=>fullDraft(s)?permanentLimit(s)-Number(boundExtra(s)):5;
const reserveDraft=s=>fullDraft(s)&&s.draftRound>=5;
const isWarmup=s=>fullDraft(s)&&s.round===0;
function reserveSlot(s){
 const own=s.roster.map(id=>s.pool[id]),pool=listCandidates(s);
 const depth=positionDepth(own),assigned=rosterPositions(own.map(publicCard)).counts;
 const counts=range(5).map(slot=>({slot,depth:depth[slot],primary:assigned[slot],available:new Set(pool.filter(p=>fit(p,slot)).map(identity)).size}));
 return counts.filter(x=>x.available>=2).sort((a,b)=>a.primary-b.primary||a.depth-b.depth||a.slot-b.slot)[0]?.slot??null;
}
function reserveCandidates(s,candidates,slot){
 // Affordable role players; widen only when needed to keep legal offers.
 for(const cap of [2.5,3,3.5,4,5,5.5,10]){
  const pool=candidates.filter(p=>value(p)<=cap);
  if(new Set(pool.map(identity)).size>=3&&(slot===null||new Set(pool.filter(p=>fit(p,slot)).map(identity)).size>=2))return pool;
 }
 return candidates;
}
function draftSlot(s){
 if(reserveDraft(s))return reserveSlot(s);
 if(s.draftOrder==='legend-first'&&starRound(s))return null;
 const coreSlot=s.coreSlot??s.template?.slot;
 return Number.isInteger(coreSlot)?range(5).filter(i=>i!==coreSlot)[s.draftRound-1]:s.draftRound;
}
function draftPath(s){
 if(s.draftOrder!=='legend-first'&&!s.template)return range(5);
 const slot=s.coreSlot??s.template?.slot;
 return ['legend',...(Number.isInteger(slot)?range(5).filter(i=>i!==slot):Array(4).fill(null)),...Array(Math.max(0,draftTarget(s)-5)).fill('reserve')];
}
function plannedDraftCandidates(s,candidates){
 if(reserveDraft(s))return reserveCandidates(s,candidates,draftSlot(s));
 if(!s.draftBudget)return candidates;
 return draftBudgetCandidates({budget:s.draftBudget,candidates:starRound(s)?candidates.map(p=>coreBudgetCard(s,p)):candidates,ordinary:starterPool(s),requireNoStar:s.challenge?.id==='no-superstar',
  remainingSlotsFor:p=>s.draftRound===0?range(5).filter(slot=>slot!==coreSlotFor(p)):range(5).filter(slot=>slot!==s.coreSlot).slice(s.draftRound)}).map(p=>s.pool[p.n]);
}
function draftPicker(s,single=false){
 const own=s.roster.map(id=>s.pool[id]),slot=draftSlot(s);
 return options=>weighted(s,options,p=>{
  let weight=draftWeightFor(s,p);
  if(reserveDraft(s)){
   const support=scoreSupport(p,own);
   weight=storyMode(s)&&!single?(1+Math.min(12,Math.max(0,support)/10))*weight:support;
  }
  const preference=slot===null?1:.75+.25*positionFit(p,slot);
  return weight*preference*challengeOfferWeight(s.challenge,p);
 });
}
function openDraft(s){
 const candidates=plannedDraftCandidates(s,draftPool(s,new Set()));
 const slot=draftSlot(s),correct=slot===null?candidates:candidates.filter(p=>fit(p,slot));
 if(s.draftBudget)insist(new Set(correct.map(identity)).size>=2&&new Set(candidates.map(identity)).size>=3,'身价规划内没有足够的新候选，本次刷新未执行');
 // Prefer star / rotation range, but never hand-pick a desired winner.
 const choose=draftPicker(s);
 const a=choose(correct),b=choose(correct.filter(p=>identity(p)!==identity(a)));
 const third=candidates.filter(p=>identity(p)!==identity(a)&&identity(p)!==identity(b));
 const noStarOptions=s.challenge?.id==='no-superstar'&&value(a)>=6&&value(b)>=6?third.filter(p=>value(p)<6):[];
 if(s.draftBudget&&s.challenge?.id==='no-superstar'&&value(a)>=6&&value(b)>=6)insist(noStarOptions.length,'无超巨挑战需要保留一名合格候选，本次刷新未执行');
 const c=choose(noStarOptions.length?noStarOptions:third);
 s.offer=[a.n,b.n,c.n];
 s.draftReplaced=s.offer.map(()=>null);
 s.refreshes=s.offer.length;
}

// Each discarded ID locks its slot and prevents a second offer of the same
// person. Saves made before per-slot redraws have no discarded IDs.
function draftRefreshUsed(s){
 return s.offer.map((_,i)=>Boolean(s.draftReplaced?.[i]));
}
function refreshDraft(s,index=null){
 insist(s.phase==='draft','当前不在开局选秀阶段');
 const used=draftRefreshUsed(s);
 const slots=range(s.offer.length).filter(i=>!used[i]&&(index===null||index===i));
 insist(slots.length,index===null?'本轮没有可更换的候选位':'本轮该候选位已更换');
 const replaced=s.draftReplaced??s.offer.map(()=>null);
 const blocked=new Set([...s.offer,...replaced.filter(Boolean)].map(id=>identity(s.pool[id])));
 let pool=plannedDraftCandidates(s,draftPool(s,blocked));
 const position=draftSlot(s);
 let needNonStar=s.challenge?.id==='no-superstar'&&!s.offer.some((id,i)=>!slots.includes(i)&&value(s.pool[id])<6);
 const choose=draftPicker(s,index!==null);
 for(const i of slots){
  let options=i<2&&position!==null?pool.filter(p=>fit(p,position)):pool;
  if(needNonStar&&i===slots.at(-1))options=options.filter(p=>value(p)<6);
  insist(options.length,'身价规划内没有足够的合法候选，本次刷新未执行');
  const card=choose(options);
  replaced[i]=s.offer[i];
  s.offer[i]=card.n;
  if(value(card)<6)needNonStar=false;
  pool=pool.filter(p=>identity(p)!==identity(card));
 }
 s.draftReplaced=replaced;
 s.refreshes=replaced.filter(id=>id===null).length;
}
function makeRoute(s){
 const years=Object.keys(cohorts),h=historical.teams.filter(t=>!t.duelOnly&&t.kind==='historical'&&!t.finalBoss);
 const first=sample(s,h),second=sample(s,h.filter(t=>t.id!==first.id)),final=sample(s,historical.teams.filter(t=>!t.duelOnly&&(t.kind==='fantasy'||t.finalBoss)));
 const count=heartMode(s)?15:12;
 const route=range(count).map(i=>i===3?{kind:'boss',bossId:first.id}:i===7?{kind:'boss',bossId:second.id}:i===count-1?{kind:'boss',bossId:final.id}:
 {kind:'ordinary',season:sample(s,years),tier:i<4?3:i<8?2:1,style:sample(s,['balanced','space','post'])});
 if(heartMode(s)){
  const champIds=selectChampions(historical.teams,[first.id,second.id],()=>random(s)),pool=makePool(s.pool,true);
  for(const [i,id] of champIds.entries()){
   const b=bossById[id],slot=[1,5,9][i];
   route[slot]={kind:'champion',championId:id,name:b.name,season:b.season,style:b.style,description:b.description,
    players:b.members.map(k=>historicalCard(pool[k],b)),sources:b.sources};
  }
 }
 return route;
}
export function expeditionTemplates(stock=database.players,preset='all'){
 const ranked=Object.values(stock).filter(p=>inPool(p,preset)).sort((a,b)=>value(b)-value(a)||a.n.localeCompare(b.n));
 const identities=new Set(),cards=[];
 for(const p of ranked){
  if(identities.has(identity(p)))continue;
  identities.add(identity(p));
  cards.push({...publicCard(p),slot:coreSlotFor(p)});
  if(cards.length===15)break;
 }
 return cards;
}
export function expeditionPoolOptions(stock=database.players){
 const pool=makePool(stock),locked=new Set(historical.teams.filter(b=>!b.duelOnly).flatMap(b=>[...b.members,...b.reserves]).map(id=>identity(pool[id])));
 return POOL_PRESETS.map(preset=>({
  ...preset,playerCount:Object.values(stock).filter(p=>inPool(p,preset.id)).length,
  ordinaryCount:Object.values(pool).filter(p=>inPool(p,preset.id)&&!locked.has(identity(p))).length,
  templates:expeditionTemplates(stock,preset.id)
 }));
}
export function createExpedition({seed,difficulty='normal',stock=database.players,rules,simulation,template=null,poolPreset:requestedPool='all',challenge:requestedChallenge=null,opponentBoostEnabled=false,heartMode:useHearts=false,seriesFormat='auto',conquestEnabled=false,fullDraft:useFullDraft=false,legendStories=false,gmDecisionMode='off'}={}){
 simulation=normalizeSimulation(simulation);
 insist(Number.isInteger(seed)&&seed>0&&seed<=0xffffffff,'随机种子须为正32位整数');
 insist(['easy','normal','hard'].includes(difficulty),'未知难度');
 insist(typeof opponentBoostEnabled==='boolean','无效的对手强化设置');
 insist(typeof legendStories==='boolean'&&(!legendStories||useFullDraft)&&['off','interactive'].includes(gmDecisionMode)&&(!['interactive'].includes(gmDecisionMode)||useFullDraft),'征途玩法设置无效');
 insist(typeof useFullDraft==='boolean'&&(!useFullDraft||useHearts)&&typeof useHearts==='boolean'&&typeof conquestEnabled==='boolean'&&['auto','5','7'].includes(seriesFormat),'无效的征途系列赛设置');
 const preset=poolPreset(requestedPool);
 const challenge=newExpeditionChallenge(requestedChallenge);
 const pool=makePool(stock);
 const locked=new Set();
 for(const boss of historical.teams.filter(b=>!b.duelOnly))for(const id of [...boss.members,...boss.reserves]){
  insist(pool[id],'历史阵容球员缺失：'+id);locked.add(identity(pool[id]));
 }
 const s={schema:EXPEDITION_VERSION,engineVersion:MODEL_VERSION,simulation,seed,random:seed,difficulty,opponentBoostEnabled,rules:normalizeRules(rules),revision:0,phase:'coach',coachId:null,coachOffer:[],directive:'trust',giftedShaq:false,
  pool,poolPreset:preset.id,locked:[...locked],roster:[],rosterLimit:useFullDraft?MAX_ROSTER:LEGACY_ROSTER,autoBench:[],draftOrder:'legend-first',coreSlot:null,draftRound:0,refreshes:3,offer:[],cards:{recruit:0,refresh:0,summon:0,revive:0,shield:0,scout:0,real:0,rest:0,seat:0},shielded:null,realLock:null,restBoost:0,eliminated:[],easterTriggered:false,favorTriggered:false,guest:null,events:{flu:{scheduled:null,used:false},death:{pending:false,used:false},used:[]},mainWon:false,round:0,
  route:[],bosses:{},opponent:null,matches:[],reward:[],rewardKind:null,rewardQueue:[],recruitOffer:null,style:'balanced',lastNotice:null};
 if(useFullDraft)Object.assign(s,{fullDraft:true,winRefreshes:0});
 if(legendStories){s.legendStories=true;s.storyReplies={};s.cards.legendAlly=0;s.cards.oldAlly=0;}
 if(gmDecisionMode==='interactive')s.gmDecisionMode=gmDecisionMode;
 if(useHearts){Object.assign(s,{heartMode:true,hearts:HEART_LIMIT,heartLimit:HEART_LIMIT,seriesFormat,conquestEnabled,trainingCard:null,conquestOffer:null,postCard:null});
  for(const c of TRAINING_CARDS)s.cards[c.id]=0;
 }
 if(challenge)s.challenge=challenge;
 // Freeze one representative per person using only the base stock.
 const cards=expeditionTemplates(stock,preset.id);
 s.top15=cards.map(p=>p.id);
 // Reject a pool that could not support the positional draft, redraws and bench.
 const ordinary=listCandidates(s);
 insist(s.top15.length===15&&ordinary.length>=28&&ordinary.filter(p=>value(p)<=2.5).length>=10&&
  range(5).every(slot=>ordinary.filter(p=>fit(p,slot)).length>=8),
  '该年代池球员不足，无法保证选秀、刷新与替补，请选择更宽的年代范围');
 if(template!=null){
  const card=cards.find(p=>p.id===template);
  insist(card,'无效建队核心');
  insist(challenge?.id!=='no-superstar'||card.valueScore<6,'无超巨挑战请取消预选超巨核心，改用随机核心');
  s.template={id:card.id,slot:card.slot};
 }
 const starterOrdinary=storyMode(s)?ordinary.filter(starterTier):ordinary;
 const cores=challenge?.id==='no-superstar'?starterOrdinary.filter(p=>value(p)<6):s.top15.map(id=>coreBudgetCard(s,s.pool[id]));
 s.draftBudget=createDraftBudget({difficulty,challengeId:challenge?.id,cores,ordinary:starterOrdinary,coreSlot:coreSlotFor,
  template:s.template?coreBudgetCard(s,s.pool[s.template.id]):null,excludeGiftId:challenge?.id!=='no-superstar'&&inPool(pool.Shaq,preset.id)?identity(pool.Shaq):null});
 s.route=makeRoute(s);
 for(const stage of s.route)if(stage.kind==='boss')s.bosses[stage.bossId]=clone(bossById[stage.bossId]);
 const available=eligibleCoaches(s);
 for(let i=0;i<3;i++){const c=sample(s,available);s.coachOffer.push(c.id);available.splice(available.indexOf(c),1)}
 s.coachReplaced=s.coachOffer.map(()=>null);
 return s;
}

function eligibleCoaches(s){
 return COACH_POOL.filter(c=>c.id!=='grandma'||s.challenge?.id!=='no-superstar'&&s.template?.id!=='Shaq'&&inPool(s.pool.Shaq,s.poolPreset));
}
function refreshCoach(s,id){
 insist(s.phase==='coach'&&!s.coachId,'教练签约后不可更换');
 const i=s.coachOffer.indexOf(id);
 insist(i>=0,'只能更换当前候选教练');
 s.coachReplaced??=s.coachOffer.map(()=>null);
 insist(!s.coachReplaced[i],'该教练候选位已更换');
 const seen=new Set([...s.coachOffer,...s.coachReplaced]);
 const available=eligibleCoaches(s).filter(c=>!seen.has(c.id));
 insist(available.length,'没有可替换的候选教练');
 // Isolate these draws from the player draft and future game seeds.
 const draw={random:(s.random^Math.imul(i+1,0x9e3779b9))>>>0||1};
 s.coachReplaced[i]=id;
 s.coachOffer[i]=sample(draw,available).id;
}
function hire(s,id){
 insist(s.phase==='coach'&&s.coachOffer?.includes(id),'仅可从本次三名候选教练中签约');
 s.coachId=id;s.coachOffer=[];s.directive='trust';
 if(fullDraft(s)&&BOUND_COACH_GIFTS[id]){
  const gift=s.pool[BOUND_COACH_GIFTS[id]];insist(gift,'绑定球员数据缺失');
  s.boundGift=gift.n;s.giftedShaq=id==='grandma';s.rosterLimit=permanentLimit(s);
  s.lastNotice='签约奖励：选满'+draftTarget(s)+'人后加入 '+(gift.cn??gift.n);
 }else if(id==='grandma'){
  const p=s.pool.Shaq;insist(p,'奥尼尔球员数据缺失');
  Object.assign(s.bosses,bossChanges(s,identity(p),[p.n]));
  s.roster.push(p.n);s.giftedShaq=true;s.lastNotice='奶奶签约奖励：奥尼尔额外加入，不占五轮选秀及三名适配替补名额';
 }
 if(s.template){
  const core=s.pool[s.template.id];
  s.roster.push(core.n);s.draftedStar=core.n;s.coreSlot=s.template.slot;s.draftRound=1;
  if(s.draftBudget)recordDraftBudgetPick(s.draftBudget,coreBudgetCard(s,core));
  Object.assign(s.bosses,bossChanges(s,identity(core),s.roster));
 }
 s.phase='draft';openDraft(s);
}
function cohortPlayers(s,season,tier){
 const ids=cohorts[season]['all_nba_'+tier];
 const byCanonical=new Map(Object.values(s.pool).filter(p=>!p.n.startsWith('lebron@')).map(p=>[identity(p),p]));
 return ids.map(id=>byCanonical.get(id)).filter(Boolean);
}
function yearsPlayed(p,season){
 return year(p)===seatYear(season)||p.awardHonors?.some(h=>h.season===season);
}
function similar(p,q,season){
 const overlap=q.pos.some(x=>p.pos.includes(x));return (overlap?0:40)+Math.abs(value(p)-value(q))*6+Math.abs(power(p)-power(q))*.7+
 Math.min(20,Math.abs(year(q)-seatYear(season)))*.6;
}
function replaceOrdinary(s,original,season,used,preferSlot){
 const all=Object.values(s.pool).filter(p=>!p.conquestOnly&&!p.n.startsWith('lebron@')&&inPool(p,s.poolPreset)&&!used.has(identity(p)));
 insist(all.length,'无合法对手替补');
 const eligible=all.filter(p=>p.pos.some(pos=>original.pos.includes(pos)));
 const comparable=eligible.filter(p=>Math.abs(value(p)-value(original))<=1.5&&Math.abs(power(p)-power(original))<=12);
 const same=comparable.filter(p=>yearsPlayed(p,season));
 const candidates=same.length?same:comparable.length?comparable:eligible.length?eligible:all;
 return [...candidates].sort((a,b)=>similar(original,a,season)-similar(original,b,season)||Number(fit(b,preferSlot))-Number(fit(a,preferSlot))||a.n.localeCompare(b.n))[0];
}
function nextOpponent(s){
 const stage=s.route[s.round];insist(stage,'当前没有对手');
 if(stage.kind==='boss'){
  const b=s.bosses[stage.bossId],players=b.members.map(id=>historicalCard(s.pool[id],b));
  assertMatch(s.roster.map(id=>s.pool[id]),players,b.kind==='easter',lateMirror(s),true,boundExtra(s));
  return {name:b.name,season:b.season,kind:b.kind,style:b.style,description:b.description,players,replacements:[],sources:b.sources};
 }
 if(stage.kind==='champion'){
  const prepared=prepareChampionOpponent(stage,s.roster.map(id=>s.pool[id]),(p,season,used,slot)=>{const player=replaceOrdinary(s,p,season,used,slot);return {player,reason:yearsPlayed(player,season)?'同赛季同类球员':'跨年代相近球员'}});
  assertMatch(s.roster.map(id=>s.pool[id]),prepared.players,false,false,false,boundExtra(s));
  return {...prepared,kind:'champion',replacements:prepared.replacements.map(r=>({from:publicCard(r.from),to:publicCard(r.to),reason:r.reason}))};
 }
 const selected=cohortPlayers(s,stage.season,stage.tier);
 insist(selected.length===5,'所选赛季最佳阵容资料缺失');
 const own=s.roster.map(id=>s.pool[id]),used=new Set(lateMirror(s)?[]:own.map(identity)),players=[],replacements=[];
 // Reserve distinct starting candidates before substituting to avoid unnecessarily removing later legitimate starters.
 const originalIds=new Set(selected.map(identity));
 for(const [slot,p] of selected.entries()){
  let q=p;
  if(used.has(identity(q))||!inPool(q,s.poolPreset)){
   const outOfPool=!inPool(q,s.poolPreset);
   const unavailable=new Set([...used,...originalIds]);q=replaceOrdinary(s,p,stage.season,unavailable,slot);
   replacements.push({from:publicCard(p),to:publicCard(q),reason:(outOfPool?'年代池筛选 · ':'')+(yearsPlayed(q,stage.season)?'同赛季同类球员':'跨年代相近球员')});
  }
  used.add(identity(q));players.push(clone(q));
 }
 // Bench size matches progression, capped at 12; choose real role players with positional/skill fit.
 if(lateMirror(s))for(const p of own)used.add(identity(p));
 const count=Math.min(LEGACY_ROSTER,8+Math.floor(s.round/3));
 while(players.length<count){
  const available=Object.values(s.pool).filter(p=>!p.conquestOnly&&!p.n.startsWith('lebron@')&&inPool(p,s.poolPreset)&&!used.has(identity(p))&&value(p)<=Math.min(4,2.5+Math.floor(s.round/4)*.5));
  const local=available.filter(p=>yearsPlayed(p,stage.season));
  const q=[...(local.length?local:available)].sort((a,b)=>scoreSupport(b,players)-scoreSupport(a,players)||a.n.localeCompare(b.n))[0];
  insist(q,'对手替补不足');used.add(identity(q));players.push(clone(q));
 }
 assertMatch(own,players,false,lateMirror(s),true,boundExtra(s));
 return {kind:'ordinary',name:stage.season+' 最佳'+['','一','二','三'][stage.tier]+'阵'+(replacements.some(r=>r.reason.startsWith('年代池筛选'))?'（年代主题）':''),season:stage.season,style:stage.style,
 description:'以历史最佳阵容为主题；使用代表赛季能力，重复或年代池外球员按同赛季优先规则替换。',players,replacements};
}
// Registry-style hook: events are chosen at the mode layer and alter only a game snapshot.
const PLAYER_EVENTS=[
 {id:'skyhook',player:'Kareem',name:'天勾无解',description:'低位进攻和终结临时加强。',chance:.28,patch:{r:[3,1,0,8],draw:3}},
 {id:'showtime',player:'Magic',name:'Showtime',description:'传球组织、控球、篮下终结、低位和耐力临时加强；适合持球组织与转换进攻。',chance:.28,patch:{r:[5,0,0,1],pass:7,handle:5,stam:3}},
 {id:'bigbird',player:'Bird',name:'大鸟时刻',description:'中远投与传球临时加强。',chance:.28,patch:{r:[0,7,7,1],pass:4}},
 {id:'diesel',player:'Shaq',name:'禁区统治',description:'篮下、低位、篮板和身体对抗加强；罚球不额外变强。',chance:.28,patch:{r:[7,0,0,8],d:[0,5,5,0],reb:5,draw:4}},
 {id:'fundamental',player:'Duncan',name:'稳如磐石',description:'内线防守、篮板和低位基本功加强。',chance:.28,patch:{r:[2,3,0,4],d:[0,6,7,2],reb:5}},
 {id:'hundred',player:'Wilt',name:'百分先生',description:'篮下和低位临时加强，本场开局体力恢复至100%、耐力满格，挑战个人得分极限。',chance:.28,patch:{r:[8,2,0,6],reb:4}},
 {id:'rings',player:'Russell',name:'指环王的防线',description:'协防、护筐、篮板及防守判断加强。',chance:.28,patch:{d:[3,7,8,5],reb:7}},
 {id:'mamba',player:'Kobe',name:'曼巴时刻',description:'上场失利后的中远投、突破与控球加强。',condition:'loss',chance:.50,patch:{r:[5,8,5,3],handle:4,draw:4}},
 {id:'splash',player:'Curry',name:'三分雨',description:'外线投射、控球和投篮倾向加强，仍由引擎决定命中。',chance:.28,patch:{r:[0,3,10,0],handle:3,w:[0,0,8,0]}},
 {id:'air',player:'Dr J',name:'空中漫步',description:'篮下空切、终结和转换能力加强。',chance:.32,patch:{r:[9,2,0,1],draw:5,stam:3,w:[7,0,0,0]}}
];
function eventRoll(seed,id,round){
 let x=(seed^Math.imul(round,0x9e3779b9))>>>0;
 for(const c of id){x=Math.imul(x^c.charCodeAt(0),16777619)>>>0}
 x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)/4294967296
}
function owns(s,id){return s.pool[id]&&s.roster.some(k=>identity(s.pool[k])===identity(s.pool[id]))}
function genericEvent(s){
 const round=heartMode(s)?regularGameNumber(s):regularRound(s),last=s.matches.filter(m=>!m.warmup).at(-1);
 return PLAYER_EVENTS.filter(e=>!s.events.used?.includes(e.id)&&owns(s,e.player)&&
   (!e.condition||e.condition==='loss'&&last?.result.winner===1)&&eventRoll(s.seed,e.id,round)<e.chance)
  .sort((a,b)=>eventRoll(s.seed,b.id+'priority',round)-eventRoll(s.seed,a.id+'priority',round))[0];
}
function patchEvent(a,event){
 const p=clone(a);
 for(const [key,delta] of Object.entries(event.patch)){
  if(Array.isArray(delta)){p[key]=p[key].map((v,i)=>v+delta[i]);}
  else p[key]=Math.min(110,p[key]+delta);
 }
 if(event.id==='hundred'){p.stam=100;p.recovery=100;}
 return p;
}
function regularRound(s){return s.route.slice(0,s.round+1).filter(r=>!r.hidden).length}
function lateMirror(s,index=s.round){const r=s.route.slice(0,index+1).filter(x=>!x.hidden).length;const total=s.route.filter(x=>!x.hidden).length;return !s.route[index]?.hidden&&r>=total-2&&r<=total}
function mirrorPairs(s){
 if(!lateMirror(s)||!s.opponent)return [];
 const map=new Map(s.opponent.players.map(p=>[identity(p),p]));
 return s.roster.map(id=>s.pool[id]).filter(p=>map.has(identity(p))).map(p=>{
  const person=identity(p),other=map.get(person),locked=s.realLock===p.n,forcedByCoach=s.coachId==='grandma'&&identity(p)===identity(s.pool.Shaq);
  const trueSide=forcedByCoach||locked||eventRoll(s.seed,'mirror:'+person,heartMode(s)?regularGameNumber(s):regularRound(s))<.5?0:1;
  return {person,ownId:p.n,opponentId:other.n,trueSide,locked,forcedByCoach}
 });
}
function mirrorGame(s,teams,pairs){
 const out=teams.map(t=>t.map(p=>clone(p)));
 const legends=new Set((s.top15??[]).map(id=>identity(s.pool[id])));
 for(const p of out.flat())p.effortPool=participationPool(p,legends.has(identity(p)));
 for(const pair of pairs){
  const [a,b]=[out[0].findIndex(p=>identity(p)===pair.person),out[1].findIndex(p=>identity(p)===pair.person)];
  const indices=[a,b],real=out[pair.trueSide][indices[pair.trueSide]],side=1-pair.trueSide,fake=out[side][indices[side]];
  const f=clone(fake),round=heartMode(s)?regularGameNumber(s):regularRound(s);
  // Olympic editions must retain their own age/stage even when the same
  // player appears on the other side in a different representative season.
  const ageEdition=real.ageAtEvent!=null||fake.ageAtEvent!=null;
  const source=ageEdition?fake:real;
  const modifier=(v,key)=>v*(eventRoll(s.seed,'clone:'+pair.person+':'+key,round)<.5?.95:1.05);
  for(const key of ['r','d'])f[key]=source[key].map((x,i)=>Math.round(modifier(x,key+i)));
  for(const key of ['pass','handle','reb','draw','stam','recovery'])if(Number.isFinite(source[key])){const v=Math.round(modifier(source[key],key));f[key]=['stam','recovery'].includes(key)?Math.min(100,v):v;}
  f.ft=Math.min(.99,modifier(source.ft,'ft'));f.w=clone(source.w);
  f.portraitId=fake.n;f.n='mirror-'+side+'-'+fake.n;f.cn=(fake.cn||fake.fullName||fake.n)+'（分身）';f.mirrorRole='clone';
  f.ratingNotice=ageEdition?(fake.ratingNotice?fake.ratingNotice+'；':'')+'奥运时代镜像分身：保留各自赛季能力，以本人的赛季卡逐项独立±5%（仅本场）':'同人镜像战分身：以真身能力为基准逐项独立±5%（仅本场）';
  real.mirrorRole='real';out[side][indices[side]]=f;
 }
 if(s.coachId==='grandma')for(const [side,t] of out.entries())for(const [i,p] of t.entries())if(identity(p)===identity(s.pool.Shaq)){
  const multiplier=side===0?1.10:.90,q=clone(p),source=side===1?(teams[side].find(x=>identity(x)===identity(p))??p):p;
  for(const key of ['r','d'])q[key]=source[key].map(v=>Math.round(v*multiplier));
  for(const key of ['pass','handle','reb','draw','stam','recovery'])if(Number.isFinite(source[key])){const v=Math.round(source[key]*multiplier);q[key]=['stam','recovery'].includes(key)?Math.min(100,v):v;}
  q.ft=Math.min(.99,side===0?source.ft+.25:source.ft*multiplier);q.w=clone(source.w);q.ratingNotice=(q.ratingNotice?q.ratingNotice+'；':'')+(side===0?'奶奶彩蛋：本场属性+10%，罚球+25个百分点':'奶奶彩蛋：对方奥尼尔本场属性-10%');t[i]=q;
 }
 if(heartMode(s)&&s.trainingCard)out[0]=trainedRoster(out[0],s.trainingCard);
 if(s.coachId==='walton')out[0]=waltonBoostRoster(out[0],(s.seed^Math.imul(s.round+1,0x9e3779b9))>>>0);
 return out
}
function scheduleEvents(s){
 const flu=s.events.flu,hasJordan=s.roster.some(id=>identity(s.pool[id])===identity(s.pool.Jordan));
 if(flu.used||isWarmup(s))return;
 if(!hasJordan){flu.scheduled=null;return}
 const start=heartMode(s)?regularGameNumber(s):regularRound(s)+(s.route[s.round]?.hidden?1:0);
 if(start>9){flu.scheduled=null;return}
 if(flu.scheduled==null||flu.scheduled<start)flu.scheduled=start+Math.floor(random(s)*(10-start));
}
function publicPlayerEvent(s,event){
 const player=s.roster.map(id=>s.pool[id]).find(p=>identity(p)===identity(s.pool[event.player]));
 return {id:event.id,name:event.name,description:event.description,playerId:player?.n??event.player,playerName:player?.cn||player?.fullName||player?.n||event.player};
}
function activeEvents(s){
 const round=heartMode(s)?regularGameNumber(s):regularRound(s);if(round>9||isWarmup(s)||s.route[s.round]?.hidden||s.guest)return [];
 if(!s.events.death.used&&s.events.death.pending&&owns(s,'LeBron'))
  return [publicPlayerEvent(s,{id:'death',player:'LeBron',name:'死亡之瞳',description:'本场攻防、组织、篮板与耐力全面加强。'})];
 if(!s.events.flu.used&&s.events.flu.scheduled===round&&owns(s,'Jordan'))
  return [publicPlayerEvent(s,{id:'flu',player:'Jordan',name:'流感之战',description:'开局体力最高65%，耐力下降、体力消耗加快；中投和三分判定加强。'})];
 const event=genericEvent(s);return event?[publicPlayerEvent(s,event)]:[];
}
function ready(s){if(s.teamCoreConfig){const resolved=resolveTeamCores(s.roster.map(id=>s.pool[id]),s.teamCoreConfig);s.teamCoreConfig={primary:resolved.primary,auxiliary:resolved.auxiliary}}s.phase='ready';scheduleEvents(s);s.opponent=nextOpponent(s);if(s.realLock&&!mirrorPairs(s).some(p=>p.ownId===s.realLock))s.realLock=null}
function recruitRoster(s,id,release,player=s.pool[id]){
 insist(release==null||release!==s.shielded,'被保护球员本场不能替换');
 insist(!s.boundGift||release!==s.boundGift,'教练绑定赠送球员不可替换');
 insist(player,'球员不存在');
 // Check identity before release: giving up the same person is not a recruitment.
 insist(!s.roster.some(k=>identity(s.pool[k])===identity(player)),'球员已在阵容中');
 insist(!s.eliminated.some(k=>identity(s.pool[k])===identity(player)),'球员已被淘汰，需要复活卡');
 const copy=[...s.roster];
 if(copy.length>=rosterLimit(s)){insist(copy.includes(release),'阵容已满，必须指定替换球员');copy.splice(copy.indexOf(release),1)}
 else if(release!=null){insist(copy.includes(release),'无效替换球员');copy.splice(copy.indexOf(release),1)}
 copy.push(id);return copy;
}
function applyRecruit(s,id,release){
 s.roster=recruitRoster(s,id,release);s.autoBench=s.autoBench.filter(k=>k!==release&&k!==id);
}
function recruitChoices(s,previous=[],count=3){
 const all=listCandidates(s,new Set(previous.map(id=>identity(s.pool[id]))));
 const selected=[];const area=Math.min(10,3+Math.floor(s.round/2));
 for(let k=0;k<count;k++){
  const available=all.filter(p=>!selected.some(id=>identity(s.pool[id])===identity(p)));
  let pool=available.filter(p=>value(p)<=area);
  if(fullDraft(s)&&!pool.length&&available.length){const min=Math.min(...available.map(value));pool=available.filter(p=>value(p)===min);}
  const own=s.roster.map(id=>s.pool[id]);
  selected.push(weighted(s,pool,p=>(scoreSupport(p,own)+value(p)*3)*challengeOfferWeight(s.challenge,p)).n);
 }
 return selected;
}
// Only the ordinary pregame card uses targeted recruitment. Keep the
// postgame reward draw, legendary companions and their costs independent.
function evaluateRecruit(s){
 return recruitEvaluator({roster:s.roster.map(id=>s.pool[id]),limit:rosterLimit(s),
  protectedIds:[s.boundGift,s.shielded],temporaryIds:s.autoBench,coverage:positionalCoverage});
}
function targetedOffer(s,count,previous=[],retained=[]){
 const pool=listCandidates(s,new Set(previous.map(id=>identity(s.pool[id]))));
 return recommendRecruits({pool,count,retained:retained.map(id=>s.pool[id]),evaluate:evaluateRecruit(s),
  weight:p=>challengeOfferWeight(s.challenge,p),avoidStars:s.challenge?.id==='no-superstar',
  draw:(shortlist,weight)=>weighted(s,shortlist,weight)});
}
function openRecruit(s,useScout=false){
 insist(s.cards.recruit>0,'没有招募卡');insist(!s.recruitOffer,'已经打开招募候选');
 if(useScout){insist(s.cards.scout>0,'没有球探卡');s.cards.scout--}
 s.recruitOffer=targetedOffer(s,useScout?5:3);s.recruitSource=null;s.singleRefreshUsed=false;
}
function currentOffer(s){
 if(s.phase==='draft')return s.offer;
 if(s.phase==='postgame')return s.postOffer;
 if(s.phase==='ready')return s.recruitOffer;
}
function singleRefreshes(s){
 if(!currentOffer(s)?.length)return 0;
 return s.phase==='draft'?draftRefreshUsed(s).filter(used=>!used).length:s.recruitSource?0:fullDraft(s)&&s.phase==='postgame'?s.winRefreshes:Number(!s.singleRefreshUsed);
}
function refreshOne(s,id){
 const offer=currentOffer(s),index=offer?.indexOf(id)??-1;
 insist(index>=0,'只能换掉当前候选中的一人');
 insist(singleRefreshes(s)>0,'单人刷新次数已用完');
 if(s.phase==='draft'){
  refreshDraft(s,index);
 }else{
  offer[index]=s.phase==='ready'?targetedOffer(s,1,offer,offer.filter(k=>k!==id))[0]:recruitChoices(s,offer,1)[0];
  if(fullDraft(s)&&s.phase==='postgame')s.winRefreshes--;else s.singleRefreshUsed=true;
 }
}
function futureBosses(s){return Object.fromEntries(s.route.slice(s.round+(['reward','postgame','conquest'].includes(s.phase)?1:0)).filter(r=>r.kind==='boss'&&!r.hidden).map(r=>[r.bossId,s.bosses[r.bossId]]))}
function bossChanges(s,person,roster){
 const occupied=new Set(roster.map(k=>identity(s.pool[k]))),changes={};
 for(const b of Object.values(futureBosses(s))){
  const stageIndex=s.route.findIndex((r,i)=>i>=s.round&&r.bossId===b.id);if(lateMirror(s,stageIndex))continue;
  if(!b.members.some(k=>identity(s.pool[k])===person))continue;
  const next={...b,members:[...b.members],reserves:[...b.reserves]};
  for(let i=0;i<next.members.length;i++){
   const current=s.pool[next.members[i]];
   if(identity(current)!==person)continue;
   const used=new Set(next.members.map(k=>identity(s.pool[k])));
   const legal=next.reserves.map(k=>s.pool[k]).filter(p=>!used.has(identity(p))&&!occupied.has(identity(p)));
   const sub=[...legal].sort((a,c)=>similar(current,a,b.season)-similar(current,c,b.season)||a.n.localeCompare(c.n))[0];
   insist(sub,'Boss '+b.name+' 无合法历史替补，征召未执行');
   next.reserves=next.reserves.filter(k=>k!==sub.n);next.members[i]=sub.n;
  }
  changes[b.id]=next;
 }
 return changes;
}
function legendRecruitCandidates(s,card){
 if(!storyMode(s)||!s.draftedStar||!['legendAlly','oldAlly'].includes(card))return [];
 const core=s.pool[s.draftedStar];if(!core)return [];
 const source=card==='legendAlly'?s.top15.filter(id=>coreSlotFor(s.pool[id])!==coreSlotFor(core)):formerTeammates(core,s.pool);
 const releases=s.roster.length<rosterLimit(s)?[null]:s.roster.filter(id=>id!==s.boundGift&&id!==s.shielded);
 return [...new Set(source)].map(id=>s.pool[id]).filter(p=>p&&inPool(p,s.poolPreset)&&!owns(s,p.n)&&(!s.boundGift||identity(p)!==identity(s.pool[s.boundGift]))&&!(s.challenge?.id==='no-superstar'&&value(p)>=6)&&releases.some(release=>{
  try{const roster=recruitRoster(s,p.n,release);bossChanges(s,identity(p),roster);return true;}catch(e){if(e.status!==409)throw e;return false}
 }));
}
function drawLegendRecruit(s,card){
 insist(storyMode(s)&&s.phase==='ready'&&!seriesGames(s).length&&s.cards[card]>0&&!s.recruitOffer,'仅可在新对手赛前使用此卡');
 const candidates=legendRecruitCandidates(s,card);insist(candidates.length,'没有符合条件的合法队友，卡片未消耗');
 const {counts}=rosterPositions(s.roster.map(id=>publicCard(s.pool[id]))),depth=p=>Math.min(...p.pos.map(k=>counts[k]));
 const p=weighted(s,candidates,p=>(1+Math.min(10,value(p))*.16)*(1+Math.max(0,4-depth(p))*.18));
 s.recruitOffer=[p.n];s.recruitSource=card;s.singleRefreshUsed=true;
}
function storyView(s){
 if(!storyMode(s)||!s.draftedStar)return null;
 const chapter=legendChapter({core:s.pool[s.draftedStar],pool:s.pool,opponent:s.phase==='draft'?null:s.opponent,round:s.round+1,last:s.matches.at(-1),terminal:['won','lost'].includes(s.phase),won:s.mainWon});
 if(!chapter)return null;
 return {...chapter,reply:s.storyReplies?.[chapter.key]??null};
}
function facingBoss(s){
 const stage=s.route[s.round];
 return s.phase==='ready'&&(!heartMode(s)||!seriesGames(s).length)&&s.cards.summon>0&&stage?.kind==='boss'&&!stage.hidden?s.bosses[stage.bossId]:null;
}
function summonPool(s,release){
 const boss=facingBoss(s);
 if(!boss)return [];
 const seen=new Set(),plans=[];
 for(const id of boss.members){
  if(!inPool(s.pool[id],s.poolPreset))continue;
  const person=identity(s.pool[id]);
  if(seen.has(person))continue;
  seen.add(person);
  try{
   const roster=recruitRoster(s,id,release);
   plans.push({id,roster,changes:bossChanges(s,person,roster)});
  }catch(e){if(e.status!==409)throw e}
 }
 return plans;
}
function canSummon(s){
 if(!facingBoss(s))return false;
 const releases=s.roster.length<rosterLimit(s)?[null]:s.roster.filter(id=>id!==s.shielded&&id!==s.boundGift);
 return releases.some(id=>summonPool(s,id).length>0);
}
function summon(s,action){
 insist(facingBoss(s),'仅可在当前常规 Boss 战前征召');
 insist(action.id===undefined&&action.bossId===undefined,'征召由系统随机抽取，不能指定球员或对手');
 insist(s.roster.length<rosterLimit(s)||s.roster.includes(action.release),'阵容已满，必须指定替换球员');
 const pool=summonPool(s,action.release);
 insist(pool.length,'当前对手没有可征召的球员');
 const {id,roster,changes}=sample(s,pool);
 s.roster=roster;s.autoBench=s.autoBench.filter(k=>k!==action.release&&k!==id);Object.assign(s.bosses,changes);
 if(identity(s.pool[id])===identity(s.pool.LeBron))s.route=s.route.filter((r,i)=>!r.hidden||i<s.round);
 s.cards.summon--;s.summonOffered=true;s.recruitOffer=null;s.recruitSource=null;
 s.lastNotice='S 级征召 · '+(s.pool[id].cn||id)+' 已加入';
 ready(s);
}
function drawCards(s,available){
 const cards=[];
 while(cards.length<3){const c=weighted(s,available.filter(x=>!cards.includes(x)),x=>CARD_COPIES[CARD_GRADES[x]]);cards.push(c)}
 return cards;
}
function rewards(s,regularCompleted){
 const list=seatRules(s)?['recruit','refresh','revive','shield','scout','rest']:['recruit','refresh','revive'];
 const stage=s.route[s.round];
 if(!s.summonOffered&&!s.cards.summon&&!stage.hidden&&stage.kind==='boss'&&[4,8].includes(regularCompleted)
    &&Object.keys(futureBosses(s)).some(id=>id!==stage.bossId)&&(seatRules(s)||random(s)<.15)){
  if(seatRules(s))list.push('summon');else {list[2]='summon';s.summonOffered=true;}
 }
 if(!seatRules(s))return list;
 const picked=drawCards(s,list);if(picked.includes('summon'))s.summonOffered=true;return picked;
}
function heartCardChoices(s){
 const round=regularRound(s),stage=s.route[s.round],won=s.matches.at(-1)?.seriesWinner===0;
 const list=['recruit','refresh','revive','scout','rest',...TRAINING_CARDS.map(c=>c.id)];
 if(round>=9)list.push('real');
 if(storyMode(s))for(const card of ['legendAlly','oldAlly'])if(legendRecruitCandidates(s,card).length)list.push(card);
 if(won&&!s.summonOffered&&!s.cards.summon&&!stage.hidden&&stage.kind==='boss'&&Object.keys(futureBosses(s)).some(id=>id!==stage.bossId))list.push('summon');
 return list;
}
function heartReward(s,exclude=null){
 const id=weighted(s,heartCardChoices(s).filter(x=>x!==exclude),x=>CARD_COPIES[HEART_CARD_GRADES[x]]);
 if(id==='summon')s.summonOffered=true;
 return id;
}
function mixedPost(s){
 s.phase='postgame';s.postOffer=recruitChoices(s,[],2);s.postCard=heartReward(s);s.singleRefreshUsed=false;
}
function concludeHearts(s){
 const phase=s.route[s.round];
 if(!phase.hidden&&[3,5,9,11].includes(regularRound(s))){
  const card=heartReward(s);s.cards[card]=(s.cards[card]??0)+1;s.lastNotice='额外赠送 · '+HEART_CARD_NAMES[card];
 }
 s.postCard=null;s.postOffer=null;s.conquestOffer=null;s.round++;ready(s);
}
function eligibleConquest(s){
 const own=new Set(s.roster.map(id=>identity(s.pool[id])));
 const legal=s.opponent.players.filter(p=>!own.has(identity(p))&&!s.eliminated.some(k=>identity(s.pool[k])===identity(p))).filter(p=>{
  try{bossChanges(s,identity(p),s.roster);return true}catch{return false}
 });
 legal.sort((a,b)=>power(b)-power(a)||value(b)-value(a)||a.n.localeCompare(b.n));
 return legal.slice(0,3);
}
function newConquest(s){
 if(!s.conquestEnabled||s.route[s.round].hidden||regularRound(s)<=3)return null;
 // The just-defeated stage is not a future Boss; filter before selecting.
 const old=s.phase;s.phase='conquest';
 const eligible=eligibleConquest(s);s.phase=old;
 if(!eligible.length)return null;
 const p=clone(sample(s,eligible));return {...p,n:'conquest@'+(s.round+1)+':'+p.n,canonicalId:identity(p),portraitId:p.portraitId??p.n,conquestOnly:true};
}
const SERIES_FATIGUE_PER_MINUTE=.8;
function openingMatchEnergy(s,p,side=0){
 if(heartMode(s))return openingEnergy(seriesStatus(s)?.complete?[]:seriesGames(s),p,side,side===0?s.restBoost:0,SERIES_FATIGUE_PER_MINUTE);
 return side===1?100:openingEnergy(s.matches,p,side,s.restBoost);
}
function conclude(s,won,stage){
 const regularCompleted=s.route.slice(0,s.round+1).filter(r=>!r.hidden).length;
 const queue=[];
 if(won)queue.push({kind:'victory',cards:rewards(s,regularCompleted)});
 if(!stage.hidden&&[3,5,9,11].includes(regularCompleted)){
  const available=regularCompleted<=3?['recruit','scout','shield','refresh','rest']:['shield','scout','revive','recruit','refresh','rest',...(regularCompleted>=9?['real']:[])];
  const cards=seatRules(s)?drawCards(s,[...available,'seat']):[];
  if(!seatRules(s))while(cards.length<3){const c=sample(s,available.filter(x=>!cards.includes(x)));cards.push(c)}
  queue.push({kind:'skill',cards});
 }
 if(queue.length){const first=queue.shift();s.reward=first.cards;s.rewardKind=first.kind;s.rewardQueue=queue;s.phase='reward'}
 else{s.round++;ready(s)}
}
export function expeditionView(s){
 if(journeyDirective(s.directive)!==s.directive)s={...s,directive:journeyDirective(s.directive)};
 const coachRefreshUsed=(s.coachOffer??[]).map((_,i)=>Boolean(s.coachReplaced?.[i]));
 const draftUsed=s.phase==='draft'?draftRefreshUsed(s):[];
 const own=s.roster.map(id=>publicCard(s.pool[id])),op=s.opponent,pairs=mirrorPairs(s);
 for(const p of own){
  p.temporary=s.autoBench.includes(p.id);
  p.effortPool=participationPool(s.pool[p.id],s.top15?.includes(p.id));
 }
 const aiBoost=s.live?.match.aiBoost??(s.phase==='ready'?opponentBoost(s):0);
 const previews=op&&s.phase==='ready'?mirrorGame(s,[battleRoster(s),op.players],pairs):null;
 const preview=previews?previews[1].map(p=>boostedOpponent(p,aiBoost)):null;
 const scout=preview?scoutOpponent(preview,previews[0]):null;
 if(previews)for(const p of own){const boosted=previews[0].find(x=>identity(x)===p.canonicalId&&x.coachPerk==='walton-role-boost');if(boosted)p.coachPerk=boosted.coachPerk;}
 const candidate=id=>({...publicCard(s.pool[id]),effortPool:participationPool(s.pool[id],s.top15?.includes(id)),...(storyMode(s)&&starRound(s)&&s.challenge?.id!=='no-superstar'?{coreDraftValue:LEGEND_CORE_COST}:{}),openingEnergy:openingMatchEnergy(s,s.pool[id],0)});
 const assess=s.recruitOffer&&!s.recruitSource?evaluateRecruit(s):null;
 const recruitOffer=s.recruitOffer?.map(id=>{
  const card=candidate(id),fit=assess?.(s.pool[id]);
  if(fit)card.recruitFit={reason:fit.reason,replaceId:fit.replaceId};
  return card;
 })??null;
 const ev=new Set(activeEvents(s).map(e=>e.id));for(const p of own){p.openingEnergy=openingMatchEnergy(s,s.pool[p.id],0);if(ev.has('flu')&&p.id==='Jordan')p.openingEnergy=Math.min(65,p.openingEnergy);if(ev.has('hundred')&&p.id==='Wilt')p.openingEnergy=100;}
 if(previews)for(const p of own){
  const pair=pairs.find(x=>x.ownId===p.id);
  if(!pair)continue;
  const edition=previews[0].find(x=>identity(x)===pair.person);
  // Keep the roster/recruitment ID, but display the actual match edition on
  // both sides. This is a view only; the stored base player stays unchanged.
  if(edition)Object.assign(p,publicCard(edition),{id:pair.ownId});
 }
 const {slots}=rosterPositions(own);
 own.forEach((p,i)=>{p.assignedPosition=slots[i]});
 return {...(heartMode(s)?{heartMode:true,hearts:s.hearts,heartLimit:s.heartLimit,seriesFormat:s.seriesFormat,series:seriesStatus(s),conquestEnabled:s.conquestEnabled,trainingCard:s.trainingCard??null,trainingCards:TRAINING_CARDS,conquestOffer:s.conquestOffer?publicCard(s.conquestOffer):null,postCard:s.postCard??null}:{}),...(s.challenge?{challenge:expeditionChallengeProgress(s)}:{}),...(s.draftBudget?{draftBudget:draftBudgetView(s.draftBudget)}:{}),revision:s.revision,phase:s.phase,...(storyMode(s)?{legendStories:true,coreDraftValue:LEGEND_CORE_COST,story:storyView(s),canLegendRecruit:['legendAlly','oldAlly'].filter(k=>s.phase==='ready'&&!seriesGames(s).length&&s.cards[k]>0&&legendRecruitCandidates(s,k).length),recruitSource:s.recruitSource??null}:{}),...(s.gmDecisionMode==='interactive'?{gmDecisionMode:s.gmDecisionMode,gmDecision:s.gmDecision??null,gmDecisionLog:s.gmDecisionLog??[],gmDecisionAuto:!!s.gmDecisionAuto}:{}),...(fullDraft(s)?{fullDraft:true,warmup:isWarmup(s),winRefreshes:s.winRefreshes,draftTarget:draftTarget(s),boundGift:s.boundGift??null}:{}),coachBonds:s.coachId?coachBondsForRoster(s.coachId,previews?.[0]??s.roster.map(id=>s.pool[id])):[],coach:s.coachId?coachCard(s.coachId,DIRECTIVE_FOCUS[s.directive??'trust']??null):s.phase==='coach'?null:coachCard(defaultCoachId),coachOffer:(s.coachOffer??[]).map(id=>coachCard(id)),gmDirectives:GM_DIRECTIVES,directive:s.directive??'trust',giftedShaq:!!s.giftedShaq,seed:s.seed,engineVersion:s.engineVersion,difficulty:s.difficulty,poolPreset:poolPreset(s.poolPreset),round:s.round+1,
  coachRefreshUsed,coachRefreshes:coachRefreshUsed.filter(used=>!used).length,draftRefreshUsed:draftUsed,
  route:s.route.map((r,i)=>({index:i+1,kind:r.kind,label:fullDraft(s)&&i===0?'热身赛':r.hidden&&i>s.round?'隐藏挑战':r.kind==='boss'?s.bosses[r.bossId].name:r.kind==='champion'?r.name:r.season+' 最佳'+['','一','二','三'][r.tier]+'阵',hidden:!!r.hidden})),
  teamCores:journeyCores(s),openingLineup:previews&&previews[0].length>=5&&previews[0].every(p=>Array.isArray(p.r)&&Array.isArray(p.d))?openingPreview(s,[previews[0],preview]):null,decisionLineup:decisionLineupView(s),roster:own,rosterLimit:rosterLimit(s),seatRules:seatRules(s),minRoster:seatRules(s)?MIN_ROSTER:5,starterLossChance:starterLossChance(regularRound(s)),lossSeats:lossSeats(regularRound(s),10),cardGrades:heartMode(s)?HEART_CARD_GRADES:CARD_GRADES,cardCopies:CARD_COPIES,potentialSynergies:potentialSynergies(s.roster.map(id=>s.pool[id])),synergyCatalog:synergyCatalog(),guest:s.guest?publicCard(s.guest):null,favorTriggered:s.favorTriggered,eliminated:s.eliminated.map(candidate),easterTriggered:s.easterTriggered,mainWon:s.mainWon,autoBench:[...s.autoBench],draftRound:s.draftRound,refreshes:s.phase==='draft'?singleRefreshes(s):s.refreshes,offer:s.offer.map(candidate),
  cards:clone(s.cards),restBoost:s.restBoost,shielded:s.shielded,realLock:s.realLock,mirrors:pairs,reward:[...s.reward],rewardKind:s.rewardKind,activeEvents:activeEvents(s),style:s.style,rules:s.rules,recruitOffer,
  top15:s.top15??[],starRound:starRound(s),draftedStar:s.draftedStar??null,draftPath:draftPath(s),coreSlot:s.coreSlot??s.template?.slot??null,singleRefreshes:singleRefreshes(s),
  template:s.template?publicCard(s.pool[s.template.id]):null,draftSlot:s.phase==='draft'?draftSlot(s):null,
  simulation:normalizeSimulation(s.simulation),live:liveView(s.live,s.simulation,s.gmDecision),review:s.phase==='review'?reviewView(s):null,aiBoost,opponentBoostEnabled:s.opponentBoostEnabled===true,
  postOffer:s.postOffer?.map(candidate)??null,canSummon:canSummon(s),scout,
  opponent:op?{...op,players:op.players.map((p,i)=>preview?{...publicCard(preview[i]),id:p.n}:publicCard(p))}:null,lastNotice:s.lastNotice,
  campaignMvp:campaignMvp(s.matches),matches:s.matches.map((m,i)=>({index:i,round:m.round,opponent:m.opponent,score:m.result.score,winner:m.result.winner,seed:m.result.seed,teamStats:m.teamStats,mvp:m.mvp,coachReport:m.coachReport,scoutingReview:m.scoutingReview??reviewMatch(m),events:m.events,eliminated:m.eliminated,eliminatedPlayers:m.eliminatedPlayers,seatLoss:m.seatLoss,departed:m.departed,aiBoost:m.aiBoost,hidden:m.hidden,...(m.gmDecisions?{gmDecisions:m.gmDecisions}:{}),...(m.storyReply?{storyReply:m.storyReply}:{}),...(m.warmup?{warmup:true}:{}),...(m.seriesGame?{seriesGame:m.seriesGame,seriesBestOf:m.seriesBestOf,seriesScore:m.seriesScore,seriesComplete:m.seriesComplete,seriesWinner:m.seriesWinner,heartLoss:m.heartLoss,trainingCard:m.trainingCard,heartRevived:!!m.heartRevived}:{}),...(m.challengeEvidence?{challengeEvidence:clone(m.challengeEvidence)}:{})}))};
}
function favorPlayer(s){
 const a=s.pool.LeBron,b=s.pool.Jordan,c=s.pool.Curry,all=[a,b,c];
 const maximum=key=>Math.max(...all.map(p=>p[key]));
 const vec=key=>range(4).map(i=>Math.max(...all.map(p=>p[key][i])));
 const w=range(4).map(i=>Math.round(sum(all.map(p=>p.w[i]))/3));
 return {...clone(a),n:'favor-lebron-michael-curry',canonicalId:'favor-lebron-michael-curry',
  cn:'勒布朗·迈克尔·库里',fullName:'LeBron Michael Curry',season:'虚构彩蛋 · 一场限定',pos:[0,1,2,3],valueScore:10,
  r:vec('r'),d:vec('d'),pass:maximum('pass'),handle:maximum('handle'),reb:maximum('reb'),stam:maximum('stam'),ft:maximum('ft'),draw:maximum('draw'),w,
  ratingNotice:'虚构篮球之神眷顾，取三位球星主要能力长处，仅本场可用'};
}
function battleRoster(s){
 const events=new Set(activeEvents(s).map(e=>e.id));
 const p=s.roster.map(id=>{const a=s.pool[id];
  if(events.has('flu')&&identity(a)===identity(s.pool.Jordan))return {...clone(a),stam:Math.max(40,a.stam-35),r:[a.r[0],a.r[1]+8,a.r[2]+8,a.r[3]]};
  if(events.has('death')&&identity(a)===identity(s.pool.LeBron))return {...clone(a),r:a.r.map(x=>x+5),d:a.d.map(x=>x+5),pass:a.pass+5,handle:a.handle+5,reb:a.reb+5,stam:Math.min(110,a.stam+8),draw:a.draw+4,ft:Math.min(.99,a.ft+.025)};
  const generic=PLAYER_EVENTS.find(e=>events.has(e.id)&&identity(a)===identity(s.pool[e.player]));
  return generic?patchEvent(a,generic):a});
 if(!s.guest)return p;
 p.splice(2,0,s.guest);return p;
}
function matchOptions(s,match){
 const star=s.matches.length===0&&!s.teamCoreConfig?match.teams[0].find(p=>p.n===s.draftedStar)?.n:null;
 const id=s.coachId??defaultCoachId;
 const coach=match.adaptiveCoach?async(view,review)=>{
  const directive=journeyDirective(review?.effective??s.directive),cv=match.coreRoles?{...view,teamCores:match.coreRoles[0],rotation:match.rotation}:view;
  const request=s.live?.pendingLineup;
  let plan=await createExpeditionCoach(id,directive,star,undefined,request?{...request,force:true}:match.opening)(cv);
  if(request){delete s.live.pendingLineup;plan.reason+=' · 经理本次轮换：'+(OPENING_STRATEGIES.find(x=>x.id===request.strategy)?.name??'指定阵容');}
  // Defensive, tempo and rotation requests do not replace the offensive lead.
  if(match.coreRoles)plan=applyTeamCorePlan(plan,cv,{journey:true,preferTactics:!['paint','three','teamwork','adaptive'].includes(directive)});
  if(match.starterRoles)plan=journeyRolePlan(plan,cv,match.starterRoles,id,directive);
  // Keep the existing bond suffix intact for report counting.
  const suffix=' · 专属羁绊：',at=plan.reason.indexOf(suffix);
  if(review?.note)plan.reason=at<0?plan.reason+' · '+review.note:plan.reason.slice(0,at)+' · '+review.note+plan.reason.slice(at);
  return plan;
 }:createExpeditionCoach(id,s.directive,star);
 const rival=npcCoach(s.difficulty,s.opponent.style);
 const opponentCoach=match.coreRoles?async view=>{const cv={...view,teamCores:match.coreRoles[1]};return automaticPoints(applyTeamCorePlan(await rival(cv),cv,{journey:true,preferTactics:s.opponent.style==='balanced'}),cv)}:rival;
 return {...match,rules:s.rules,simulation:normalizeSimulation(s.simulation),tacticalCoach:{id,mode:s.directive==='trust'?'auto':'manual'},
  responseLevels:[createExpeditionCoach(id,match.adaptiveCoach?'trust':s.directive,star).responseLevel,s.difficulty],
  ...(match.adaptiveCoach?{homeReview:createJourneyReview(id,s.directive)}:{}),coaches:[coach,opponentCoach]};
}
// Only victories starting with the fourth regular game build the next boost.
function opponentBoost(s){
 if(s.opponentBoostEnabled!==true)return 0;
 let regular=0,bonus=0;
 for(const m of s.matches){
  if(m.warmup)continue;
  if(heartMode(s)&&!m.seriesComplete)continue;
  if(!m.hidden)regular++;
  if((heartMode(s)?m.seriesWinner:m.result.winner)!==0)bonus=0;
  else if(!m.hidden&&regular>=4)bonus=Math.min(5,bonus+1);
 }
 return bonus;
}
function boostedOpponent(p,percent){
 if(!percent)return p;
 const boost=x=>Math.round(x*(100+percent)/100);
 return {...p,r:p.r.map(boost),d:p.d.map(boost),pass:boost(p.pass),handle:boost(p.handle),reb:boost(p.reb)};
}
const rosterPlayerIds=s=>[...s.roster,...(s.guest?[s.guest.n]:[])];
const openingStrategy=s=>OPENING_STRATEGIES.some(x=>x.id===s.openingSelection?.strategy)?s.openingSelection.strategy:'coach';
// The legend the manager drafted remains the default focal point. Keep
// the manager's explicit choices, and fall back if the legend has left.
function journeyCores(s){
 const roster=s.roster.map(id=>s.pool[id]),cores=resolveTeamCores(roster,s.teamCoreConfig);
 if(!s.roster.includes(s.draftedStar))return cores;
 const auxiliary=[...cores.recommended.primary,cores.recommended.auxiliary].find(id=>id&&id!==s.draftedStar)??null;
 const recommended={primary:[s.draftedStar],auxiliary,reason:'围绕建队核心发起进攻，按体力和对位调整'};
 return {...cores,...(cores.automatic?recommended:{}),recommended};
}
function openingContext(s,teams){
 const events=activeEvents(s),eventIds=new Set(events.map(e=>e.id));
 const initialEnergyByPlayer=Object.fromEntries(teams.flatMap((t,side)=>t.map(p=>{const energy=openingMatchEnergy(s,p,side);return [p.n,side===0&&eventIds.has('flu')&&identity(p)===identity(s.pool.Jordan)?Math.min(65,energy):side===0&&eventIds.has('hundred')&&identity(p)===identity(s.pool.Wilt)?100:energy]})));
 const baseOwn=s.roster.map(id=>s.pool[id]),baseWithGuest=[...baseOwn,...(s.guest?[s.guest]:[])],desired=journeyCores(s);
 const matchId=id=>teams[0].find(p=>baseWithGuest.some(q=>q.n===id&&identity(q)===identity(p)))?.n;
 const rosterId=id=>baseWithGuest.find(q=>teams[0].some(p=>p.n===id&&identity(q)===identity(p)))?.n;
 const coreRoles=[{primary:desired.primary.map(matchId).filter(Boolean),auxiliary:matchId(desired.auxiliary)??null,automatic:desired.automatic},resolveTeamCores(teams[1])];
 const strategy=openingStrategy(s),manual=(s.openingSelection?.lineup??[]).map(matchId);
 const opening=strategy==='manual'&&!(manual.length===5&&new Set(manual).size===5&&manual.every((id,slot)=>teams[0].some(p=>p.n===id&&positionFit(p,slot)>0)))?{strategy:'coach'}:{strategy,...(strategy==='manual'?{lineup:manual}:{})};
 return {initialEnergyByPlayer,coreRoles,events,opening,rosterId,matchId};
}
function openingPreview(s,teams,context=openingContext(s,teams),includePresets=true){
 const {initialEnergyByPlayer,coreRoles,opening,rosterId}=context;
 const G=createEngine(teams,s.rules,{simulation:normalizeSimulation(s.simulation)}),game=G.start(G.make(1,initialEnergyByPlayer));
 const view={...publicView(game,teams,0,'opening'),teamCores:coreRoles[0]};
 const star=s.matches.length===0&&!s.teamCoreConfig?teams[0].find(p=>p.n===s.draftedStar)?.n:null;
 const choose=request=>recommendOpeningFive(view,s.coachId??defaultCoachId,s.directive??'trust',star,request).map(rosterId);
 const ids=choose(opening);
 const presets=includePresets?Object.fromEntries(OPENING_STRATEGIES.filter(x=>x.id!=='manual').map(({id})=>[id,id===opening.strategy?ids:choose({strategy:id})])):undefined;
 const roles=view.ownRoster.map(p=>{
  const id=rosterId(p.n),defaults={...suggestedRoles(p),...suggestedPoints(p)};
  return {id,pool:p.effortPool,defaults,...defaults,...s.tendencies?.find(row=>row.id===id)};
 });
 const rotation=fullDraft(s)?planRotation(view,s.coachId??defaultCoachId,ids.map(context.matchId)):null;
 return {strategy:opening.strategy,choices:OPENING_STRATEGIES,lineup:ids,presets,roles,rotation:rotation?.regulars.map(rosterId),manual:opening.strategy==='manual',options:rosterPlayerIds(s)};
}
function pendingDirective(live){
 // 0.4.7 also set the reset flag for lineup edits (even after cancellation).
 // Only a real order leaves a matching entry at this paused game clock.
 if(!live?.pendingCoachReset)return false;
 const order=live.orders?.at(-1),game=live.snapshot.s;
 return order?.q===game.q&&order.clock===game.clock;
}
function decisionLineupView(s){
 const live=s.live;
 if(s.phase!=='live'||!live?.snapshot||!(s.gmDecision||live.intermission))return null;
 const v={...publicView(live.snapshot.s,live.match.teams,0,'gm-directive'),teamCores:live.match.coreRoles?.[0],rotation:live.match.rotation};
 const request=live.pendingLineup??{strategy:'coach'},eligible=v.ownRoster.filter(p=>v.eligibleOwnNames.includes(p.n));
 if(eligible.length<5)return null;
 // Preview the same review that will run on resume, without committing it.
 const id=s.coachId??defaultCoachId,directive=s.directive??'trust';
 const review=live.match.adaptiveCoach&&createJourneyReview(id,directive).resolve(
  v,live.snapshot.s.poss,live.snapshot.homeReviewState,pendingDirective(live));
 const lineup=recommendOpeningFive(v,id,review?.effective??directive,null,{...request,force:true});
 return {strategy:request.strategy,choices:OPENING_STRATEGIES,lineup,manual:!!live.pendingLineup,
  players:eligible.map(p=>({...publicCard(p),openingEnergy:Math.round(v.ownEnergy[v.ownRoster.indexOf(p)])}))};
}
function prepareMatch(s){
 const op=s.opponent,pairs=mirrorPairs(s),teams=mirrorGame(s,[battleRoster(s),op.players],pairs);
 assertMatch(...teams,op.kind==='easter',lateMirror(s),false,boundExtra(s));
 const aiBoost=opponentBoost(s);
 teams[1]=teams[1].map(p=>boostedOpponent(p,aiBoost));
 const seed=Math.floor(random(s)*0xffffffff)+1;
 const context=openingContext(s,teams),{initialEnergyByPlayer,coreRoles,events,opening,matchId}=context;
 for(const [side,team] of teams.entries())for(const p of team){
  if(coreRoles[side].primary.includes(p.n)||coreRoles[side].auxiliary===p.n)p.pacingCore=true;
 }
 const preview=openingPreview(s,teams,context,false);
 const starterRoles=preview.lineup.map(id=>{
  const {offense,defense,attackPoints,defensePoints}=preview.roles.find(row=>row.id===id);
  return {id:matchId(id),offense,defense,attackPoints,defensePoints};
 });
 const rotation=preview.rotation?{regulars:preview.rotation.map(matchId),starters:starterRoles.map(r=>r.id)}:null;
 return {teams,seed,adaptiveCoach:true,coreRoles,starterRoles,rotation,initialEnergyByPlayer,pairs,aiBoost,events,opening,trainingCard:s.trainingCard??null};
}
function playerStatus(s){
 return s.stats.map((team,t)=>team.map((p,i)=>({
  id:p.n,seconds:s.seconds[t][i],energy:Math.round(s.energy[t][i]),pf:p.pf,ejected:p.ejected,
  pts:p.pts,reb:p.orb+p.drb,orb:p.orb,drb:p.drb,ast:p.ast,stl:p.stl,blk:p.blk,to:p.to,fgm:p.fgm,fga:p.fga,tpm:p.tpm,tpa:p.tpa,ftm:p.ftm,fta:p.fta
 })));
}
function coachPlanView(plans){return (plans??[]).map(p=>p?Object.fromEntries(Object.entries({pace:p.pace,emphasis:p.emphasis,playFocus:p.playFocus??'auto',defense:p.defense,doubleTarget:p.doubleTarget,crash:p.crash,handler:p.handler,secondary:p.secondary,lineup:p.lineup,matchups:p.matchups,roles:p.lineup?.flatMap(id=>{
  const order=p.playerTactics?.[id];
  return order?.finish&&order?.mark?[{id,offense:order.finish,defense:order.mark,attackPoints:order.attackPoints,defensePoints:order.defensePoints,saving:order.saving===true}]:[];
 }),reason:p.reason}).filter(([,value])=>value!==undefined)):null);}
function pendingGMCheckpoint(s,snapshot){
 if(s.gmDecisionMode!=='interactive'||s.gmDecisionAuto)return null;
 const cp=decisionCheckpoint(snapshot);return cp&&!(s.gmDecisionLog??[]).some(e=>e.key===cp.key)?cp:null;
}
function offerGMDecision(s,snapshot,match){
 const checkpoint=pendingGMCheckpoint(s,snapshot);if(!checkpoint)return false;
 s.gmDecision=drawGMEvent({seed:match.seed,checkpoint,game:gameAtDecision(snapshot,checkpoint),teams:match.teams,used:(s.gmDecisionLog??[]).map(x=>x.id)});
 return true;
}
function liveView(live,simulation,gmDecision=null){
 if(!live)return null;
 const names=Object.fromEntries(live.match.teams.flat().map(p=>[p.n,p.cn||p.n]));
 const playmakers=live.match.teams.flat().filter(canCallPlays).map(p=>p.n);
 const tactical=tacticalView(live.snapshot?.s);
 const courtBrains=Object.fromEntries(live.match.teams.flat().map(p=>[p.n,courtBrain(p)]));
 if(gmDecision)return {tactical,decision:gmDecision,brief:decisionBrief(live.snapshot,gmDecision),intermission:live.intermission?live.snapshot.quarters:null,finished:false,frames:[],names,playmakers,courtBrains,coachPlans:coachPlanView(live.snapshot.plans),lineup:live.snapshot.s.lastLineups,status:playerStatus(gameAtDecision(live.snapshot,gmDecision))};
 if(live.intermission)return {tactical,intermission:live.snapshot.quarters,finished:false,frames:[],names,
  playmakers,courtBrains,coachPlans:coachPlanView(live.snapshot.plans),lineup:live.snapshot.s.lastLineups,status:live.timeline?.at(-1)??playerStatus(live.snapshot.s)};
 const history=live.snapshot?.s.history??live.result.history,decisions=live.snapshot?.actions??live.result?.decisions??[];
 // Keep engine state and random rolls server-side. Resume replays just this segment.
 const project=simulation==='spatial'?spatialProjection(live.match.teams):null;
 const recentFirst=[...decisions].reverse();
 const frames=history.slice(live.offset).map(({q,start,clock,team,score,before,lineup,event,events,synergies,spatial})=>({
  q,start,clock,team,score,before,lineup,event,...(synergies?.length?{synergies}:{}),
  coachPlans:coachPlanView(recentFirst.find(d=>d.quarter<q||d.quarter===q&&d.clock>=(start??clock))?.plans),
  ...(project&&spatial?{spatial:project(spatial)}:{}),
  events:events?.map(e=>{
   const {event,p,handler,team,subtype,type,made,block,points,reason,steal,tactic,playCaller,playCallerLevel,playReason,
    trace,response,contest,def,screener,screenWon,helper,doubleTarget,switchFrom,switchTo,receiver,passRoute}=e;
   return {event,p,handler,team,subtype,type,made,block,points,reason,steal,tactic,playCaller,playCallerLevel,playReason,
    trace,response,contest,def,screener,screenWon,helper,doubleTarget,switchFrom,switchTo,receiver,passRoute,...(project?spatialEvent(e):{})};
  })
 }));
 return {tactical,frames,finished:!!live.result,names,playmakers,courtBrains,timeline:live.timeline};
}
function reviewView(s){
 const {teams,result:{quarters,stats,seconds}}=s.matches.at(-1);
 return {next:s.reviewNext,quarters,stats,seconds,coachPlans:s.matches.at(-1).lastCoachPlans??coachPlanView(s.matches.at(-1).result.decisions?.at(-1)?.plans),teams:teams.map(team=>team.map(({id,name,playmaker,courtBrain})=>({id,name,playmaker,courtBrain})))};
}
function coachReport(s,result,teams){
 const plans=(result.decisions??[]).map(d=>d.plans?.[0]).filter(Boolean),name=id=>teams[0].find(p=>p.n===id)?.cn??id;
 const counts=key=>Object.fromEntries([...new Set(plans.map(p=>p[key]))].filter(Boolean).map(x=>[x,plans.filter(p=>p[key]===x).length]));
 return {bonds:coachBondReport(s.coachId??defaultCoachId,teams[0],plans),coach:coachCard(s.coachId??defaultCoachId,DIRECTIVE_FOCUS[s.directive??'trust']??null),directive:GM_DIRECTIVES.find(x=>x.id===(s.directive??'trust')),starters:plans[0]?.lineup.map(name)??[],decisions:plans.length,focuses:counts('playFocus'),defenses:counts('defense'),rotation:teams[0].map((p,i)=>({name:p.cn??p.n,seconds:result.seconds?.[0]?.[i]??0})).sort((a,b)=>b.seconds-a.seconds)};
}
function applyStoryReply(s,key,choice){
 const story=storyView(s);insist(s.phase==='ready'&&story&&!story.reply&&!seriesGames(s).length&&key===story.key,'当前没有待回应的赛前剧情');
 const option=story.options.find(o=>o.id===choice);insist(option||choice==='skip','未知剧情回应');
 s.storyReplies[story.key]={id:option?.id??'skip',label:option?.label??'略过',line:option?.line??'以比赛作答。'};
 if(option?.directive)s.directive=option.directive;
}
/** Pure state transition: caller commits returned copy with compare-and-swap. */
export async function expeditionAction(previous,action,{runner=playGame}={}){
 insist(previous.schema===EXPEDITION_VERSION,'不支持的征途存档版本');
 insist(previous.engineVersion===MODEL_VERSION,'引擎版本已变更，请使用原版本继续此征途');
 insist(action&&Number.isInteger(action.revision)&&action.revision===previous.revision,'征途已更新，请刷新后重试');
 let s=clone(previous);s.lastNotice=null;
 if(heartMode(s))insist(Number.isInteger(s.hearts)&&s.hearts>=0&&s.hearts<=HEART_LIMIT&&s.heartLimit===HEART_LIMIT&&s.rosterLimit===permanentLimit(s),'征途生命数据异常');if(s.phase!=='coach'&&!s.coachId)s.coachId=defaultCoachId;s.directive=journeyDirective(s.directive??'trust');
 if(action.directive!==undefined)action={...action,directive:journeyDirective(action.directive)};
 const k=action.type;
 if(seatRules(s))insist(s.rosterLimit>=0&&s.rosterLimit<=permanentLimit(s)&&s.roster.length<=s.rosterLimit,'征途席位数据异常');
 if(k==='refreshCoach'){refreshCoach(s,action.id);
 }else if(k==='hireCoach'){hire(s,action.id);
 }else if(k==='draft'){
  insist(s.phase==='draft'&&s.offer.includes(action.id),'当前候选不可选');
  const wasCore=starRound(s);
  if(s.challenge?.id==='no-superstar'&&starRound(s)){s.draftedStar=action.id;s.coreSlot=coreSlotFor(s.pool[action.id]);}
  if(s.top15?.includes(action.id)){
   Object.assign(s.bosses,bossChanges(s,identity(s.pool[action.id]),[...s.roster,action.id]));
   s.draftedStar??=action.id;
   if(s.draftOrder==='legend-first'&&s.draftRound===0)s.coreSlot=coreSlotFor(s.pool[action.id]);
  }
  if(s.draftBudget&&!reserveDraft(s))recordDraftBudgetPick(s.draftBudget,wasCore?coreBudgetCard(s,s.pool[action.id]):s.pool[action.id]);
  s.roster.push(action.id);s.draftRound++;
  if(s.draftRound===draftTarget(s)){
    s.offer=[];s.draftReplaced=[];s.refreshes=0;
    if(!fullDraft(s))autoBench(s);
    else{
     insist(s.roster.length===draftTarget(s),'开局阵容尚未选满');
     if(s.boundGift){
      const gift=s.pool[s.boundGift];insist(!owns(s,gift.n),'绑定赠送球员不能重复');
      const next=[...s.roster,gift.n];Object.assign(s.bosses,bossChanges(s,identity(gift),next));
      s.roster=next;s.lastNotice='绑定球员加入 · '+(gift.cn??gift.n)+'（'+s.roster.length+'人）';
     }
    }
    ready(s)
   }else openDraft(s);
 }else if(k==='refreshOne'){
  refreshOne(s,action.id);
 }else if(k==='refresh'){
  refreshDraft(s);
 }else if(k==='storyReply'){
  applyStoryReply(s,action.key,action.choice);
 }else if(k==='legendRecruitOpen'){
  drawLegendRecruit(s,action.card);
 }else if(k==='teamCores'){
  insist(s.phase==='ready','只能在赛前调整核心球员');
  try{s.teamCoreConfig=validateTeamCores(s.roster.map(id=>s.pool[id]),action.cores)}catch(e){insist(false,e.message)}
 }else if(k==='openingLineup'){
  insist(s.phase==='ready'&&OPENING_STRATEGIES.some(x=>x.id===action.strategy),'只能在赛前选择合法首发策略');
  if(action.strategy==='manual'){
   const ids=action.lineup,available=rosterPlayerIds(s);
   insist(Array.isArray(ids)&&ids.length===5&&new Set(ids).size===5&&ids.every((id,slot)=>available.includes(id)&&positionFit(s.pool[id]??s.guest,slot)>0),'手动首发须按五个位置选择不同且位置适配的现有球员');
   s.openingSelection={strategy:'manual',lineup:[...ids]};
  }else{s.openingSelection={strategy:action.strategy};}
  if(action.cores!==undefined){
   try{s.teamCoreConfig=validateTeamCores(s.roster.map(id=>s.pool[id]),action.cores)}catch(e){insist(false,e.message)}
  }
  if(action.tendencies!==undefined){
   const rows=action.tendencies;
   insist(Array.isArray(rows)&&rows.length<=5&&rows.every(r=>r&&typeof r.id==='string'&&
    Object.keys(r).every(k=>['id','offense','defense','attackPoints','defensePoints'].includes(k))&&validRole(r.offense)&&validRole(r.defense))&&
    new Set(rows.map(r=>r.id)).size===rows.length,'首发攻防倾向须为不同球员的 1–5 档');
   const teams=mirrorGame(s,[battleRoster(s),s.opponent.players],mirrorPairs(s));
   const {lineup,roles}=openingPreview(s,teams,undefined,false);
   insist(rows.every(r=>lineup.includes(r.id)),'只能设置当前首发的攻防倾向');
   for(const row of rows){
    if(!Object.hasOwn(row,'attackPoints')&&!Object.hasOwn(row,'defensePoints'))continue;
    insist(validPoints(row,roles.find(r=>r.id===row.id).pool),'攻防参与各为 0–10 的整数，合计不可超过球员的可用点数');
   }
   s.tendencies=clone(rows);
  }
 }else if(k==='decisionLineup'){
  const view=decisionLineupView(s);
  insist(view&&OPENING_STRATEGIES.some(x=>x.id===action.strategy),'只能在合法临场决策或节间调整阵容');
  if(action.strategy==='manual'){
   const ids=action.lineup;
   insist(Array.isArray(ids)&&ids.length===5&&new Set(ids).size===5&&ids.every((id,slot)=>view.players.some(p=>p.id===id&&p.positions.includes(slot))),'临场阵容必须为五名不同、合法出场且位置适配的球员');
   s.live.pendingLineup={strategy:'manual',lineup:[...ids]};
  }else if(action.strategy==='coach'){delete s.live.pendingLineup;}
  else{s.live.pendingLineup={strategy:action.strategy};}
 }else if(k==='directive'){
  insist(s.phase==='ready'&&GM_DIRECTIVES.some(d=>d.id===action.directive),'未知总经理战略指令');s.directive=action.directive;
 }else if(k==='reviewContinue'){
  insist(s.phase==='review','当前不在终场统计页');
  s.phase=s.reviewNext;delete s.reviewNext;
  if(s.phase==='postgame'){if(heartMode(s))mixedPost(s);else{s.postOffer=recruitChoices(s);s.singleRefreshUsed=false}}
 }else if(k==='conquestClaim'||k==='conquestSkip'){
  insist(heartMode(s)&&s.phase==='conquest'&&s.conquestOffer,'当前无可用夺将奖励');
  if(k==='conquestClaim'){
   const p=s.conquestOffer;insist(action.id===p.n,'夺将球员不匹配');
   const roster=recruitRoster(s,p.n,action.release,p);s.pool[p.n]=p;
   const changes=bossChanges(s,identity(p),roster);s.roster=roster;Object.assign(s.bosses,changes);s.lastNotice='夺将成功 · '+(p.cn??p.n);
  }
  s.conquestOffer=null;mixedPost(s);
 }else if(k==='postCard'){
  insist(heartMode(s)&&s.phase==='postgame'&&s.postCard===action.card&&Object.hasOwn(HEART_CARD_GRADES,action.card),'当前技能卡不可选');
  s.cards[action.card]=(s.cards[action.card]??0)+1;concludeHearts(s);
 }else if(k==='postPick'||k==='postSkip'){
  insist(s.phase==='postgame','当前不在赛后选人阶段');
  insist(s.roster.length>=5||k==='postPick'&&action.release==null,'不足五人，请直接签下一人');
  if(k==='postPick'){
   insist(s.postOffer.includes(action.id),'当前候选不可选');
   applyRecruit(s,action.id,action.release);
  }
  s.postOffer=null;if(heartMode(s))concludeHearts(s);else conclude(s,s.matches.at(-1).result.winner===0,s.route[s.round]);
 }else if(k==='reward'){
  insist(s.phase==='reward'&&s.reward.includes(action.card),'当前奖励不可选');
  s.cards[action.card]=(s.cards[action.card]??0)+1;const pending=s.rewardQueue.shift();if(pending){s.reward=pending.cards;s.rewardKind=pending.kind}else{s.reward=[];s.rewardKind=null;s.round++;ready(s)}
 }else if(k==='recruitOpen'){
  insist(s.phase==='ready'&&(!heartMode(s)||!seriesGames(s).length),'仅可在对手首场赛前招募');openRecruit(s,action.useScout===true);
 }else if(k==='recruitRefresh'){
  insist(s.phase==='ready'&&s.recruitOffer&&!s.recruitSource&&s.cards.refresh>0,'没有可用刷新卡');
  s.recruitOffer=targetedOffer(s,s.recruitOffer.length,s.recruitOffer);s.cards.refresh--;
 }else if(k==='recruit'){
  const card=s.recruitSource??'recruit';
  insist(s.phase==='ready'&&(!heartMode(s)||!seriesGames(s).length)&&s.cards[card]>0&&s.recruitOffer?.includes(action.id),'当前招募候选不可选');
  if(s.recruitSource){insist(legendRecruitCandidates(s,card).some(p=>p.n===action.id),'传奇搭档已不符合条件');const roster=recruitRoster(s,action.id,action.release),changes=bossChanges(s,identity(s.pool[action.id]),roster);s.roster=roster;Object.assign(s.bosses,changes);s.lastNotice=HEART_CARD_NAMES[card]+' · '+s.pool[action.id].cn;}
  else applyRecruit(s,action.id,action.release);
  s.recruitOffer=null;s.recruitSource=null;s.cards[card]--;ready(s);
 }else if(k==='summon'){
  summon(s,action);
 }else if(k==='healHeart'){
  insist(heartMode(s)&&s.phase==='ready'&&s.hearts>0&&s.hearts<HEART_LIMIT&&s.cards.revive>0,'没有可用复活卡或生命已满');
  s.hearts++;s.cards.revive--;s.lastNotice='S 级复活：生命恢复至 '+s.hearts+' / '+HEART_LIMIT;
 }else if(k==='train'){
  insist(heartMode(s),'旧征途存档不支持训练卡');s=applyTrainingCard(s,action.card);
 }else if(k==='rest'){
  insist(s.phase==='ready'&&s.cards.rest>0&&!s.restBoost,'没有可用休整卡或本场已使用');
  s.cards.rest--;s.restBoost=15;s.lastNotice='全队本场开局体力恢复额外15点（不超过100）';
 }else if(k==='real'){
  insist(s.phase==='ready'&&s.cards.real>0&&mirrorPairs(s).some(p=>p.ownId===action.id&&!p.forcedByCoach),'没有可锁定的同人真身');
  s.realLock=action.id;s.lastNotice='已指定本场真身；开赛时消耗真身印记';
 }else if(k==='shield'){
  insist(!heartMode(s)&&s.phase==='ready'&&s.cards.shield>0&&!s.shielded&&s.roster.includes(action.id)&&!s.autoBench.includes(action.id),'不能保护该球员');
  s.cards.shield--;s.shielded=action.id;s.lastNotice='下场比赛保护 '+(s.pool[action.id].cn||action.id);
 }else if(k==='restoreSeat'){
  insist(!heartMode(s)&&s.phase==='ready'&&seatRules(s)&&s.cards.seat>0&&s.rosterLimit<permanentLimit(s),'没有可用席位恢复卡或席位已满');
  s.rosterLimit++;s.cards.seat--;s.lastNotice='S 级席位恢复：可用席位增加至 '+s.rosterLimit+'，可通过招募补齐';
 }else if(k==='restore'){
  insist(!heartMode(s)&&s.phase==='ready'&&s.cards.revive>0&&s.eliminated.includes(action.id),'没有可用复活卡或球员不可复活');
  s.eliminated=s.eliminated.filter(id=>id!==action.id);applyRecruit(s,action.id,action.release);
  s.cards.revive--;s.recruitOffer=null;ready(s);s.lastNotice='已复活一名淘汰球员';
 }else if(k==='skipHidden'){
  insist(s.phase==='ready'&&s.route[s.round].hidden,'只能跳过隐藏加赛');
  s.route.splice(s.round,1);s.opponent=null;if(s.round===s.route.length)s.phase=s.mainWon?'won':'lost';else ready(s);
  }else if(k==='tacticalMode'||k==='coachSkill'||k==='cancelCoachSkill'){
   insist(s.phase==='live'&&s.live?.snapshot&&!s.live.result&&s.simulation==='spatial','当前不能下达临场技能');
   const g=s.live.snapshot.s;
   initializeTactics(g,s.coachId??defaultCoachId,s.directive==='trust'?'auto':'manual',s.live.match.teams);
   if(k==='tacticalMode'){setTacticalMode(g,action.mode);if(action.mode==='manual')s.gmDecisionAuto=false;}
   else if(k==='cancelCoachSkill')cancelCoachSkill(g);
   else queueCoachSkill(g,action.id);
   s.revision++;return s;
  }else if(k==='gmCancelAuto'){
   // Re-enable prompts only. Do not advance the simulation, consume a
   // checkpoint, reconsider an answered event, or reset coach/lineup state.
   insist(s.phase==='live'&&s.gmDecisionMode==='interactive'&&s.gmDecisionAuto===true&&s.live?.snapshot&&!s.live.result&&!s.gmDecision,'当前没有可取消的本场托管');
   s.gmDecisionAuto=false;
   if(s.live.snapshot.s.tacticalSkills)setTacticalMode(s.live.snapshot.s,'manual');
   s.revision++;return s;
  }else if(k==='gmEventChoice'){
  insist(s.phase==='live'&&s.gmDecision&&action.key===s.gmDecision.key,'当前没有待决策事件');
  const e=s.gmDecision,option=e.options.find(x=>x.id===action.choice);insist(option||['skip','auto'].includes(action.choice),'无效事件选项');
  const chosen=journeyDirective(option?.directive)??(action.choice==='auto'||option&&option.directive===null?'trust':s.directive);
  if(option?.directive)insist(GM_DIRECTIVES.some(d=>d.id===chosen),'未支持的总经理方向');
  s.gmDecisionLog??=[];s.gmDecisionLog.push({key:e.key,id:e.id,title:e.title,quarter:e.quarter,clock:e.clock,stage:e.stage,score:e.score,choice:option?.id??action.choice,label:option?.label??(action.choice==='auto'?'本场托管':'跳过'),directive:chosen});
  if(action.choice==='auto'){s.gmDecisionAuto=true;if(s.live.snapshot.s.tacticalSkills)setTacticalMode(s.live.snapshot.s,'auto');}
  s.gmDecision=null;
  return expeditionAction(s,{revision:s.revision,type:'liveNext',directive:chosen,reissueDirective:!!option||action.choice==='auto'},{runner});
 }else if(['play','liveStart','liveNext'].includes(k)){
  insist(k==='liveNext'?s.phase==='live':s.phase==='ready','当前无法推进比赛');
  if(heartMode(s))insist(s.hearts>0&&!seriesStatus(s).complete,'当前对手已结束或生命耗尽');
  if(seatRules(s)&&k!=='liveNext')insist(s.roster.length>=MIN_ROSTER,'常规名单不足8人');
  const interactive=k!=='play',op=s.opponent;
  if(k==='liveStart'||k==='play'){
   if(action.storyChoice!==undefined)applyStoryReply(s,action.storyKey,action.storyChoice);
   if(storyMode(s)&&!seriesGames(s).length){const story=storyView(s);if(story&&!story.reply){if(interactive)insist(false,'请先回应或跳过赛前剧情');else s.storyReplies[story.key]={id:'skip',label:'略过',line:'以比赛作答。'};}}
   if(s.gmDecisionMode==='interactive'){s.gmDecisionLog=[];s.gmDecision=null;s.gmDecisionAuto=false;}
  }
  insist(!s.gmDecision,'请先处理当前总经理随机事件');
  const match=s.live?.match??prepareMatch(s);
  const {teams,pairs,initialEnergyByPlayer}=match;
  let result=s.live?.result,orders=s.live?.orders??[];
  if(!interactive)result=await runner(matchOptions(s,match));
  else if(!result){
   const snapshot=s.live?.snapshot;
   const explicit=action.directive!==undefined&&(action.directive!==s.directive||action.reissueDirective===true);
   if(explicit){
    insist(snapshot&&GM_DIRECTIVES.some(d=>d.id===action.directive),'未知临场指令');
    s.directive=action.directive;s.live.pendingCoachReset=true;
    if(action.directive==='trust'&&snapshot.s.tacticalSkills)setTacticalMode(snapshot.s,'auto');
    orders.push({q:snapshot.s.q,clock:snapshot.s.clock,directive:s.directive});
   }
   // A manager request can be queued when a GM event/horn interrupts playback.
   // Retain it until an actual coach decision, unless the manager changes it.
   if(k==='liveNext'&&snapshot&&pendingGMCheckpoint(s,snapshot)){
    if(snapshot.pending==='period-break')s.live.intermission=true;
    offerGMDecision(s,snapshot,match);s.revision++;return s;
   }
   const finishPeriod=k==='liveNext'&&action.fast===true;
   insist(!finishPeriod||!s.live.intermission,'本节已结束，请开始下一节');
   // A naturally completed segment is still showing the previous period's
   // last frames. Stop here before the next tip, even if fast was just clicked.
   if(snapshot?.pending==='period-break'&&!s.live.intermission){
    s.live.intermission=true;s.revision++;return s;
   }
   const changed=pendingDirective(s.live);
   // A lineup alone needs one legal coach decision, never a new trial.
   // Keep any scheduled rotation, timeout or period break at this checkpoint.
   if(s.live?.pendingLineup&&!changed)snapshot.pending??='coach-review';
   const timeline=[];
   const onFrame=game=>{
    if(!finishPeriod||game.clock===0)timeline.push(playerStatus(game));
   };
   // Coaching reviews and substitutions still occur inside the engine.
   // No mid-period user prompt interrupts either normal or fast playback.
   const step=await advanceGame(matchOptions(s,match),snapshot,{interactive:true,finishPeriod,changed,onFrame});
   if(!finishPeriod||step.snapshot){
    const intermission=finishPeriod&&step.snapshot?.pending==='period-break';
    s.phase='live';s.live={match,orders,...step,timeline,intermission,...(s.live?.pendingLineup?{pendingLineup:s.live.pendingLineup}:{})};
    if(finishPeriod&&step.snapshot)offerGMDecision(s,step.snapshot,match);
    s.revision++;return s;
   }
   result=step.result;
  }
  delete s.live;
  insist(result?.winner===0||result?.winner===1,'比赛未正常结束');
  const teamStats=summarize(result);
  const stage=s.route[s.round],events=match.events??activeEvents(s);if(events.some(e=>e.id==='flu'))s.events.flu.used=true;if(events.some(e=>e.id==='death'))s.events.death.used=true;s.events.death.pending=false;for(const event of events)if(event.id!=='flu'&&event.id!=='death')s.events.used.push(event.id);const record={events,mirrors:pairs,round:s.round+1,opponent:op.name,hidden:!!stage.hidden,teams:teams.map(t=>t.map(publicCard)),result,teamStats,initialEnergyByPlayer};if(isWarmup(s))record.warmup=true;if(s.gmDecisionMode==='interactive'){record.gmDecisions=clone(s.gmDecisionLog??[]);s.gmDecisionLog=[];s.gmDecision=null;s.gmDecisionAuto=false;}
  if(storyMode(s))record.storyReply=s.storyReplies?.['chapter-'+(s.round+1)]??null;record.lastCoachPlans=coachPlanView(result.decisions?.at(-1)?.plans);record.mvp=gameMvp(record);record.coachReport=coachReport(s,result,teams);
  record.coachReport.orders=orders;record.aiBoost=match.aiBoost??0;record.scoutingReview=reviewMatch(record);
  if(s.challenge&&!record.warmup)record.challengeEvidence=evaluateExpeditionChallenge(s.challenge,teams[0],result,{hidden:!!stage.hidden,finalRegular:!stage.hidden&&s.route.slice(s.round+1).every(r=>r.hidden),regularRound:regularRound(s)});
  if(heartMode(s)){
   const series=seriesStatus(s),wins=[...series.wins];wins[result.winner]++;
   const complete=wins[result.winner]>=series.target;
   Object.assign(record,{seriesGame:series.played+1,seriesBestOf:series.bestOf,seriesScore:wins,seriesComplete:complete,seriesWinner:complete?result.winner:null,trainingCard:match.trainingCard??null});
   if(record.challengeEvidence)record.challengeEvidence.finalRegular=complete&&!stage.hidden&&s.route.slice(s.round+1).every(r=>r.hidden);
  }
  s.matches.push(record);if(s.openingSelection?.strategy==='manual')delete s.openingSelection;s.restBoost=0;if(heartMode(s))s.trainingCard=null;if(pairs.some(p=>p.locked)){s.cards.real--;};s.realLock=null;s.recruitOffer=null;s.recruitSource=null;const protectedId=s.shielded;s.shielded=null;s.guest=null;
  if(heartMode(s)){
   const regular=s.matches.filter(m=>!m.hidden&&!m.warmup),streakGames=s.matches.filter(m=>!m.warmup),lastTwo=streakGames.slice(-2),lastThree=streakGames.slice(-3);
    if(fullDraft(s)&&result.winner===0)s.winRefreshes++;
   const complete=record.seriesComplete,hasMore=s.round<s.route.length-1;
   if(record.warmup){s.lastNotice='热身赛结束 · 不扣生命'+(result.winner===0?' · 随机换人 +1':'');}
    if(complete&&record.seriesWinner===1&&!record.warmup){s.hearts--;record.heartLoss={before:s.hearts+1,after:s.hearts,count:1};s.lastNotice='对手系列赛失利 · 失去1颗心（剩余 '+s.hearts+'）';if(s.hearts===0&&hasMore&&s.cards.revive>0){s.cards.revive--;s.hearts=1;record.heartRevived=true;s.lastNotice+='；自动消耗S级复活卡，恢复1颗心';}}
   const mayContinue=s.hearts>0&&(!complete||hasMore);
   // The prior player-event requirements are actual game streaks, not a series result.
   if(!record.warmup&&mayContinue&&result.winner===1){
    const deathEligible=regular.filter(m=>m.result.winner===1).length>=3||regular.slice(-2).length===2&&regular.slice(-2).every(m=>m.result.winner===1);
    if(!stage.hidden&&regular.length<9&&!s.events.death.used&&deathEligible&&owns(s,'LeBron')&&random(s)<.5){s.events.death.pending=true;s.lastNotice=[s.lastNotice,'死亡之瞳将在下一场触发！'].filter(Boolean).join('；');}
    if(s.challenge?.id!=='no-superstar'&&!s.favorTriggered&&lastTwo.length===2&&lastTwo.every(m=>m.result.winner===1&&m.result.score[1]-m.result.score[0]>=10)){s.favorTriggered=true;s.guest=favorPlayer(s);s.lastNotice=[s.lastNotice,'篮球之神的眷顾：勒布朗·迈克尔·库里加入下一场！'].filter(Boolean).join('；');}
   }
   if(!record.warmup&&!s.easterTriggered&&!stage.hidden&&lastThree.length===3&&lastThree.every(m=>m.result.winner===0&&m.result.score[0]-m.result.score[1]>=10)&&!owns(s,'LeBron'))s.hiddenPending=true;
   if(!complete){s.phase='ready';scheduleEvents(s)}
   else{
    const finalRegular=!stage.hidden&&s.route.slice(s.round+1).every(r=>r.hidden);
    if(finalRegular&&record.seriesWinner===0)s.mainWon=true;
    if(record.seriesWinner===0&&s.hiddenPending&&!s.easterTriggered&&!stage.hidden&&!owns(s,'LeBron')){
     s.easterTriggered=true;s.hiddenPending=false;s.bosses['lebron-army']=clone(bossById['lebron-army']);s.route.splice(s.round+1,0,{kind:'boss',bossId:'lebron-army',hidden:true});
     s.lastNotice=[s.lastNotice,'连续三胜净胜至少10分：解锁隐藏挑战'].filter(Boolean).join('；');
    }
    if(s.hearts<=0||s.round===s.route.length-1)s.phase=s.mainWon?'won':'lost';
    else{
     s.conquestOffer=record.seriesWinner===0?newConquest(s):null;
     s.phase=s.conquestOffer?'conquest':'postgame';
    }
   }
   if(interactive){s.reviewNext=s.phase;s.phase='review';}
   else if(s.phase==='postgame')mixedPost(s);
   // On a completed opponent the next series will use an empty game history.
   s.acquiredPlayers=[...new Set([...(previous.acquiredPlayers??[]),...previous.roster,...s.roster])].filter(id=>Object.hasOwn(s.pool,id));
   s.revision++;return s;
  }
  const temporary=s.autoBench.filter(id=>s.roster.includes(id));
  if(!seatRules(s)&&temporary.length){
   const id=sample(s,temporary);
   s.roster=s.roster.filter(k=>k!==id);s.autoBench=temporary.filter(k=>k!==id);
   record.departed=publicCard(s.pool[id]);
  }
  if(result.winner===1){
   if(seatRules(s))applySeatLoss(s,record,teams,result,protectedId);else{
   const candidates=s.roster.filter(id=>id!==protectedId&&!s.autoBench.includes(id));
   const openingIds=result.decisions?.[0]?.plans?.[0]?.lineup??teams[0].slice(0,5).map(p=>p.n),starting=new Set(teams[0].filter(p=>openingIds.includes(p.n)).map(identity));
   const eliminated=s.round<3?weighted(s,candidates,id=>starting.has(identity(s.pool[id]))?1:4):sample(s,candidates);s.roster=s.roster.filter(id=>id!==eliminated);s.eliminated.push(eliminated);
   record.eliminated=publicCard(s.pool[eliminated]);s.lastNotice='失利，随机淘汰 '+record.eliminated.name;
   }
   const lastTwo=s.matches.slice(-2),regular=s.matches.filter(m=>!m.hidden),regularLastTwo=regular.slice(-2);
   const deathEligible=regular.filter(m=>m.result.winner===1).length>=3||regularLastTwo.length===2&&regularLastTwo.every(m=>m.result.winner===1);
   if(!stage.hidden&&!s.events.death.used&&regularRound(s)<9&&s.round<s.route.length-1&&s.roster.length>=(seatRules(s)?MIN_ROSTER:5)&&deathEligible&&s.roster.some(id=>identity(s.pool[id])===identity(s.pool.LeBron))&&random(s)<.5){s.events.death.pending=true;s.lastNotice+='；死亡之瞳将在下一场触发！'}
   if(s.challenge?.id!=='no-superstar'&&!s.favorTriggered&&s.roster.length>=(seatRules(s)?MIN_ROSTER:5)&&s.round<s.route.length-1&&lastTwo.length===2&&lastTwo.every(m=>m.result.winner===1&&m.result.score[1]-m.result.score[0]>=10)){s.favorTriggered=true;s.guest=favorPlayer(s);s.lastNotice+='；连续两场净负至少10分，篮球之神的眷顾：勒布朗·迈克尔·库里加入下一场！'}
   if(seatRules(s)?s.roster.length<MIN_ROSTER||s.rosterLimit<MIN_ROSTER:s.roster.length<5)s.phase=s.mainWon?'won':'lost';
   else if(s.round===s.route.length-1)s.phase=s.mainWon?'won':'lost';
   else s.phase='postgame';
  }else{
   const regularFinal=!stage.hidden&&s.route.slice(s.round+1).every(r=>r.hidden);
   if(regularFinal)s.mainWon=true;
   const lebron=identity(s.pool.LeBron),last=s.matches.slice(-3);
   if(!s.easterTriggered&&!stage.hidden&&last.length===3&&last.every(m=>m.result.winner===0&&m.result.score[0]-m.result.score[1]>=10)&&!s.roster.some(id=>identity(s.pool[id])===lebron)){
    s.easterTriggered=true;s.bosses['lebron-army']=clone(bossById['lebron-army']);
    s.route.splice(s.round+1,0,{kind:'boss',bossId:'lebron-army',hidden:true});s.lastNotice='连续三胜净胜至少10分：解锁隐藏挑战';
   }
   if(s.round===s.route.length-1)s.phase='won';
   else s.phase=s.roster.length<5&&!interactive?'lost':'postgame';
  }
  if(record.departed)s.lastNotice=[s.lastNotice,'临时离队 · '+record.departed.name].filter(Boolean).join('；');
  if(interactive){
   s.reviewNext=s.phase;s.phase='review';
  }else if(s.phase==='postgame'){
   // Batch diagnostics omit the review and optional pick.
   conclude(s,result.winner===0,stage);
  }
 }else throw Error('未知征途操作');
 // Preserve acquisitions even when a signed player is released before playing.
 // Only committed actions change this ledger; one-game guests never enter roster.
 s.acquiredPlayers=[...new Set([...(Array.isArray(previous.acquiredPlayers)?previous.acquiredPlayers:[]),...previous.roster,...s.roster])].filter(id=>Object.hasOwn(s.pool,id));
 if(s.tendencies)s.tendencies=s.tendencies.filter(r=>rosterPlayerIds(s).includes(r.id));
 if(s.openingSelection?.strategy==='manual'&&!s.openingSelection.lineup?.every(id=>rosterPlayerIds(s).includes(id)))delete s.openingSelection;
 s.revision++;return s;
}
export const historicalCatalog=({duels=false}={})=>historical.teams.filter(t=>duels||!t.duelOnly).map(({members,reserves,editions,...t})=>({...t,rosterSize:members.length}));

export const historicalMatchups=()=>clone(historical.matchups??[]);

/** Historical duels retain season snapshots; match IDs are distinct even when the same person is on both teams. */
export function historicalDuelRosters(ids,stock=database.players){
 insist(Array.isArray(ids)&&ids.length===2&&ids[0]!==ids[1],'请选择两支不同历史球队');
 const pool=makePool(stock,true),bosses=ids.map(id=>bossById[id]);
 insist(bosses.every(b=>b&&b.kind!=='easter'),'请选择历史球队或梦之队，隐藏彩蛋仅限征途');
 const teams=bosses.map(b=>b.members.map(id=>historicalCard(pool[id],b)));
 // Preserve each side's actual season ratings, canonical identity and signature
 // style. Only duplicate match-local IDs need aliases for stats/energy/lineups.
 const firstIds=new Set(teams[0].map(p=>p.n));
 teams[1]=teams[1].map(p=>firstIds.has(p.n)?{...p,n:'historical@1:'+p.n,canonicalId:identity(p),signatureId:p.n,portraitId:p.portraitId??p.n}:p);
 assertMatch(...teams,false,true);
 return {teams,names:bosses.map(b=>b.name),ids:[...ids]};
}
