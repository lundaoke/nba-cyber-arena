// Controlled diagnostics only. Runs here and against a separate checkout with
// the identical measurement code. Never stores completed games or mutates cards.
import assert from 'node:assert/strict';
import {resolve,join} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {countReboundShots,reboundCounts} from './post-rebounds.mjs';

const {values}=parseArgs({options:{root:{type:'string'},seeds:{type:'string'},only:{type:'string'},cores:{type:'boolean'}}});
const root=resolve(values.root??fileURLToPath(new URL('..',import.meta.url)));
const moduleAt=name=>import(pathToFileURL(join(root,'src',name+'.mjs')));
const {database:{players}}=await moduleAt('data');
const {advanceGame}=await moduleAt('simulate');
const {createExpeditionCoach}=await moduleAt('expedition-coaches');
const {npcCoach}=await moduleAt('npc');
const core=values.cores?await moduleAt('team-cores'):null;
const {MODEL_VERSION}=await moduleAt('engine');
const seeds=values.seeds?values.seeds.split(',').map(Number):[42,107,271,812,3912,7129];
const centers=['Wilt','Shaq','Kareem','Jokic','brook_lopez','ben_wallace'];
const support={
 original:['luka_doncic','John Havlicek','Tatum','Elgin Baylor'],
 wide:['Chris Paul','Klay','Tatum','Dirk'],
 tight:['Chris Paul','Dwyane Wade','Pippen','Giannis']
};
const common=['West','Harden','Rick Barry','Durant','Robinson'];
const small=['West','Harden','Rick Barry','PG13','Butler'];
const cases=[
 ['original','original','popovich','stay'],['wide','wide','popovich','stay'],
 ['tight','tight','popovich','stay'],['small','wide','popovich','stay',small],
 ['help','wide','popovich','help'],['double','wide','popovich','double'],
 ['roll','wide','sloan','stay'],['drop','wide','sloan','drop'],
 ['post','wide','jackson','stay'],['switch','wide','sloan','switchAll']
].map(([id,space,coach,defense,opponent=common])=>({id,space,coach,defense,opponent}));
const modes=values.only?[values.only]:['classic','spatial'];
const sum=(a,k)=>a.reduce((n,x)=>n+x[k],0);
const round=n=>Math.round(n*100)/100;
function metrics(rows){
 const total=k=>sum(rows,k),poss=total('poss'),fga=total('fga'),fta=total('fta');
 const pct=n=>round(n*100/poss),rate=k=>pct(total(k));
 const denom=fga+.44*fta,spatial=rows[0].simulation==='spatial';
 return {games:rows.length,poss,minutes:round(total('seconds')/60/rows.length),
   lowCatches:spatial?rate('lowCatches'):null,entryCatches:rate('entryCatches'),rollCatches:rate('rollCatches'),
   calls:spatial?rate('calls'):null,fronts:spatial?rate('fronts'):null,
   moves:spatial?rate('moves'):null,kickouts:spatial?rate('kickouts'):null,
   fga:rate('fga'),rim:rate('rim'),mid:rate('mid'),three:rate('tpa'),post:rate('post'),
   offPlanPost:rate('offPlanPost'),points:rate('pts'),fta:rate('fta'),usage:round(100*(denom+total('to'))/total('teamUses')),
   ts:denom?round(50*total('pts')/denom):null,to:rate('to'),ast:rate('ast'),orb:rate('orb'),
   team:rate('points'),teamThree:rate('teamThree'),teamTo:rate('teamTo'),opp:round(100*total('against')/total('oppPoss')),
   conditionalShotPoints:rate('conditionalShotPoints'),
   ...Object.fromEntries(Object.keys(reboundCounts()).map(k=>[k,spatial?rate(k):null]))};
}
async function run(simulation,scenario,id,seed){
 const {coach,space,opponent,defense}=scenario;
 const teams=[[...support[space],id],opponent].map(ids=>ids.map(n=>structuredClone(players[n])));
 const original=JSON.stringify(teams);
 const attack=createExpeditionCoach(coach,'trust'),defend=npcCoach('normal');
 // Only the diagnostic harness locks the five, order and defensive scheme.
 const coaches=[async v=>{
   const view=core?{...v,teamCores:core.resolveTeamCores(teams[0],{primary:[id],auxiliary:null})}:v;
   const plan={...await attack(view),lineup:teams[0].map(x=>x.n)};
   return core?core.applyTeamCorePlan(plan,view):plan;
  },
  async v=>({...await defend(v),lineup:[...opponent],matchups:{},defense,...(defense==='double'?{doubleTarget:id}:{})})];
 let state;
 for(let q=1;q<=3;q++){
  const {snapshot}=await advanceGame({teams,coaches,seed,simulation},state,{interactive:true,finishPeriod:true});
  assert.equal(snapshot.s.q,q+1);
  state=snapshot;
 }
 const s=state.s,team=s.stats[0],a=team[4];
 assert.equal(a.n,id);assert.equal(s.seconds[0][4],2160);
 assert.equal(JSON.stringify(teams),original);
 const stats={simulation,scenario:scenario.id,id,seed,seconds:s.seconds[0][4],pts:a.pts,poss:s.poss[0],
   fga:a.fga,fta:a.fta,tpa:a.tpa,to:a.to,ast:a.ast,orb:a.orb,teamThree:sum(team,'tpa'),
   teamTo:sum(team,'to')+s.teamTo[0],teamUses:sum(team,'fga')+.44*sum(team,'fta')+sum(team,'to')+s.teamTo[0],
   points:s.score[0],against:s.score[1],oppPoss:s.poss[1],entryCatches:0,rollCatches:0,lowCatches:0,
   calls:0,fronts:0,moves:0,kickouts:0,post:0,rim:0,mid:0,offPlanPost:0,...reboundCounts(),conditionalShotPoints:0};
 function catchRoute(route){
  if(route==='低位喂球')stats.entryCatches++;
  if(route==='顺下接球')stats.rollCatches++;
 }
 for(const r of s.history){
  if(r.team!==0||!r.events)continue;
  if(simulation==='spatial')countReboundShots(stats,r.events,id);
  let delivery=null;
  for(const e of r.events){
   if(e.event==='pass')delivery=e;
   if(e.event==='catch'&&e.p===id){
    assert.equal(delivery.to,id);
    catchRoute(delivery.passRoute);
    // A fixed physical region, independent of either engine's play labels.
    const dx=Math.abs((r.spatial.dir===1?27.075:1.575)-e.x),dy=Math.abs(e.y-7.62);
    if(dx<=4.215&&dy<=3.66&&Math.hypot(dx,dy)<4.8)stats.lowCatches++;
   }
   if(simulation==='classic'){
    if(e.entryRoute&&(e.event==='to'?e.p:e.handler)===id)catchRoute(e.entryRoute);
    if(e.receiver===id&&['shot','offfoul'].includes(e.event))catchRoute(e.passRoute);
   }
   if(e.event==='postRequest'&&e.p===id)stats.calls++;
   if(e.event==='front'&&e.target===id)stats.fronts++;
   if(e.event==='postMove'&&e.p===id)stats.moves++;
   if(e.event==='postOutlet'&&e.p===id)stats.kickouts++;
   if(e.event!=='shot'||e.p!==id)continue;
   // Conditional on the observed foul/block. No pre-shot counterfactual.
   if(!e.block)stats.conditionalShotPoints+=e.prob*(e.type==='三分'?3:2);
   if(e.foul&&!e.made)continue;
   if(e.type==='突破/篮下')stats.rim++;
   if(e.type==='中距离')stats.mid++;
   if(e.type==='低位'){stats.post++;if(e.tactic!=='post')stats.offPlanPost++}
  }
 }
 assert.equal(stats.rim+stats.mid+stats.tpa+stats.post,a.fga);
 if(simulation==='spatial'){
  assert.ok(stats.orbNoPassShots<=a.orb&&stats.orbNoPassFGA<=a.fga);
  assert.ok(stats.immediatePutbackFGA<=stats.rim&&stats.immediatePutbackFGA<=stats.orbNoPassFGA);
  assert.ok(stats.immediatePutbackFouls<=stats.orbNoPassFouls);
 }else for(const k of Object.keys(reboundCounts()))stats[k]=null;
 return stats;
}
const games=[];
for(const simulation of modes)for(const c of cases)for(const id of centers)
 for(const seed of seeds)games.push(await run(simulation,c,id,seed));
const byCenter=rows=>Object.fromEntries(centers.map(id=>[id,metrics(rows.filter(r=>r.id===id))]));
const summary=Object.fromEntries(modes.map(mode=>{
 const rows=games.filter(r=>r.simulation===mode);
 return [mode,{overall:byCenter(rows),cases:Object.fromEntries(cases.map(c=>[c.id,byCenter(rows.filter(r=>r.scenario===c.id))]))}];
}));
console.log(JSON.stringify({version:MODEL_VERSION,centerAsCore:Boolean(core),support,cases,seeds,centers,
 units:'36 minutes, pooled per 100 own possessions except usage and TS in percent, opponent per 100 opponent possessions; null means unavailable. Raw counts per game below.',
 reboundDefinitions:{
  orbNoPassShots:'原 directPutbacks。本人前板后未发生传球的本人投篮结算次数，含重新组织、背打、突破和造投篮犯规未中。orbNoPassFGA 只计其中的正式出手。',
  immediatePutbackFGA:'上述正式出手中，前板至离手不超过 10 tick（1 秒）、篮下类且记录距筐不超过 2.35 米、无背打、突破、重组或死球中断。允许原地收球和一步攻筐。多次前板分别计时。',
  fouls:'orbNoPassFouls 和 immediatePutbackFouls 分别列同口径下的投篮造犯规次数，含命中加罚。未中造犯规不记 FGA，命中加罚同时计 FGA 和造犯规，后者在即时补篮中另列 immediatePutbackAndOnes。排除即时补篮后的 FGA 不等同于自主创造机会。'
 },
 summary,games},null,2));
