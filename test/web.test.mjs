import test from 'node:test';
import assert from 'node:assert/strict';
import { createArenaServer } from '../server.mjs';
import { database } from '../src/data.mjs';
import { ruleCoach } from '../src/coach.mjs';
async function withServer(run,models={local:{label:'Test model',model:'x',apiKeyEnv:'SECRET_KEY'}},extra={}) {
  // Synthetic value assignments cover budget UI/API even on old catalog fixtures.
  const pool=Object.fromEntries(Object.entries(database.players).map(([id,p])=>[id,{...p,valueScore:p.valueScore??2}]));
  const server=createArenaServer({pool,models,...extra});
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
  const r=await fetch(base+'/');assert.equal(r.status,200);assert.match(await r.text(),/NBA赛博斗蛐蛐/);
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
test('ChatGPT plan web authorization, model discovery and pinned coach profile with real league',async()=>{
 let active=null,allowed=false,revoked=false,begin=null,callback=null,calls=[],redirect=null;
 const runtime={
  getSession:async()=>({id:active,connected:!!active,sharing:allowed,email:active?'test@example.invalid':null,accessToken:'never expose this bearer'}),
  listProfiles:async()=>active?[{id:active,active:true,label:'mock',email:'test@example.invalid',connected:true,sharing:allowed,accessToken:'never expose this bearer'}]:[],
  beginSignIn:async opts=>{begin=opts;return {authorizationUrl:'https://auth.openai.com/api/accounts/authorize?state=fake',expiresAt:Date.now()+600000}},
  completeSignIn:async url=>{callback=url;assert.ok(url.startsWith(redirect+'?'));if(!url.includes('state=fake'))throw Object.assign(Error('invalid state'),{code:'invalid_state'});active='profile-A';allowed=true},
  listModels:async({profileId})=>{assert.equal(profileId,'profile-A');return [{slug:'test-model',display_name:'演示模型'}]},
  selectProfile:async id=>{active=id},
  signOut:async()=>{active=null;allowed=false;revoked=true;return {remoteRevocationConfirmed:true}},
  streamResponse:async({model,profileId,input,instructions})=>{
   assert.equal(model,'test-model');assert.equal(profileId,'profile-A');
   const v=JSON.parse(input);calls.push(v.task);assert.ok(instructions.includes('Return exactly one JSON object'));
   assert.ok(!input.includes('never expose this bearer'));
   const obj=v.task==='draft'?{playerId:v.view.available[0].n}:v.task==='coach'?await ruleCoach('balanced')(v.view):{answer:'赛事记录支持该阵容。'};
   return {text:JSON.stringify(obj)};
  }
 };
 await withServer(async(request,base)=>{
  assert.equal((await request('/api/chatgpt/models',{})).status,403);
  const start=await request('/api/chatgpt/signin',{});assert.equal(start.status,200);assert.ok(start.data.authorizationUrl.includes('auth.openai.com'));assert.ok(begin);
  const invalid=await fetch(base+'/auth/callback?state=wrong&code=secret',{redirect:'manual'});assert.equal(invalid.status,303);
  const cb=await fetch(base+'/auth/callback?state=fake&code=secret',{redirect:'manual'});assert.equal(cb.status,303);assert.ok(callback.includes('state=fake'));
  const state=await request('/api/chatgpt/status');assert.equal(state.data.sharing,true);assert.ok(!JSON.stringify(state.data).includes('bearer'));
  const profiles=await request('/api/chatgpt/profiles',{});assert.ok(!JSON.stringify(profiles.data).includes('bearer'));
  assert.equal((await request('/api/chatgpt/models',{})).data.models[0].usingPlan,true);
  const catalog=await request('/api/catalog');assert.ok(catalog.data.models.some(x=>x.id==='chatgpt-plan:test-model'));assert.ok(!JSON.stringify(catalog.data).includes('bearer'));
  const created=await request('/api/sessions',{teamCount:2,rosterSize:5,seats:[{type:'llm',model:'chatgpt-plan:test-model'},{type:'npc'}]});
  let s=await until(request,created.data.id,x=>x.phase==='ready'||x.error);assert.equal(s.phase,'ready',s.error);
  assert.equal((await request('/api/chatgpt/signout',{})).status,409);assert.equal((await request('/api/chatgpt/select',{profileId:'other'})).status,409);
  await request('/api/sessions/'+s.id+'/start',{seed:111});s=await until(request,s.id,x=>x.phase==='finished'||x.error);assert.equal(s.phase,'finished',s.error);
  assert.equal((await request('/api/sessions/'+s.id+'/interview',{team:0,question:'这场比赛战术是什么？'})).status,200);
  assert.ok(calls.includes('draft')&&calls.includes('coach')&&calls.includes('coach-interview'));
  const signout=await request('/api/chatgpt/signout',{});assert.equal(signout.status,200);assert.equal(signout.data.connected,false);assert.ok(revoked);
  assert.ok(!(await request('/api/catalog')).data.models.some(x=>x.usingPlan));
 },{}, {planFactory:opts=>{redirect=opts.redirectUri;return runtime}});
});

test('country-team HTTP draft restricts faction, international ignores global era, transfers blocked',async()=>{
 await withServer(async request=>{
  const c=await request('/api/catalog');
  assert.ok(c.data.players.every(p=>p.basketballCountry&&p.nationalities.length));
  const cfg={teamCount:2,rosterSize:5,mode:'budget',budget:25,decades:[1990],seats:[{type:'human',countryPool:'usa'},{type:'human',countryPool:'international',era:1980}]};
  assert.equal((await request('/api/sessions',{...cfg,conquest:true})).status,400);
  assert.equal((await request('/api/sessions',{...cfg,seats:[{type:'human',countryPool:'bogus'},cfg.seats[1]]})).status,400);
  const r=await request('/api/sessions',cfg);assert.equal(r.status,201);
  let s=r.data;assert.deepEqual(s.draft.decades,[[1990],null]);assert.deepEqual(s.draft.countryPools,['usa','international']);
  assert.ok(s.draft.available.every(p=>p.nationalities.includes('USA')&&p.decade===1990));
  const wrong=await request('/api/sessions/'+s.id+'/pick',{playerId:'Jokic'});assert.equal(wrong.status,400);
  const current=await request('/api/sessions/'+s.id);assert.deepEqual(current.data.draft.teams,[[],[]]);
  assert.ok(s.draft.available.some(p=>p.n==='Hakeem'));
  const first=await request('/api/sessions/'+s.id+'/pick',{playerId:'Hakeem'});assert.equal(first.status,200);s=first.data;
  assert.ok(!s.draft.available.some(p=>p.n==='Hakeem'));
  assert.ok(s.draft.available.some(p=>p.n==='kyrie_irving'));
  const duplicate=await request('/api/sessions/'+s.id+'/pick',{playerId:'Hakeem'});assert.equal(duplicate.status,400);
  let saw2020=false;
  while(s.phase==='draft'){
   if(s.draft.currentTeam===1){assert.ok(s.draft.available.every(p=>p.nationalities.some(n=>n!=='USA')));saw2020||=s.draft.available.some(p=>p.decade===2020);}
   const result=await request('/api/sessions/'+s.id+'/pick',{playerId:s.draft.available[0].n});assert.equal(result.status,200);s=result.data;
  }
  assert.ok(saw2020);assert.equal(s.phase,'ready');assert.equal(new Set(s.draft.teams.flat()).size,10);
  assert.equal((await request('/api/sessions/'+s.id+'/expand',{rosterSize:5,seat:{type:'human'}})).status,400);
 });
});

test('all browser game entry modules can load shared MVP, tactics and position dependencies',async()=>{
 await withServer(async(request,base)=>{
  for(const path of ['/mvp-ui.js','/story-engine/mode-awards.mjs','/story-engine/core-tactics.mjs',
    '/story-engine/positions.mjs','/src/positions.mjs']){
   const r=await fetch(base+path);assert.equal(r.status,200,path);
   assert.match(r.headers.get('content-type'),/javascript/);
   assert.match(await r.text(),/export /);
  }
 });
});
