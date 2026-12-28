import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/engine.mjs';
import { database } from '../src/data.mjs';
import { mechanismRosters } from '../test-support/mechanism-rosters.mjs';

function setup(teams,initial=25){
  const G=createEngine(teams);
  const energy=Object.fromEntries(teams.flat().map(p=>[p.n,initial]));
  const plans=teams.map(team=>({lineup:team.slice(0,5).map(p=>p.n),
    pace:0,emphasis:'balanced',defense:'stay',crash:'balanced'}));
  return {G,plans,energy};
}

function pairedPlayers(initial){
  const teams=mechanismRosters();
  for(const team of teams){
    for(let i=0;i<10;i++){
      team[i].stam=i%5===3?60:90;
      team[i].recovery=[0,75,100,75,100][i%5];
    }
  }
  const {G,plans,energy}=setup(teams,initial);
  for(const team of teams)for(const i of [4,9])energy[team[i].n]=100;
  return {G,plans,s:G.make(1729,energy)};
}

function checkRecovery(row,start,topStart=100){
  const [slow,normal,fast,lowerStamina,top]=row;
  assert.ok(start<=slow&&slow<normal&&normal<fast&&fast<=100);
  assert.equal(lowerStamina,normal,'stamina must not change recovery at an equal recovery rating');
  assert.ok(top>=topStart&&top<=100);
  if(topStart<100)assert.ok(top>topStart&&top-topStart<fast-start);
}

test('bench recovery depends on recovery rating while equal on-court activity costs the same',()=>{
  for(const initial of [0,25]){
    const {G,plans,s}=pairedPlayers(initial);
    const possession=G.play(s,plans);
    assert.ok(possession.start>possession.clock);
    G.validate(s);
    for(const [t,row] of s.energy.entries()){
      assert.ok(s.seconds[t].slice(5).every(n=>n===0));
      checkRecovery(row.slice(5),initial);
    }
  }
  const active=recovery=>{
    const teams=mechanismRosters();
    for(const team of teams)for(const p of team.slice(0,5))p.recovery=recovery;
    const {G,plans,energy}=setup(teams,60),s=G.make(317,energy);
    G.play(s,plans);
    return s.energy.map(row=>row.slice(0,5));
  };
  assert.deepEqual(active(0),active(100));
});

test('short timeouts recover both teams up to 100 and a rejected timeout gives no rest',()=>{
  const {G,s}=pairedPlayers(0);
  s.q=4;s.clock=100;
  for(const row of s.energy)row[9]=99.99;
  for(let n=0;n<2;n++){
    const before=structuredClone(s.energy);
    assert.equal(G.timeout(s,0,'late timeout'),true);
    for(const [t,row] of s.energy.entries()){
      checkRecovery(row.slice(0,5),0);
      checkRecovery(row.slice(5),0,99.99);
      for(const i of [1,2,6,7])assert.ok(row[i]>before[t][i]);
    }
  }
  const before=structuredClone(s.energy);
  assert.equal(G.timeout(s,0,'over limit'),false);
  assert.deepEqual(s.energy,before);
});

test('quarter, halftime, first overtime and subsequent overtime breaks honor recovery',()=>{
  for(const quarter of [1,2,3,4,5]){
    const {G,s}=pairedPlayers(20);
    s.q=quarter;s.clock=0; // A tied period just ended.
    assert.equal(G.advance(s),true);
    assert.equal(s.q,quarter+1);
    for(const row of s.energy){
      checkRecovery(row.slice(0,5),20);
      checkRecovery(row.slice(5),20);
    }
  }
});

test('missing recovery is equivalent to an explicit 75 through play, timeout and period break',()=>{
  function run(explicit){
    const teams=mechanismRosters();
    for(const p of teams.flat()){
      if(explicit)p.recovery=75;
      else delete p.recovery;
    }
    const {G,energy,plans}=setup(teams,43),s=G.start(G.make(1003,energy));
    G.play(s,plans);
    assert.equal(G.timeout(s,s.ball,'rest'),true);
    while(s.clock>0)G.play(s,plans);
    G.validate(s);
    assert.equal(G.advance(s),true);
    return s;
  }
  assert.deepEqual(run(false),run(true));
});

test('Wilt has two 100 ratings and uses the same rest and exertion rules as a renamed copy',()=>{
  const wilt=database.players.Wilt;
  assert.equal(wilt.stam,100);
  assert.equal(wilt.recovery,100);
  const alias={n:'generic-center',cn:'测试中锋',fullName:'Test Center',canonicalId:'generic-center'};
  function probe(player){
    const teams=mechanismRosters();
    teams[0][4]=player;
    const {G,energy,plans}=setup(teams,50),s=G.make(531,energy);
    // No shot is possible in the last second, isolating energy from signature shot styles.
    s.clock=1;
    G.play(s,plans);
    const end=s.energy[0][4];
    assert.equal(G.advance(s),true);
    return {spent:50-end,restored:s.energy[0][4]-end};
  }
  const lower={...wilt,stam:60,recovery:10};
  const high=probe(wilt),low=probe(lower);
  assert.deepEqual(high,probe({...wilt,...alias}));
  assert.deepEqual(low,probe({...lower,...alias}));
  assert.ok(high.spent<low.spent&&high.restored>low.restored);
});
