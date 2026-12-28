/** Optional expedition achievements. Uses completed game snapshots; this
 * module never changes player ratings, officiating, rewards or game outcomes. */
import {countryEligibility} from './draft.mjs';
import {validPlayingTime} from './spatial-record.mjs';
const VERSION=1;
const SPECS=Object.freeze([
 {id:'underdog',label:'平民逆袭',description:'用低价值角色球员撑起胜利，而不是只靠头号球星。',target:6,
  goals:['合格常规胜场：轻松至少4场，标准至少6场，挑战至少8场。','合格比赛中，价值分≤2.5的球员贡献全队至少50%的实际上场时间。','赢下最后一场常规Boss，并满足同样的上场时间条件。'],
  hint:'给低价值球员更多轮换时间，选秀、替补及后续招募会温和偏好低价值球员；不限制其他球员。'},
 {id:'twin-towers',label:'双塔时代',description:'让两位内线真正并肩作战，靠禁区组合走完征途。',target:6,
  goals:['合格常规胜场：轻松至少4场，标准至少6场，挑战至少8场。','至少20%的有效逐回合阵容记录同时包含两名内线（大前锋/中锋，其中至少一名可打中锋），两名球员本场各实际出战至少8分钟。','赢下最后一场常规Boss，并满足同样的双塔条件。'],
  hint:'选择内线组合，并通过教练轮换和战术指令提高同时出场的机会；保留外线位置的正常候选。'},
 {id:'international',label:'国际军团',description:'用国际球员的真实比赛参与，不靠名单上的国籍人数凑数。',target:6,
  goals:['合格常规胜场：轻松至少4场，标准至少6场，挑战至少8场。','拥有任一非美国国籍的球员贡献全队至少50%的实际上场时间；国籍未知时参考篮球归属。','赢下最后一场常规Boss，并满足同样的国际球员上场时间条件。'],
  hint:'全历史或1990年至今池的国际球员更丰富。普通候选中会提高国际球员的抽取权重，不保证每轮出现。'},
 {id:'no-superstar',label:'无超巨夺冠',description:'从无超巨开局一路征战，完成真正的无超巨夺冠。',target:3,
  goals:['常规征途至少3场合格胜利。','全部常规场次的己方完整比赛阵容（包括临时来宾、未出场球员）均为价值分<6；一旦超巨加入一场常规赛即永久失去挑战资格，但征途可以继续。','最后一场常规Boss获胜时也必须满足该阵容条件。'],
  hint:'开局核心轮改为非超巨候选，不赠送不合格的奥尼尔或强制眷顾超巨来宾；后续正常候选仍可自由选择。隐藏加赛不计挑战；预选超巨核心不兼容。'}
]);
const spec=id=>SPECS.find(x=>x.id===id);
const targetFor=(x,difficulty)=>x.id==='no-superstar'?3:({easy:4,normal:6,hard:8}[difficulty]??x.target);
const cardNotice=(x,difficulty='normal')=>({id:x.id,label:x.label,description:x.description,goals:[...x.goals],hint:x.hint,target:targetFor(x,difficulty)});
export function expeditionChallengeCatalog(){return SPECS.map(cardNotice);}
export function newExpeditionChallenge(input){
 if(input===undefined||input===null||input==='none')return null;
 if(typeof input!=='string'||!spec(input))throw Object.assign(Error('未知征途挑战'),{status:409});
 return {version:VERSION,id:input};
}
const validValue=p=>typeof p?.valueScore==='number'&&Number.isFinite(p.valueScore);
const low=p=>validValue(p)&&p.valueScore<=2.5;
const noStar=p=>validValue(p)&&p.valueScore<6;
const big=p=>Array.isArray(p?.pos)&&p.pos.some(x=>x===3||x===4);
const center=p=>Array.isArray(p?.pos)&&p.pos.includes(4);
const international=p=>countryEligibility(p).international===true;
export function challengeOfferWeight(challenge,p){
 switch(challenge?.id){
  case 'underdog':return low(p)?3:1;
  case 'twin-towers':return big(p)?2.5:1;
  case 'international':return international(p)?4:1;
  case 'no-superstar':return noStar(p)?2:1;
  default:return 1;
 }
}
function evidence(challenge,team,result,{hidden=false,finalRegular=false,regularRound=0}={}){
 const rule=spec(challenge?.id);
 if(!rule||challenge.version!==VERSION)return null;
 const base={version:VERSION,id:rule.id,hidden:Boolean(hidden),finalRegular:Boolean(finalRegular),regularRound,won:result?.winner===0};
 const stats=result?.stats?.[0],seconds=result?.seconds?.[0];
 const valid=Array.isArray(team)&&Array.isArray(stats)&&Array.isArray(seconds)&&stats.length===team.length&&seconds.length===team.length&&
  stats.every((p,i)=>p?.n===team[i]?.n)&&seconds.every(x=>validPlayingTime(x,result.simulation))&&seconds.reduce((a,b)=>a+b,0)>0;
 if(hidden||!valid)return {...base,verified:false,conditionMet:false,qualified:false,metrics:null,reason:hidden?'隐藏加赛不计入挑战':'比赛参与证据不完整'};
 const unit=result.simulation==='spatial'?10:1;
 const totalSeconds=seconds.reduce((a,b)=>a+b*unit,0)/unit;
 let metrics,conditionMet,reason;
 if(rule.id==='underdog'||rule.id==='international'){
  const predicate=rule.id==='underdog'?low:international;
  const eligibleSeconds=seconds.reduce((n,t,i)=>n+(predicate(team[i])?t*unit:0),0)/unit;
  metrics={eligibleSeconds,totalSeconds,share:eligibleSeconds/totalSeconds,players:team.filter((p,i)=>predicate(p)&&seconds[i]>0).map(p=>p.n)};
  conditionMet=eligibleSeconds*2>=totalSeconds;
  reason=(rule.id==='underdog'?'低价值球员':'国际球员')+'实际上场时间占比 '+(metrics.share*100).toFixed(1)+'%（要求≥50%）';
 }else if(rule.id==='twin-towers'){
  const played=new Map(team.map((p,i)=>[p.n,{p,seconds:seconds[i]}]));
  const qualifying=team.filter((p,i)=>big(p)&&seconds[i]>=480);
  const qualifiedIds=new Set(qualifying.map(p=>p.n));
  const rows=(Array.isArray(result.history)?result.history:[]).filter(h=>Array.isArray(h?.lineup?.[0])&&h.lineup[0].length===5&&new Set(h.lineup[0]).size===5&&h.lineup[0].every(id=>played.has(id)));
  const twinRows=rows.filter(h=>{const pair=h.lineup[0].filter(id=>qualifiedIds.has(id));return pair.length>=2&&pair.some(id=>center(played.get(id).p));});
  metrics={twinLineups:twinRows.length,totalLineups:rows.length,share:rows.length?twinRows.length/rows.length:0,players:qualifying.map(p=>({id:p.n,seconds:played.get(p.n).seconds}))};
  if(!rows.length)return {...base,verified:false,conditionMet:false,qualified:false,metrics,reason:'缺少有效逐回合阵容证据'};
  conditionMet=twinRows.length*5>=rows.length;
  reason='有效双塔阵容记录 '+twinRows.length+'/'+rows.length+'（'+(metrics.share*100).toFixed(1)+'%，要求≥20%）';
 }else{
  const superstars=team.filter(p=>!noStar(p)).map(p=>({id:p.n,valueScore:validValue(p)?p.valueScore:null}));
  metrics={rosterSize:team.length,superstars};
  conditionMet=superstars.length===0;
  reason=conditionMet?'本场完整阵容无价值分≥6球员':'本场完整阵容存在 '+superstars.length+' 名超巨或价值信息不明球员';
 }
 return {...base,verified:true,conditionMet,qualified:base.won&&conditionMet,metrics,reason};
}
export const evaluateExpeditionChallenge=evidence;
/** Derive achievement status from saved per-match evidence; no client-supplied
 * counters or hidden/duplicate matches qualify. Old saves have no challenge. */
export function expeditionChallengeProgress(s){
 const challenge=s?.challenge,rule=spec(challenge?.id);
 if(!rule||challenge.version!==VERSION)return null;
 const records=s.matches??[],seen=new Set(),regular=[];
 let seriesBreach=false,allSeriesVerified=true;
 if(s.heartMode){
  const groups=new Map();
  for(const m of records){
   if(m.hidden||m.warmup)continue;
   const e=m.challengeEvidence;
   if(!e||e.id!==challenge.id||e.version!==VERSION||!Number.isInteger(e.regularRound)||e.regularRound<1){allSeriesVerified=false;continue}
   if(e.verified!==true||e.conditionMet!==true)allSeriesVerified=false;
   if(e.verified===true&&e.conditionMet===false)seriesBreach=true;
   const group=groups.get(e.regularRound)??[];group.push({m,e});groups.set(e.regularRound,group);
  }
  for(const group of groups.values()){
   const final=group.find(({m})=>m.seriesComplete===true);
   if(!final)continue;
   const verified=group.every(({e})=>e.verified===true);
   const conditionMet=group.every(({e})=>e.conditionMet===true);
   const won=final.m.seriesWinner===0&&final.m.result?.winner===0;
   regular.push({...final.e,verified,conditionMet,won,qualified:verified&&conditionMet&&won,
    reason:'系列赛 '+final.m.seriesScore.join(':')+'，'+group.filter(({e})=>e.verified&&e.conditionMet).length+'/'+group.length+' 场符合挑战'});
  }
 }else for(const m of records){
  const e=m.challengeEvidence;
  if(m.hidden||!e||e.id!==challenge.id||e.version!==VERSION||!Number.isInteger(e.regularRound)||e.regularRound<1||seen.has(e.regularRound))continue;
  // The completed result must corroborate any claimed qualified victory.
  seen.add(e.regularRound);regular.push({...e,qualified:e.verified===true&&e.conditionMet===true&&e.won===true&&m.result?.winner===0});
 }
 const final=regular.find(e=>e.finalRegular===true),qualifiedWins=regular.filter(e=>e.qualified).length;
 const noStarBreach=rule.id==='no-superstar'&&(s.heartMode?seriesBreach:regular.some(e=>e.verified&&e.conditionMet===false));
 const allRegularVerified=rule.id!=='no-superstar'||(s.heartMode?allSeriesVerified:regular.length===records.filter(m=>!m.hidden).length&&regular.every(e=>e.verified&&e.conditionMet));
 const achieved=Boolean(s.mainWon&&final?.qualified&&qualifiedWins>=targetFor(rule,s.difficulty)&&allRegularVerified);
 const terminal=['won','lost'].includes(s.phase)||s.phase==='review'&&['won','lost'].includes(s.reviewNext);
 const status=achieved?'achieved':terminal||s.mainWon||final||noStarBreach?'failed':'active';
 return {...cardNotice(rule,s.difficulty),status,progress:{qualifiedWins,target:targetFor(rule,s.difficulty),regularPlayed:regular.length,
  finalQualified:final?final.qualified:null,mainWon:Boolean(s.mainWon),...(rule.id==='no-superstar'?{permanentViolation:noStarBreach}:{}),latest:regular.at(-1)??null}};
}
