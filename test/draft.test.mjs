import test from 'node:test';
import assert from 'node:assert/strict';
import { createDraft,getDraftView,pickPlayer } from '../src/draft.mjs';
import { npcPick,npcCoach } from '../src/npc.mjs';
import { loadRosters } from '../src/data.mjs';
import { createEngine } from '../src/engine.mjs';
import { publicView,validatePlan } from '../src/coach.mjs';

function card(i,s=1,yearEnd=2004){
  return {n:'P'+i,yearEnd,valueScore:s,pos:[i%5],r:[80,80,80,80],d:[80,80,80,80],pass:80,handle:80,reb:80,stam:90};
}
const pool=Array.from({length:50},(_,i)=>card(i));
test('alternate, snake, grouped and four-team orders balance every team',()=>{
  const cases=[['alternate',[0,1,0,1,0,1]],['snake',[0,1,1,0,0,1]],['grouped',[0,1,1,0,1,0,0,1,1,0]]];
  for(const [mode,expected] of cases){
    const s=createDraft({pool,rosterSize:5,mode});
    assert.deepEqual(s.turnOrder.slice(0,expected.length),expected);
    assert.deepEqual([0,1].map(t=>s.turnOrder.filter(x=>x===t).length),[5,5]);
  }
  const s=createDraft({pool,rosterSize:10,mode:'grouped'});
  assert.deepEqual(s.turnOrder.slice(10),s.turnOrder.slice(0,10).map(t=>1-t));
  for(let n=2;n<=4;n++)for(const mode of ['snake','alternate','grouped']){
    const s=createDraft({pool,teamCount:n,rosterSize:7,mode,order:Array.from({length:n},(_,i)=>n-1-i)});
    assert.equal(s.turnOrder.length,n*7);
    for(let i=0;i<n;i++)assert.equal(s.turnOrder.filter(t=>i===t).length,7);
  }
  assert.throws(()=>createDraft({pool,teamCount:5}));
  assert.throws(()=>createDraft({pool,mode:'grouped',groupCounts:[0,1]}));
  assert.throws(()=>createDraft({pool,order:[1,1]}));
});
test('budget feasibility, half-point arithmetic, and rejected picks leave state unchanged',()=>{
  const s=createDraft({pool:[card(0,3),card(1,2),card(2,1),card(3,1),card(4,.5),card(5,.5)],teamCount:2,rosterSize:2,mode:'budget',budget:[2,3]});
  assert.deepEqual(getDraftView(s).remainingBudgets,[2,3]);
  assert.ok(!getDraftView(s).available.some(p=>p.n==='P0'));
  assert.ok(!getDraftView(s).available.some(p=>p.n==='P1'));
  const before=JSON.stringify(s);
  assert.throws(()=>pickPlayer(s,'P1'));
  assert.equal(JSON.stringify(s),before);
  pickPlayer(s,'P4');
  assert.equal(getDraftView(s).remainingBudgets[0],1.5);
  const after=JSON.stringify(s);assert.throws(()=>pickPlayer(s,'P4'));assert.equal(JSON.stringify(s),after);
  while(!getDraftView(s).complete)pickPlayer(s,npcPick(s,'hard'));
  const v=getDraftView(s);
  assert.equal(v.currentTeam,null);
  assert.equal(new Set(v.teams.flat()).size,4);
  assert.ok(v.remainingBudgets.every(b=>b>=0));
  assert.deepEqual(v,getDraftView(JSON.parse(JSON.stringify(s))));
  assert.throws(()=>pickPlayer(s,'P5'));
  assert.throws(()=>createDraft({pool:pool.slice(0,4),rosterSize:2,mode:'budget',budget:1.5}));
  assert.throws(()=>createDraft({pool:[card(1,.75),...pool],rosterSize:1,budget:2}));
});
test('shared pool constraints prevent locking another roster out (cost and era)',()=>{
  assert.throws(()=>createDraft({pool:[card(1,2,1984),card(2,2,2004),card(3,2,2004),card(4,2,2004)],rosterSize:2,decades:[null,1980]}));
  const s=createDraft({pool:[card(1,1,1984),card(2,1,1985),card(3,2,2004),card(4,2,2004)],rosterSize:2,mode:'budget',budget:[4,2],decades:[null,1980]});
  assert.deepEqual(getDraftView(s).available.map(p=>p.n),['P3','P4']);
  const j=createDraft({pool:[card(1,1),card(2,1),card(3,2),card(4,2)],rosterSize:2,mode:'budget',budget:[4,2]});
  assert.deepEqual(getDraftView(j).available.map(p=>p.n),['P3','P4']);
  assert.throws(()=>createDraft({pool:[card(1,1),card(2,1),card(3,3),card(4,3)],rosterSize:2,mode:'budget',budget:[3.5,4.5]}));
});
test('all NPC levels complete legal deterministic four-team draft',()=>{
  for(const difficulty of ['easy','normal','hard']){
    const s=createDraft({pool,teamCount:4,rosterSize:5,mode:'budget',budget:5});
    while(!getDraftView(s).complete){
      const before=JSON.stringify(s),p=npcPick(s,difficulty);
      assert.equal(p,npcPick(s,difficulty));
      assert.equal(JSON.stringify(s),before);
      pickPlayer(s,p);
    }
    assert.deepEqual(s.teams.map(t=>t.length),[5,5,5,5]);
    assert.equal(new Set(s.teams.flat()).size,20);
  }
});
test('different eras and season strings, dictionary pool',()=>{
  const p=[{...card(0),yearEnd:undefined,season:'1979–80'},card(1,1,2000),card(2,1,1989),card(3,1,2009)];
  const s=createDraft({pool:Object.fromEntries(p.map(x=>[x.n,x])),rosterSize:2,decades:[1980,2000]});
  assert.deepEqual(getDraftView(s).available.map(x=>x.n),['P0','P2']);
  pickPlayer(s,'P0');
  assert.deepEqual(getDraftView(s).available.map(x=>x.n),['P1','P3']);
});
test('NPC tactical plans validated from real public view and unavailable players omitted',async()=>{
  const roster=loadRosters(),engine=createEngine(roster),state=engine.make(123);
  state.stats[0][0].pf=6;
  state.lastLineups=roster.map(r=>r.slice(0,5).map(p=>p.n));
  const v=publicView(state,roster,0,'checkpoint');
  for(const difficulty of ['easy','normal','hard']){
    const coach=npcCoach(difficulty),plan=await coach(v);
    assert.deepEqual(await coach(v),plan);
    validatePlan(plan,v);
    assert.ok(!plan.lineup.includes(roster[0][0].n));
    if(difficulty==='hard')assert.equal(Object.keys(plan.matchups).length,5);
  }
});
test('hard and normal NPC coaches complete a real game reproducibly',async()=>{
  const {playGame,summarize}=await import('../src/simulate.mjs');
  const opts={teams:loadRosters(),seed:2026122808,coaches:[npcCoach('hard'),npcCoach('normal')],keepHistory:false};
  const a=await playGame(opts),b=await playGame(opts);
  assert.deepEqual(a,b);
  assert.deepEqual(summarize(a).map(t=>t.pts),a.score);
  assert.ok(a.decisions.length>=8);
});
