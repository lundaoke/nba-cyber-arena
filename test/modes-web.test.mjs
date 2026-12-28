import test from 'node:test';import assert from 'node:assert/strict';
import {createArenaServer} from '../server.mjs';
import {createEngine} from '../src/engine.mjs';
import {loadRosters} from '../src/data.mjs';
import {publicView,validatePlan} from '../src/coach.mjs';
import {MODE_STYLES,modeNpcCoach} from '../src/mode-coaches.mjs';
const seat=(i,type='npc',style='balanced')=>({name:'队'+(i+1),type,difficulty:'normal',style});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function local(fn){
 const server=createArenaServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 const get=async path=>{const r=await fetch(base+path);assert.equal(r.status,200);return r.json()};
 const post=async(path,data,status=200)=>{const r=await fetch(base+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});const v=await r.json();assert.equal(r.status,status,JSON.stringify(v).slice(0,600));return v};
 const poll=async(id,predicate,limit=150)=>{for(let i=0;i<limit;i++){const s=await get('/api/sessions/'+id);if(s.phase==='error'||s.error)throw Error(s.error);if(predicate(s))return s;await wait(100)}throw Error('poll timeout')};
 try{return await fn({get,post,poll})}finally{await new Promise(r=>server.close(r))}
}
test('best-of-three series pauses and ends at exactly two wins; MVP persisted in response',async()=>local(async({post,poll,get})=>{
 let s=await post('/api/sessions',{teamCount:2,rosterSize:5,mode:'snake',seats:[seat(0),seat(1)],seriesBestOf:3,pauseBetween:true},201);
 const path='/api/sessions/'+s.id;s=await poll(s.id,v=>v.phase==='ready');await post(path+'/start',{seed:321},202);
 s=await poll(s.id,v=>v.phase==='between');assert.equal(s.matches.length,1);assert.ok(s.matches[0].mvp);
 await post(path+'/next',{},202);s=await poll(s.id,v=>['between','finished'].includes(v.phase));
 if(s.phase==='between'){assert.equal(s.matches.length,2);await post(path+'/next',{},202);s=await poll(s.id,v=>v.phase==='finished')}
 assert.ok(s.matches.length===2||s.matches.length===3);assert.equal(Math.max(...s.series.wins),2);assert.ok(s.series.mvp);
 assert.ok(s.matches.every(m=>m.mvp&&m.initialEnergyByPlayer));await post(path+'/next',{},409);
}));
test('historical roster duel preserves season data, real game, independent IDs for opposing duplicates',async()=>local(async({get,post,poll})=>{
 const bosses=await get('/api/expedition-bosses');assert.ok(bosses.length>=7);
 let s=await post('/api/historical-sessions',{ids:['celtics-1986','bulls-1996'],seats:[seat(0),seat(1)],seriesBestOf:0},201);
 assert.equal(s.phase,'ready');assert.equal(s.config.mode,'historical');assert.equal(s.draft.complete,true);assert.equal(s.config.seats[0].name,'1985–86 凯尔特人');
 assert.ok(s.rosterCards.every(p=>!Object.hasOwn(p,'r')));
 await post('/api/sessions/'+s.id+'/start',{seed:7},202);s=await poll(s.id,v=>v.phase==='finished');assert.ok(s.matches[0].mvp);
 const mirror=await post('/api/historical-sessions',{ids:['gods','top-ten'],seats:[seat(0),seat(1)]},201);
 assert.equal(new Set(mirror.draft.teams.flat()).size,mirror.draft.teams.flat().length);
 assert.ok(mirror.rosterCards.some(p=>p.id.startsWith('historical@1:')));
}));
test('auction 3 NPC teams complete and play, paid totals and no duplicate identity; invalid country constraints',async()=>local(async({post,poll})=>{
 let s=await post('/api/sessions',{teamCount:3,rosterSize:5,mode:'auction',budget:15,seats:[seat(0),seat(1),seat(2)]},201);
 s=await poll(s.id,v=>v.phase==='ready');
 assert.equal(s.draft.teams.flat().length,15);assert.equal(new Set(s.draft.teams.flat()).size,15);
 assert.ok(s.draft.remainingBudgets.every(x=>x>=0));assert.ok(Object.keys(s.draft.auctionPrices).length===15);
 await post('/api/sessions/'+s.id+'/start',{seed:13},202);s=await poll(s.id,v=>v.phase==='finished');
 assert.equal(s.matches.length,3);
 await post('/api/sessions',{teamCount:2,rosterSize:5,mode:'auction',budget:15,decades:[1990],seats:[seat(0),seat(1)]},400);
}));
test('auction human action revision, bidding and pass cannot be replayed',async()=>local(async({post,get})=>{
 let s=await post('/api/sessions',{teamCount:2,rosterSize:5,mode:'auction',budget:10,seats:[seat(0,'human'),seat(1,'human')]},201);
 const path='/api/sessions/'+s.id,first=s.draft.auction;
 s=await post(path+'/auction',{type:'nominate',playerId:s.draft.available[0].id,revision:first.revision});
 assert.equal(s.draft.auction.stage,'bid');await post(path+'/auction',{type:'pass',revision:first.revision},400);
 const rev=s.draft.auction.revision;s=await post(path+'/auction',{type:'bid',amount:s.draft.auction.minBid,revision:rev});s=await post(path+'/auction',{type:'pass',revision:s.draft.auction.revision});
 assert.equal(s.draft.teams.flat().length,1);await post(path+'/cancel',{});
}));
test('free human exchange requires confirmation and true ownership; no mutation on failure',async()=>local(async({post,get})=>{
 let s=await post('/api/sessions',{teamCount:2,rosterSize:5,mode:'snake',seats:[seat(0,'human'),seat(1,'human')]},201);
 const p='/api/sessions/'+s.id;
 while(!s.draft.complete){s=await post(p+'/pick',{playerId:s.draft.available[0].id});if(s.botBusy){await wait(25);s=await get(p)}}
 const before=s.draft.teams,offerId=before[0][0],requestId=before[1][0];await post(p+'/trade',{from:0,to:1,offerId,requestId},409);
 s=await post(p+'/trade',{from:0,to:1,offerId,requestId,confirm:true});
 assert.ok(s.draft.teams[0].includes(requestId));assert.ok(s.draft.teams[1].includes(offerId));assert.equal(s.trades.length,1);
 await post(p+'/trade',{from:0,to:1,offerId,requestId,confirm:true},400);
}));
test('15-second draft timeout makes one legal auto-pick and stale cursor cannot affect next human',async()=>local(async({post,poll})=>{
 let s=await post('/api/sessions',{teamCount:2,rosterSize:5,mode:'snake',draftSeconds:15,seats:[seat(0,'human'),seat(1,'human')]},201);
 assert.ok(s.draftDeadline>Date.now());const cursor=s.draft.cursor,playerId=s.draft.available[0].id;
 s=await poll(s.id,v=>v.draft.cursor>cursor,185);assert.equal(s.draft.teams.flat().length,1);
 await post('/api/sessions/'+s.id+'/pick',{playerId,cursor},409);await post('/api/sessions/'+s.id+'/cancel',{});
}));
test('all coaching personalities return legal lineup and structured tactical plan',async()=>{
 const teams=loadRosters('example-duel'),G=createEngine(teams);const s=G.make(1);
 for(const style of MODE_STYLES)for(const difficulty of ['easy','normal','hard']){const v=publicView(s,teams,0,'opening');const p=await modeNpcCoach(difficulty,style)(v);validatePlan(p,v)}
});
test('best-of-five and seven stop on clinch without requiring manual page actions',async()=>local(async({post,poll})=>{
 for(const seriesBestOf of [5,7]){
  let s=await post('/api/sessions',{teamCount:2,rosterSize:5,mode:'snake',seats:[seat(0),seat(1)],seriesBestOf,pauseBetween:false},201);
  const path='/api/sessions/'+s.id;s=await poll(s.id,v=>v.phase==='ready');await post(path+'/start',{seed:seriesBestOf*321},202);
  s=await poll(s.id,v=>v.phase==='finished',300);
  const target=Math.ceil(seriesBestOf/2);assert.equal(Math.max(...s.series.wins),target);assert.ok(s.matches.length>=target&&s.matches.length<=seriesBestOf);
  assert.ok(s.matches.every(g=>g.mvp));
 }
}));
