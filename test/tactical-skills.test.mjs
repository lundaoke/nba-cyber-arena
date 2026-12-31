import test from 'node:test';
import assert from 'node:assert/strict';
import {createEngine} from '../src/engine.mjs';
import {mechanismRosters} from '../test-support/mechanism-rosters.mjs';
import {coachSkillCatalog,playerSkillCatalog,initializeTactics,tacticalView,queueCoachSkill,cancelCoachSkill,setTacticalMode,coachEffects} from '../src/tactical-skills.mjs';
import {COACH_POOL,GM_DIRECTIVES} from '../src/expedition-coaches.mjs';
import {advanceGame} from '../src/simulate.mjs';
import {createExpedition,expeditionAction,expeditionView} from '../src/expedition.mjs';
const teams=mechanismRosters(),cards=teams.flatMap(t=>t.slice(0,5));
const plans=teams.map(t=>({lineup:t.slice(0,5).map(p=>p.n),handler:t[0].n,pace:0,crash:'balanced',defense:'stay',emphasis:'balanced',playFocus:'roll'}));
const G=createEngine(teams,undefined,{simulation:'spatial',halfCourt:true});
test('distinct coach catalog has two basic attack and defense skills plus two special skills; no give-up directive',()=>{
 for(const c of COACH_POOL){
  const skills=coachSkillCatalog(c.id);
  assert.equal(skills.length,6,c.id);assert.equal(new Set(skills.map(x=>x.id)).size,6);
  assert.equal(skills.slice(0,4).filter(x=>x.kind==='attack').length,2);
 }
 assert.ok(coachSkillCatalog('jackson').some(x=>x.id==='triangle'));
 assert.ok(coachSkillCatalog('kerr').some(x=>x.id==='elevator'));
 assert.ok(!GM_DIRECTIVES.some(x=>x.id==='win'));
});
test('manual skill uses actual possessions, survives mode changes, does not mutate base plan or cards',()=>{
 const s=G.make(712),before=structuredClone(plans);
 initializeTactics(s,'jackson','manual');queueCoachSkill(s,'triangle');
 assert.throws(()=>queueCoachSkill(s,'spread'));
 const world=(team,transition=false)=>({team,transition,plans:structuredClone(plans),players:cards.map(p=>({energy:90})),defense:'stay'});
 let w=world(1);assert.equal(coachEffects(s,w,cards).filter(e=>e.team===0).length,0);s.poss[1]++;
 w=world(0,true);assert.equal(coachEffects(s,w,cards).filter(e=>e.team===0).length,0);s.poss[0]++;
 w=world(0);assert.equal(coachEffects(s,w,cards).filter(e=>e.team===0).length,1);assert.equal(w.pattern,'triangle');assert.equal(w.plans[0].playFocus,'post');s.poss[0]++;
 assert.equal(tacticalView(s).active.remaining,1);
 setTacticalMode(s,'auto');setTacticalMode(s,'manual');
 w=world(0);coachEffects(s,w,cards);s.poss[0]++;
 assert.equal(tacticalView(s).active,null);assert.equal(tacticalView(s).skills.find(x=>x.id==='triangle').remaining,10);
 assert.throws(()=>queueCoachSkill(s,'triangle'));assert.throws(()=>queueCoachSkill(s,'elevator'));assert.deepEqual(plans,before);
 s.poss[0]+=10;queueCoachSkill(s,'triangle');assert.equal(tacticalView(s).pending,'triangle');cancelCoachSkill(s);assert.equal(tacticalView(s).pending,null);assert.ok(tacticalView(s).skills.find(x=>x.id==='triangle').available);
});
test('manual defensive skill affects the actual court, not the opponent offensive plan',()=>{
 const s=G.make(7);s.ball=1;initializeTactics(s,'nelson','manual');queueCoachSkill(s,'switch');
 const w=G.begin(s,plans);assert.equal(w.defense,'switchAll');assert.equal(w.plans[0].defense,'switchAll');assert.equal(plans[0].defense,'stay');
 assert.equal(w.events.find(e=>e.event==='coachSkill').skill,'switch');
 while(s.spatial.world)G.step(s,plans);
 G.validate(s);
});
test('triangle and elevator produce distinct geometric targets in actual spatial engine',()=>{
 for(const [id,skill] of [['jackson','triangle'],['kerr','elevator']]){
  const s=G.make(777);s.ball=0;initializeTactics(s,id,'manual');queueCoachSkill(s,skill);
  const w=G.begin(s,plans);assert.equal(w.pattern,skill);G.step(s,plans);
  if(skill==='elevator')assert.ok(w.players.filter(p=>p.team===0&&p.action==='screen').length>=2);
  else assert.ok(w.players.some(p=>p.team===0&&p.action==='post'));
  while(s.spatial.world)G.step(s,plans);
  G.validate(s);
 }
});
test('same seed and saved tactical state produce deterministic continuation and legal events',async()=>{
 const o={teams,seed:12,simulation:'spatial',tacticalCoach:{id:'kerr',mode:'manual'},coaches:plans.map(p=>()=>p)};
 const x=await advanceGame(o,null,{interactive:true,segmentLength:1});
 queueCoachSkill(x.snapshot.s,'elevator');
 const saved=JSON.parse(JSON.stringify(x.snapshot));
 const a=await advanceGame(o,structuredClone(saved),{interactive:true,segmentLength:3});
 const b=await advanceGame(o,structuredClone(saved),{interactive:true,segmentLength:3});
 assert.deepEqual(a,b);
 let cursor=a.snapshot;for(let i=0;i<20&&!cursor.s.history.some(r=>r.events?.some(e=>e.event==='coachSkill'&&e.skill==='elevator'));i++){cursor=(await advanceGame(o,cursor,{interactive:true,segmentLength:2})).snapshot;}
 assert.ok(cursor.s.history.some(r=>r.events?.some(e=>e.event==='coachSkill'&&e.skill==='elevator')));
});
test('expedition manual request does not advance or reroll segment; player skills have no manual endpoint',async()=>{
 const act=(s,type,data={})=>expeditionAction(s,{revision:s.revision,type,...data});
 let s=createExpedition({seed:42,simulation:'spatial',heartMode:true,fullDraft:true});
 s=await act(s,'hireCoach',{id:s.coachOffer.find(x=>x!=='grandma')});
 while(s.phase==='draft')s=await act(s,'draft',{id:s.offer[0]});
 s=await act(s,'liveStart');
 assert.ok(expeditionView(s).live.tactical);
 const before=structuredClone(s.live.snapshot.s.history);
 s=await act(s,'tacticalMode',{mode:'manual'});
 assert.deepEqual(s.live.snapshot.s.history,before);
 let v=expeditionView(s).live.tactical;
 if(v.skills.some(x=>x.available)){
  s=await act(s,'coachSkill',{id:v.skills.find(x=>x.available).id});
  assert.deepEqual(s.live.snapshot.s.history,before);
  assert.ok(expeditionView(s).live.tactical.pending);
 }
 await assert.rejects(act(s,'playerSkill',{id:'counter-read'}));
 assert.ok(cards.some(p=>playerSkillCatalog(p).length>0));
});
test('regular players have one situational skill; brains have one or two and only actual court actions can activate skills',()=>{
 assert.ok(cards.every(p=>playerSkillCatalog(p).length>=1&&playerSkillCatalog(p).length<=2));
 const s=G.make(204); initializeTactics(s,'popovich','manual');
 const original=structuredClone(teams),events=[];
 const p=plans.map((x,t)=>({...x,playFocus:'roll',defense:t===0?'zone23':'drop',playerTactics:{[x.handler]:{role:'organize',usage:'normal',playbook:['roll','pop','offball']}}}));
 for(let i=0;i<30&&s.clock>0;i++){const r=G.play(s,p);events.push(...r.events.filter(e=>e.event==='playerSkill').map(e=>({e,r})));G.validate(s)}
 assert.ok(events.length>0,'actual automatic player skills');
 for(const {e,r} of events){assert.ok(r.lineup.flat().includes(e.p));const card=teams.flat().find(p=>p.n===e.p);assert.ok(playerSkillCatalog(card).some(x=>x.id===e.skill));}
 assert.deepEqual(teams,original);
});
test('boosted skill cards preserve original roster; rally gives obvious two-way ability benefit; Walton averages only extremes',async()=>{
 const {temporarySkillCard,prepareBalance}=await import('../src/tactical-skills.mjs');
 const saved=structuredClone(cards);
 const w={skillBoosts:['rally'],plans:structuredClone(plans)};
 const boosted=temporarySkillCard(cards[0],w,0);
 assert.equal(boosted.r[0],cards[0].r[0]+9);assert.equal(boosted.d[2],cards[0].d[2]+9);assert.equal(boosted.pass,cards[0].pass+9);assert.equal(boosted.reb,cards[0].reb+9);
 const avg={skillBoosts:['equalize'],plans:structuredClone(plans)};
 prepareBalance(avg,cards);
 const low=cards.find(p=>p.n===avg.balance[0].low),high=cards.find(p=>p.n===avg.balance[0].high);
 const total=p=>[...p.r,...p.d,p.pass,p.handle,p.reb].reduce((a,b)=>a+b,0);
 assert.ok(total(temporarySkillCard(low,avg,0))>total(low));
 assert.ok(total(temporarySkillCard(high,avg,0))<total(high));
 for(const p of cards.slice(0,5).filter(p=>p!==low&&p!==high))assert.equal(temporarySkillCard(p,avg,0),p);
 assert.deepEqual(cards,saved);
});
test('Lue core recovery accelerates bench rest only, including a saved active effect',()=>{
 const roster=structuredClone(teams);roster[0][5].pacingCore=true;
 const g=createEngine(roster,undefined,{simulation:'spatial',halfCourt:true});
 const energy=Object.fromEntries(roster.flat().map(p=>[p.n,50]));
 const a=g.make(14,energy),b=g.make(14,energy);initializeTactics(a,'lue','manual');initializeTactics(b,'lue','manual');
 queueCoachSkill(b,'core-rest');g.step(a,plans);g.step(b,plans);
 assert.ok(b.energy[0][5]>a.energy[0][5]);assert.equal(b.energy[0][6],a.energy[0][6]);
 assert.equal(b.energy[0][0],a.energy[0][0]);assert.equal(b.tacticalSkills.teams[0].active.remaining,5);
 const resumed=g.restore(g.snapshot(b));g.step(b,plans);g.step(resumed,plans);assert.deepEqual(resumed,b);
});
test('automatic defense maps five distinct current defenders and chooses current scoring threat',async()=>{
 const {automaticDefense}=await import('../web/core-ui.js');
 const view={side:0,ownRoster:teams[0],opponentRoster:teams[1],lineups:plans.map(p=>p.lineup),opponentStats:teams[1].map((p,i)=>({n:p.n,pts:i===2?20:0}))};
 const result=automaticDefense(view,plans[0].lineup,'double');
 assert.equal(Object.keys(result.matchups).length,5);assert.equal(new Set(Object.values(result.matchups)).size,5);
 assert.equal(result.doubleTarget,teams[1][2].n);
 assert.equal(automaticDefense(view,plans[0].lineup,'stay').doubleTarget,undefined);
});

test('Shaq skill cannot lock coaching after real rotation or disqualification',()=>{
 const roster=mechanismRosters();roster[0][4].n='Shaq';
 const g=createEngine(roster,undefined,{simulation:'spatial',halfCourt:true});
 const first=roster.map((t,i)=>({...plans[i],lineup:t.slice(0,5).map(p=>p.n),handler:t[0].n}));
 const bench=structuredClone(first);bench[0].lineup[4]=roster[0][9].n;
 for(const started of [false,true])for(const reason of ['rotation','six-foul','ejected'])for(const auto of [false,true]){
  const s=g.make(42);initializeTactics(s,'grandma','manual',roster);
  g.play(s,first);assert.ok(s.lastLineups[0].includes('Shaq'));
  queueCoachSkill(s,'shaq');
  if(started){
   for(let j=0;j<8&&!tacticalView(s).active;j++)g.play(s,first);
   assert.equal(tacticalView(s).active?.id,'shaq');
   assert.equal(tacticalView(s).active.remaining,1);
  }
  // A genuine dead-ball substitution window; the engine selects the five.
  assert.ok(g.timeout(s,s.ball,'test substitution'));
  if(reason==='six-foul')s.stats[0][4].pf=6;
  if(reason==='ejected')s.stats[0][4].ejected=true;
  const requested=reason==='rotation'?bench:first;
  if(auto)setTacticalMode(s,'auto');
  const n=s.poss[0]+s.poss[1];
  const w=g.begin(s,requested);
  assert.ok(!w.lineup[0].includes('Shaq'));
  assert.notEqual(w.skillBoosts?.[0],'shaq');
  assert.equal(tacticalView(s).pending,null);
  assert.notEqual(tacticalView(s).active?.id,'shaq');
  assert.ok(w.events.some(e=>e.event==='coachSkillEnd'&&e.skill==='shaq'));
  const side=s.tacticalSkills.teams[0];
  if(started){assert.equal(side.ready.shaq,n+14);assert.equal(side.next,n+4);}
  else assert.equal(side.ready.shaq,undefined);
  while(s.spatial.world)g.step(s,requested);
  const cooldown=tacticalView(s).skills.find(x=>x.id==='shaq').remaining;
  if(started)assert.equal(cooldown,13);
  if(!started&&!auto)assert.ok(tacticalView(s).skills.find(x=>x.id==='spread').available);
  let other=0;
  for(let i=0;i<24&&s.clock>0;i++){
   const r=g.play(s,requested);
   assert.ok(!r.events.some(e=>e.event==='coachSkill'&&e.skill==='shaq'&&e.team===0));
   other+=r.events.filter(e=>e.team===0&&e.event==='coachSkill').length;
  }
  if(auto)assert.ok(other>0,'automatic coaching must recover '+reason+' '+started);
  g.validate(s);
 }
 // Control: with Shaq on the actual floor, both eligible possessions apply.
 const s=g.make(42);initializeTactics(s,'grandma','manual',roster);
 g.play(s,first);queueCoachSkill(s,'shaq');
 let used=0;
 for(let j=0;j<12&&used<2;j++){
  const r=g.play(s,first);used+=r.events.filter(e=>e.event==='coachSkill'&&e.skill==='shaq'&&e.team===0).length;
  assert.ok(!r.events.some(e=>e.event==='coachSkillEnd'&&e.skill==='shaq'));
 }
 assert.equal(used,2);assert.equal(tacticalView(s).active,null);g.validate(s);
});
