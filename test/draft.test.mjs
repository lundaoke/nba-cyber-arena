import test from 'node:test';
import assert from 'node:assert/strict';
import { createDraft,getDraftView,pickPlayer,countryEligibility } from '../src/draft.mjs';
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
  const opts={teams:loadRosters(),seed:7331829,coaches:[npcCoach('hard'),npcCoach('normal')],keepHistory:false};
  const a=await playGame(opts),b=await playGame(opts);
  assert.deepEqual(a,b);
  assert.deepEqual(summarize(a).map(t=>t.pts),a.score);
  assert.ok(a.decisions.length>=8);
});

test('nationality metadata complete, national-team affiliation retained separately from eligibility',async()=>{
  const {database}=await import('../src/data.mjs');
  const cards=Object.values(database.players);
  assert.equal(cards.length,255);
  assert.ok(cards.every(p=>/^[A-Z]{3}$/.test(p.basketballCountry)&&p.nationalities.length&&p.nationalities.every(x=>/^[A-Z]{3}$/.test(x))&&p.countrySourceRefs.every(ref=>database.sources[ref])));
  assert.equal(cards.filter(p=>p.basketballCountry==='USA').length,208);
  assert.equal(cards.filter(p=>p.basketballCountry!=='USA').length,47);
  for(const n of ['Hakeem','Patrick Ewing','Duncan','kyrie_irving','joel_embiid','steve_kerr'])assert.equal(database.players[n].basketballCountry,'USA',n);
  for(const n of ['karl_anthony_towns','domantas_sabonis','isaiah_hartenstein','raja_bell'])assert.notEqual(database.players[n].basketballCountry,'USA',n);
  assert.deepEqual(database.players.kyrie_irving.nationalities,['USA','AUS']);
  assert.equal(database.players.Duncan.birthCountry,'VIR');
  assert.equal(database.players.raja_bell.basketballCountry,'VIR');
  assert.equal(cards.filter(p=>countryEligibility(p).usa).length,218);
  assert.equal(cards.filter(p=>countryEligibility(p).international).length,51);
  assert.equal(cards.filter(p=>countryEligibility(p).usa&&countryEligibility(p).international).length,14);
  for(const id of ['Hakeem','joel_embiid','kyrie_irving','karl_anthony_towns','domantas_sabonis','isaiah_hartenstein']){
    assert.deepEqual(countryEligibility(database.players[id]),{usa:true,international:true},id);
  }
  for(const id of ['Duncan','Patrick Ewing','steve_kerr','raja_bell']){
    assert.deepEqual(countryEligibility(database.players[id]),{usa:true,international:false},id);
  }
});
test('same pool: USA decade vs international all years, illegal country pick atomic with budget',async()=>{
  const {database}=await import('../src/data.mjs');
  const s=createDraft({pool:database.players,rosterSize:10,mode:'budget',budget:45,decades:{all:1990},countryPools:['usa','international']});
  let v=getDraftView(s);assert.deepEqual(v.decades,[[1990],null]);
  assert.ok(v.available.length>=10);assert.ok(v.available.every(p=>p.nationalities.includes('USA')&&p.decade===1990));
  const before=JSON.stringify(s);assert.throws(()=>pickPlayer(s,'Jokic'));assert.equal(JSON.stringify(s),before);
  pickPlayer(s,'Jordan');v=getDraftView(s);
  assert.ok(v.available.every(p=>p.nationalities.some(n=>n!=='USA')));
  assert.ok(v.available.some(p=>p.decade===2020));
  assert.ok(v.available.some(p=>p.decade===1990));
  assert.ok(v.available.some(p=>p.n==='Hakeem'));
  while(!getDraftView(s).complete)pickPlayer(s,npcPick(s,'hard'));
  assert.equal(new Set(s.teams.flat()).size,20);
  assert.ok(s.teams[0].every(n=>database.players[n].decade===1990&&database.players[n].nationalities.includes('USA')));
  assert.ok(s.teams[1].every(n=>database.players[n].nationalities.some(n=>n!=='USA')));
  assert.ok(getDraftView(s).remainingBudgets.every(v=>v>=0));
  const fourIntl={rosterSize:12,teamCount:4,countryPools:['international','international','international','international']};
  // Expanded pool now has 51 internationally eligible players, enough for four teams.
  assert.doesNotThrow(()=>createDraft({pool:database.players,...fourIntl}));
  const scarce=Object.values(database.players).filter(p=>countryEligibility(p).international).slice(0,47);
  assert.throws(()=>createDraft({pool:scarce,...fourIntl}));
  assert.throws(()=>createDraft({pool:database.players,rosterSize:5,countryPools:['usa','wrong']}));
});
test('country filters reserve scarce international players and reject unclassified records in restricted pools',()=>{
  const c=(i,basketballCountry)=>({...card(i,1),basketballCountry});
  const s=createDraft({pool:[c(0,'USA'),c(1,'USA'),c(2,'FRA'),c(3,'CAN')],rosterSize:2,countryPools:['all','international']});
  assert.deepEqual(getDraftView(s).available.map(p=>p.n),['P0','P1']);
  assert.throws(()=>createDraft({pool:[c(0,'USA'),card(1),card(2),c(3,'FRA')],rosterSize:2,countryPools:['usa','international']}));
});

test('dual nationals qualify in both pools but may only be selected once',async()=>{
 const {database}=await import('../src/data.mjs');
 const s=createDraft({pool:database.players,rosterSize:5,mode:'budget',budget:40,countryPools:['usa','international']});
 const initial=getDraftView(s);
 for(const id of ['Hakeem','joel_embiid','kyrie_irving'])assert.ok(initial.available.some(p=>p.n===id),id);
 pickPlayer(s,'Hakeem');
 const v=getDraftView(s);
 assert.ok(!v.available.some(p=>p.n==='Hakeem'));
 for(const id of ['joel_embiid','kyrie_irving'])assert.ok(v.available.some(p=>p.n===id),id);
 const before=JSON.stringify(s);assert.throws(()=>pickPlayer(s,'Hakeem'));assert.equal(JSON.stringify(s),before);
 pickPlayer(s,'joel_embiid');
});
test('overlapping dual nationality pools reserve the last shared player under era and budget constraints',()=>{
 const c=(i,nationalities,basketballCountry,yearEnd=1995)=>({...card(i,1,yearEnd),nationalities,basketballCountry});
 const p=[c(0,['USA'],'USA'),c(1,['USA'],'USA'),c(2,['USA','FRA'],'USA'),c(3,['CAN'],'CAN',2015)];
 const s=createDraft({pool:p,rosterSize:2,mode:'budget',budget:2,countryPools:['usa','international'],decades:{all:1990}});
 assert.deepEqual(getDraftView(s).available.map(p=>p.n),['P0','P1']);
 const before=JSON.stringify(s);assert.throws(()=>pickPlayer(s,'P2'));assert.equal(JSON.stringify(s),before);
 pickPlayer(s,'P0');assert.deepEqual(getDraftView(s).available.map(p=>p.n),['P2','P3']);
 pickPlayer(s,'P2');pickPlayer(s,'P3');pickPlayer(s,'P1');
 assert.deepEqual(s.teams,[['P0','P1'],['P2','P3']]);
 assert.deepEqual(countryEligibility({nationalities:['USA'],basketballCountry:'VIR',birthCountry:'VIR'}),{usa:true,international:false});
 assert.deepEqual(countryEligibility({nationalities:[],basketballCountry:'CAN'}),{usa:false,international:true});
 assert.deepEqual(countryEligibility({birthCountry:'FRA'}),{usa:false,international:false});
});
