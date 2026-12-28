import test from 'node:test';
import assert from 'node:assert/strict';
import {createArenaServer} from '../server.mjs';
import {ruleCoach,publicView,validatePlan} from '../src/coach.mjs';
import {createEngine} from '../src/engine.mjs';
import {loadRosters} from '../src/data.mjs';
import {COACH_POOL,createExpeditionCoach} from '../src/expedition-coaches.mjs';
import {coachAbilities,coachAbilityCards,COACH_ATTRIBUTES} from '../src/coach-attributes.mjs';
import {modeNpcCoach} from '../src/mode-coaches.mjs';
import {abilityDisplay,abilityTag} from '../web/scouting.js';

test('qualitative sub-band boundaries and redacted cards keep the filter grade',()=>{
 const cases=[[80,'优秀−'],[81,'优秀−'],[82,'优秀'],[85,'优秀'],[86,'优秀+'],[87,'优秀+'],[88,'精通−'],[94,'精通+'],[95,'顶尖−'],[100,'顶尖+'],[NaN,'未知']];
 for(const [x,want] of cases)assert.equal(abilityDisplay(x).label,want);
 const card={abilityLevels:{three:'excellent'},abilityGrades:{three:'优秀+'}};
 assert.equal(abilityTag(card,'three').label,'优秀+');assert.equal(abilityTag(card,'three').level,'excellent');
 assert.equal(abilityTag({...card,abilityGrades:{three:'87'}},'three').label,'优秀');
});
test('one reversible focus, different base profiles, coach abilities change legal decisions not cards',async()=>{
 const unboosted=coachAbilities('popovich'),stars=coachAbilities('popovich','stars'),morale=coachAbilities('popovich','morale');
 assert.equal(Object.keys(unboosted).length,8);
 assert.equal(Object.values(stars).filter(x=>x.bonus>0).length,1);
 assert.equal(morale.stars.effective,unboosted.stars.base);
 assert.ok(stars.stars.bonus>coachAbilities('thibodeau','offense').offense.bonus);
 assert.ok(coachAbilities('thibodeau','offense').offense.bonus>0);
 for(const c of COACH_POOL)assert.equal(coachAbilityCards(c.id).length,8);
 const teams=loadRosters('example-duel'),original=structuredClone(teams),G=createEngine(teams),v=publicView(G.make(42),teams,0,'opening');
 const p=await createExpeditionCoach('popovich','trust',null,null)(v),q=await createExpeditionCoach('popovich','trust',null,'stars')(v),m=await createExpeditionCoach('popovich','trust',null,'morale')(v);
 for(const plan of [p,q,m])validatePlan(plan,v);
 assert.ok(Object.values(q.playerTactics).some(t=>t.usage==='high'));
 assert.ok(m.timeoutCooldown<p.timeoutCooldown);
 assert.deepEqual(teams,original);
 for(const a of COACH_ATTRIBUTES)validatePlan(await modeNpcCoach('hard','balanced',a.id)(v),v);
});
async function serverFlow(run,models={}){
 const server=createArenaServer({models});await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 async function call(path,data){const r=await fetch(base+path,data===undefined?{}:{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});return {status:r.status,data:await r.json()}}
 try{await run(call)}finally{await new Promise(r=>server.close(r))}
}
async function waitReady(call,id,pred){for(let i=0;i<600;i++){const s=(await call('/api/sessions/'+id)).data;if(pred(s))return s;await new Promise(r=>setTimeout(r,25))}throw Error('manager timeout')}
test('player manager drafts by hand, hires model as coach, changes one direction/focus, LLM executes without manual plan requests',async()=>{
 let coachCalls=0,draftCalls=0,interviews=0,lastSystem='';
 const mock={model:'qwen-mock',label:'模拟Qwen',baseUrl:'http://127.0.0.1:1234/v1',fetch:async(_url,opt)=>{
  const request=JSON.parse(opt.body),input=JSON.parse(request.messages[1].content);lastSystem=request.messages[0].content;let response;
  if(input.task==='coach'){coachCalls++;response=await ruleCoach('balanced')(input.view)}
  else if(input.task==='coach-interview'){interviews++;response={answer:'根据比赛事实进行调整。'}}
  else {draftCalls++;throw Error('manager should draft, not model')}
  return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(response)}}]}),{status:200});
 }};
 await serverFlow(async call=>{
  const cfg={teamCount:2,rosterSize:5,mode:'snake',seats:[{type:'human',coachModel:'qwen',style:'defense'},{type:'npc'}]};
  assert.equal((await call('/api/sessions',{...cfg,seats:[{type:'human',coachModel:'missing'},{type:'npc'}]})).status,400);
  assert.equal((await call('/api/sessions',{...cfg,seats:[{type:'human',coachId:'grandma'},{type:'npc'}]})).status,400);
  let s=(await call('/api/sessions',cfg)).data,path='/api/sessions/'+s.id;
  while(s.phase==='draft'){
   s=await waitReady(call,s.id,x=>x.phase!=='draft'||!x.botBusy&&x.config.seats[x.draft.currentTeam]?.type==='human'||x.error);
   assert.equal(s.error,null);if(s.phase!=='draft')break;
   assert.equal(s.config.seats[s.draft.currentTeam].type,'human');
   const pick=await call(path+'/pick',{playerId:s.draft.available[0].id,cursor:s.draft.cursor});assert.equal(pick.status,200);s=pick.data;
  }
  assert.equal(s.phase,'ready');assert.equal(coachCalls,0);assert.equal(draftCalls,0);
  assert.equal((await call(path+'/strategy',{team:1,style:'defense',focus:'stars'})).status,400);
  s=(await call(path+'/strategy',{team:0,style:'defense',focus:'stars'})).data;assert.equal(s.config.seats[0].coachFocus,'stars');
  s=(await call(path+'/strategy',{team:0,style:'defense',focus:'morale'})).data;assert.equal(s.config.seats[0].coachFocus,'morale');
  assert.equal((await call(path+'/start',{seed:777,manual:false})).status,202);
  s=await waitReady(call,s.id,x=>x.phase==='finished'||x.error||x.pending.length>0);
  assert.equal(s.phase,'finished',s.error);assert.equal(s.pending.length,0);assert.ok(coachCalls>1);assert.equal(draftCalls,0);assert.match(lastSystem,/稳定士气与合法暂停/);assert.match(lastSystem,/防守优先/);
  assert.equal((await call(path+'/strategy',{team:0,style:'star'})).status,409);
  assert.equal((await call(path+'/interview',{team:0,question:'如何调整防守？'})).status,200);assert.equal(interviews,1);
 },{qwen:mock});
});
test('named coach accessible to manager and free mode excludes expedition-only fantasy perks',async()=>{
 await serverFlow(async call=>{
  const r=await call('/api/catalog');assert.ok(r.data.coachPool.some(c=>c.id==='popovich'));assert.ok(!r.data.coachPool.some(c=>c.id==='grandma'));
  const created=await call('/api/historical-sessions',{ids:['celtics-1986','warriors-2017'],seats:[{type:'human',coachId:'popovich',coachFocus:'stars'},{type:'npc'}]});assert.equal(created.status,201,created.data.error);
  const path='/api/sessions/'+created.data.id;assert.equal(created.data.coachCards[0].abilities.filter(x=>x.focused).length,1);
  const next=await call(path+'/strategy',{team:0,style:'balanced',focus:'rotation'});assert.equal(next.status,200);assert.equal(next.data.coachCards[0].abilities.find(x=>x.focused).id,'rotation');
  await call(path+'/start',{seed:889,manual:false});const result=await waitReady(call,created.data.id,x=>x.phase==='finished'||x.error);
  assert.equal(result.phase,'finished',result.error);assert.ok(result.matches[0].result.decisions[0].plans[0].reason.includes('波波维奇'));assert.match(result.matches[0].result.decisions[0].plans[0].reason,/轮换管理/);
 });
});

test('Walton boosts only low-value role-player match snapshots at the inclusive two-point boundary',async()=>{
 const {waltonRoleBoost,waltonBoostRoster}=await import('../src/coach-attributes.mjs');
 const p=structuredClone(loadRosters('example-duel')[0][0]);p.valueScore=2;p.r=[50,80,90,99];p.ft=.7;
 const saved=structuredClone(p),boosted=waltonRoleBoost(p);
 assert.deepEqual(boosted.r,[55,88,99,100]);assert.equal(boosted.valueScore,2);assert.equal(boosted.ft,.77);
 assert.deepEqual(p,saved);const group=Array.from({length:8},(_,i)=>({...p,n:'role-'+i}));const one=waltonBoostRoster(group,123),two=waltonBoostRoster(group,123);assert.deepEqual(one,two);assert.equal(one.filter(x=>x.coachPerk).length,3);assert.ok(new Set([1,2,3,4,5].map(seed=>waltonBoostRoster(group,seed).filter(x=>x.coachPerk).map(x=>x.n).join(','))).size>1);assert.equal(waltonRoleBoost({...p,valueScore:2.5}).coachPerk,undefined);
 await serverFlow(async call=>{
  const cfg={ids:['celtics-1986','warriors-2017'],seats:[{type:'human',coachId:'walton'},{type:'npc'}]};
  const r=await call('/api/historical-sessions',cfg);assert.equal(r.status,201,r.data.error);
  const before=r.data.rosterCards,role=new Set(before.filter(p=>p.valueScore<=2).map(p=>p.id));
  assert.ok(role.size>0);await call('/api/sessions/'+r.data.id+'/start',{seed:888,manual:false});
  const done=await waitReady(call,r.data.id,x=>x.phase==='finished'||x.error);assert.equal(done.phase,'finished',done.error);
  const teams=done.matches[0].teams;
  assert.ok(teams[0].some(p=>p.coachPerk==='walton-role-boost'));
  assert.ok(teams[0].filter(p=>p.coachPerk==='walton-role-boost').every(p=>role.has(p.id)));assert.equal(teams[0].filter(p=>p.coachPerk==='walton-role-boost').length,Math.min(3,teams[0].filter(p=>role.has(p.id)).length));
  assert.ok(teams[1].every(p=>!p.coachPerk));assert.deepEqual(done.rosterCards,before);
 });
});
