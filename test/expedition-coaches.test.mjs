import test from 'node:test';import assert from 'node:assert/strict';
import {COACH_POOL,GM_DIRECTIVES,createExpeditionCoach} from '../src/expedition-coaches.mjs';
import {createEngine} from '../src/engine.mjs';import {publicView,validatePlan} from '../src/coach.mjs';import {loadRosters} from '../src/data.mjs';
import {createExpedition,expeditionAction,expeditionView,identity} from '../src/expedition.mjs';
const act=(s,type,extra={},options)=>expeditionAction(s,{revision:s.revision,type,...extra},options);
const fake=async({teams,seed})=>({seed,winner:0,score:[101,100],stats:teams.map(t=>t.map(p=>({n:p.n,pts:0,fgm:0,fga:0,tpm:0,tpa:0,ftm:0,fta:0,orb:0,drb:0,ast:0,to:0,stl:0,blk:0,pf:0}))),teamTurnovers:[0,0],quarters:[],history:[],seconds:teams.map(t=>t.map(()=>0))});
test('20+ named coaches and all GM directives produce legal structured plans; styles differ',async()=>{
 assert.ok(COACH_POOL.length>=22);assert.equal(new Set(COACH_POOL.map(x=>x.id)).size,COACH_POOL.length);assert.ok(COACH_POOL.some(x=>x.id==='walton'));assert.ok(COACH_POOL.some(x=>x.id==='grandma'));
 const teams=loadRosters('example-duel'),G=createEngine(teams);const s=G.make(4),v=publicView(s,teams,0,'opening');
 const choices=new Set();
 for(const c of COACH_POOL)for(const directive of GM_DIRECTIVES){const p=await createExpeditionCoach(c.id,directive.id)(v);validatePlan(p,v);choices.add(JSON.stringify([p.lineup,p.playFocus,p.defense,p.pace]))}
 assert.ok(choices.size>=15);
});
test('three-point offense requests perimeter sets and spacing independently of arc defense',async()=>{
 const teams=loadRosters('example-duel'),G=createEngine(teams),v=publicView(G.make(4),teams,0,'opening');
 for(const c of COACH_POOL){
  const plan=await createExpeditionCoach(c.id,'three')(v);
  assert.equal(plan.emphasis,'perimeter');
  assert.ok(['pop','offball'].includes(plan.playFocus));
  assert.equal(Object.values(plan.playerTactics).filter(p=>p.role==='spacer').length,2);
  assert.match(plan.reason,/加强三分/);
 }
});
test('coach three choices deterministic and locked; GM directive only, no direct lineup forcing',async()=>{
 let s=createExpedition({seed:22});assert.equal(s.phase,'coach');assert.equal(s.coachOffer.length,3);assert.deepEqual(s.coachOffer,createExpedition({seed:22}).coachOffer);
 await assert.rejects(act(s,'draft',{id:'Jordan'}));await assert.rejects(act(s,'hireCoach',{id:COACH_POOL.find(c=>!s.coachOffer.includes(c.id)).id}));
 s=await act(s,'hireCoach',{id:s.coachOffer.find(id=>id!=='grandma')});for(let i=0;i<5;i++)s=await act(s,'draft',{id:s.offer[0]});
 assert.equal(s.roster.length,12);assert.equal(s.phase,'ready');const before=s.roster.slice();
 await assert.rejects(act(s,'order',{ids:[...s.roster].reverse()}));await assert.rejects(act(s,'style',{style:'space'}));
 s=await act(s,'directive',{directive:'rest'});assert.deepEqual(s.roster,before);assert.equal(expeditionView(s).directive,'rest');
 const played=await act(s,'play');assert.ok(played.matches[0].coachReport.decisions>0);assert.equal(played.matches[0].coachReport.directive.id,'rest');
});
test('grandma hires a gifted Shaq, early Boss historical reserves, own +10% and +25 percentage points on free throws, late mirror true and opposing -10%',async()=>{
 let s;for(let seed=1;seed<400;seed++){s=createExpedition({seed});if(s.coachOffer.includes('grandma')&&s.route.some(r=>r.bossId==='lakers-2001')&&s.bosses[s.route.at(-1).bossId].members.includes('Shaq'))break}
 assert.ok(s.coachOffer.includes('grandma'));assert.ok(s.route.some(r=>r.bossId==='lakers-2001'));
 const base=structuredClone(s.pool.Shaq);s=await act(s,'hireCoach',{id:'grandma'});assert.deepEqual(s.roster,['Shaq']);assert.ok(!s.bosses['lakers-2001'].members.includes('Shaq'));
 for(let i=0;i<5;i++)s=await act(s,'draft',{id:s.offer[0]});
 assert.equal(s.roster.length,12);assert.equal(s.autoBench.length,0);assert.equal(s.draftRound,5);
 s.events.used=['diesel']; // isolate passive coach effect from the random Diesel event
 for(let i=0;i<11;i++){s=await act(s,'play',{}, {runner:fake});while(s.phase==='reward')s=await act(s,'reward',{card:s.reward[0]})}
 assert.equal(s.round,11);const overlap=expeditionView(s).mirrors.find(p=>p.ownId==='Shaq');assert.equal(overlap.trueSide,0);assert.equal(overlap.forcedByCoach,true);
 let actual;s=await act(s,'play',{}, {runner:async args=>{actual=args.teams;return fake(args)}});const own=actual[0].find(p=>p.n==='Shaq'),other=actual[1].find(p=>identity(p)===identity(own));assert.equal(own.r[0],Math.round(base.r[0]*1.10));assert.equal(own.ft,Math.min(.99,base.ft+.25));assert.equal(other.mirrorRole,'clone');
 assert.equal(other.r[0],Math.round(base.r[0]*.90));assert.ok(other.r[0]<own.r[0]);assert.deepEqual(s.pool.Shaq,base);
});

test('Walton expedition easter egg benefits role players in the actual game snapshot only',async()=>{
 let s;
 for(let seed=1;seed<=100;seed++){const candidate=createExpedition({seed});if(candidate.coachOffer.includes('walton')){s=candidate;break}}
 assert.ok(s);s=await act(s,'hireCoach',{id:'walton'});
 while(s.phase==='draft')s=await act(s,'draft',{id:s.offer[0]});
 const pool=structuredClone(s.pool);let capture;
 const played=await act(s,'play',{}, {runner:async args=>{capture=args.teams;return fake(args)}});
 assert.ok(capture[0].some(p=>p.coachPerk==='walton-role-boost'));assert.equal(capture[0].filter(p=>p.coachPerk==='walton-role-boost').length,Math.min(3,capture[0].filter(p=>p.valueScore<=2).length));
 for(const p of capture[0]){
  if(p.coachPerk==='walton-role-boost'){assert.ok(pool[p.n].valueScore<=2);assert.deepEqual(p.r,pool[p.n].r.map(v=>Math.min(100,Math.round(v*1.1))));}
  else assert.equal(p.coachPerk,undefined);
 }
 assert.deepEqual(played.pool,pool);
 assert.ok(played.matches[0].teams[0].some(p=>p.coachPerk==='walton-role-boost'));
});

test('merged directives have one visible choice and old requests use the same coach policy',async()=>{
 const s=createExpedition({seed:42,heartMode:true,fullDraft:true,template:'Jordan'});
 let ready=await act(s,'hireCoach',{id:s.coachOffer[0]});
 while(ready.phase==='draft')ready=await act(ready,'draft',{id:ready.offer[0]});
 for(const [old,id] of [['depth','rest'],['offensive','adaptive']]){
  const view=expeditionView({...ready,directive:old});
  assert.equal(view.directive,id);
  assert.equal(view.gmDirectives.filter(d=>[old,id].includes(d.id)).length,1);
  assert.deepEqual(await act(ready,'directive',{directive:old}),await act(ready,'directive',{directive:id}));
 }
});
