import test from 'node:test';
import assert from 'node:assert/strict';
import {createJourneyReview} from '../src/expedition-coach-review.mjs';
import {createExpedition,expeditionAction} from '../src/expedition.mjs';
import {GM_EVENT_CATALOG} from '../src/expedition-gm-events.mjs';
import {createEngine} from '../src/engine.mjs';
import {publicView} from '../src/coach.mjs';
import {loadRosters} from '../src/data.mjs';
test('coach reviews a recommendation only after both teams have enough observed possessions; stronger adaptability reacts earlier',()=>{
 const teams=loadRosters('example-duel'),engine=createEngine(teams),g=engine.make(42),v=publicView(g,teams,0,'opening');
 const expert=createJourneyReview('popovich','paint'),novice=createJourneyReview('grandma','paint');
 const start=expert.resolve(v,[0,0],null),weak=novice.resolve(v,[0,0],null);
 assert.equal(start.effective,'paint');assert.ok(start.target<weak.target);assert.equal(expert.due([start.target,0],start),false);
 assert.equal(expert.due([start.target,start.target],start),true);
 const good=structuredClone(v);good.score=[8,2];
 const kept=expert.resolve(good,[start.target,start.target],start);assert.equal(kept.effective,'paint');assert.match(kept.note,/效果较好/);
 const bad=structuredClone(v);bad.score=[1,10];bad.opponentStats[0].tpm=3;
 const changed=expert.resolve(bad,[start.target,start.target],start);assert.notEqual(changed.effective,'paint');assert.match(changed.note,/自主调整.*1:10/);
 assert.equal(expert.resolve(bad,[start.target,start.target],changed).effective,changed.effective);
 const trialAgain=expert.resolve(bad,[start.target,start.target],changed,true);assert.equal(trialAgain.effective,'paint');assert.equal(trialAgain.reviewCount,0);
 const independent=createJourneyReview('popovich','trust').resolve(bad,[start.target,start.target],changed);assert.equal(independent.effective,'trust');assert.match(independent.note,/自主安排/);
 assert.ok(GM_EVENT_CATALOG.some(r=>r.options.some(o=>o.label==='交由教练判断'&&o.directive==='trust')));
 assert.ok(!GM_EVENT_CATALOG.some(r=>r.options.some(o=>o.label==='信任原安排')));
 assert.deepEqual(start.baseline.score,[0,0]);
});
const act=(s,type,extra={})=>expeditionAction(s,{type,revision:s.revision,...extra});
for(const simulation of ['classic','spatial'])test('new '+simulation+' journey match re-evaluates actual completed possessions deterministically through save/resume and fast finish',async()=>{
 let s=createExpedition({seed:42,simulation});
 s=await act(s,'hireCoach',{id:s.coachOffer.find(x=>x!=='grandma')});
 while(s.phase==='draft')s=await act(s,'draft',{id:s.offer[0]});
 s=await act(s,'directive',{directive:'paint'});
 const orig=structuredClone(s),bulk=await act(s,'play');let live=await act(s,'liveStart');
 for(let i=0;live.phase==='live';i++){
  assert.ok(i<50);live=await act(JSON.parse(JSON.stringify(live)),'liveNext',{fast:!live.live.intermission});
 }
 const a=bulk.matches[0].result,b=live.matches[0].result;
 assert.deepEqual(a.score,b.score);assert.deepEqual(a.stats,b.stats);assert.deepEqual(a.decisions,b.decisions);
 assert.ok(a.decisions.some(x=>x.reason==='coach-review'));
 assert.ok(a.decisions.some(x=>/自主调整|效果较好|继续观察/.test(x.plans[0].reason)));
 assert.deepEqual(s,orig);
});
