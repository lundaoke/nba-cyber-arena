import test from 'node:test';
import assert from 'node:assert/strict';
import {createExpedition,expeditionAction,expeditionView} from '../src/expedition.mjs';
import {journeyRolePlan,suggestedRoles} from '../src/expedition-roles.mjs';
import {database,loadRosters} from '../src/data.mjs';
import {publicView,validatePlan} from '../src/coach.mjs';
import {createEngine} from '../src/engine.mjs';
import {createExpeditionCoach} from '../src/expedition-coaches.mjs';
import {createJourneyReview} from '../src/expedition-coach-review.mjs';

const act=(s,type,data={})=>expeditionAction(s,{revision:s.revision,type,...data});
async function draft(simulation='classic',legacy=false){
 let s=createExpedition({seed:42,heartMode:true,fullDraft:true,template:'Jordan',simulation});
 if(legacy)s.rosterLimit=12;
 s=await act(s,'hireCoach',{id:s.coachOffer.find(c=>c!=='grandma')});
 while(s.phase==='draft')s=await act(s,'draft',{id:s.offer[0]});
 return s;
}
const jordan={id:'Jordan',offense:5,defense:1,attackPoints:10,defensePoints:0};
test('15 permanent seats for a full draft, existing 12-seat draft keeps its original capacity',async()=>{
 const old=await draft('classic',true),fresh=await draft();
 assert.equal(old.roster.length,12);assert.equal(old.rosterLimit,12);
 assert.equal(fresh.roster.length,15);assert.equal(fresh.rosterLimit,15);
 const s=await act(fresh,'play');
 await assert.rejects(act(s,'postPick',{id:s.postOffer[0]}),/满/);
 const moved=await act(s,'postPick',{id:s.postOffer[0],release:s.roster.at(-1)});
 assert.equal(moved.roster.length,15);
});
test('opening role changes reject substitutes, duplicates, out of range, forged ratings and stale saves',async()=>{
 const s=await draft(),q=expeditionView(s).openingLineup;
 const bench=s.roster.find(id=>!q.lineup.includes(id)),copy=structuredClone(s);
 for(const tendencies of [[{...jordan,id:bench}],[jordan,jordan],[{...jordan,defense:0}],[{...jordan,offense:6}],[{...jordan,defense:1.5}],[{...jordan,r:99}],null]){
  await assert.rejects(act(s,'openingLineup',{strategy:'coach',tendencies}),{status:409});
 }
 assert.deepEqual(s,copy);
 const saved=await act(s,'openingLineup',{strategy:'coach',tendencies:[jordan]});
 await assert.rejects(act(saved,'openingLineup',{strategy:'coach',tendencies:[],revision:s.revision}));
 const reset=await act(saved,'openingLineup',{strategy:'coach',tendencies:[]});
 assert.deepEqual(expeditionView(reset).openingLineup,q);
});
for(const simulation of ['classic','spatial'])test(simulation+' combines manual five, core and player-level biases, frozen and deterministic on resume',async()=>{
 const s=await draft(simulation),lineup=[s.roster[1],'Jordan',...s.roster.slice(2,5)];
 const request={strategy:'manual',lineup,cores:{primary:['Jordan'],auxiliary:lineup[0]},tendencies:[jordan]};
 const saved=await act(s,'openingLineup',request),resume=x=>JSON.parse(JSON.stringify(x));
 const view=expeditionView(resume(saved));
 assert.deepEqual(view.openingLineup.lineup,lineup);
 assert.equal(view.teamCores.auxiliary,lineup[0]);
 assert.equal(view.openingLineup.roles.find(r=>r.id==='Jordan').offense,5);
 const live=await act(resume(saved),'liveStart'),match=live.live.match;
 assert.deepEqual(match.starterRoles.find(r=>r.id==='Jordan'),jordan);
 const opening=live.live.snapshot.actions[0].plans[0];
 assert.deepEqual(opening.lineup,lineup);
 assert.equal(opening.playerTactics.Jordan.finish,5);
 assert.equal(opening.playerTactics.Jordan.mark,1);
 await assert.rejects(act(live,'openingLineup',request));
 const a=await act(live,'liveNext',{fast:true}),b=await act(resume(live),'liveNext',{fast:true});
 assert.deepEqual(a.live.snapshot.actions,b.live.snapshot.actions);
 assert.deepEqual(a.live.snapshot.s.stats,b.live.snapshot.s.stats);
 assert.deepEqual(saved.pool,s.pool);
});
test('Curry can play PG as a finisher and a teammate can organize; tired reserves receive independent roles',async()=>{
 const teams=loadRosters('example-duel');
 teams[0]=['Curry','Jordan','Pippen','Garnett','Jokic'].map(id=>database.players[id]);
 const v=publicView(createEngine(teams).make(42),teams,0,'opening');
 const base=await createExpeditionCoach('popovich','trust')(v);
 assert.equal(suggestedRoles(teams[0][0]).offense,4);
 const config=[{id:'Curry',offense:5,defense:1},{id:'Jokic',offense:1,defense:3}];
 const plan=journeyRolePlan(base,v,config,'popovich','trust');
 assert.equal(plan.handler,'Jokic');assert.equal(plan.playFocus,'offball');
 assert.equal(plan.playerTactics.Curry.role,'spacer');
 assert.equal(plan.playerTactics.Curry.mark,1);
 assert.equal(plan.playerTactics.Jordan.finish,4);
 const poor=structuredClone(v);poor.ownEnergy[1]=38;poor.ownStats[1].pf=5;
 const next=journeyRolePlan(base,poor,config,'popovich','trust');
 assert.ok(next.playerTactics.Jordan.finish<4);assert.equal(next.playerTactics.Jordan.mark,3);
 assert.equal(next.playerTactics.Curry.finish,5);
 for(const key of ['finish','mark']){
  const bad=structuredClone(plan);bad.playerTactics.Curry[key]=6;
  assert.throws(()=>validatePlan(bad,v),/tendency/);
 }
 const hot=structuredClone(v);
 hot.recent=[{team:0,events:[{p:'Jordan',event:'shot',made:true}]}];
 assert.equal(journeyRolePlan(base,hot,config,'popovich','trust').playerTactics.Jordan.finish,5);
 assert.equal(journeyRolePlan(base,hot,config,'rivers','trust').playerTactics.Jordan.finish,4);
});
test('coach profiles affect review intervals and timeout decisions without modifying ratings',async()=>{
 const teams=loadRosters('example-duel'),v=publicView(createEngine(teams).make(42),teams,0,'opening');
 const copy=structuredClone(v);
 const read=id=>createJourneyReview(id,'trust').resolve(v,[0,0],null).target;
 assert.equal(read('popovich'),3);assert.equal(read('rivers'),5);
 const pop=await createExpeditionCoach('popovich')(v),doc=await createExpeditionCoach('rivers')(v);
 assert.ok(doc.timeoutCooldown<pop.timeoutCooldown);
 assert.ok(doc.timeoutRun>pop.timeoutRun);
 assert.deepEqual(v,copy);
});

import {participationPool,suggestedPoints,validPoints} from '../src/participation.mjs';
import {beginLightPlay,endLightPlay,liveEffort,recover} from '../src/energy.mjs';
test('participation ceiling uses the frozen card tier, permits underspending and keeps style independent',async()=>{
 for(const name of ['Jordan','LeBron']){
  assert.equal(participationPool(database.players[name]),18);
  assert.deepEqual(suggestedPoints(database.players[name]),{attackPoints:9,defensePoints:9});
 }
 for(const p of Object.values(database.players)){
  const pool=participationPool(p);
  assert.ok(validPoints(suggestedPoints(p),pool));
  assert.ok(pool>=10&&pool<=18);
  if(p.valueScore<=2.5)assert.equal(pool,10);
 }
 assert.equal(participationPool(database.players.Curry),17);
 assert.ok(suggestedPoints(database.players.ben_wallace).attackPoints<suggestedPoints(database.players.ben_wallace).defensePoints);
 const s=await draft();
 const submit=r=>act(s,'openingLineup',{strategy:'coach',tendencies:[{...jordan,...r}]});
 for(const r of [{attackPoints:11},{defensePoints:-1},{attackPoints:5.5},{defensePoints:9},{defensePoints:null},{pool:20}])await assert.rejects(submit(r),{status:409});
 const live=await act(await submit({}),'liveStart'),first=live.live.snapshot.actions[0].plans[0];
 assert.equal(first.playerTactics.Jordan.attackPoints,10);
 assert.equal(first.playerTactics.Jordan.defensePoints,0);
 const v=expeditionView(await submit({attackPoints:0,defensePoints:0}));
 assert.equal(v.openingLineup.roles.find(r=>r.id==='Jordan').defensePoints,0);
});
test('less defensive participation saves effort, without granting free defense or reducing offensive costs',()=>{
 function cost(n,activity){
  const energy=[[100]],base=[{playerTactics:{a:{defensePoints:n}}}],work=[[0]];
  const charge=liveEffort([[{n:'a',stam:100}]],energy,undefined,base,work);
  charge(0,0,activity);const first=energy[0][0];charge(0,0,activity);
  assert.equal(first,energy[0][0]);
  if(activity==='guard')assert.equal(work[0][0],100-first);
  return 100-first;
 }
 assert.ok(cost(0,'guard')>0&&cost(0,'guard')<cost(8,'guard'));
 assert.equal(cost(0,'drive'),cost(8,'drive'));
});
test('consecutive low-load possessions recover below bench rate, heavy work and breaks reset the streak',()=>{
 const team=[[{n:'star',pacingCore:true,stam:100,recovery:75}]],act=[[0]];
 const plans=[{playerTactics:{star:{saving:true,defensePoints:0}}}];
 let s={clock:720,q:1,seconds:[[0]],energy:[[50]],pacing:[[{count:0,gained:0}]]};
 const one=(task='trail')=>{
  beginLightPlay(s,team,plans,act);
  s.clock-=15;s.seconds[0][0]+=15;s.energy[0][0]-=.25;
  liveEffort(team,s.energy,undefined,plans,null,s.pacing)(0,0,task);
  endLightPlay(s,team,[]);
  return s.energy[0][0];
 };
 const first=one();assert.ok(first<50);
 s=JSON.parse(JSON.stringify(s));
 const second=one();assert.ok(second>first&&second<recover(first,15,75));
 assert.equal(s.pacing[0][0].count,1);
 const third=one('drive');assert.ok(one()<third);
 s.q++;const prior=s.energy[0][0];assert.ok(one()<prior);
 s.energy[0][0]=69.99;assert.equal(one(),70);
 assert.ok(one()<70);
});
test('core conservation reduces participation on fatigue and restores saved preferences after rest',async()=>{
 const teams=loadRosters('example-duel');
 teams[0]=['Curry','Jordan','Pippen','Garnett','Jokic'].map(n=>({...database.players[n],effortPool:participationPool(database.players[n]),pacingCore:n==='Jordan'}));
 const v=publicView(createEngine(teams).make(42),teams,0,'opening');
 const plan=await createExpeditionCoach('popovich','trust')(v);
 const change=energy=>{
  v.ownEnergy[1]=energy;
  return journeyRolePlan(plan,v,[jordan],'popovich','trust').playerTactics.Jordan;
 };
 const tired=change(50);assert.ok(tired.saving);assert.equal(tired.attackPoints,6);assert.equal(tired.defensePoints,0);
 assert.equal(change(50).attackPoints,6);
 const fresh=change(75);assert.equal(fresh.attackPoints,10);assert.equal(fresh.saving,undefined);
 assert.equal(jordan.attackPoints,10);
 const bad=structuredClone(plan);
 bad.playerTactics.Jordan={role:'balanced',usage:'high',attackPoints:10,defensePoints:9};
 assert.throws(()=>validatePlan(bad,v),/participation/);
});
