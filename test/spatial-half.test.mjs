import test from 'node:test';
import assert from 'node:assert/strict';
import {mechanismRosters} from '../test-support/mechanism-rosters.mjs';
import {createEngine} from '../src/engine.mjs';
import {measure,lane} from '../src/spatial-geometry.mjs';
import {passingWindow} from '../src/spatial-reads.mjs';

const teams=mechanismRosters();
const G=createEngine(teams,undefined,{simulation:'spatial',halfCourt:true});
const plans=teams.map((a,t)=>({lineup:a.slice(0,5).map(p=>p.n),pace:0,crash:'balanced',
  defense:t?'switch':'stay',emphasis:'balanced',playFocus:'roll'}));
const cards=teams.flatMap(a=>a.slice(0,5));
const size=a=>Math.max(...a.pos);
function first(phase){
 for(let i=1;i<=100;i++){
  const s=G.make(Math.imul(i,0x9e3779b9)>>>0);
  for(let n=0;n<250;n++){
   const x=G.step(s,plans);G.validate(s);
   if(s.spatial.world?.phase===phase)return s;
   if(x.record)break;
  }
 }
 assert.fail('No '+phase+' observed');
}
test('defender in a finite lane raises pass risk, while a closeout changes the actual shot',()=>{
 const w=G.begin(G.make(42),plans);
 const i=w.handler,target=i===1?2:1;
 Object.assign(w.players[i],{x:19,y:4});
 Object.assign(w.players[target],{x:25,y:4});
 for(const [n,p] of w.players.slice(5).entries())Object.assign(p,{x:20+n,y:11});
 const open=passingWindow(w,cards,target,size);
 const view=measure(w,target,cards,size);
 Object.assign(w.players[7],{x:22,y:4});
 const denied=passingWindow(w,cards,target,size);
 assert.equal(lane(w,w.players[i],w.players[target]).defender,7);
 assert.ok(denied.risk>open.risk&&denied.clearance<open.clearance);
 Object.assign(w.players[8],{x:25.5,y:4});
 assert.ok(measure(w,target,cards,size).contest>view.contest);
});
test('a release contains no result, shots and scores post exactly once after flight',()=>{
 const s=first('shoot'),w=s.spatial.world;
 assert.equal(w.ball.owner,-1);assert.equal(w.ball.kind,'shot');
 for(const field of ['made','roll','points','block'])assert.ok(!Object.hasOwn(w.shot,field));
 assert.equal(s.stats.flat().reduce((n,p)=>n+p.fga,0),0);
 assert.deepEqual(s.score,[0,0]);
 const shot=w.shot,release=w.tick;
 const a=G.restore(JSON.parse(JSON.stringify(G.snapshot(s))));
 const end=G.play(s,plans);
 assert.deepEqual(G.play(a,plans),end);
 const outcome=end.events.find(e=>e.event==='shot');
 assert.ok(outcome&&outcome.tick>release);
 if(!outcome.block)assert.equal(outcome.z,3.05);
 assert.ok(shot.fields.p===outcome.p);
 assert.equal(s.poss[0],1);
 assert.equal(s.stats.flat().reduce((n,p)=>n+p.fga,0),end.events.filter(e=>e.event==='shot'&&(!e.foul||e.made)).length);
 G.validate(s);
});
test('pass and moving defenders survive a mid-flight JSON snapshot',()=>{
 const s=first('pass');
 const a=G.restore(JSON.parse(JSON.stringify(G.snapshot(s))));
 const saved=G.current(s);
 saved.players[0].x=-999;
 assert.ok(G.current(s).players[0].x>=0);
 const end=G.play(s,plans);
 assert.deepEqual(G.play(a,plans),end);
 assert.deepEqual(a.score,s.score);
 assert.deepEqual(a.stats,s.stats);
 assert.ok(end.events.some(e=>e.event==='catch'||e.event==='to'||e.event==='violation'));
});
test('physical closeout changes the release before any made/miss roll',()=>{
 function shoot(gap){
  const s=G.make(121),w=G.begin(s,plans),h=w.players[w.handler];
  Object.assign(h,{x:19.4,y:7.6});
  for(const [n,d] of w.players.slice(5).entries())Object.assign(d,{x:25,y:2+n*2});
  Object.assign(w.players[5],{x:h.x+gap,y:h.y});
  w.shotClock=.4;
  G.step(s,plans);
  return w.shot;
 }
 const near=shoot(.72),far=shoot(3);
 assert.ok(near.fields.defenderDistance<far.fields.defenderDistance);
 assert.equal(near.fields.contest,'强扰');assert.equal(far.fields.contest,'空位');
 assert.ok(near.prob<far.prob&&near.blockP>far.blockP);
});
