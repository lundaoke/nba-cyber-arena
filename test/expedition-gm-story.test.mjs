import test from 'node:test';
import assert from 'node:assert/strict';
import {createExpedition,expeditionAction,expeditionView,identity,expeditionPoolOptions,HEART_CARD_GRADES} from '../src/expedition.mjs';
import {GM_DIRECTIVES} from '../src/expedition-coaches.mjs';
import {decisionCheckpoint,drawGMEvent,gameAtDecision,GM_EVENT_CATALOG} from '../src/expedition-gm-events.mjs';
import {starterTier,LEGEND_CORE_COST,LEGEND_STORIES,legendChapter,formerTeammates} from '../src/expedition-legend-story.mjs';
import {database} from '../src/data.mjs';
const act=(s,type,data={})=>expeditionAction(s,{revision:s.revision,type,...data});
async function draft(extra={},chooser=(s,k)=>s.offer[(k+1)%3]){
 let s=createExpedition({seed:42,heartMode:true,fullDraft:true,legendStories:true,...extra});
 s=await act(s,'hireCoach',{id:s.coachOffer.find(id=>id!=='grandma')});
 for(let k=s.draftRound;s.phase==='draft';k++){
  if(k>0&&k<5)assert.ok(s.offer.every(id=>starterTier(s.pool[id])),'首发池必须为75级别');
  if(k===0&&s.challenge?.id!=='no-superstar')assert.ok(expeditionView(s).offer.every(p=>p.coreDraftValue===LEGEND_CORE_COST));
  s=await act(s,'draft',{id:chooser(s,k)});
 }
 assert.equal(s.roster.length,15);assert.equal(s.draftBudget.selectedIds.length,5);return s;
}
test('each era and difficulty has a viable 75-tier starting draft; core cost equal, roster data unchanged',async()=>{
 const base=structuredClone(database.players),seen=new Set();
 for(const [i,preset] of expeditionPoolOptions().entries()){
  for(const [j,difficulty] of ['easy','normal','hard'].entries()){
   let s=await draft({seed:531+i*3+j,poolPreset:preset.id,difficulty});
   const core=s.pool[s.draftedStar];seen.add(core.n);assert.ok(LEGEND_STORIES[core.n]);
   assert.equal(s.draftBudget.selectedUnits,(LEGEND_CORE_COST+s.draftBudget.selectedIds.slice(1).reduce((a,id)=>a+s.pool[id].valueScore,0))*2);
   assert.ok(s.draftBudget.selectedIds.slice(1).every(id=>starterTier(s.pool[id])));
   assert.ok(expeditionView(s).story.fiction);
  }
 }
 assert.ok(seen.size>=4);assert.deepEqual(database.players,base);
});
test('story reacts to actual opponents, all era top fifteen have written profiles',()=>{
 for(const pool of expeditionPoolOptions())for(const card of pool.templates)assert.ok(LEGEND_STORIES[card.id],card.id);
 const pool=database.players,core=pool.Jordan;
 const friend=legendChapter({core,pool,round:4,opponent:{name:'旧友队',players:[pool.Pippen]}});
 const rival=legendChapter({core,pool,round:5,opponent:{name:'魔术队',players:[pool.Magic]}});
 assert.match(friend.text,/并肩作战/);assert.match(rival.text,/强敌/);
 assert.ok(formerTeammates(core,pool).includes('Pippen'));assert.notEqual(friend.text,rival.text);
});
test('event catalog is varied, legal, deterministic, uses actual safe game checkpoint and avoids duplicate events',()=>{
 assert.ok(GM_EVENT_CATALOG.length>=20);
 for(const row of GM_EVENT_CATALOG){assert.equal(row.options.length,3);assert.ok(row.options.every(o=>o.directive===null||GM_DIRECTIVES.some(d=>d.id===o.directive)));}
 const game={q:1,clock:355,dead:true,score:[26,36],stats:[[],[]],energy:[[],[]],seconds:[[],[]],run:[0,8]},snapshot={s:game,quarters:[]};
 assert.equal(decisionCheckpoint(snapshot),null);
 assert.equal(decisionCheckpoint({s:{...game,dead:false}}),null);assert.equal(decisionCheckpoint({s:{...game,q:5}}),null);
 assert.equal(decisionCheckpoint({s:{...game,clock:0}}),null);
 const args={seed:42,game,teams:[[],[]],checkpoint:{key:'q1-mid',quarter:1,clock:355,stage:'mid'},used:[]};
 const event=drawGMEvent(args);assert.deepEqual(event,drawGMEvent(args));
 assert.notEqual(drawGMEvent({...args,used:[event.id]}).id,event.id);
 const lottery=new Set(Array.from({length:100},(_,i)=>drawGMEvent({...args,seed:1000+i*7919}).id));assert.deepEqual([...lottery].sort(),['chase','insideout','pressure','rally','rhythm']);
});
test('actual fast-forward stops at three quarter-end GM decisions, choice affects legal subsequent plan and survives resume',async()=>{
 let s=await draft({gmDecisionMode:'interactive'});
 await assert.rejects(act(s,'liveStart'),/剧情/);
 const chapter=expeditionView(s).story;
 s=await act(s,'storyReply',{key:chapter.key,choice:'respect'});
 await assert.rejects(act(s,'storyReply',{key:chapter.key,choice:'skip'}));
 s=await act(s,'liveStart');const keys=[];
 for(let k=0;s.phase==='live'&&k<100;k++){
  if(s.gmDecision){
   const event=s.gmDecision;keys.push(event.key);
   const before=JSON.stringify(s);await assert.rejects(act(s,'gmEventChoice',{key:event.key,choice:'unknown'}));assert.equal(JSON.stringify(s),before);
   await assert.rejects(act(s,'liveNext',{fast:true}),/待|先处理/);
   s=JSON.parse(JSON.stringify(s));s=await act(s,'gmEventChoice',{key:event.key,choice:event.options[0].id});
  }else s=await act(s,'liveNext',{fast:!s.live.intermission});
 }
 assert.equal(s.phase,'review');assert.deepEqual(keys,['q1-end','q2-end','q3-end']);
 assert.equal(s.matches[0].gmDecisions.length,3);assert.equal(new Set(s.matches[0].gmDecisions.map(e=>e.id)).size,3);
 assert.equal(s.matches[0].storyReply.id,'respect');
 assert.ok(s.matches[0].coachReport.orders.some(o=>GM_DIRECTIVES.some(d=>d.id===o.directive)));
});
test('single-event auto control stops remaining prompts without changing score or consuming cards',async()=>{
 let s=await draft({gmDecisionMode:'interactive'});s=await act(s,'directive',{directive:'paint'});s=await act(s,'storyReply',{key:expeditionView(s).story.key,choice:'skip'});s=await act(s,'liveStart');
 while(s.phase==='live'&&!s.gmDecision)s=await act(s,'liveNext',{fast:!s.live.intermission});
 assert.ok(s.gmDecision);const event=s.gmDecision;s=await act(s,'gmEventChoice',{key:event.key,choice:'auto'});assert.equal(s.directive,'trust');
 for(let i=0;s.phase==='live'&&i<30;i++){assert.equal(s.gmDecision,null);s=await act(s,'liveNext',{fast:!s.live.intermission});}
 assert.equal(s.phase,'review');assert.equal(s.matches[0].gmDecisions.length,1);assert.equal(s.matches[0].gmDecisions[0].choice,'auto');
});
test('S other-position TOP15 and A real teammate are random legal candidates, card consumed only on signature',async()=>{
 assert.equal(HEART_CARD_GRADES.legendAlly,'S');assert.equal(HEART_CARD_GRADES.oldAlly,'A');
 let s=await draft({template:'Jordan'});
 // Guarantee a legal test roster without editing scores: the core's real
 // teammates may already be selected; find both available draws via seeds.
 s.cards.legendAlly=1;s.cards.oldAlly=1;
 assert.ok(expeditionView(s).canLegendRecruit.includes('legendAlly'));
 const before=JSON.stringify(s);let t=await act(s,'legendRecruitOpen',{card:'legendAlly'});
 const id=t.recruitOffer[0];assert.equal(t.cards.legendAlly,1);assert.ok(t.top15.includes(id));assert.notEqual(t.pool[id].pos[0],t.pool.Jordan.pos[0]);
 assert.equal(t.recruitOffer.length,1);assert.equal(expeditionView(t).singleRefreshes,0);
 await assert.rejects(act(t,'refreshOne',{id}));assert.equal(JSON.stringify(s),before);
 let signed;for(const release of t.roster.filter(x=>x!=='Jordan')){try{signed=await act(t,'recruit',{id,release});break}catch{}}
 assert.ok(signed);assert.equal(signed.cards.legendAlly,0);assert.equal(signed.roster.length,15);assert.equal(new Set(signed.roster.map(k=>identity(signed.pool[k]))).size,15);
 if(expeditionView(s).canLegendRecruit.includes('oldAlly')){
  let a=await act(s,'legendRecruitOpen',{card:'oldAlly'});assert.ok(formerTeammates(a.pool.Jordan,a.pool).includes(a.recruitOffer[0]));assert.equal(a.cards.oldAlly,1);
 }
});
test('spatial journey preserves checkpoints, tracking replay and three quarter-end GM decisions across resume',async()=>{
 let s=await draft({simulation:'spatial',gmDecisionMode:'interactive'});
 s=await act(s,'storyReply',{key:expeditionView(s).story.key,choice:'skip'});
 s=await act(s,'liveStart');
 assert.equal(expeditionView(s).simulation,'spatial');
 assert.ok(expeditionView(s).live.frames.some(f=>f.spatial));
 const keys=[];
 for(let k=0;s.phase==='live'&&k<100;k++){
  if(s.gmDecision){
   const e=s.gmDecision;keys.push(e.key);
   if(e.stage==='end'){
    assert.ok(s.live.snapshot.periodEnd);
    assert.deepEqual(s.live.snapshot.s.run,[0,0]);
    assert.equal(expeditionView(s).live.decision.key,e.key);
   }
   s=JSON.parse(JSON.stringify(s));s=await act(s,'gmEventChoice',{key:e.key,choice:'skip'});
  }else s=await act(s,'liveNext',{fast:!s.live.intermission});
 }
 assert.equal(s.phase,'review');
 assert.deepEqual(keys,['q1-end','q2-end','q3-end']);
 assert.equal(s.matches[0].result.simulation,'spatial');
 assert.ok(s.matches[0].result.history.some(r=>r.spatial));
 assert.equal(s.matches[0].gmDecisions.length,3);
});

test('quarter-end story uses the preserved run, without changing the advanced game state',()=>{
 const game={q:2,clock:720,dead:true,score:[20,20],stats:[[],[]],energy:[[],[]],seconds:[[],[]],run:[0,0]};
 for(const [run,id] of [[[0,9],'rally'],[[9,0],'surge']]){
  const snapshot={pending:'period-break',s:game,quarters:[{quarter:1}],periodEnd:{run,energy:[[],[]],qf:[0,0]}};
  const cp=decisionCheckpoint(snapshot),draws=g=>Array.from({length:512},(_,i)=>drawGMEvent({seed:i+1,checkpoint:cp,game:g,teams:[[],[]]}).id);
  assert.ok(draws(gameAtDecision(snapshot,cp)).includes(id));
  assert.ok(!draws(game).includes(id));assert.deepEqual(game.run,[0,0]);
  assert.deepEqual(gameAtDecision(JSON.parse(JSON.stringify(snapshot)),cp).run,run);
 }
});
test('opening modal replies and begins match atomically; cancel/no action or invalid response leaves draft intact',async()=>{
 const s=await draft({gmDecisionMode:'interactive'}),chapter=expeditionView(s).story,original=JSON.stringify(s);
 await assert.rejects(act(s,'liveStart',{storyKey:'wrong',storyChoice:'respect'}),/剧情/);
 await assert.rejects(act(s,'liveStart',{storyKey:chapter.key,storyChoice:'unknown'}),/未知剧情/);
 assert.equal(JSON.stringify(s),original);
 for(const choice of ['respect','skip']){
  const next=await act(s,'liveStart',{storyKey:chapter.key,storyChoice:choice});
  assert.equal(next.phase,'live');assert.equal(next.storyReplies[chapter.key].id,choice);
  assert.equal(next.revision,s.revision+1);
  await assert.rejects(expeditionAction(next,{revision:s.revision,type:'liveStart',storyKey:chapter.key,storyChoice:choice}),/刷新/);
 }
 assert.equal(JSON.stringify(s),original);
});

test('each GM event offers distinct tactical intents; rest and depth never compete in the same event',()=>{
 for(const {id,options} of GM_EVENT_CATALOG){
  const intents=options.map(o=>['rest','depth'].includes(o.directive)?'rotation-load':o.directive);
  assert.equal(new Set(intents).size,3,id);
  assert.equal(new Set(options.map(o=>o.label)).size,3,id);
 }
 const catalog=Object.fromEntries(GM_EVENT_CATALOG.map(e=>[e.id,e.options.map(o=>o.directive)]));
 assert.deepEqual(catalog.tired,['rest','star','trust']);
 assert.deepEqual(catalog.bench,['rest','star','trust']);
 assert.equal(catalog.freshlegs,undefined);
 // The assist and mamba stories would offer the same three tactics.
 const args={checkpoint:{key:'q4-mid',stage:'mid',quarter:4,clock:300},teams:[[database.players.Kobe],[]],game:{stats:[[{ast:6}],[]],score:[55,55]},used:['assist']};
 for(let seed=1;seed<=64;seed++)assert.notEqual(drawGMEvent({...args,seed}).id,'mamba');
 assert.ok(!GM_DIRECTIVES.some(d=>['depth','offensive'].includes(d.id)));
});

for(const [simulation,atIntermission] of [['classic',false],['spatial',false],['classic',true],['spatial',true]]){
 test('cancel auto restores actual GM checkpoint, preserves play/save state: '+simulation+(atIntermission?' at horn':' during live'),async()=>{
  let s=await draft({simulation,gmDecisionMode:'interactive'});
  await assert.rejects(act(s,'gmCancelAuto'),/没有可取消/);
  s=await act(s,'liveStart',{storyKey:expeditionView(s).story.key,storyChoice:'skip'});
  await assert.rejects(act(s,'gmCancelAuto'),/没有可取消/);
  for(let i=0;!s.gmDecision&&i<60;i++)s=await act(s,'liveNext',{fast:!s.live.intermission});
  assert.equal(s.gmDecision.key,'q1-end');
  s=await act(s,'gmEventChoice',{key:s.gmDecision.key,choice:'auto'});
  assert.equal(expeditionView(s).gmDecisionAuto,true);
  if(atIntermission){
   for(let i=0;!s.live.intermission&&i<10;i++)s=await act(s,'liveNext',{fast:true});
   assert.ok(s.live.intermission);assert.equal(s.gmDecision,null);
  }
  s=JSON.parse(JSON.stringify(s));const before=structuredClone(s);
  const next=await act(s,'gmCancelAuto');
  assert.equal(expeditionView(next).gmDecisionAuto,false);
  if(before.live.snapshot.s.tacticalSkills){assert.equal(next.live.snapshot.s.tacticalSkills.mode,'manual');before.live.snapshot.s.tacticalSkills.mode='manual';}
  assert.deepEqual(next.live,before.live);assert.deepEqual(next.gmDecisionLog,before.gmDecisionLog);
  assert.deepEqual(next.cards,before.cards);assert.equal(next.directive,before.directive);
  assert.equal(next.revision,before.revision+1);if(before.live.snapshot.s.tacticalSkills)before.live.snapshot.s.tacticalSkills.mode='auto';assert.deepEqual(s,before);
  await assert.rejects(act(next,'gmCancelAuto'),/没有可取消/);
  await assert.rejects(expeditionAction(next,{type:'gmCancelAuto',revision:s.revision}),/刷新/);
  s=JSON.parse(JSON.stringify(next));
  for(let i=0;!s.gmDecision&&i<60;i++)s=await act(s,'liveNext',{fast:!s.live.intermission});
  assert.equal(s.gmDecision.key,'q2-end');assert.equal(s.gmDecisionLog.length,1);
  s=await act(s,'gmEventChoice',{key:s.gmDecision.key,choice:'auto'});
  assert.equal(s.gmDecisionAuto,true);
  s=await act(s,'gmCancelAuto');assert.equal(s.gmDecisionAuto,false);
  for(let i=0;s.phase==='live'&&!s.gmDecision&&i<60;i++)s=await act(s,'liveNext',{fast:!s.live.intermission});
  assert.equal(s.gmDecision.key,'q3-end');
  assert.deepEqual(s.gmDecisionLog.map(e=>e.key),['q1-end','q2-end']);
 });
}
