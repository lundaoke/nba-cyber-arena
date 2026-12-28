import test from 'node:test';
import assert from 'node:assert/strict';
import {courtBrain,canCallPlays,validPlaybook,authorizedBook,callPlay} from '../src/playbook.mjs';
import {database} from '../src/data.mjs';
import {createEngine} from '../src/engine.mjs';
import {publicView,ruleCoach,validatePlan} from '../src/coach.mjs';
import {npcCoach} from '../src/npc.mjs';
import {mechanismRosters} from '../test-support/mechanism-rosters.mjs';

const plays=['roll','pop','offball','post'];
const levels=[
 ['executor',70,95,0],['organizer',80,80,2],
 ['master',92,92,3],['commander',99,90,4]
];
test('three independent thresholds, position/name/metadata independence and missing input',()=>{
 const grade=(pass,handle)=>courtBrain({pass,handle}).id;
 for(const [pass,handle,below,above] of [
  [78,85,'executor','organizer'],[86,96,'organizer','master'],[97,95,'master','commander']
 ]){
  assert.equal(grade(pass-.01,handle),below);
  assert.equal(grade(pass,handle),above);
 }
 // Weighted-score thresholds held independently of the passing minimum.
 for(const [pass,handle,below,above] of [
  [80,80,'executor','organizer'],[89,89,'organizer','master'],[99,89,'master','commander']
 ]){
  assert.equal(grade(pass,handle-.01),below);
  assert.equal(grade(pass,handle),above);
 }
 for(const value of [undefined,null,{}, {pass:99},{pass:'99',handle:99},{pass:99,handle:NaN}])
  assert.equal(courtBrain(value).id,'executor');
 for(const [id,pass,handle,max] of levels)for(const pos of [[0],[1],[2],[3],[4],[0,4]]){
  const p={n:'any',pos,pass,handle,courtBrain:{id:'commander',maxPlays:4}};
  assert.equal(courtBrain(p).id,id);assert.equal(courtBrain(p).maxPlays,max);
  assert.equal(canCallPlays(p),max>0);
  for(let n=0;n<=4;n++)assert.equal(validPlaybook(p,plays.slice(0,n)),n>=2&&n<=max);
  assert.deepEqual(authorizedBook(p,plays),plays.slice(0,max));
  for(const invalid of [null,'roll',['pop','pop'],['auto','pop'],['roll',undefined],Array(2)])
   assert.equal(validPlaybook(p,invalid),false);
 }
 for(const n of ['Chris Paul','John Stockton','Magic','LeBron','Jokic'])
  assert.equal(courtBrain(database.players[n]).id,'commander');
 for(const n of ['rajon_rondo','chauncey_billups','tony_parker','mike_conley'])
  assert.equal(courtBrain(database.players[n]).id,'master');
});

test('same visible floor: organizers keep marginal calls but react to obvious threats, commanders read tighter margins',()=>{
 const [attack,defense]=mechanismRosters();
 for(const p of attack){p.r=[80,80,80,80];p.w=[30,20,30,20]}
 for(const p of defense)p.d=[80,80,80,80];
 const opts={book:['roll','pop'],attack,defense,active:[0,1,2,3,4],opposing:[0,1,2,3,4],
  energy:Array(10).fill(100),map:[0,1,2,3,4],hi:0,scheme:'under',emphasis:'balanced',focus:'roll',forced:false};
 for(const [id,pass,handle,max] of levels){
  Object.assign(attack[0],{pass,handle});
  const result=callPlay(opts);
  if(!max){assert.equal(result,undefined);continue}
  assert.equal(result.level,id);
  assert.equal(result.action,id==='organizer'?'roll':'pop');
  assert.ok(result.partner>=1&&result.partner<=4);
 }
 Object.assign(attack[0],{pass:80,handle:80});attack[1].r[2]=99;
 const q=callPlay(opts);assert.equal(q.action,'pop');assert.equal(q.partner,1);
 assert.ok(q.reason);
 // No authorization across a fatigue/coverage boundary.
 assert.equal(callPlay({...opts,book:['roll','pop','post']}),undefined);
});

test('real engine, validator and all NPC levels agree on book capacity; only actual authorized handler calls',async()=>{
 for(const [id,pass,handle,max] of levels){
  const teams=mechanismRosters();for(const p of teams[0])Object.assign(p,{pass:70,handle:70});
  Object.assign(teams[0][0],{pass,handle});
  const [h]=teams[0],G=createEngine(teams),s=G.make(57);
  const view=publicView(s,teams,0,'opening');
  assert.equal(view.courtBrains[h.n].id,id);
  for(const choose of [ruleCoach(),...['easy','normal','hard'].map(d=>npcCoach(d))]){
   const plan=await choose(view);assert.deepEqual(validatePlan(plan,view),plan);
   for(const [n,z] of Object.entries(plan.playerTactics??{}))
    if(z.playbook)assert.ok(validPlaybook(teams[0].find(p=>p.n===n),z.playbook));
  }
  const P=teams.map(team=>({lineup:team.slice(0,5).map(p=>p.n),pace:0,emphasis:'balanced',defense:'stay',crash:'balanced',playFocus:'roll'}));
  const active=G.lineup(s,P),map=G.matchups(active,0,P);
  const noBook=G.decide(G.make(57),active,0,0,map,P,false,false,false);
  const tactic=book=>({role:'balanced',usage:'normal',playbook:book});
  for(let n=2;n<=4;n++){
   P[0].playerTactics={[h.n]:tactic(plays.slice(0,n))};
   const q=G.decide(G.make(57),active,0,0,map,P,false,false,false);
   if(n<=max){
    assert.equal(validatePlan(P[0],view).playerTactics[h.n].playbook.length,n);
    assert.equal(q.details.playCaller,h.n);assert.equal(q.details.playCallerLevel,id);
    assert.ok(plays.slice(0,n).includes(q.action));
    const other=G.decide(G.make(57),active,0,1,map,P,false,false,false);
    assert.equal(other.details.playCaller,undefined);assert.equal(other.action,'roll');
    const fast=G.decide(G.make(57),active,0,0,map,P,false,true,false);
    assert.equal(fast.details.playCaller,undefined);assert.equal(fast.action,'transition');
   }else{
    assert.throws(()=>validatePlan(P[0],{...view,playmakers:[h.n],courtBrains:{[h.n]:{maxPlays:4}}}),/playmaker|playbook/);
    assert.deepEqual(q,noBook);
   }
  }
 }
});
