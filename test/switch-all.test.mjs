import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/engine.mjs';
import { mechanismRosters } from '../test-support/mechanism-rosters.mjs';

const teams=mechanismRosters(),G=createEngine(teams);
// Mix starters and reserves so a lineup slot cannot stand in for a roster index.
const offense=[5,1,7,3,9].map(i=>teams[0][i].n);
const defense=[0,6,2,8,4].map(i=>teams[1][i].n);
const assignments=[2,4,1,0,3];
const matchups=Object.fromEntries(offense.map((id,i)=>[id,defense[assignments[i]]]));
function plans(coverage){
 const common={pace:0,emphasis:'balanced',crash:'crash'};
 return [{...common,lineup:offense,defense:'stay'},{...common,lineup:defense,defense:coverage,matchups}];
}

test('only switchAll trades off-ball assignments, leaving the ball defender in place',()=>{
 const s=G.make(17),ctx={vision:90,space:2,forced:false,trans:false,mo:0};
 for(const coverage of ['switch','switchAll']){
  const p=plans(coverage),act=G.lineup(s,p),map=G.matchups(act,0,p);
  for(const action of ['roll','pop','handoff','offball','post','isolation','transition']){
   const rows=G.opportunities(act,0,act[0][0],map,p,ctx,action,act[0][1],1,coverage,s.energy);
   const actual=act[0].map(i=>{
    const defenders=new Set(rows.filter(r=>r.i===i).map(r=>r.j));
    assert.equal(defenders.size,1);
    return act[1].indexOf([...defenders][0]);
   });
   assert.equal(new Set(actual).size,5);
   const expected=[...assignments];
   if(['roll','pop','handoff'].includes(action))[expected[0],expected[1]]=[expected[1],expected[0]];
   // The center screens for the runner, while the point guard holds the ball.
   if(action==='offball'&&coverage==='switchAll')[expected[4],expected[1]]=[expected[1],expected[4]];
   assert.deepEqual(actual,expected,coverage+' '+action);
   assert.deepEqual(map,assignments,'reading opportunities must not mutate the starting assignments');
  }
 }
});

test('off-ball decisions report the actual screen defenders and use the same map for the shot',()=>{
 for(const coverage of ['switch','switchAll']){
  const p=plans(coverage),s=G.make(371),act=G.lineup(s,p),map=G.matchups(act,0,p);
  let q;
  for(let n=0;n<100&&q?.action!=='offball';n++)q=G.decide(s,act,0,act[0][0],map,p,false,false,false);
  assert.equal(q.action,'offball');
  const runner=offense.indexOf(q.partner),screen=runner===4?3:4;
  const expected=[...assignments];
  if(coverage==='switchAll'){
   assert.equal(q.response,'switchAll');
   assert.equal(q.details.switchFrom,matchups[offense[screen]]);
   assert.equal(q.details.switchTo,matchups[q.partner]);
   [expected[runner],expected[screen]]=[expected[screen],expected[runner]];
  }else{
   assert.equal(q.response,'stay');
   assert.equal(q.details.switchFrom,undefined);
   assert.equal(q.details.switchTo,undefined);
  }
  assert.deepEqual(q.nextMap,expected);
  assert.equal(q.j,act[1][expected[act[0].indexOf(q.i)]]);
 }
});

// A switch is its own inverse. Undo any switch on the next shot to observe
// which defender started the action, including when a second screen occurs.
function swap(id,{switchFrom:a,switchTo:b}){
 return id===a?b:id===b?a:id;
}

for(const coverage of ['switch','switchAll']){
 const behavior=coverage==='switchAll'?'retains':'resets';
 test(coverage+' '+behavior+' assignments after a live offensive rebound and resets them on a new possession',()=>{
  const p=plans(coverage);
  let board=false,reset=false;
  for(let n=1;n<=512&&!(board&&reset);n++){
   const seed=Math.imul(n,0x9e3779b9)>>>0,s=G.make(seed);
   const first=G.play(s,p),[shot,reb,next]=first.events;
   if(shot.event!=='shot'||shot.foul||shot.response!==coverage)continue;
   assert.ok(defense.includes(shot.switchFrom)&&defense.includes(shot.switchTo));
   assert.notEqual(shot.switchFrom,shot.switchTo);
   assert.equal(shot.def,swap(matchups[shot.p],shot));
   if(reb?.event==='orb'&&next?.event==='shot'){
    const original=matchups[next.p],switched=swap(original,shot);
    if(original===switched)continue; // only a participant can distinguish the two maps
    assert.equal(swap(next.def,next),coverage==='switchAll'?switched:original,'live rebound');
    assert.deepEqual(G.play(G.make(seed),p),first,'repeated seed must replay the switches and rebound');
    board=true;
   }else if(shot.made||reb?.event==='drb'){
    G.play(s,p); // opponent possession
    const fresh=G.play(s,p).events[0];
    if(fresh.event!=='shot'||swap(matchups[fresh.p],shot)===matchups[fresh.p])continue;
    assert.equal(swap(fresh.def,fresh),matchups[fresh.p],'next possession restores coach matchups');
    reset=true;
   }
  }
  assert.ok(board,'must exercise a switched participant after a live offensive rebound');
  assert.ok(reset,'must exercise a previously switched participant on the next possession');
 });
}
