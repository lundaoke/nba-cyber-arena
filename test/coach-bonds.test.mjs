import test from 'node:test';
import assert from 'node:assert/strict';
import {database,loadRosters} from '../src/data.mjs';
import {createEngine} from '../src/engine.mjs';
import {publicView,validatePlan} from '../src/coach.mjs';
import {playGame} from '../src/simulate.mjs';
import {coachCard,coachBondsForRoster,coachBondReport,createExpeditionCoach,COACH_POOL} from '../src/expedition-coaches.mjs';
import {applyCoachBonds,bondRotationPreference} from '../src/coach-bonds.mjs';
const P=database.players;
const rows=[
 ['lue',['LeBron'],'roll','LeBron','organize'],
 ['popovich',['Duncan'],'post','Duncan','post'],
 ['jackson',['Jordan'],'isolation','Jordan','organize'],
 ['jackson',['Kobe'],'isolation','Kobe','organize'],
 ['kerr',['Curry'],'offball','Curry','spacer'],
 ['sloan',['John Stockton','Malone'],'roll','John Stockton','organize'],
 ['dantoni',['Steve Nash'],'roll','Steve Nash','organize'],
 ['spoelstra',['Dwyane Wade'],'isolation','Dwyane Wade','organize'],
 ['riley',['Magic'],'roll','Magic','organize']
];
function fixture(ids){
 const own=[...ids,...['Chris Paul','Dirk','Shaq','Pippen','Klay Thompson'].filter(n=>!ids.includes(n))].filter(n=>P[n]).slice(0,5);
 for(const n of Object.keys(P))if(own.length<5&&!own.includes(n))own.push(n);
 const opponent=loadRosters()[1].filter(p=>!own.includes(p.n)).slice(0,5);
 assert.equal(opponent.length,5);
 const teams=[own.map(n=>structuredClone(P[n])),opponent];
 return {teams,view:publicView(createEngine(teams).make(27),teams,0,'opening')};
}
test('all nine specified pairings (10 bonds) alter legal actual historical coach plans',async()=>{
 for(const [id,ids,focus,player,role] of rows){
  const {view}=fixture(ids),before=structuredClone(view);
  const p=await createExpeditionCoach(id)(view);
  validatePlan(p,view);
  assert.match(p.reason,/专属羁绊/,id);
  assert.equal(p.playFocus,focus,id);
  assert.equal(p.playerTactics[player].role,role,id);
  if(id==='sloan'){assert.equal(p.playerTactics.Malone.role,'roller');assert.equal(p.handler,player)}
  if(id==='riley')assert.equal(p.pace,1);
  if(id==='kerr')assert.notEqual(p.handler,player);
  assert.deepEqual(view,before);
  assert.ok(Object.values(p.playerTactics).filter(x=>x.usage==='high').length<=1);
  assert.ok(coachCard(id).bonds.length);
 }
 assert.ok(COACH_POOL.some(c=>c.id==='lue'));
});
test('same canonical season matches, counterfeit names and mirror clones do not; report counts actual decisions only',async()=>{
 const other={...P.LeBron,n:'season-alt',season:'2015-16'};
 assert.equal(coachBondsForRoster('lue',[other]).length,1);
 assert.equal(coachBondsForRoster('lue',[{...P.LeBron,custom:true}]).length,0);
 assert.equal(coachBondsForRoster('lue',[{...P.LeBron,mirrorRole:'clone'}]).length,0);
 assert.equal(coachBondsForRoster('lue',[{...P.LeBron,canonicalId:'fake'}]).length,0);
 const {view}=fixture(['LeBron']);
 const p=await createExpeditionCoach('lue')(view);
 assert.equal(coachBondReport('lue',view.ownRoster,[p,p,{reason:'ordinary'}])[0].decisions,2);
});
test('GM directive precedence, fatigue and foul boundaries, late trailing, absent player and Jackson nonstacking',async()=>{
 const {view}=fixture(['Jordan','Kobe']);
 const trust=await createExpeditionCoach('jackson')(view);
 const active=coachBondReport('jackson',view.ownRoster,[trust]).filter(x=>x.decisions>0);
 assert.equal(active.length,1);
 assert.equal(Object.values(trust.playerTactics).filter(x=>x.usage==='high').length,1);
 for(const directive of ['rest','paint','three','arc','tempo','control','depth','morale','defensive']){
  const p=await createExpeditionCoach('jackson',directive)(view);
  assert.doesNotMatch(p.reason,/专属羁绊/);
 }
 const copy=structuredClone(view);
 for(const id of ['Jordan','Kobe']){
  const i=copy.ownRoster.findIndex(x=>x.n===id);copy.ownEnergy[i]=69;
  assert.equal(bondRotationPreference('jackson',copy.ownRoster[i],copy,'trust'),0);
 }
 assert.doesNotMatch((await createExpeditionCoach('jackson')(copy)).reason,/专属羁绊/);
 copy.ownEnergy.fill(100);
 for(const id of ['Jordan','Kobe'])copy.ownStats[copy.ownRoster.findIndex(x=>x.n===id)].pf=5;
 assert.doesNotMatch((await createExpeditionCoach('jackson')(copy)).reason,/专属羁绊/);
 const late={...view,quarter:4,clock:100,score:[80,90]};
 assert.doesNotMatch((await createExpeditionCoach('jackson')(late)).reason,/专属羁绊/);
 assert.doesNotMatch((await createExpeditionCoach('kerr')(view)).reason,/专属羁绊/);
 // A healthy roster bond is not evidence it was selected onto the court.
 const plan={...trust,lineup:trust.lineup.filter(x=>!['Jordan','Kobe'].includes(x)),reason:'base'};
 assert.equal(applyCoachBonds('jackson',plan,view,'trust'),plan);
});
test('actual match recorded coach decisions and untouched player abilities, reproducible by seed',async()=>{
 const {teams}=fixture(['LeBron']),before=structuredClone(teams);
 const options={teams,seed:5588,coaches:[createExpeditionCoach('lue'),createExpeditionCoach('kerr')]};
 const a=await playGame(options),b=await playGame(options);
 assert.deepEqual(a,b);assert.deepEqual(teams,before);
 assert.ok(coachBondReport('lue',teams[0],a.decisions.map(d=>d.plans[0]))[0].decisions>0);
 assert.equal(a.stats[0].reduce((s,p)=>s+p.pts,0),a.score[0]);
});
test('campaign recruits Lue with LeBron core and records actual plans',async()=>{
 const {createExpedition,expeditionAction,expeditionView}=await import('../src/expedition.mjs');
 let s;
 for(let seed=1;seed<=100;seed++){
  const candidate=createExpedition({seed,template:'LeBron'});
  if(candidate.coachOffer.includes('lue')){s=candidate;break}
 }
 assert.ok(s);
 const act=(type,extra={})=>expeditionAction(s,{revision:s.revision,type,...extra});
 s=await act('hireCoach',{id:'lue'});
 while(s.phase==='draft')s=await act('draft',{id:s.offer[0]});
 assert.ok(expeditionView(s).coachBonds.some(b=>b.id==='lue-lebron'));
 s=await act('play');
 const b=s.matches[0].coachReport.bonds.find(b=>b.id==='lue-lebron');
 assert.ok(b&&b.decisions>0);
 assert.equal(s.matches[0].coachReport.coach.id,'lue');
});
