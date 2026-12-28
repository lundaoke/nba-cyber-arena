import test from 'node:test';
import assert from 'node:assert/strict';
import {readiness,recover,recoveryOf,DEFAULT_RECOVERY,ENERGY_MAX} from '../src/energy.mjs';
import {createEngine} from '../src/engine.mjs';
import {mechanismRosters} from '../test-support/mechanism-rosters.mjs';

const teams=mechanismRosters(),G=createEngine(teams);
const [shooter]=teams[0],defender=teams[1][4];

test('fatigue bands are bounded and ordered, not a linear multiplier on skill',()=>{
  for(const draw of [0,.5,1]){
    assert.equal(readiness(100,draw),100);
    assert.equal(readiness(120,draw),100);
    assert.equal(readiness(99,draw),readiness(70,draw));
    assert.ok(readiness(70,draw)>=99);
    assert.ok(readiness(29.99,draw)<readiness(30,draw));
    assert.ok(readiness(29.99,draw)<50);
    assert.ok(readiness(0,draw)>=0);
    for(let i=1;i<=100;i++)assert.ok(readiness(i,draw)>=readiness(i-1,draw));
    const shot=(pct)=>G.conversion(shooter,7,1,pct,0,false,draw);
    // Light contests stay below the block cap. Heavy ones can legitimately saturate.
    const block=(pct)=>G.blockChance(shooter,defender,1,1,pct,draw);
    const capped=(pct)=>G.blockChance(shooter,defender,1,2,pct,draw);
    assert.equal(capped(120),capped(100));
    assert.ok(capped(100)>=capped(45)&&capped(45)>capped(15));
    for(const calc of [shot,block]){
      assert.equal(calc(120),calc(100));
      assert.equal(calc(70),calc(85));
      assert.ok(calc(70)>calc(45)&&calc(45)>calc(15));
    }
    assert.ok(shot(100)-shot(70)<.002);
    assert.ok(shot(100)-shot(29)>.06);
  }
});

test('one seeded form draw per player and possession, including second shots',()=>{
  const initial=Object.fromEntries(teams.flat().map(p=>[p.n,25]));
  const plans=teams.map(r=>({lineup:r.slice(0,5).map(p=>p.n),emphasis:'balanced',defense:'stay',pace:0,crash:'crash'}));
  const observed=new Set();let repeated=false;
  for(let i=1;i<=500;i++){
    const seed=Math.imul(i,0x9e3779b9)>>>0;
    const simulate=()=>G.play(G.make(seed,initial),plans);
    const play=simulate();
    if(i<=10)assert.deepEqual(play,simulate());
    const form=new Map();
    for(const event of play.events.filter(e=>e.event==='shot')){
      assert.ok(event.shotForm>=24&&event.shotForm<=46);
      if(event.p===shooter.n)observed.add(event.shotForm);
      if(form.has(event.p)){assert.equal(event.shotForm,form.get(event.p));repeated=true}
      form.set(event.p,event.shotForm);
    }
  }
  assert.ok(repeated&&observed.size>10);
});

test('recovery uses elapsed time and current deficit, independently of stamina',()=>{
  assert.equal(DEFAULT_RECOVERY,75);
  assert.equal(recoveryOf({stam:0}),recoveryOf({stam:100}));
  assert.equal(recoveryOf({recovery:0}),0);
  for(const invalid of [-1,101,NaN,Infinity,{},null,'75']){
    assert.throws(()=>recoveryOf({recovery:invalid}),/recovery/);
  }
  for(const value of [0,75,100]){
    assert.equal(recover(100,600,value),100);
    assert.equal(recover(22,0,value),22);
    assert.ok(recover(22,1e9,value)<=ENERGY_MAX);
    assert.ok(recover(20,45,value)-20>recover(80,45,value)-80);
    const split=recover(recover(0,30,value),90,value);
    assert.ok(Math.abs(split-recover(0,120,value))<1e-10);
  }
  for(const seconds of [-1,Infinity,NaN])assert.throws(()=>recover(50,seconds,75));
});
