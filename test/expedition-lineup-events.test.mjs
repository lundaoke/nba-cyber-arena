import test from 'node:test';
import assert from 'node:assert/strict';
import {createExpedition,expeditionAction,expeditionView} from '../src/expedition.mjs';
import {createExpeditionCoach,OPENING_STRATEGIES} from '../src/expedition-coaches.mjs';
import {pregameEventMarkup} from '../web/expedition-events.js';
import {createEngine} from '../src/engine.mjs';
import {publicView} from '../src/coach.mjs';
import {database} from '../src/data.mjs';
const act=(s,type,extra={})=>expeditionAction(s,{type,revision:s.revision,...extra});
async function draft(seed=42,simulation='spatial',gmDecisionMode='interactive'){
 let s=createExpedition({seed,simulation,heartMode:true,fullDraft:true,gmDecisionMode});
 s=await act(s,'hireCoach',{id:s.coachOffer.find(x=>x!=='grandma')});
 while(s.phase==='draft')s=await act(s,'draft',{id:s.offer[0]});
 return s;
}
test('all presets show a real five and selected opening matches actual first coach decision, manual is validated',async()=>{
 for(const mode of ['classic','spatial']){
  const start=await draft(42,mode);
  for(const strategy of OPENING_STRATEGIES.filter(x=>x.id!=='manual')){
   const s=await act(start,'openingLineup',{strategy:strategy.id}),v=expeditionView(s).openingLineup;
   assert.equal(new Set(v.lineup).size,5);
   const played=await act(s,'liveStart');
   assert.deepEqual(played.live.snapshot.actions[0].plans[0].lineup,v.lineup);
  }
  const initial=expeditionView(start).openingLineup.lineup;
  const invalid=[...initial];invalid[1]=invalid[0];
  await assert.rejects(act(start,'openingLineup',{strategy:'manual',lineup:invalid}));
  const eligible=initial.every((id,slot)=>start.pool[id].pos.includes(slot));
  if(eligible){
    const s=await act(start,'openingLineup',{strategy:'manual',lineup:initial});
    assert.equal(expeditionView(s).openingLineup.strategy,'manual');
    assert.deepEqual((await act(s,'liveStart')).live.snapshot.actions[0].plans[0].lineup,initial);
  }
 }
});
const findFive=(players,slot=0,ids=[])=>slot===5?ids:players.filter(p=>p.positions.includes(slot)&&!ids.includes(p.id)).map(p=>findFive(players,slot+1,[...ids,p.id])).find(Boolean);
test('GM decision lineup is one-shot, uses actual eligible players and survives save restore',async()=>{
 let s=await act(await draft(42),'liveStart');
 for(let i=0;i<60&&!s.gmDecision;i++)s=await act(s,'liveNext');
 assert.ok(s.gmDecision);
 s=await act(s,'decisionLineup',{strategy:'energy'});
 const v=expeditionView(s).decisionLineup;
 assert.equal(v.strategy,'energy');assert.equal(new Set(v.lineup).size,5);
 const saved=JSON.parse(JSON.stringify(s)),prev=s.live.snapshot.actions.length;
 const chosen=await act(saved,'gmEventChoice',{key:s.gmDecision.key,choice:'skip'});
 assert.ok(chosen.live.snapshot.actions.length>prev);
 assert.deepEqual(chosen.live.snapshot.actions[prev].plans[0].lineup,v.lineup);
 assert.equal(chosen.live.pendingLineup,undefined);
 const manual=findFive(v.players);
 assert.ok(manual);
 const selected=await act(saved,'decisionLineup',{strategy:'manual',lineup:manual});
 assert.deepEqual(expeditionView(selected).decisionLineup.lineup,manual);
 const applied=await act(JSON.parse(JSON.stringify(selected)),'gmEventChoice',{key:s.gmDecision.key,choice:'skip'});
 assert.deepEqual(applied.live.snapshot.actions[prev].plans[0].lineup,manual);
 assert.equal(applied.live.pendingLineup,undefined);
 await assert.rejects(act(chosen,'decisionLineup',{strategy:'manual',lineup:['bad']}));
});
const resume=s=>JSON.parse(JSON.stringify(s));
const proceed=s=>s.gmDecision?act(s,'gmEventChoice',{key:s.gmDecision.key,choice:'skip'}):act(s,'liveNext');
const select=(s,strategy,lineup)=>act(s,'decisionLineup',{strategy,lineup});
for(const mode of ['classic','spatial'])test(mode+' lineup changes preserve autonomous reviews at period breaks without mid-quarter questions',async t=>{
 let s=await act(await draft(1,mode),'directive',{directive:'rest'});
 s=await act(s,'liveStart');
 const checkpoints=new Set();
 for(let i=0;i<60&&checkpoints.size<1;i++){
  const before=s;
  s=await proceed(before);
  if(!s.gmDecision)continue;
  const stage=s.gmDecision.stage,{actions,homeReviewState:prior}=s.live.snapshot;
  if(prior.effective===s.directive||checkpoints.has(stage))continue;
  checkpoints.add(stage);
  await t.test(stage,async()=>{
   const control=await proceed(s),expected=control.live.snapshot.homeReviewState;
   assert.ok(expected.reviewCount>=prior.reviewCount&&prior.reviewCount>0);
   const energy=await select(s,'energy'),cancel=await select(energy,'coach');
   assert.equal(energy.live.pendingCoachReset,undefined);
   assert.equal(cancel.live.pendingLineup,undefined);
   assert.deepEqual(expeditionView(cancel).decisionLineup.lineup,control.live.snapshot.actions[actions.length].plans[0].lineup);
   const preview=expeditionView(energy).decisionLineup;
   const manual=findFive(preview.players);
   assert.ok(manual);
   const reselected=await select(await select(cancel,'defense'),'manual',manual);
   for(const restore of [x=>x,resume]){
    const untouched=await proceed(restore(s)),withdrawn=await proceed(restore(cancel));
    assert.equal(withdrawn.live.snapshot.homeReviewState.reviewCount,expected.reviewCount);
    // Includes RNG, history, box score, both teams' plans and review memory.
    assert.deepEqual(withdrawn.live.snapshot,untouched.live.snapshot);
    for(const [choice,five] of [[energy,preview.lineup],[reselected,manual]]){
     const played=await proceed(restore(choice)),snap=played.live.snapshot;
     assert.deepEqual(snap.homeReviewState,expected);
     assert.deepEqual(snap.actions[actions.length].plans[0].lineup,five);
     assert.equal(new Set(five).size,5);
     assert.equal(played.live.pendingLineup,undefined);
     assert.deepEqual(played.live.orders,s.live.orders);
    }
   }
   // An explicit order can be queued just before the event interrupts liveNext.
   for(const directive of ['rest','three']){
    const queued=await act(before,'liveNext',{directive,reissueDirective:true});
    assert.equal(queued.gmDecision.key,s.gmDecision.key);
    const picked=await select(queued,'energy');
    const reverted=await proceed(resume(await select(picked,'coach')));
    assert.deepEqual(reverted.live.snapshot,(await proceed(resume(queued))).live.snapshot);
    assert.equal(reverted.live.snapshot.homeReviewState.reviewCount,0);
    const combined=await proceed(resume(picked)),snap=combined.live.snapshot;
    assert.equal(snap.homeReviewState.reviewCount,0);
    assert.equal(snap.homeReviewState.effective,directive);
    assert.deepEqual(snap.homeReviewState.baseline.poss,s.live.snapshot.s.poss);
    assert.deepEqual(snap.actions[actions.length].plans[0].lineup,expeditionView(picked).decisionLineup.lineup);
    assert.equal(combined.live.pendingLineup,undefined);
    assert.equal(combined.live.orders.length,s.live.orders.length+1);
   }
  });
 }
 assert.deepEqual([...checkpoints].sort(),['end']);
});
for(const mode of ['classic','spatial'])test(mode+' period break without events ignores stale 0.4.7 lineup reset flags',async()=>{
 const ready=await act(await draft(1,mode,'off'),'directive',{directive:'rest'});
 const start=await act(ready,'liveStart'),pause=await act(start,'liveNext',{fast:true});
 assert.ok(pause.live.intermission&&!pause.gmDecision);
 const control=await proceed(resume(pause));
 assert.ok(control.live.snapshot.homeReviewState.reviewCount>0);
 const energy=await select(pause,'energy');
 for(const choice of [energy,await select(energy,'coach')]){
  const legacy=resume(choice);
  legacy.live.pendingCoachReset=true; // saved by 0.4.7 for both actions
  const played=await proceed(legacy),snap=played.live.snapshot;
  assert.deepEqual(snap.homeReviewState,control.live.snapshot.homeReviewState);
  if(!choice.live.pendingLineup)assert.deepEqual(snap,control.live.snapshot);
  else{
   const plan=snap.actions[pause.live.snapshot.actions.length].plans[0];
   assert.deepEqual(plan.lineup,expeditionView(choice).decisionLineup.lineup);
   assert.equal(played.live.pendingLineup,undefined);
  }
 }
});
test('fatigued starters are replaced by available compatible reserves under rest/depth',async()=>{
 const pool=database.players;
 const a=['Magic','Jordan','Bird','Duncan','Shaq','rajon_rondo','Allen Iverson','PG13','chris_bosh','AD'].map(id=>pool[id]);
 assert.ok(a.every(Boolean));
 const b=['Curry','Kobe','LeBron','Wilt','Russell'].map(id=>pool[id]);
 const G=createEngine([a,b]),game=G.start(G.make(42));
 game.energy[0]=[40,35,40,42,30,98,98,98,98,98];game.seconds[0]=[1200,1200,1200,1200,1200,0,0,0,0,0];game.lastLineups=[a.slice(0,5).map(p=>p.n),b.map(p=>p.n)];
 const view=publicView(game,[a,b],0,'gm-directive');
 for(const directive of ['rest','depth']){
  const p=await createExpeditionCoach('grandma',directive)(view);
  const rested=p.lineup.filter(id=>view.ownEnergy[view.ownRoster.findIndex(x=>x.n===id)]>=60);
  assert.ok(rested.length>=4,JSON.stringify(p.lineup));
 }
});
test('Showtime includes the real affected player and visible effect; no tooltip-only HTML or duplicate guest text',async()=>{
 let found;
 for(let seed=1;seed<=45&&!found;seed++){
  let s=createExpedition({seed});
  s=await act(s,'hireCoach',{id:s.coachOffer.find(x=>x!=='grandma')});
  for(let i=0;i<5;i++)s=await act(s,'draft',{id:s.offer[0]});
  if(!s.roster.includes('Magic'))s.roster[0]='Magic';
  const v=expeditionView(s),e=v.activeEvents.find(x=>x.id==='showtime');
  if(!e)continue;found=v;assert.equal(e.playerId,'Magic');assert.match(e.playerName,/约翰逊/);
 }
 assert.ok(found);const html=pregameEventMarkup(found);assert.match(html,/Showtime/);assert.match(html,/约翰逊/);assert.match(html,/耐力/);assert.match(html,/仅本场/);assert.doesNotMatch(html,/title=/);
 assert.equal(pregameEventMarkup({activeEvents:[]}), '');
 assert.match(pregameEventMarkup({guest:{name:'<测试>'},activeEvents:found.activeEvents}),/&lt;测试&gt;/);
});
