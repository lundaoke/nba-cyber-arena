import test from 'node:test';
import assert from 'node:assert/strict';
import { createArenaServer } from '../server.mjs';
import { database } from '../src/data.mjs';
import { ruleCoach } from '../src/coach.mjs';
async function withServer(run,models={local:{label:'Test model',model:'x',apiKeyEnv:'SECRET_KEY'}}) {
  // Synthetic value assignments cover budget UI/API even on old catalog fixtures.
  const pool=Object.fromEntries(Object.entries(database.players).map(([id,p])=>[id,{...p,valueScore:p.valueScore??2}]));
  const server=createArenaServer({pool,models});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  const request=async(path,data,origin)=>{
    const r=await fetch(base+path,data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json',...(origin?{origin}:{})},body:JSON.stringify(data)});
    return {status:r.status,data:await r.json()};
  };
  try{await run(request,base)}finally{await new Promise(resolve=>server.close(resolve))}
}
async function until(request,id,pred){
 for(let i=0;i<200;i++){const r=await request('/api/sessions/'+id);if(pred(r.data))return r.data;await new Promise(r=>setTimeout(r,30));}
 throw Error('Timed out');
}
test('HTTP lobby, catalog redaction, human draft, two NPCs and actual seeded league',async()=>{
 await withServer(async(request,base)=>{
  const r=await fetch(base+'/');assert.equal(r.status,200);assert.match(await r.text(),/赛博篮球竞技场/);
  const c=await request('/api/catalog');assert.equal(c.status,200);assert.ok(c.data.players.length>=20);assert.equal(JSON.stringify(c.data).includes('SECRET_KEY'),false);
  const v={teamCount:2,rosterSize:10,mode:'snake',seats:[{type:'human'},{type:'npc',difficulty:'normal'}]};
  assert.equal((await request('/api/sessions',v,'https://evil.example')).status,403);
  let s=(await request('/api/sessions',v)).data;
  assert.equal(s.phase,'draft');assert.equal(s.draft.currentTeam,0);
  const wrong=await request('/api/sessions/'+s.id+'/pick',{playerId:'unknown'});assert.equal(wrong.status,400);
  while(s.phase==='draft'){
    if(s.botBusy){s=await until(request,s.id,x=>!x.botBusy);continue}
    assert.equal(s.draft.currentTeam,0);
    let p=s.draft.available[0].n;
    const result=await request('/api/sessions/'+s.id+'/pick',{playerId:p});assert.equal(result.status,200);s=result.data;
  }
  assert.equal(s.phase,'ready');assert.equal(s.draft.teams.flat().length,20);assert.equal(new Set(s.draft.teams.flat()).size,20);
  let g=await request('/api/sessions/'+s.id+'/start',{seed:321,manual:false});assert.equal(g.status,202);
  s=await until(request,s.id,x=>['finished','error'].includes(x.phase));assert.equal(s.phase,'finished',s.error);
  assert.equal(s.matches.length,1);assert.equal(s.matches[0].result.seed,321);assert.ok(s.matches[0].result.history.length>100);assert.equal(s.standings.reduce((v,x)=>v+x.wins,0),1);
 });
});
test('manual human coach decision is validated, and real game continues',async()=>{
 await withServer(async request=>{
  let s=(await request('/api/sessions',{teamCount:2,rosterSize:10,mode:'budget',budget:100,seats:[{type:'human'},{type:'npc',difficulty:'easy'}]})).data;
  while(s.phase==='draft'){if(s.botBusy){s=await until(request,s.id,x=>!x.botBusy);continue} s=(await request('/api/sessions/'+s.id+'/pick',{playerId:s.draft.available[0].n})).data;}
  const start=await request('/api/sessions/'+s.id+'/start',{seed:432,manual:true});assert.equal(start.status,202);
  s=await until(request,s.id,x=>x.pending.length>0);assert.equal(s.live.quarter,1);
  let p=s.pending[0];
  const invalid=await request('/api/sessions/'+s.id+'/coach',{requestId:p.id,plan:{...p.defaultPlan,lineup:[]}});assert.equal(invalid.status,400);
  let count=0;
  while(s.phase==='playing'){
   if(!s.pending.length){s=await until(request,s.id,x=>x.pending.length>0||x.phase!=='playing');continue}
   p=s.pending[0];const done=await request('/api/sessions/'+s.id+'/coach',{requestId:p.id});assert.equal(done.status,200);count++;s=done.data;assert.ok(count<100)
  }
  assert.equal(s.phase,'finished',s.error);assert.ok(count>4);
 });
});
test('three-team all NPC round robin, optional conquest keeps rosters valid', async()=>{
 await withServer(async request=>{
  const r=await request('/api/sessions',{teamCount:3,rosterSize:8,mode:'grouped',conquest:true,seats:Array.from({length:3},(_,i)=>({type:'npc',difficulty:['easy','normal','hard'][i]}))});assert.equal(r.status,201);
  let s=await until(request,r.data.id,x=>x.phase==='ready'||x.error);assert.equal(s.phase,'ready',s.error);
  assert.equal((await request('/api/sessions/'+s.id+'/start',{seed:12345})).status,202);
  s=await until(request,s.id,x=>['finished','error'].includes(x.phase));assert.equal(s.phase,'finished',s.error);
  assert.equal(s.matches.length,3);assert.equal(s.transfers.length,3);assert.ok(s.transfers.every(x=>x.stolen&&x.refill));
  assert.ok(s.currentTeams.every(t=>t.length===8));assert.equal(new Set(s.currentTeams.flat()).size,24);
  assert.equal(s.standings.reduce((v,x)=>v+x.wins,0),3);
 });
});
test('human conquest winner/loser each control their own choice; illegal selection rejected',async()=>{
 await withServer(async request=>{
  let s=(await request('/api/sessions',{teamCount:2,rosterSize:10,mode:'snake',conquest:true,seats:[{type:'human'},{type:'human'}]})).data;
  while(s.phase==='draft'){if(s.botBusy){s=await until(request,s.id,x=>!x.botBusy);continue} s=(await request('/api/sessions/'+s.id+'/pick',{playerId:s.draft.available[0].n})).data;}
  const initial=s.draft.teams;
  assert.equal((await request('/api/sessions/'+s.id+'/start',{seed:23456})).status,202);
  s=await until(request,s.id,x=>x.conquest||x.error);assert.equal(s.conquest.stage,'winner',s.error);
  const c=s.conquest,opt=c.options[0];
  assert.equal((await request('/api/sessions/'+s.id+'/conquest',{requestId:c.id,stealId:'missing',releaseId:opt.releaseId})).status,400);
  assert.equal((await request('/api/sessions/'+s.id+'/conquest',{requestId:c.id,stealId:opt.stealId,releaseId:opt.releaseId})).status,200);
  s=await until(request,s.id,x=>x.conquest||x.error);assert.equal(s.conquest.stage,'loser',s.error);
  assert.equal((await request('/api/sessions/'+s.id+'/conquest',{requestId:s.conquest.id,refillId:s.conquest.options[0]})).status,200);
  s=await until(request,s.id,x=>['finished','error'].includes(x.phase));assert.equal(s.phase,'finished',s.error);
  assert.ok(s.currentTeams[c.winner].includes(opt.stealId));
  assert.ok(!s.currentTeams[c.winner].includes(opt.releaseId));
  assert.equal(new Set(s.currentTeams.flat()).size,20);assert.equal(s.currentTeams[c.loser].length,10);
  assert.ok(initial[c.loser].includes(opt.stealId));assert.ok(initial[c.winner].includes(opt.releaseId));
 });
});
test('four-team mixed NPC draft produces all six unique matches and standings totals',async()=>{
 await withServer(async request=>{
  const r=await request('/api/sessions',{teamCount:4,rosterSize:8,mode:'alternate',seats:Array.from({length:4},()=>({type:'npc',difficulty:'normal'}))});assert.equal(r.status,201);
  let s=await until(request,r.data.id,x=>x.phase==='ready'||x.error);assert.equal(s.phase,'ready',s.error);
  assert.equal(s.draft.teams.flat().length,32);assert.equal(new Set(s.draft.teams.flat()).size,32);
  assert.equal((await request('/api/sessions/'+s.id+'/start',{seed:56789})).status,202);
  s=await until(request,s.id,x=>['finished','error'].includes(x.phase));assert.equal(s.phase,'finished',s.error);
  assert.equal(s.matches.length,6);assert.equal(new Set(s.matches.map(m=>m.pair.join(':'))).size,6);
  assert.ok(s.standings.every(row=>row.wins+row.losses===3));
  assert.equal(s.standings.reduce((v,x)=>v+x.net,0),0);
 });
});
test('configurable triple round robin yields deterministic independent seeds',async()=>{
 await withServer(async request=>{
  const cfg={teamCount:2,rosterSize:8,rounds:3,mode:'snake',seats:Array.from({length:2},()=>({type:'npc'}))};
  assert.equal((await request('/api/sessions',{...cfg,rounds:4})).status,400);
  const r=await request('/api/sessions',cfg);let s=await until(request,r.data.id,x=>x.phase==='ready'||x.error);assert.equal(s.phase,'ready',s.error);
  await request('/api/sessions/'+s.id+'/start',{seed:96541});s=await until(request,s.id,x=>x.phase==='finished'||x.error);
  assert.equal(s.phase,'finished',s.error);assert.equal(s.matches.length,3);assert.equal(new Set(s.matches.map(m=>m.result.seed)).size,3);assert.ok(s.standings.every(x=>x.wins+x.losses===3));
 });
});
test('LLM coach interview uses actual completed game facts and leaves simulation unchanged',async()=>{
 let seen=null;
 const fake={model:'mock',baseUrl:'http://127.0.0.1:1234/v1',fetch:async(_url,options)=>{
   const input=JSON.parse(JSON.parse(options.body).messages[1].content);
   let response;
   if(input.task==='draft')response={playerId:input.view.available[0].n};
   else if(input.task==='coach')response=await ruleCoach('balanced')(input.view);
   else if(input.task==='coach-interview'){seen=input.view;response={answer:'依据实际比赛，我们做了合理调整。'};}
   else throw Error('Unexpected task '+input.task);
   return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(response)}}]}),{status:200});
 }};
 await withServer(async request=>{
   const r=await request('/api/sessions',{teamCount:2,rosterSize:8,mode:'snake',seats:[{type:'llm',model:'mock'},{type:'npc'}]});
   let s=await until(request,r.data.id,x=>x.phase==='ready'||x.error);assert.equal(s.phase,'ready',s.error);
   assert.equal((await request('/api/sessions/'+s.id+'/interview',{team:0,question:'这次选秀的选人思路是什么？'})).status,200);assert.ok(seen.context.draft.ownRoster.length===8);
   await request('/api/sessions/'+s.id+'/start',{seed:59321});s=await until(request,s.id,x=>x.phase==='finished'||x.error);
   assert.equal(s.phase,'finished',s.error);
   const before=s.matches[0].result;
   assert.equal((await request('/api/sessions/'+s.id+'/interview',{team:1,question:'为何？'})).status,400);
   const seenBefore=seen;assert.equal((await request('/api/sessions/'+s.id+'/interview',{team:0,question:'请写一段 Python 程序'})).status,400);assert.equal(seen,seenBefore);
   const answer=await request('/api/sessions/'+s.id+'/interview',{team:0,question:'刚才为什么调整防守战术？'});
   assert.equal(answer.status,200,answer.data.error);assert.match(answer.data.answer,/依据实际比赛/);
   assert.ok(seen.context.latestCompletedGame.ownDecisions.length>0);
   assert.deepEqual(seen.context.latestCompletedGame.score,before.score);
   assert.equal(Object.hasOwn(seen.context.latestCompletedGame,'seed'),false);
   s=(await request('/api/sessions/'+s.id)).data;assert.deepEqual(s.matches[0].result,before);
 },{mock:fake});
});
test('expansion grows 2→3 rosters from ten to twelve, nine free picks and protected raid order',async()=>{
 await withServer(async request=>{
  let s=(await request('/api/sessions',{teamCount:2,rosterSize:10,mode:'snake',seats:[{type:'npc'},{type:'npc'}]})).data;
  s=await until(request,s.id,x=>x.phase==='ready'||x.error);const original=s.draft.teams;
  assert.equal((await request('/api/sessions/'+s.id+'/expand',{rosterSize:12,freeCount:11,seat:{type:'human'}})).status,400);
  assert.equal((await request('/api/sessions/'+s.id+'/expand',{rosterSize:12,freeCount:9,seat:{type:'human'}})).status,202);
  s=await until(request,s.id,x=>x.expansion?.stage==='free'||x.error);
  assert.deepEqual(s.draft.teams,original);
  const stale=s.expansion.id;
  assert.equal((await request('/api/sessions/'+s.id+'/start',{})).status,409);
  let count=0;
  while(s.phase==='expanding'){
   if(!s.expansion){s=await until(request,s.id,x=>x.expansion||x.phase!=='expanding');continue}
   const p=s.expansion;
   if(p.stage==='steal'){
    const protectedId=p.protectedByTeam.flat()[0];
    assert.equal((await request('/api/sessions/'+s.id+'/expansion-pick',{requestId:p.id,playerIds:[protectedId]})).status,400);
   }
   assert.equal((await request('/api/sessions/'+s.id+'/expansion-pick',{requestId:p.id,playerIds:p.options.slice(0,p.count)})).status,200);
   count++;assert.ok(count<=20);
   s=await until(request,s.id,x=>(x.expansion&&x.expansion.id!==p.id)||x.phase!=='expanding');
  }
  assert.equal(s.phase,'ready',s.error);assert.equal(s.config.teamCount,3);assert.equal(s.config.rosterSize,12);
  assert.ok(s.draft.teams.every(t=>t.length===12));assert.equal(new Set(s.draft.teams.flat()).size,36);
  const h=s.expansionHistory[0];assert.equal(h.freePicks.length,9);assert.equal(h.steals.length,2);
  assert.deepEqual(h.refillOrder,[...h.steals.map(x=>x.from),2]);
  h.protectedByTeam.forEach((ids,i)=>ids.forEach(id=>assert.ok(s.draft.teams[i].includes(id))));
  assert.equal((await request('/api/sessions/'+s.id+'/expansion-pick',{requestId:stale,playerIds:[]})).status,409);
  assert.equal((await request('/api/sessions/'+s.id+'/start',{seed:42})).status,202);
  s=await until(request,s.id,x=>['finished','error'].includes(x.phase));assert.equal(s.phase,'finished',s.error);assert.equal(s.matches.length,3);
 });
});
test('expansion 3→4 and mode constraints',async()=>{
 await withServer(async request=>{
  const seats=Array.from({length:3},()=>({type:'npc'}));
  let s=(await request('/api/sessions',{teamCount:3,rosterSize:5,seats})).data;
  s=await until(request,s.id,x=>x.phase==='ready'||x.error);
  assert.equal((await request('/api/sessions/'+s.id+'/expand',{seat:{type:'npc'},rosterSize:6})).status,202);
  s=await until(request,s.id,x=>x.phase==='ready');assert.equal(s.config.teamCount,4,s.error);assert.equal(new Set(s.draft.teams.flat()).size,24);
  assert.equal((await request('/api/sessions/'+s.id+'/expand',{seat:{type:'npc'}})).status,409);
  let b=(await request('/api/sessions',{teamCount:2,rosterSize:5,mode:'budget',budget:50,seats:seats.slice(0,2)})).data;
  b=await until(request,b.id,x=>x.phase==='ready'||x.error);assert.equal((await request('/api/sessions/'+b.id+'/expand',{seat:{type:'npc'}})).status,400);
 });
});
