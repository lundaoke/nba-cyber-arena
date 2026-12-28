import assert from 'node:assert/strict';
import { createEngine } from '../src/engine.mjs';
import { loadRosters,seeds } from '../src/data.mjs';
import { checkResolution,checkBlocks } from './check-decision.mjs';
const args=process.argv.slice(2),i=args.indexOf('--games'),total=i<0?72:Number(args[i+1]);if(!Number.isInteger(total)||total<3||total%3)throw Error('--games must be positive multiple of 3');
const R=loadRosters('example-league'),pairs=[[0,1],[1,2],[2,0]],report={games:0,totalPts:0,totalPoss:0,subtypes:{},actions:{},shotTypes:{},passTurnovers:0,passRoutes:{},passCoverage:{inside:0,outside:0},traceErrors:0};

function checkDefense(e,plan,offense,defense) {
 const switching=e.response==='switch'||e.response==='switchAll';
 const fallback=e.response==='stay'&&['switch','switchAll','double'].includes(plan.defense);
 assert.ok(e.response===plan.defense||fallback,'Defense response conflicts with plan');
 if(switching){
  assert.ok(defense.has(e.switchFrom)&&defense.has(e.switchTo)&&e.switchFrom!==e.switchTo,'Invalid switch pair');
 }else{
  assert.ok(e.switchFrom==null&&e.switchTo==null,'Unexpected switch metadata');
 }
 if(e.response==='double'){
  assert.ok(defense.has(e.helper)&&offense.has(e.doubleTarget)&&offense.has(e.leftOpen),'Invalid double-team assignment');
  assert.notEqual(e.leftOpen,e.doubleTarget);
 }else{
  assert.ok(e.helper==null&&e.leftOpen==null&&e.doubleTarget==null,'Unexpected double-team metadata');
 }
}

function recordAttempt(name,risk) {
 assert.ok(typeof name==='string'&&/\p{Script=Han}/u.test(name),'Missing pass route');
 assert.ok(Number.isFinite(risk)&&risk>=0&&risk<=1,'Invalid pass risk');
 const route=report.passRoutes[name]??={attempts:0,completed:0,turnovers:0,expectedTurnovers:0,directPoints:0,expectedReturn:0};
 route.attempts++;
 route.expectedTurnovers+=risk;
 return route;
}

function observeDecision(e,next,P,rosters,blockers) {
 const lost=e.reason==='传球路线被破坏';
 const offensive=e.event==='offfoul'&&e.initiation==='offensive';
 const hasEntry=e.entryHandler!=null||e.entryRoute!=null||e.entryRisk!=null;
 const hasPass=hasEntry||e.passRoute!=null||e.passRisk!=null||e.receiver!=null;
 if(!lost&&!offensive&&e.event!=='shot'){
  assert.ok(!hasPass,'Pass metadata without a shot or a recorded pass turnover');
  return;
 }
 const offense=rosters[e.team],handler=lost?e.p:e.handler;
 assert.ok(offense.has(handler),'Unknown ball handler');
 checkDefense(e,P[1-e.team],offense,rosters[1-e.team]);
 checkResolution(e,rosters[1-e.team],blockers);
 assert.ok(Number.isFinite(e.expectedReturn)&&e.expectedReturn>=0&&e.expectedReturn<=4,'Invalid direct scoring expectation');
 if(lost){
  assert.equal(e.event,'to');
  assert.equal(e.trace.length,8);
  assert.ok(e.roll>=0&&e.roll<e.passRisk&&e.prob===e.passRisk,'Inconsistent pass turnover draw');
  report.passTurnovers++;
 }else if(handler===e.p){
  assert.ok(!hasPass&&!e.subtype?.includes('接球'),'Ball handler credited with receiving own pass');
  return;
 }else{
  assert.equal(e.receiver,e.p,'Receiver must be the shooter');
  if(e.type==='低位'||e.type==='突破/篮下')report.passCoverage.inside++;
  if(e.type==='三分')report.passCoverage.outside++;
 }
 assert.ok(offense.has(e.receiver)&&handler!==e.receiver,'Invalid pass recipient');
 if(hasEntry){
  assert.ok(offense.has(e.entryHandler)&&e.entryHandler!==handler,'Invalid entry pass');
  // The entry reached the double-teamed player. Only the final pass owns the scoring outcome.
  recordAttempt(e.entryRoute,e.entryRisk).completed++;
 }
 const route=recordAttempt(e.passRoute,e.passRisk);
 route.expectedReturn+=e.expectedReturn;
 if(lost){route.turnovers++;return}
 route.completed++;
 if(offensive)return; // Pass completed before a zero-point offensive foul.
 route.directPoints+=e.points;
 // Count only this shot's free throws. A putback is a separate decision.
 if(e.foul){
  assert.ok(next?.event==='ft'&&next.reason==='投篮犯规'&&next.team===e.team&&next.p===e.p,'Missing shooting free throws');
  route.directPoints+=next.points;
 }
}

for(const pair of pairs){const teams=pair.map(i=>R[i]),G=createEngine(teams);for(let n=0;n<total/3;n++){
 const s=G.start(G.make((Math.imul(n+1,Number(seeds.validation.stepMultiplicative))+seeds.validation.base+pair[0]*97665)>>>0||1));
 const rosters=teams.map(team=>new Set(team.map(p=>p.n))),turnovers=new Map(),blockers=new Map();
 do{while(s.clock>0){const half=s.clock>360,P=teams.map((t,i)=>({lineup:t.slice(half?0:5,half?5:10).map(p=>p.n),pace:0,emphasis:['balanced','perimeter','post','rim'][n%4],defense:['stay','help','switch','drop'][(n+i)%4],crash:'balanced'}));
 const r=G.play(s,P,false);
 for(const [index,e] of r.events.entries()){
  observeDecision(e,r.events[index+1],P,rosters,blockers);
  if(e.event==='to'||(e.event==='violation'&&e.p!=='全队'))turnovers.set(e.p,(turnovers.get(e.p)||0)+1);
  if(e.event==='shot'){report.subtypes[e.subtype]=(report.subtypes[e.subtype]||0)+1;report.actions[e.tactic]=(report.actions[e.tactic]||0)+1;
   const z=report.shotTypes[e.type]??={release:0,attempt:0,made:0,expectedPoints:0,points:0};z.release++;z.attempt+=e.made||!e.foul?1:0;z.made+=e.made?1:0;z.expectedPoints+=e.prob*(e.foul?1:1-e.blockP)*(e.type==='三分'?3:2);z.points+=e.points;
   if(e.trace.length!==9||e.reads<1||e.reads>3||!G.subNames.includes(e.subtype))report.traceErrors++;
  }
 }
 }G.validate(s)}while(G.advance(s));report.games++;report.totalPts+=s.score[0]+s.score[1];report.totalPoss+=s.poss[0]+s.poss[1];
 checkBlocks(s.stats.flat(),blockers);
 for(const p of s.stats.flat())assert.equal(p.to,turnovers.get(p.n)??0,'Turnover event and box score disagree for '+p.n);
}}
report.pointsPer100=100*report.totalPts/report.totalPoss;
if(report.traceErrors||Object.keys(report.subtypes).length!==13)throw Error('Trace or coverage invariant failed '+JSON.stringify(report));
assert.ok(report.passCoverage.inside>0&&report.passCoverage.outside>0,'Expected passes to interior and perimeter shooters');
assert.equal(Object.values(report.passRoutes).reduce((sum,r)=>sum+r.turnovers,0),report.passTurnovers);
console.log(JSON.stringify(report,null,2));
