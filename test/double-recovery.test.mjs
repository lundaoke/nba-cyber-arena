import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/engine.mjs';
import { mechanismRosters } from '../test-support/mechanism-rosters.mjs';

const teams=mechanismRosters();
const seed=i=>(Math.imul(i+1,0x9e3779b9)+42133791)>>>0||1;
const starters=[0,1,2,3,4];

function setup(playFocus,target,attack=starters,defense=starters,map=starters){
  const plans=teams.map((team,t)=>({
    lineup:(t?defense:attack).map(i=>team[i].n),pace:0,emphasis:'balanced',
    crash:'balanced',playFocus,defense:t?'double':'stay'
  }));
  plans[1].doubleTarget=plans[0].lineup[target];
  if(map!==starters)plans[1].matchups=Object.fromEntries(
    plans[0].lineup.map((name,i)=>[name,plans[1].lineup[map[i]]]));
  return {plans,map};
}

// Count every event in the possession, including follow-ups after an offensive
// rebound. A team total alone cannot detect charging a foul to the wrong player.
function checkBox(s,events,disqualified){
  for(const [i,d] of s.stats[1].entries()){
    const fouls=events.filter(e=>e.event==='foul'&&e.p===d.n||e.event==='shot'&&e.foul&&e.def===d.n);
    assert.equal(d.pf-(disqualified===i?6:0),fouls.length,d.n+' personal fouls');
    assert.equal(d.blk,events.filter(e=>e.block&&e.blocker===d.n).length,d.n+' blocks');
  }
  for(const a of s.stats[0]){
    assert.equal(a.blocked,events.filter(e=>e.block&&e.p===a.n).length);
    assert.equal(a.pf,events.filter(e=>e.event==='offfoul'&&e.p===a.n).length);
  }
  assert.equal(s.qf[1],events.filter(e=>e.event==='foul'||e.event==='shot'&&e.foul).length);
}

function checkOutlet(e,assignments,defense){
  assert.equal(e.receiver,e.p);
  assert.equal(e.handler,e.doubleTarget);
  assert.equal(e.trapDef,assignments[e.doubleTarget]);
  assert.equal(e.helper,assignments[e.p]);
  assert.equal(e.nominalDef,e.helper);
  assert.notEqual(e.trapDef,e.helper);
  if(e.recovery!=='return'){
    assert.ok(defense.includes(e.rotationAttempt));
    assert.notEqual(e.rotationAttempt,e.helper);
    assert.notEqual(e.rotationAttempt,e.trapDef);
  }
  if(e.recovery==='uncovered'){
    assert.equal(e.event,'shot');
    assert.equal(e.def,null);
    assert.equal(e.actualMatchup,null);
    assert.equal(e.rotator,undefined);
    assert.equal(e.contest,'空位');
    assert.equal(e.blockP,0);
    assert.equal(e.block,false);
    assert.equal(e.foul,false);
    assert.equal(e.trace[5],'无人到位');
  }else{
    assert.ok(defense.includes(e.def));
    if(e.recovery==='return')assert.equal(e.def,e.helper);
    else{
      assert.equal(e.recovery,'rotate');
      assert.equal(e.def,e.rotator);
      assert.equal(e.rotator,e.rotationAttempt);
    }
    assert.equal(e.trace[5],'对位:'+e.def);
  }
  if(e.block)assert.equal(e.blocker,e.def);
  else assert.equal(Object.hasOwn(e,'blocker'),false);
}

test('issue #1: on-ball and catch doubles resolve a single real closeout before foul and block attribution',()=>{
  const normal=createEngine(teams),strict=createEngine(teams,{strictInitiation:true});
  const direct=setup('roll',0);
  const original=()=>normal.play(normal.make(3471123474),direct.plans);
  const example=original();
  assert.deepEqual(example,original(),'original issue seed must replay deterministically');
  const release=example.events.find(e=>e.event==='shot'&&e.response==='double'&&e.p===e.leftOpen);
  assert.ok(release,'original issue must exercise the vacated matchup');
  const [offense,defenders]=example.lineup;
  checkOutlet(release,Object.fromEntries(offense.map((name,k)=>[name,defenders[k]])),defenders);
  const scenarios=[
    {...direct,G:normal,count:800},
    {...setup('post',4,[5,1,7,3,9],[5,6,7,8,9],[4,1,2,3,0]),G:strict,count:600},
    // The unavailable defender's replacement takes the only remaining assignment.
    {...setup('offball',2,[5,1,7,3,9],[0,6,2,8,4],[2,4,1,0,3]),G:strict,count:500,disqualified:8}
  ];
  const directStates=new Set(),relayStates=new Set(),types=new Set(),calls=new Set();
  let blocked=false,substitute=false,weakSide=false;
  for(const {G,plans,map,count,disqualified} of scenarios){
    for(let i=0;i<count;i++){
      const s=G.make(seed(i));
      if(disqualified!==undefined)Object.assign(s.stats[1][disqualified],{pf:6,disqOrder:++s.foulSerial});
      const r=G.play(s,plans);
      G.validate(s);
      const [attack,defense]=r.lineup;
      const assignments=Object.fromEntries(attack.map((name,k)=>[name,defense[map[k]]]));
      for(const [index,e] of r.events.entries()){
        if(e.response!=='double'||e.p!==e.leftOpen||!['shot','offfoul'].includes(e.event))continue;
        checkOutlet(e,assignments,defense);
        // No additional elapsed time after the last attempt: the defender's
        // remaining energy must reproduce the recorded single block chance.
        if(e.event==='shot'&&e.def&&!r.events.slice(index+1).some(x=>x.event==='orb')){
          const shooter=teams[0].find(a=>a.n===e.p),j=teams[1].findIndex(d=>d.n===e.def);
          const sub=G.subNames.indexOf(e.subtype),contest=['空位','轻扰','强扰'].indexOf(e.contest);
          assert.equal(e.blockP,G.blockChance(shooter,teams[1][j],sub,contest,s.energy[1][j]));
        }
        (e.entryHandler?relayStates:directStates).add(e.recovery);
        if(e.event==='shot')types.add(e.type);
        if(e.foul)calls.add(e.recovery);
        if(e.block)blocked=true;
        if(e.entryHandler&&e.passRoute==='分球外线')weakSide=true;
        if(disqualified!==undefined){
          assert.ok(!defense.includes(teams[1][disqualified].n));
          if(e.helper===teams[1][3].n)substitute=true;
        }
      }
      checkBox(s,r.events,disqualified);
    }
  }
  const outcomes=new Set(['return','rotate','uncovered']);
  assert.deepEqual(directStates,outcomes);
  assert.deepEqual(relayStates,outcomes);
  assert.deepEqual(types,new Set(['突破/篮下','中距离','三分','低位']));
  assert.deepEqual(calls,new Set(['return','rotate']),'actual closeouts must still allow shooting fouls');
  assert.ok(blocked,'a recovered defender must be able to block');
  assert.ok(substitute,'the replacement for a fouled-out player must be able to help');
  assert.ok(weakSide,'exercise a kick-out after a double on the catch');
});

test('a drive after a double can draw an offensive foul only against a real closeout',()=>{
  const G=createEngine(teams,{strictInitiation:true,defensiveContact:'strict'});
  const {plans}=setup('roll',0),[attack,defense]=plans.map(p=>p.lineup);
  plans[0].emphasis='rim';
  plans[0].playerTactics={[attack[4]]:{role:'spacer',usage:'high'}};
  const assignments=Object.fromEntries(attack.map((name,k)=>[name,defense[k]]));
  for(let i=0;i<4000;i++){
    const s=G.make(seed(i)),r=G.play(s,plans);
    const e=r.events.find(x=>x.event==='offfoul'&&x.response==='double'&&x.p===x.leftOpen);
    if(!e)continue;
    G.validate(s);
    checkOutlet(e,assignments,defense);
    checkBox(s,r.events);
    assert.equal(e.initiation,'offensive');
    assert.equal(s.stats[0].find(a=>a.n===e.p).to,1);
    return;
  }
  assert.fail('no offensive foul on a recovered outlet');
});
