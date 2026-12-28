import test from 'node:test';
import assert from 'node:assert/strict';
import {createEngine} from '../src/engine.mjs';
import {playerTraits,synergyCatalog,pairEligible,potentialSynergies,synergyLedger} from '../src/traits.mjs';
import {deliveryWindow} from '../src/execution.mjs';
import {mechanismRosters} from '../test-support/mechanism-rosters.mjs';
import {database} from '../src/data.mjs';
import {playGame} from '../src/simulate.mjs';
import {ruleCoach} from '../src/coach.mjs';
import {createHistoryStore} from '../src/history-store.mjs';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const seedAt=i=>(Math.imul(i+1,0x9e3779b9)+23109)>>>0||1;
function roster(){
 const teams=mechanismRosters();
 for(const team of teams)for(const p of team)Object.assign(p,{r:[74,74,74,74],d:[75,75,75,75],pass:70,handle:70,reb:70,w:[30,30,20,20]});
 for(const team of teams){
  Object.assign(team[0],{pass:99,handle:98,r:[96,89,79,50],d:[96,70,60,96],w:[52,25,20,3]});
  Object.assign(team[1],{r:[82,89,98,54],d:[96,69,63,96],w:[22,30,46,2]});
  Object.assign(team[2],{r:[97,82,80,60],handle:93,w:[55,20,22,3]});
  Object.assign(team[3],{r:[96,72,78,82],reb:94,w:[60,10,10,20],d:[71,90,95,81]});
  Object.assign(team[4],{r:[96,64,90,97],reb:99,w:[43,8,21,28],d:[67,96,99,72]});
 }
 return teams;
}
const plans=(teams,focus='roll')=>teams.map(team=>({lineup:team.slice(0,5).map(p=>p.n),pace:0,
 emphasis:'balanced',defense:'stay',crash:'balanced',playFocus:focus,handler:team[0].n}));
const labels=(p)=>playerTraits(p).map(x=>x.id);
test('traits are derived, multiple distinct players may pair, no name or injected badge shortcut',()=>{
 const [a]=roster(),defs=synergyCatalog();assert.equal(defs.length,5);
 assert.deepEqual(potentialSynergies(a.slice(0,5)).map(p=>p.id).sort(),defs.map(p=>p.id).sort());
 for(const [id,x,y] of [['brain-shooter',0,1],['brain-roll',0,4],['lockdown-rim',0,4],['slasher-space',0,1],['rebound-runner',4,2]]){
  assert.ok(pairEligible(id,a[x],a[y]));
  assert.ok(!pairEligible(id,a[x],a[x]));
  assert.ok(!pairEligible(id,a[x],a[9]));
  assert.ok(!pairEligible(id,{...a[9],n:a[x].n,traits:[{id:'brain'}]},a[y]));
 }
 const cp=database.players['Chris Paul'],shaq=database.players.Shaq,klay=database.players.Klay;
 assert.ok(pairEligible('brain-roll',cp,shaq)&&pairEligible('brain-shooter',cp,klay));
 assert.deepEqual(labels(cp),labels({...cp,n:'custom-name'}));
 assert.ok(!defs.some(d=>Object.hasOwn(d,'bonus')));
});
test('per-possession ledger gates on actual five, distinct case, caps stacking on each side',()=>{
 const [a,b]=roster(),l=synergyLedger(),five=a.slice(0,5);
 assert.equal(l.activate('brain-shooter',0,a[0],a[1],a.slice(1,6)),0);
 assert.equal(l.activate('brain-shooter',0,a[0],a[0],five),0);
 assert.equal(l.activate('brain-shooter',0,a[0],a[1],five.slice(0,2)),0);
 assert.ok(l.activate('brain-shooter',0,a[0],a[1],five)>0);
 assert.equal(l.activate('brain-roll',0,a[0],a[4],five),0);
 assert.ok(l.activate('lockdown-rim',1,b[0],b[4],b.slice(0,5))>0);
 assert.equal(l.entries().length,2);
 assert.ok(l.entries().every(x=>x.onCourt.includes(x.actor)&&x.onCourt.includes(x.partner)));
 assert.equal(synergyLedger(false).activate('brain-roll',0,a[0],a[4],five),0);
 const fresh=synergyLedger();assert.ok(fresh.activate('brain-roll',0,a[0],a[4],five)>0);
});
test('actual live possessions activate all five mechanisms, inactive partners and nonmatching plays cannot trigger',()=>{
 const teams=roster(),G=createEngine(teams),seen=new Set(),A=teams[0],B=teams[1];
 for(const focus of ['roll','offball','isolation'])for(let j=0;j<320;j++){
  const P=plans(teams,focus),s=G.make(seedAt(j));s.ball=0;
  if(j%2===0){s.prev='drb';s.lastMiss={crash:'balanced',lastFT:false,three:false,reboundTeam:0,rebounder:A[4].n};}
  const frame=G.play(s,P,false);
  const used=new Set();
  for(const x of frame.synergies??[]){
   assert.ok(!used.has(x.team));used.add(x.team);seen.add(x.id);
   assert.notEqual(x.actor,x.partner);
   assert.ok(x.onCourt.includes(x.actor)&&x.onCourt.includes(x.partner));
   const team=teams[x.team];assert.ok(pairEligible(x.id,team.find(p=>p.n===x.actor),team.find(p=>p.n===x.partner)));
   if(x.id==='brain-roll')assert.equal(focus,'roll');
   if(x.id==='brain-shooter')assert.equal(focus,'offball');
   if(x.id==='rebound-runner')assert.equal(j%2,0);
  }
 }
 assert.deepEqual([...seen].sort(),synergyCatalog().map(p=>p.id).sort());
 // The same situation cannot trigger a rebound/runner pairing after a FT,
 // steal, time-out, opposing/replaced rebounder, slow deliberate pace.
 for(const alter of ['ft','steal','wrong-team','bench','slow','dead'])for(let j=0;j<10;j++){
  const s=G.make(seedAt(j)),P=plans(teams,'isolation');s.ball=0;
  s.prev=alter==='steal'?'steal':alter==='dead'?'dead':'drb';
  s.lastMiss={crash:'balanced',lastFT:alter==='ft',three:false,rebounder:alter==='bench'?A[9].n:A[4].n,reboundTeam:alter==='wrong-team'?1:0};
  if(alter==='slow')P[0].pace=-1;
  assert.ok(!(G.play(s,P,false).synergies??[]).some(x=>x.id==='rebound-runner'));
 }
});
test('same seed and same roster without any trait pair: disabling synergy is identical; ratings and conversion remain fixed',()=>{
 const teams=roster();for(const p of teams.flat())Object.assign(p,{r:[75,75,75,75],d:[75,75,75,75],pass:70,handle:70,reb:70});
 const G=createEngine(teams),off=createEngine(teams,undefined,{synergies:false}),P=plans(teams);
 const original=structuredClone(teams);
 for(let j=0;j<30;j++){const a=G.make(seedAt(j)),b=off.make(seedAt(j));assert.deepEqual(G.play(a,P,false),off.play(b,P,false));}
 assert.deepEqual(original,teams);
 const passer={pass:88,handle:88};
 let improved=0;
 const rank={tight:0,normal:1,clear:2};
 for(let i=0;i<1000;i++){
  const normal=deliveryWindow(i/1000,passer,1,false,false,false),paired=deliveryWindow(i/1000,passer,1,false,false,false,.035);
  assert.ok(rank[paired]>=rank[normal]);if(paired!==normal)improved++;
 }
 assert.ok(improved>0);
 for(const t of teams)for(const p of t)for(const con of [0,1,2])assert.equal(G.conversion(p,7,con,100,0,false,.5),off.conversion(p,7,con,100,0,false,.5));
});
test('full engine game is deterministic and history retains real pairing evidence without raw ratings',async()=>{
 const teams=roster(),original=structuredClone(teams),opts={teams,seed:81233,coaches:[ruleCoach('space'),ruleCoach()]};
 const g=await playGame(opts);assert.deepEqual(await playGame(opts),g);
 const frames=g.history.filter(f=>f.synergies?.length);
 assert.ok(frames.length>0);
 assert.deepEqual(teams,original);
 const directory=mkdtempSync(join(tmpdir(),'syn-history-'));
 try{
  const store=createHistoryStore({directory});
  const saved=store.save({sessionId:'11111111-2222-4333-8444-555555555555',matchIndex:0,playedAt:'2026-12-28T00:00:00.000Z',teams:teams.map((players,i)=>({name:'Team '+i,players})),config:{},result:g});
  const restored=store.get(saved.id).result.history.filter(f=>f.synergies?.length);
  assert.equal(restored.length,frames.length);
  assert.deepEqual(restored.flatMap(h=>h.synergies).map(x=>[x.id,x.actor,x.partner]),frames.flatMap(h=>h.synergies).map(x=>[x.id,x.actor,x.partner]));
 }finally{rmSync(directory,{recursive:true,force:true})}
});
