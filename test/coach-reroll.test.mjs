import test from 'node:test';
import assert from 'node:assert/strict';
import {createExpedition,expeditionAction,expeditionView,identity} from '../src/expedition.mjs';

const act=(s,type,id)=>expeditionAction(s,{type,revision:s.revision,id});
const resume=s=>JSON.parse(JSON.stringify(s));
const run=(extra={})=>createExpedition({seed:42,heartMode:true,fullDraft:true,legendStories:true,gmDecisionMode:'interactive',...extra});
const hire=s=>act(s,'hireCoach',s.coachOffer.find(id=>id!=='grandma'));
const rosterIds=s=>s.offer.map(id=>identity(s.pool[id]));

test('coach draws replace one slot without repeats and stay locked across reload',async()=>{
 let s=run();
 const seen=new Set(s.coachOffer),original=structuredClone(s);
 assert.equal(expeditionView(s).coachRefreshes,3);
 for(const bad of [undefined,null,0,'unknown',s.coachOffer.slice(0,1)])await assert.rejects(act(s,'refreshCoach',bad),{status:409});
 assert.deepEqual(s,original);
 for(const slot of [1,0,2]){
  const before=s,id=s.coachOffer[slot];
  s=await act(s,'refreshCoach',id);
  assert.deepEqual(s.coachOffer,(await act(resume(before),'refreshCoach',id)).coachOffer);
  assert.ok(!seen.has(s.coachOffer[slot]));
  seen.add(s.coachOffer[slot]);
  for(let i=0;i<3;i++)if(i!==slot)assert.equal(s.coachOffer[i],before.coachOffer[i]);
  s=resume(s);
  const view=expeditionView(s);
  assert.equal(view.coachRefreshes,6-seen.size);
  assert.ok(view.coachRefreshUsed[slot]);
  assert.equal(view.coachOffer.length,3);
  assert.ok(!('coachReplaced' in view));
  await assert.rejects(act(s,'refreshCoach',s.coachOffer[slot]),{status:409});
  await assert.rejects(act(s,'hireCoach',id),{status:409});
  await assert.rejects(expeditionAction(s,{type:'refreshCoach',id:s.coachOffer[2],revision:before.revision}),{status:409});
 }
 assert.equal(seen.size,6);
 assert.equal(s.random,original.random);
 assert.deepEqual(s.route,original.route);
 assert.equal(s.refreshes,3);
 const draft=await hire(s);
 assert.equal(expeditionView(draft).coachRefreshes,0);
 await assert.rejects(act(draft,'refreshCoach',s.coachOffer[0]),{status:409});
 await assert.rejects(act(draft,'hireCoach',s.coachOffer[1]),{status:409});
});

test('keeping a coach after replacing a different slot preserves draft, challenge, core and GM settings',async()=>{
 for(const options of [{},{template:'Shaq'},{challenge:'no-superstar'}]){
  const s=run(options),fresh=await act(s,'refreshCoach',s.coachOffer[1]);
  if(options.template||options.challenge)assert.ok(!fresh.coachOffer.includes('grandma'));
  const id=s.coachOffer[0];
  const before=await act(s,'hireCoach',id),after=await act(fresh,'hireCoach',id);
  assert.deepEqual(after.offer,before.offer);
  assert.deepEqual(after.draftBudget,before.draftBudget);
  assert.deepEqual(after.challenge,before.challenge);
  assert.equal(after.gmDecisionMode,'interactive');
  if(options.template)assert.equal(after.draftedStar,options.template);
 }
});

test('single draws and batch share the same locks and reset each of the fifteen draft rounds',async()=>{
 let s=await hire(run());
 for(let round=0;round<15;round++){
  assert.equal(s.draftRound,round);
  assert.equal(s.refreshes,s.offer.length);
  assert.deepEqual(expeditionView(s).draftRefreshUsed,[false,false,false]);
  const ids=rosterIds(s);
  s=await act(s,'refreshOne',s.offer[1]);
  const keep=s.offer[1];s=resume(s);
  assert.deepEqual(expeditionView(s).draftRefreshUsed,[false,true,false]);
  await assert.rejects(act(s,'refreshOne',keep),{status:409});
  assert.ok(!ids.includes(rosterIds(s)[1]));
  s=await act(s,'refresh');
  assert.equal(s.offer[1],keep);
  assert.equal(s.refreshes,0);
  assert.ok(rosterIds(s).every(id=>!ids.includes(id)));
  assert.equal(new Set(rosterIds(s)).size,3);
  await assert.rejects(act(s,'refresh'),{status:409});
  s=await act(s,'draft',s.offer[0]);
 }
 assert.equal(s.phase,'ready');
 assert.equal(expeditionView(s).refreshes,0);
});

test('pre-lock saves retain candidates and only actual slots can be refreshed',async()=>{
 const old=run();
 delete old.coachReplaced;
 assert.equal(expeditionView(old).coachRefreshes,3);
 const s=await hire(await act(resume(old),'refreshCoach',old.coachOffer[1]));
 delete s.draftReplaced;
 s.refreshes=0;
 s.offer=s.offer.slice(0,2);
 const shown=expeditionView(s);
 assert.deepEqual(shown.offer.map(p=>p.id),s.offer);
 assert.equal(shown.refreshes,2);
 const after=await act(resume(s),'refresh');
 assert.equal(after.offer.length,2);
 assert.equal(after.refreshes,0);
 assert.deepEqual(expeditionView(after).draftRefreshUsed,[true,true]);
 await assert.rejects(act(after,'refresh'),{status:409});
});

test('failed grouped redraw commits neither an intermediate swap nor a consumed slot',async()=>{
 const s=await hire(run());
 // Limit this opening core pool to a single alternate.
 s.top15=[...s.offer,s.top15.find(id=>!s.offer.includes(id))];
 const before=structuredClone(s);
 await assert.rejects(act(s,'refresh'),/合法候选/);
 assert.deepEqual(s,before);
 const next=await act(s,'refreshOne',s.offer[0]);
 assert.equal(next.offer[0],s.top15.at(-1));
 assert.equal(next.refreshes,2);
});
