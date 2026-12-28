import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/engine.mjs';
import { ENERGY_CAPACITY, ENERGY_RATES, energyPercent, exert, recover, liveEffort } from '../src/energy.mjs';
import { mechanismRosters } from '../test-support/mechanism-rosters.mjs';

const teams=mechanismRosters(),engine=createEngine(teams);
const seed=i=>Math.imul(i,0x9e3779b9)>>>0;
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,`${a} != ${b}`);
const plans=(defense,crash='balanced')=>teams.map((team,t)=>({
  lineup:team.slice(0,5).map(p=>p.n),pace:0,emphasis:'balanced',playFocus:'roll',crash,defense,
  ...(defense==='double'?{doubleTarget:teams[1-t][4].n}:{})
}));
const levels=(rosters,get)=>Object.fromEntries(rosters.flatMap((team,t)=>team.map((p,i)=>[p.n,get(t,i)])));
const fresh=()=>teams.map(team=>team.map(()=>100));

// Measure each activity in isolation. Comparisons below do not prescribe the tuning constants.
function cost(t,i,action,scale=1){
  const energy=fresh();
  liveEffort(teams,energy)(t,i,action,scale);
  return 100-energy[t][i];
}

test('120 effort points span the external percentage range, with bounded exertion and recovery',()=>{
  assert.equal(ENERGY_CAPACITY,120);
  assert.equal(exert(100,ENERGY_CAPACITY/2,95),50);
  assert.equal(recover(100,120),100);
  near(recover(recover(25,45),75),recover(25,120));
  assert.ok(recover(25,120)-25>recover(70,120)-70);
  assert.equal(exert(0,ENERGY_CAPACITY,90),0);
  assert.equal(exert(100,ENERGY_CAPACITY*10,99),0);
  assert.equal(energyPercent(-1),0);
  assert.equal(energyPercent(101),100);
  assert.equal(exert(54.5,0,80),54.5);
  assert.equal(recover(54.5,0),54.5);
  assert.ok(exert(75,5,98)>exert(75,5,65));
  assert.ok(exert(75,5,98)<75);
  near(exert(exert(75,2,90),3,90),exert(75,5,90));
});

test('the largest effort in each phase wins in either order, including partial efforts',()=>{
  for(const phase of [
    ['advance','sprint'],['cut','roll','offball','pop'],['screen','handoff'],
    ['shot','inside','drive','post'],['trail','guard','close','rotate','trap','press'],
    ['crash','pursue','boxOut','freeThrow']
  ]){
    const costs=phase.map(action=>cost(0,0,action));
    assert.ok(costs.every(c=>c>0));
    for(const order of [phase,[...phase].reverse()]){
      const energy=fresh(),charge=liveEffort(teams,energy);
      for(const action of order)charge(0,0,action,.5);
      near(100-energy[0][0],Math.max(...costs)/2);
      for(const action of [...order,...order])charge(0,0,action);
      near(100-energy[0][0],Math.max(...costs));
    }
  }
});

test('different phases, players, teams and successive live sequences have independent charges',()=>{
  const energy=fresh(),charge=liveEffort(teams,energy);
  const roles=['screen','roll','inside','crash'];
  for(const action of roles)charge(0,4,action);
  const combined=roles.reduce((sum,action)=>sum+cost(0,4,action),0);
  near(100-energy[0][4],combined);
  charge(0,3,'screen');
  charge(1,4,'screen');
  near(100-energy[0][3],cost(0,3,'screen'));
  near(100-energy[1][4],cost(1,4,'screen'));
  assert.equal(energy[1][3],100);
  liveEffort(teams,energy)(0,4,'screen');
  near(100-energy[0][4],combined+cost(0,4,'screen'));
});

test('an actual roll finish charges all three phases and overlapping press or trap work only once',()=>{
  for(const defense of ['press','double']){
    const p=plans(defense);
    let covered=false;
    for(let i=1;i<=512&&!covered;i++){
      const s=engine.make(seed(i)),r=engine.play(s,p,false),[e]=r.events;
      // A single half-court make leaves no rebound or other effort after release.
      if(r.events.length!==1||e.event!=='shot'||!e.made||e.trans||e.response!==defense||
         e.p!==e.screener||e.passRoute!=='顺下接球'||e.contest==='空位')continue;
      const elapsed=r.start-r.clock;
      const base=(t,j)=>exert(100,elapsed/60*ENERGY_RATES.courtPerMinute,teams[t][j].stam);
      const finisher=p[0].lineup.indexOf(e.p);
      const total=['screen','roll','inside'].reduce((sum,action)=>sum+cost(0,finisher,action),0);
      near(base(0,finisher)-s.energy[0][finisher],total);
      for(const [j,id] of p[1].lineup.entries()){
        const duties=[];
        if(defense==='press')duties.push('press');
        if(id===e.trapDef||id===e.helper)duties.push('trap');
        if(p[0].lineup[j]===e.handler)duties.push('guard');
        if(id===e.rotator)duties.push('rotate');
        if(id===e.def)duties.push('close');
        near(base(1,j)-s.energy[1][j],Math.max(0,...duties.map(a=>cost(1,j,a))));
      }
      engine.validate(s);
      covered=true;
    }
    assert.ok(covered,'Expected a contested roll finish against '+defense);
  }
});

test('unsuccessful offensive rebound pursuits still cost effort, without charging the entire lineup',()=>{
  const crash=plans('stay','crash'),retreat=plans('stay','retreat');
  for(let i=1;i<=256;i++){
    const a=engine.make(seed(i)),b=engine.make(seed(i));
    const x=engine.play(a,crash,false),y=engine.play(b,retreat,false);
    if(x.events[0].event!=='shot'||x.events[1]?.event!=='drb'||y.events[1]?.event!=='drb')continue;
    assert.deepEqual(x.events[0],y.events[0]);
    const workers=[];
    for(const [j,level] of a.energy[0].entries()){
      if(level===b.energy[0][j])continue;
      workers.push(j);
      near(b.energy[0][j]-level,cost(0,j,'crash'));
    }
    assert.ok(workers.length>0&&workers.length<5);
    assert.deepEqual(a.energy[1],b.energy[1]);
    return;
  }
  assert.fail('No matched defensive rebound');
});

test('exhausted five-player teams finish a full game and repeated work never creates negative balances',()=>{
  const five=teams.map(team=>team.slice(0,5)),g=createEngine(five);
  const s=g.start(g.make(seed(7),levels(five,(t,i)=>i===0?0:.001)));
  const p=plans('press','crash');
  do{
    const opening=structuredClone(s.energy);
    while(s.clock>0){
      const before=s.clock;
      const prior=structuredClone(s.energy);
      g.play(s,p,false);
      assert.ok(s.clock<before);
      assert.ok(s.energy.flat().every(x=>Number.isFinite(x)&&x>=0&&x<=100));
      for(const t of [0,1])for(let i=0;i<5;i++)assert.ok(s.energy[t][i]<=prior[t][i]);
    }
    g.validate(s);
    if(s.q===1)assert.ok(s.energy.flat().every(x=>x===0),'No minimum stamina floor on the court');
    else for(const t of [0,1])for(let i=0;i<5;i++)assert.ok(s.energy[t][i]<opening[t][i]);
  }while(g.advance(s));
  assert.ok(s.q>=4);
  const energy=fresh();
  for(let i=0;i<10000;i++)liveEffort(teams,energy)(0,0,'drive');
  assert.equal(energy[0][0],0);
  assert.ok(recover(energy[0][0],ENERGY_RATES.period)>0);
});

test('only accepted consecutive timeouts restore both benches and starters, capped at full energy',()=>{
  const s=engine.make(seed(91),levels(teams,(t,i)=>i===0?0:i===9?99.999:50+t));
  const initial=structuredClone(s.energy);
  for(const t of [0,1]){
    for(let n=0;n<7;n++){
      const expected=s.energy.map(team=>team.map(value=>recover(value,ENERGY_RATES.timeout)));
      assert.equal(engine.timeout(s,t,'rest'),true);
      assert.deepEqual(s.energy,expected);
    }
    const before=structuredClone(s);
    assert.equal(engine.timeout(s,t,'over cap'),false);
    assert.deepEqual(s,before);
  }
  for(const [t,row] of s.energy.entries()){
    assert.ok(row[0]>initial[t][0]&&row[5]>initial[t][5]);
    assert.ok(row[9]>initial[t][9]&&row[9]<=100);
    near(row[9],recover(initial[t][9],14*ENERGY_RATES.timeout));
  }
  assert.ok(s.seconds.flat().every(seconds=>seconds===0));
  engine.validate(s);
});
