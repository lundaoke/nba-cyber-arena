import test from 'node:test';
import assert from 'node:assert/strict';
import {mechanismRosters} from '../test-support/mechanism-rosters.mjs';
import {createEngine,playerSize} from '../src/engine.mjs';
import {readCourt,passingWindow} from '../src/spatial-reads.mjs';
import {pressureRead} from '../src/core-tactics.mjs';
import {callPlay} from '../src/playbook.mjs';
import {defenseMemory,observeDefense,adjustPlan} from '../src/defense-response.mjs';

const teams=mechanismRosters().map(line=>line.slice(0,5));
const cards=teams.flat(),wing=cards[1].n;
function court(){
 const plans=teams.map(team=>({lineup:team.map(p=>p.n),handler:team[0].n,playerTactics:{},
   pace:0,crash:'balanced',emphasis:'balanced',defense:'stay',playFocus:'offball'}));
 const g=createEngine(teams,{}, {simulation:'spatial',halfCourt:true});
 const w=g.begin(g.make(42),plans,false);
 const points=[[19.2,7],[24.5,.7],[21.1,13.15],[25,14.2],[25.9,8.8],
  [21.4,7.1],[22,3.3],[22,12.9],[25,13.4],[25.6,9.45]];
 for(const [i,[x,y]] of points.entries())Object.assign(w.players[i],{x,y,vx:0,vy:0,action:'space'});
 Object.assign(w,{handler:1,partner:1,passes:1,phase:'read',lastPass:{from:2,to:1,window:'clear',at:0}});
 Object.assign(w.ball,{owner:1,x:w.players[1].x,y:w.players[1].y});
 return w;
}
function sample(w){
 const tally={shoot:0,pass:0,guard:0,drive:0,reset:0};
 for(let i=0;i<512;i++){
  let x=Math.imul(i+1,0x9e3779b9)>>>0;
  const result=readCourt(w,cards,{size:playerSize},()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)/4294967296});
  tally[result.kind]++;
  if(result.kind==='pass'&&result.i===0)tally.guard++;
 }
 return tally;
}

test('an open catch stays valuable, even without priority or after several prior passes',()=>{
 const w=court(),open=sample(w);
 assert.ok(open.shoot>open.pass,JSON.stringify(open));
 w.partner=3;
 w.plans[0].playerTactics[wing]={usage:'high',role:'balanced'};
 assert.deepEqual(sample(w),open);
 w.passes=4;
 assert.deepEqual(sample(w),open);
 Object.assign(w.players[6],{x:24.95,y:1.3});
 Object.assign(w.players[9],{x:25.45,y:.75});
 const closed=sample(w);
 assert.ok(closed.guard>open.guard&&closed.pass>closed.shoot,JSON.stringify({open,closed}));
 Object.assign(w.players[5],{x:21.85,y:3.85});
 assert.ok(sample(w).guard<closed.guard);
 w.shotClock=1.1;
 assert.equal(sample(w).shoot,512);
});

test('the only close defender can be a replacement without creating the extra trap cost',()=>{
 const w=court(),pass=()=>passingWindow(w,cards,0,playerSize);
 Object.assign(w.players[6],{x:24.95,y:1.3});
 const single=pass();
 w.helper=6;
 assert.deepEqual(pass(),single);
 Object.assign(w.players[9],{x:25.45,y:.75});
 const double=pass();
 w.helper=-1;
 assert.ok(double.risk>pass().risk);
});

test('a caller changes a denied route within the authorized book, never on one miss or a rebound',()=>{
 const call={event:'call',calledPartner:wing,action:'offball'};
 const broken={event:'brokenScreen'},tight={event:'catch',p:wing,defenderDistance:.85};
 const denial=pressureRead([call,broken,tight,{event:'double',p:wing}]);
 assert.deepEqual(denial,{target:wing,route:'wing'});
 assert.deepEqual(pressureRead([call,broken,tight,{event:'shot',p:wing,contest:'空位',made:false}]),{});
 assert.deepEqual(pressureRead([call,broken,{event:'orb'},tight]),{});
 const slots=[0,1,2,3,4],inputs={book:['offball','roll'],attack:teams[0],defense:teams[1],
  active:slots,opposing:slots,energy:slots.map(()=>100),map:slots,hi:0,scheme:'stay',emphasis:'perimeter',focus:'offball',
  playerTactics:{[wing]:{usage:'high'}}};
 const prior=callPlay(inputs);
 assert.equal(prior.action,'offball');
 assert.equal(prior.partner,1);
 assert.deepEqual(callPlay({...inputs,pressure:[denial]}),prior);
 const solved=callPlay({...inputs,pressure:[denial,denial,denial]});
 assert.ok(solved.action!=='offball'||solved.partner!==1,JSON.stringify({prior,solved}));
 assert.ok(inputs.book.includes(solved.action));
 assert.equal(callPlay({...inputs,book:['offball'],pressure:[denial,denial]}),undefined);
});

test('perimeter AI reads shooter space once per possession, switches before trapping and releases a stale trap',()=>{
 const open={event:'catch',p:wing,arcCatch:true,defenderDistance:2.2,shotClock:7};
 const three={event:'shot',p:wing,type:'三分',contest:'强扰',made:false};
 const respond=(m,events,dead=true)=>observeDefense(m,{events},dead,teams[0]);
 for(const [level,alert] of [['hard',2],['normal',3],['easy',4]]){
  const m=defenseMemory(level);
  for(let n=0;n<8;n++)respond(m,[three,{...three,made:true,trans:true},{...open,shotClock:1}]);
  assert.equal(m.stage,'base');
  for(let n=1;n<=alert;n++){
   respond(m,[open,open]);
   assert.equal(m.stage,n<alert?'base':'switchAll');
  }
  respond(m,[open]);
  assert.equal(m.stage,'switchAll');
  respond(m,[{...three,made:true}],false);
  assert.equal(m.stage,'switchAll');
  respond(m,[{...three,made:true}]);
  assert.equal(m.stage,'double');
  assert.equal(adjustPlan({defense:'stay'},m,[wing]).doubleTarget,wing);
  const explicit={defense:'double',doubleTarget:cards[4].n};
  assert.equal(adjustPlan(explicit,m,[wing]),explicit);
  for(let n=0;n<7;n++)respond(m,[three]);
  assert.equal(m.stage,'base');
  assert.equal(m.wing,false);
 }
});
