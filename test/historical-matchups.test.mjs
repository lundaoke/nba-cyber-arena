import test from 'node:test';
import assert from 'node:assert/strict';
import {database} from '../src/data.mjs';
import {historicalCatalog,historicalMatchups,historicalDuelRosters,createExpedition,identity} from '../src/expedition.mjs';
import {COACH_POOL} from '../src/expedition-coaches.mjs';
import {createArenaServer} from '../server.mjs';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('all quick duels resolve legal distinct rosters; age, era, nationalities and base data stay correct',()=>{
 const base=structuredClone(database.players),catalog=historicalCatalog({duels:true});
 assert.equal(historicalMatchups().length,7);
 for(const m of historicalMatchups()){
  assert.ok(m.ids.every(id=>catalog.some(t=>t.id===id)));
  assert.ok(m.coaches.every(id=>!id||COACH_POOL.some(c=>c.id===id)));
  const {teams}=historicalDuelRosters(m.ids),flat=teams.flat();
  assert.equal(new Set(flat.map(identity)).size,flat.length,m.id);
  assert.ok(flat.every(p=>p.r.length===4&&p.d.length===4&&p.w.reduce((a,b)=>a+b,0)===100),m.id);
  assert.ok(teams.every(t=>t.length>=5&&t.length<=12));
 }
 const {teams:[cle,gsw]}=historicalDuelRosters(['cavaliers-2016','warriors-2016']);
 assert.equal(cle.length,10);assert.equal(gsw.length,10);
 assert.equal(cle.find(p=>p.n==='LeBron').ageAtEvent,31);
 assert.equal(cle.find(p=>p.n==='Love').ageAtEvent,27);
 assert.ok([...cle,...gsw].every(p=>p.season==='2015–16'&&p.yearStart===2015&&p.ageAtEvent&&p.ratingNotice.includes('游戏估计')));
 assert.ok(!gsw.some(p=>p.n==='Durant'));
 const {teams:[a,b]}=historicalDuelRosters(['era-1990','era-2000']);
 assert.ok(a.every(p=>p.yearStart>=1990&&p.yearStart<2000));assert.ok(b.every(p=>p.yearStart>=2000&&p.yearStart<2010));
 const {teams:[usa,world]}=historicalDuelRosters(['all-usa','all-world']);
 assert.ok(usa.every(p=>p.nationalities.includes('USA')));
 assert.ok(world.every(p=>p.nationalities.some(n=>n!=='USA')));
 assert.ok(world.some(p=>p.n==='joel_embiid'));
 assert.deepEqual(database.players,base);
 const overlap=historicalDuelRosters(['warriors-2016','warriors-2017']).teams;
 const curry=overlap.map(t=>t.find(p=>identity(p)===identity(database.players.Curry)));
 assert.ok(curry.every(Boolean));assert.notEqual(curry[0].n,curry[1].n);
 assert.equal(curry[0].season,'2015–16');assert.equal(curry[1].season,'2016–17');
 assert.equal(curry[1].signatureId,'Curry');assert.equal(curry[1].portraitId,'Curry');
 assert.equal(new Set(overlap.flat().map(p=>p.n)).size,overlap.flat().length);
 assert.throws(()=>historicalDuelRosters(['warriors-2016','warriors-2016']),/不同历史球队/);
 for(const seed of [1,2,3,101,202]){
  const s=createExpedition({seed});
  assert.ok(!s.pool.richard_jefferson);assert.ok(s.route.every(r=>!catalog.find(t=>t.id===r.bossId)?.duelOnly));
  assert.equal(historicalCatalog().length,10);
 }
});

async function runLocal(fn){
 const directory=mkdtempSync(join(tmpdir(),'historical-replay-'));
 const app=createArenaServer({models:{},historyDirectory:directory});
 await new Promise(r=>app.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+app.address().port;
 const call=async(path,input,status=200)=>{
  const r=await fetch(base+path,input===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
  const json=await r.json();assert.equal(r.status,status,JSON.stringify(json).slice(0,500));return json;
 };
 async function awaitPhase(path,phases){
  for(let n=0;n<500;n++){const s=await call(path);assert.notEqual(s.phase,'error',s.error);if(phases.includes(s.phase))return s;await new Promise(r=>setTimeout(r,25));}
  throw Error('比赛等待超时');
 }
 try{await fn(call,awaitPhase)}finally{await new Promise(r=>app.close(r));rmSync(directory,{recursive:true,force:true})}
}

test('historical presets actually start and finish; named NPC tactics and series clinches are applied',async()=>runLocal(async(call,awaitPhase)=>{
 const presets=await call('/api/historical-matchups');
 for(const p of presets){
  const seats=p.coaches.map((id,i)=>({type:i?'npc':'human',...(id?{coachId:id}:{}),difficulty:'hard'}));
  const r=await call('/api/historical-sessions',{ids:p.ids,seats,seriesBestOf:0,rounds:3},201);
  assert.equal(r.config.rounds,1);assert.equal(r.phase,'ready');
  const path='/api/sessions/'+r.id;
  await call(path+'/start',{seed:177,manual:false},202);
  const s=await awaitPhase(path,['finished']);assert.equal(s.matches.length,1,p.id);
  assert.ok(s.matches[0].mvp);assert.ok(s.matches[0].result.decisions.length>0);assert.ok(s.matches[0].historyId);
  if(p.id==='finals-2016'){const archived=await call('/api/history/'+s.matches[0].historyId);assert.ok(archived.result.history.some(r=>r.spatial?.frames?.length));assert.deepEqual(archived.result.score,s.matches[0].result.score);}
  assert.deepEqual(s.draft.teams,r.draft.teams);
  if(p.id==='finals-2016'){
   assert.equal(r.coachCards[0].rosterBonds[0].id,'lue-lebron');
   assert.equal(r.coachCards[1].rosterBonds[0].id,'kerr-curry');
   assert.ok(s.matches[0].result.decisions.some(d=>d.plans[0].reason.includes('专属羁绊')));
   assert.ok(s.matches[0].result.decisions.some(d=>d.plans[1].reason.includes('科尔')));
  }
  await call(path+'/cancel',{});
 }
 for(const bestOf of [3,5,7]){
  const r=await call('/api/historical-sessions',{ids:['cavaliers-2016','warriors-2016'],seats:[{type:'npc',coachId:'lue'},{type:'npc',coachId:'kerr'}],seriesBestOf:bestOf,pauseBetween:bestOf===3},201);
  const path='/api/sessions/'+r.id;await call(path+'/start',{seed:321,manual:false},202);
  let s=await awaitPhase(path,['between','finished']);
  while(s.phase==='between'){await call(path+'/next',{},202);s=await awaitPhase(path,['between','finished'])}
  assert.equal(Math.max(...s.series.wins),Math.ceil(bestOf/2));assert.ok(s.matches.length<=bestOf&&s.series.mvp);
  await call(path+'/next',{},409);await call(path+'/cancel',{});
 }
 for(const ids of [['celtics-1986','top-ten'],['warriors-2016','warriors-2017']]){
  const r=await call('/api/historical-sessions',{ids,seats:[{type:'npc'},{type:'npc'}],seriesBestOf:0},201);
  const both=r.rosterCards,duplicates=both.filter((p,i)=>both.some((q,j)=>i!==j&&q.canonicalId===p.canonicalId));
  assert.ok(duplicates.length>=2);assert.equal(new Set(both.map(p=>p.id)).size,both.length);
  assert.ok(duplicates.every(p=>p.cn&&p.season));
  const path='/api/sessions/'+r.id;
  await call(path+'/start',{seed:731,manual:false},202);
  const fin=await awaitPhase(path,['finished']),match=fin.matches[0];
  assert.equal(match.mvp.side,match.result.winner);
  const keys=match.result.stats.flat().map(p=>p.n);
  assert.equal(new Set(keys).size,keys.length);
  for(const p of duplicates)assert.ok(keys.includes(p.id)&&Object.hasOwn(match.result.secondsByPlayer,p.id));
  await call(path+'/cancel',{});
 }
 await call('/api/historical-sessions',{ids:['cavaliers-2016','warriors-2016'],seats:[{type:'npc',coachId:'grandma'},{type:'npc'}]},400);
 await call('/api/sessions',{teamCount:2,rosterSize:5,seats:[{type:'npc',coachId:'lue'},{type:'npc'}]},400);
}));
