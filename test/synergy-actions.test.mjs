import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createEngine} from '../src/engine.mjs';
import {runningExchange} from '../src/spatial.mjs';
import {breakPair,perimeterExchange,synergyLedger} from '../src/traits.mjs';
import {createHistoryStore} from '../src/history-store.mjs';
import {playGame} from '../src/simulate.mjs';
import {mechanismRosters} from '../test-support/mechanism-rosters.mjs';
import {auditSynergies} from '../scripts/synergy-audit.mjs';

function scenario(playFocus='handoff'){
 const teams=mechanismRosters();
 // Any pair can qualify. It is the action, not the names, that must decide.
 for(const p of teams.flat())Object.assign(p,{pass:99,handle:98,r:[96,89,98,50],
  d:[96,70,98,96],w:[40,15,35,10],reb:92});
 const plans=teams.map(team=>({lineup:team.slice(0,5).map(p=>p.n),pace:0,
  emphasis:'balanced',defense:'stay',crash:'balanced',playFocus,handler:team[0].n}));
 return {teams,plans,G:createEngine(teams,{}, {simulation:'spatial',halfCourt:true})};
}

test('only a first delivery on the called perimeter route can use the timing bonus',()=>{
 for(const action of ['pop','handoff','offball']){
  const route=action==='handoff'?'手递手':'外线转移';
  const pass={action,route,first:true,designated:true,moving:true,three:true};
  assert.ok(perimeterExchange(pass));
  for(const other of [{action:'post'},{route:'分球外线'},{first:false},{designated:false},{moving:false},{three:false}])
   assert.equal(perimeterExchange({...pass,...other}),false);
  const runner={action,x:1,y:2,tx:1,ty:4,vx:0,vy:1};
  const w={phase:'read',action,handler:0,motion:{h:0},partner:1,passes:0,players:[null,runner]};
  assert.ok(runningExchange(w,1,route,true));
  for(const other of [{partner:2},{handler:3},{phase:'advance'},{passes:1},{reset:true},{drove:true}])
   assert.ok(!runningExchange({...w,...other},1,route,true));
  for(const other of [{vy:0},{vy:-1},{vy:0,vx:3},{action:'space'},{ty:2}])
   assert.ok(!runningExchange({...w,players:[null,{...runner,...other}]},1,route,true));
 }
});

test('opportunities include competition, validate the active card, and keep the cap through a substitution',()=>{
 const {teams:[a,b]}=scenario(),first=a.slice(0,5),next=a.slice(1,6),ledger=synergyLedger();
 assert.ok(ledger.activate('brain-shooter',0,a[0],a[1],first)>0);
 assert.equal(ledger.activate('brain-roll',0,a[0],a[3],next),0);
 assert.equal(ledger.activate('brain-roll',0,a[1],a[3],next),0);
 const defense=b.slice(0,5);
 defense[1]={...defense[1],d:[60,60,60,60]};
 assert.equal(ledger.activate('lockdown-rim',1,b[0],b[1],defense),0);
 assert.ok(ledger.activate('lockdown-rim',1,b[0],b[2],defense)>0);
 assert.deepEqual(ledger.opportunities().map(x=>[x.eligible,x.activated]),[
  [true,true],[true,false],[false,false],[true,true]]);
 const miss={rebounder:a[0].n,reboundTeam:0,lastFT:false};
 assert.equal(breakPair(miss,0,0,first)[0],a[0]);
 assert.equal(breakPair(miss,0,-1,first),null);
 assert.equal(breakPair(miss,0,0,next),null);
 assert.equal(breakPair(miss,1,0,first),null);
 assert.equal(breakPair({...miss,lastFT:true},0,1,first),null);
});

test('a called roll alone cannot consume a pairing, but an actual planted pick can',()=>{
 const {G,plans}=scenario('roll');
 const s=G.make(65537),w=G.begin(s,plans,false);
 assert.equal(w.action,'roll');
 w.phase='initiate';
 G.step(s,plans,false,false,false);
 assert.equal(w.screened,false);
 assert.equal(w.links.length,0);
 const f=G.play(G.make(65537),plans,false);
 const roll=f.synergyOpportunities.find(x=>x.id==='brain-roll');
 assert.ok(roll.activated);
 assert.equal(f.events[roll.at].event,'screen');
 assert.equal(f.events[roll.at].screener,roll.partner);
 assert.equal(f.events[roll.at].p,roll.actor);
});

test('a real exchange survives a mid-flight save, including an interception without a catch',()=>{
 const {G,plans}=scenario();
 const outcomes=new Set();
 for(const n of [1,79]){
  const s=G.make(65537*n);
  G.begin(s,plans,false);
  while(s.spatial.world&&s.spatial.world.phase!=='pass')G.step(s,plans,false,false,false);
  const active=s.spatial.world;
  assert.ok(active.delivery.timing>0);
  const copy=G.restore(JSON.parse(JSON.stringify(G.snapshot(s))));
  const f=G.play(s,plans,false);
  assert.deepEqual(G.play(copy,plans,false),f);
  const x=f.synergyOpportunities.find(x=>x.id==='brain-shooter');
  const e=f.events[x.at],next=f.events[x.at+1];
  assert.ok(x.activated);
  assert.equal(e.event,'pass');
  assert.equal(e.to,x.partner);
  assert.equal(f.events[0].calledPartner,x.partner);
  outcomes.add(next.event);
  const a=auditSynergies([f],'spatial')[x.id];
  assert.equal(a.completed,Number(next.event==='catch'&&next.reception==='ready'));
  if(next.event==='to')assert.ok(!f.events.some(y=>y.event==='catch'));
 }
 assert.deepEqual(outcomes,new Set(['catch','to']));
});

test('saved spatial observations retain eligible actions and outcomes without private rolls',async()=>{
 const {teams}=scenario();
 const result=await playGame({teams,seed:107,simulation:'spatial'});
 const expected=result.history.flatMap(f=>f.synergyOpportunities??[]);
 assert.ok(expected.some(x=>x.activated));
 const directory=mkdtempSync(join(tmpdir(),'spatial-pairs-'));
 try{
  const store=createHistoryStore({directory});
  const original=auditSynergies(result.history,'spatial');
  expected[0].privateRoll=.23;
  const saved=store.save({sessionId:'11111111-2222-4333-8444-555555555555',matchIndex:0,
   playedAt:'2026-12-29T00:00:00.000Z',teams:teams.map((players,i)=>({name:'Team '+i,players})),config:{simulation:'spatial'},result});
  delete expected[0].privateRoll;
  const history=store.get(saved.id).result.history;
  assert.deepEqual(history.flatMap(f=>f.synergyOpportunities??[]),expected);
  assert.deepEqual(auditSynergies(history,'spatial'),original);
 }finally{rmSync(directory,{recursive:true,force:true})}
});
