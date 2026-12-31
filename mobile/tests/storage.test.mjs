import test from 'node:test';
import assert from 'node:assert/strict';
import { createStores } from '../runtime/stores.mjs';
import { generateCustomPlayer } from '../../src/custom-player.mjs';
import { playGame } from '../../src/simulate.mjs';
import {spatialMatchReplay} from '../../src/history-store.mjs';
import {createHash} from 'node:crypto';
const replayDigest=match=>createHash('sha256').update(JSON.stringify(spatialMatchReplay(match))).digest('hex');
import { createExpedition, expeditionAction } from '../../src/expedition.mjs';
import { mechanismRosters } from '../../test-support/mechanism-rosters.mjs';

// Test the storage protocol in Node without a browser dependency. Each update
// stages its writes, then commits them together, like the IndexedDB driver.
function memory(){
  const tables=new Map();
  const table=name=>{
    if(!tables.has(name))tables.set(name,new Map());
    return tables.get(name);
  };
  const key=JSON.stringify;
  const get=(name,id)=>structuredClone(table(name).get(key(id)));
  return {
    get,list:name=>structuredClone([...table(name).values()]),
    update(names,id,fn){
      const writes=[];
      function put(name,id,value){
        assert.ok(names.includes(name));
        const copy=structuredClone(value);
        writes.push(()=>table(name).set(key(id),copy));
      }
      function add(name,id,value){
        if(table(name).has(key(id)))throw Error('duplicate key');
        put(name,id,value);
      }
      const result=fn(get(names[0],id),{put,add});
      for(const write of writes)write();
      return result;
    }
  };
}

test('offline history uses validated records, stable IDs and paginated, sanitized summaries',async()=>{
  const db=memory(),{history}=createStores(db),players=mechanismRosters();
  const input={sessionId:'11111111-2222-4333-8444-555555555555',matchIndex:0,
    playedAt:'2026-01-01T00:00:00Z',config:{mode:'snake',private:'never save'},
    teams:players.map((players,i)=>({name:'队 '+i,players})),result:await playGame({teams:players,seed:41})};
  const a=await history.save(input);
  const b=await history.save({...input,matchIndex:1,playedAt:'2026-01-02T00:00:00Z'});
  assert.ok(a.created&&b.created);
  const duplicate=await createStores(db).history.save({...input,playedAt:'2026-01-03T00:00:00Z'});
  assert.equal(duplicate.created,false);
  assert.deepEqual(duplicate.record,a.record);
  assert.ok(!Object.hasOwn(a.record.config,'private'));
  assert.ok(!Object.hasOwn(a.record.teams[0].players[0],'r'));
  assert.deepEqual((await history.get(a.id)).result.history,input.result.history);
  const page=await history.list({limit:1});
  assert.equal(page.items[0].id,b.id);
  assert.equal(page.total,2);
  assert.ok(!Object.hasOwn(page.items[0],'result'));
  assert.equal((await history.list({offset:1})).items[0].id,a.id);
  await assert.rejects(history.list({limit:0}),{status:400});
  await assert.rejects(history.get('not-an-id'),{status:400});
  await assert.rejects(history.save({...input,result:{...input.result,score:[1,1]}}));
});

test('offline expedition rejects racing or stale commands and preserves replays across later actions',async()=>{
  const db=memory(),first=createStores(db).expedition,second=createStores(db).expedition;
  let run=await first.create({seed:41});
  const {id}=run;
  const hire={revision:0,type:'hireCoach',id:run.coachOffer.find(c=>c.id!=='grandma').id};
  const race=await Promise.allSettled([first.action(id,hire),second.action(id,hire)]);
  assert.equal(race.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(race.find(r=>r.status==='rejected').reason.status,409);
  run=await second.get(id);
  assert.equal(run.revision,1);
  assert.ok(!Object.hasOwn(run,'pool'));
  await assert.rejects(first.action(id,hire),{status:409});
  while(run.phase==='draft')run=await first.action(id,{revision:run.revision,type:'draft',id:run.offer[0].id});
  assert.equal(run.phase,'ready');
  run=await first.action(id,{revision:run.revision,type:'play'});
  const game=await second.match(id,0);
  assert.deepEqual(game.result.score,run.matches[0].score);
  assert.ok(game.result.history.length>0&&game.result.decisions.length>0);
  if(run.phase==='postgame')run=await first.action(id,{revision:run.revision,type:'postSkip'});
  run=await second.action(id,{revision:run.revision,type:'play'});
  const reopened=createStores(db).expedition;
  assert.deepEqual(await reopened.get(id),run);
  assert.deepEqual(await reopened.match(id,0),game);
  assert.equal((await reopened.list()).runs[0].played,2);
  await assert.rejects(reopened.match(id,2),{status:404});
});

const act=(store,run,type,extra={})=>store.action(run.id,{revision:run.revision,type,...extra});
async function startDraft(store){
  const run=await store.create({seed:42});
  return act(store,run,'hireCoach',{id:run.coachOffer.find(c=>c.id!=='grandma').id});
}
async function draftRoster(store,run){
  while(run.phase==='draft')run=await act(store,run,'draft',{id:run.offer[0].id});
  assert.equal(run.phase,'ready');
  return run;
}

test('offline coach replacement locks its slot after reopen and does not consume player swaps',async()=>{
  const db=memory(),store=createStores(db).expedition;
  const start=await store.create({seed:42});
  const id=start.coachOffer[1].id;
  const next=await act(store,start,'refreshCoach',{id});
  const reopened=createStores(db).expedition,run=await reopened.get(next.id);
  assert.deepEqual(run.coachRefreshUsed,[false,true,false]);
  assert.deepEqual(run.coachOffer,next.coachOffer);
  assert.notEqual(run.coachOffer[1].id,id);
  await assert.rejects(act(reopened,run,'refreshCoach',{id:run.coachOffer[1].id}),{status:409});
  const draft=await act(reopened,run,'hireCoach',{id:run.coachOffer[1].id});
  assert.equal(draft.refreshes,3);
  assert.equal(draft.coachRefreshes,0);
});

test('offline draft keeps the other two candidates and the single redraw budget across reload',async()=>{
  const db=memory(),store=createStores(db).expedition;
  const start=await startDraft(store);
  let run=await act(store,start,'refreshOne',{id:start.offer[1].id});
  assert.equal(run.refreshes,start.refreshes-1);
  assert.deepEqual([run.offer[0],run.offer[2]],[start.offer[0],start.offer[2]]);
  assert.ok(!start.offer.some(p=>p.id===run.offer[1].id));
  const reopened=createStores(db).expedition;
  await assert.rejects(act(reopened,start,'refreshOne',{id:start.offer[0].id}),{status:409});
  assert.deepEqual(await reopened.get(run.id),run);
  assert.ok(run.starRound);
  assert.deepEqual(run.draftRefreshUsed,[false,true,false]);
  await assert.rejects(act(reopened,run,'refreshOne',{id:run.offer[1].id}),{status:409});
  run=await act(reopened,run,'refreshOne',{id:run.offer[0].id});
  assert.ok(run.offer.every(p=>run.top15.includes(p.id)));
  assert.equal(run.singleRefreshes,start.refreshes-2);
  const core=run.offer[0].id;
  run=await act(reopened,run,'refresh');
  assert.equal(run.refreshes,0);
  assert.equal(run.offer[0].id,core);
  run=await act(reopened,run,'draft',{id:core});
  assert.equal(run.refreshes,3);
  assert.deepEqual(run.draftRefreshUsed,[false,false,false]);
  const finished=await draftRoster(store,run);
  assert.equal(finished.draftedStar,core);
});

test('offline live checkpoints survive restart, settle once and retain the entire replay after recruiting',async()=>{
  const db=memory(),first=createStores(db).expedition;
  const ready=await draftRoster(first,await startDraft(first));
  const {id}=ready;
  const expected=replayDigest((await expeditionAction(db.get('runs',id).state,{revision:ready.revision,type:'play'})).matches[0]);
  let run=await act(first,ready,'liveStart');
  assert.equal(run.phase,'live');
  assert.equal(run.matches.length,0);
  assert.ok(run.live.frames.length);
  assert.deepEqual(Object.keys(run.live).sort(),['courtBrains','finished','frames','names','playmakers','tactical','timeline']);
  const reopened=createStores(db).expedition;
  assert.deepEqual(await reopened.get(id),run);
  assert.equal((await reopened.list()).runs[0].phase,'live');
  const race=await Promise.allSettled([act(first,run,'liveNext'),act(reopened,run,'liveNext')]);
  assert.equal(race.filter(x=>x.status==='fulfilled').length,1);
  assert.equal(race.find(x=>x.status==='rejected').reason.status,409);
  run=await reopened.get(id);
  // Spatial replays carry thousands of frame rows. Finish each remaining
  // period through the normal UI fast path after proving the resumable
  // checkpoint above; avoid cloning a full running replay for every tick.
  let last;
  const final=createStores(db).expedition;
  for(let n=0;run.phase==='live';n++){
    assert.ok(n<30,'live progression must terminate');
    last=run;
    assert.equal((await final.list()).runs[0].played,0);
    await assert.rejects(final.match(id,0),{status:404});
    run=await act(final,run,'liveNext',{fast:!run.live.intermission&&!run.live.finished});
  }
  await assert.rejects(act(reopened,last,'liveNext'),{status:409});
  assert.equal(run.phase,'review');
  assert.deepEqual(await reopened.get(id),run);
  run=await act(final,run,'reviewContinue');
  assert.equal(run.phase,'postgame');
  assert.equal(run.matches.length,1);
  assert.equal(run.postOffer.length,2);assert.ok(run.postCard);
  assert.equal(replayDigest(await final.match(id,0)),expected);
  const offer=run.postOffer,card=run.postCard;
  assert.equal(run.singleRefreshes,Number(run.matches[0].winner===0));
  if(run.singleRefreshes){
   run=await act(final,run,'refreshOne',{id:offer[1].id});
   assert.deepEqual(run.postOffer.slice(0,1),offer.slice(0,1));
   assert.notEqual(run.postOffer[1].id,offer[1].id);assert.equal(run.postCard,card);
  }else await assert.rejects(act(final,run,'refreshOne',{id:offer[1].id}),{status:409});
  const saved=await reopened.get(id);
  assert.equal(saved.singleRefreshes,0);
  await assert.rejects(act(reopened,saved,'refreshOne',{id:saved.postOffer[0].id}),{status:409});
  const signed=saved.postOffer[1].id;
  run=await act(reopened,saved,'postPick',{id:signed,release:saved.roster.length>=saved.rosterLimit?saved.roster.at(-1).id:null});
  await assert.rejects(act(final,saved,'postPick',{id:signed,release:saved.roster.length>=saved.rosterLimit?saved.roster.at(-1).id:null}),{status:409});
  assert.equal(run.roster.filter(p=>p.id===signed).length,1);
  assert.equal(run.postOffer,null);
  assert.deepEqual(await final.get(id),run);
  assert.equal(replayDigest(await final.match(id,0)),expected);
});

test('legacy version-1 run resumes without redrafting and its old replay survives the next game',async()=>{
  const db=memory(),initial=createStores(db).expedition;
  const created=await initial.create({seed:42}),{id}=created;
  // Prior mobile saves had no frozen TOP 15 list or legend-first draft.
  const prior=db.get('runs',id);prior.state=createExpedition({seed:42});
  delete prior.state.top15;delete prior.state.draftOrder;delete prior.state.coreSlot;delete prior.state.draftBudget;
  db.update(['runs'],id,(_,tx)=>tx.put('runs',id,prior));
  const legacyView=await initial.get(id);const draft=await act(initial,legacyView,'hireCoach',{id:legacyView.coachOffer.find(c=>c.id!=='grandma').id});
  const old=db.get('runs',id);
  const store=createStores(db).expedition;
  const loaded=await store.get(id);
  assert.deepEqual(loaded.offer,draft.offer);
  assert.deepEqual(db.get('runs',id),old,'reading a legacy run must not rewrite its state');
  let run=await draftRoster(store,loaded);
  run=await act(store,run,'play');
  while(run.phase==='reward')run=await act(store,run,'reward',{card:run.reward[0]});
  const replay=await store.match(id,0);
  const previous=db.get('runs',id);
  for(const m of [previous.state.matches[0],replay]){
    delete m.coachReport.orders;
    for(const card of m.teams.flat())delete card.skills;
  }
  db.update(['runs','replays'],id,(_,tx)=>{
    tx.put('runs',id,previous);
    tx.put('replays',[id,0],replay);
  });
  const reopened=createStores(db).expedition;
  run=await reopened.get(id);
  assert.deepEqual(run.matches[0].score,replay.result.score);
  run=await act(reopened,run,'liveStart');
  const checkpoint=run;
  run=await act(store,run,'liveNext',{directive:'control',fast:true});
  assert.equal(run.live.intermission.length,1);
  while(run.phase==='live')run=await act(store,run,'liveNext',{fast:!run.live.intermission});
  assert.equal(run.phase,'review');
  run=await act(store,run,'reviewContinue');
  assert.equal(run.phase,'postgame');
  assert.equal(run.matches.length,2);
  await assert.rejects(act(reopened,checkpoint,'liveNext',{fast:true}),{status:409});
  const roster=run.roster.map(p=>p.id);
  run=await act(reopened,run,'postSkip');
  assert.deepEqual(run.roster.map(p=>p.id),roster);
  assert.deepEqual(await reopened.match(id,0),replay);
  const current=await reopened.match(id,1);
  assert.ok(current.result.history.length>0);
  assert.equal(current.coachReport.orders[0].directive,'control');
});

test('custom cards survive restart and stale writers cannot replace the whole roster',async()=>{
  const db=memory(),a=createStores(db).custom,b=createStores(db).custom;
  const card=generateCustomPlayer({name:'Test Player',cn:'测试',basketballCountry:'CHN',
    nationalities:['CHN'],season:'2025–26',positions:[0,1]},{seed:42});
  assert.deepEqual(await a.load(),[]);
  assert.deepEqual(await b.load(),[]);
  await a.save([card]);
  await assert.rejects(b.save([]),{status:409});
  await assert.rejects(a.save([card,card]));
  await assert.rejects(a.save([{...card,r:[101,0,0,0]}]));
  assert.deepEqual(await b.load(),[card]);
  await b.save([]);
  assert.deepEqual(await createStores(db).custom.load(),[]);
});
