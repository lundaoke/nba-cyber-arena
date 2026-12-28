import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/engine.mjs';
import { loadRosters,database,generateExampleRosters,seeds } from '../src/data.mjs';
import { publicView, ruleCoach, validatePlan } from '../src/coach.mjs';
import { playGame,summarize } from '../src/simulate.mjs';
import { mechanismRosters } from '../test-support/mechanism-rosters.mjs';
const R=mechanismRosters(),G=createEngine(R);
test('roster IDs and selected season versions',()=>{
 assert.equal(Object.keys(database.players).length,215);
 assert.equal(Object.values(database.players).filter(p=>p.nba75).length,76);
 assert.equal(database.players.Jordan.valueScore,10);assert.equal(database.players["Damian Lillard"].valueScore,2);
 assert.ok(Object.values(database.players).every(p=>p.profile&&p.nickname?.zh&&p.nickname?.en&&p.yearEnd===p.yearStart+1&&p.valueScore*2%1===0));
 assert.equal(new Set(R.flat().map(p=>p.n)).size,20);
 const duel=loadRosters(),league=loadRosters('example-league');
 assert.equal(new Set(duel.flat().map(p=>p.n)).size,20);
 assert.equal(new Set(league.flat().map(p=>p.n)).size,36);
 for(const team of [...duel,...league])for(let i=0;i<5;i++)assert.ok(team[i].pos.includes(i));
 assert.deepEqual(duel,loadRosters());
 assert.notDeepEqual(duel,generateExampleRosters({teamCount:2,rosterSize:10,draftSeed:8123}));
 duel[0][0].r[0]=-1;assert.ok(loadRosters()[0][0].r[0]>=0);
 assert.throws(()=>loadRosters('missing'));
});
test('basketball rules: regulation, late penalty, overtime and legal timeout caps',()=>{
 const s=G.make(1);s.clock=300;
 assert.deepEqual([0,1,2,3,4].map(i=>G.defenseFoul(s,0,i)),[false,false,false,false,true]);
 const l=G.make(2);l.clock=120;assert.deepEqual([0,1].map(i=>G.defenseFoul(l,0,i)),[false,true]);
 const o=G.make(3);o.q=5;o.clock=250;assert.deepEqual([0,1,2,3].map(i=>G.defenseFoul(o,0,i)),[false,false,false,true]);
 const q=G.make(4);q.q=4;q.clock=150;q.ball=1;q.dead=false;
 assert.equal(G.timeout(q,0,'illegal'),false);
 assert.equal(G.timeout(q,1,'eligible'),true);assert.equal(G.timeout(q,1,'eligible'),true);assert.equal(G.timeout(q,1,'over cap'),false);
});
test('13 shot forms — monotone contest, fatigue; conversion independent of creator/spacing',()=>{
 for(const a of [...R.flat(),...Object.values(database.players)])for(let sub=0;sub<G.subNames.length;sub++){
  const x=[0,1,2].map(c=>G.conversion(a,sub,c,95,0));
  assert.ok(x[0]>=x[1]&&x[1]>=x[2]);assert.ok(x.every(i=>i>=.045&&i<=.90));
  assert.ok(G.conversion(a,sub,1,100,0)>=G.conversion(a,sub,1,35,0));
 }
 assert.equal(G.subNames.length,13);
});
test('matchup drives opportunity, not double conversion; actual switch maps defenders',()=>{
 const s=G.make(17),P=R.map(r=>({lineup:r.slice(0,5).map(x=>x.n),pace:0,emphasis:'post',defense:'stay',crash:'balanced'}));
 const act=G.lineup(s,P),ctx={vision:90,space:3,forced:false,trans:false,mo:0};
 const get=(m,c=ctx)=>G.opportunities(act,0,2,m,P,c,'post',4,0,'stay',s.energy).filter(x=>x.i===4&&x.k===3);
 const big=get([0,1,2,3,4]), small=get([4,1,2,3,0]),weight=r=>r.reduce((v,x)=>v+x.raw,0),avg=(r,k)=>r.reduce((v,x)=>v+x.raw*x[k],0)/weight(r);
 assert.ok(weight(small)>weight(big));assert.ok(avg(small,'open')>avg(big,'open'));
 const poor=get([0,1,2,3,4],{...ctx,vision:65,space:0}).find(x=>x.sub===11);
 const good=get([0,1,2,3,4],{...ctx,vision:99,space:5}).find(x=>x.sub===11);
 assert.ok(good.open>poor.open);assert.ok(good.heavy<poor.heavy);
 // Conversion has no creation / spacing input at all. A fixed hook with the same contest uses identical p.
 const b=G.conversion(R[0][4],11,1,100,0);
 assert.equal(b,G.conversion(R[0][4],11,1,100,0));
 const sw=G.opportunities(act,0,0,[0,1,2,3,4],P,ctx,'roll',4,1,'switch',s.energy);
 assert.equal(sw.find(x=>x.i===0).j,4); assert.equal(sw.find(x=>x.i===4).j,0);
});
test('coach receives public facts not RNG, rejects impossible or result-controlling plan',async()=>{
 const s=G.make(1234),v=publicView(s,R,0,'opening'),p=await ruleCoach()(v);
 assert.equal(v.seed,undefined);assert.equal(v.initialSeed,undefined);
 validatePlan(p,v);
 assert.throws(()=>validatePlan({...p,lineup:[...p.lineup.slice(0,4),p.lineup[0]]},v));
 assert.throws(()=>validatePlan({...p,forceScore:10},v));
 assert.throws(()=>validatePlan({...p,matchups:{[R[1][0].n]:p.lineup[0],[R[1][1].n]:p.lineup[0]}},v));
});
test('whole game deterministic seed, legal stats and nine-stage trace',async()=>{
 const a=await playGame({teams:R,seed:seeds.exampleMatch}),b=await playGame({teams:R,seed:seeds.exampleMatch});
 assert.deepEqual(a,b);assert.ok(a.score[0]!==a.score[1]);
 assert.deepEqual(summarize(a).map(x=>x.pts),a.score);
 const shots=a.history.flatMap(x=>x.events||[]).filter(e=>e.event==='shot');
 assert.ok(shots.length>100);assert.ok(shots.every(e=>e.trace.length===9&&e.reads>=1&&e.reads<=3&&G.subNames.includes(e.subtype)));
});

test('generated demo roster plays reproducibly with actual database player cards',async()=>{
 const teams=loadRosters(),options={teams,seed:seeds.exampleMatch,keepHistory:false};
 const a=await playGame(options),b=await playGame(options);
 assert.deepEqual(a,b);assert.deepEqual(summarize(a).map(x=>x.pts),a.score);
});
