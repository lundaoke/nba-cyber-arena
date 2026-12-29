import test from 'node:test';
import assert from 'node:assert/strict';
import {createEngine,playerSize} from '../src/engine.mjs';
import {initiationWeight} from '../src/playbook.mjs';
import {driveOutlet,pocketOpen,movingFinish,catchWindow,deliveryLoss,setupExchange} from '../src/spatial-reads.mjs';
import {paintEntry,paintThreat,assistCandidate} from '../src/spatial.mjs';
import {spatialEvent} from '../src/spatial-record.mjs';
import {movePlayers} from '../src/spatial-motion.mjs';
import {mechanismRosters} from '../test-support/mechanism-rosters.mjs';

function fixture(){
 const teams=mechanismRosters().map(row=>row.slice(0,5));
 const plans=teams.map(team=>({lineup:team.map(a=>a.n),handler:team[0].n,secondary:team[2].n,
  defense:'stay',playFocus:'roll',pace:0,crash:'balanced',emphasis:'balanced'}));
 const g=createEngine(teams,{}, {simulation:'spatial',halfCourt:true});
 const s=g.make(42),w=g.begin(s,plans,false);
 const spots=[[22.6,7.6],[24.6,.7],[19.8,13],[24.6,14.5],[25.8,9.2],
  [21.6,8],[25.8,6.9],[20.5,12],[24.6,13],[26.7,9.5]];
 for(const [i,[x,y]] of spots.entries())Object.assign(w.players[i],{x,y,vx:0,vy:0});
 Object.assign(w,{handler:0,phaseAge:.4,phase:'drive',drove:true,
   motion:{h:0,help:{target:0,helper:6,leftOpen:1}}});
 return {w,g,plans,cards:teams.flat()};
}

test('a screener turning the corner offers one early read before the lane closes',()=>{
 const {w}=fixture();
 Object.assign(w,{phase:'read',handler:0,partner:4,screened:true,drove:false});
 Object.assign(w.players[0],{x:20,y:6.5});
 Object.assign(w.players[5],{x:21.6,y:9});
 Object.assign(w.players[4],{x:22,y:7.5,vx:4,action:'roll'});
 assert.ok(pocketOpen(w));
 const open={range:4.4,gap:1.8,laneGap:1.2};
 assert.ok(movingFinish(w,4,open)>0);
 assert.equal(movingFinish(w,4,{...open,laneGap:.15}),0);
 for(const change of [{passes:1},{screened:false},{phaseAge:.1},{reset:true},{phaseAge:1.2}])
  assert.equal(pocketOpen({...w,...change}),false);
 Object.assign(w.players[5],{x:21,y:7});
 assert.equal(pocketOpen(w),false);
 w.players[4].vx=-4;
 assert.equal(movingFinish(w,4,open),0);
});

test('a rotating helper can expose a shooter, but a real closeout or a blocked lane cancels the read',()=>{
 const {w,cards}=fixture();
 const look=()=>driveOutlet(w,cards,playerSize);
 const open=look();
 assert.equal(open.i,1);
 assert.ok(open.chance>0&&open.chance<1);
 w.kickRead=true;assert.equal(look(),null);w.kickRead=false;
 w.shotClock=.7;assert.equal(look(),null);w.shotClock=5;
 Object.assign(w.players[7],{x:24,y:1.5});
 assert.equal(look(),null);
 Object.assign(w.players[7],{x:23.6,y:4.15});
 assert.equal(look(),null);
 assert.ok(deliveryLoss(open.path,{laneGap:.3})>deliveryLoss(open.path,{laneGap:1.8}));
});

test('receiver readiness controls the release window without relaxing assist rules',()=>{
 const {cards}=fixture(),look={gap:2,range:7.4,k:2};
 const open=catchWindow(cards[1],look,'space',true);
 assert.ok(open.wait<catchWindow(cards[1],look,'space',false).wait);
 assert.ok(open.wait<catchWindow(cards[1],{...look,gap:.8},'space',true).wait);
 const cut={gap:1.3,range:3.5,k:1};
 assert.ok(catchWindow(cards[4],cut,'roll',true).continuation);
 assert.ok(!catchWindow(cards[4],cut,'roll',false).continuation);
 const w={tick:52,handler:4,ball:{x:25.9,y:8},lastPass:{from:0,to:4,at:45,
   continuation:true,catchSpot:{x:24,y:8}}};
 assert.equal(assistCandidate(w,1.5),0);
 w.lastPass.catchSpot.x=21;
 assert.equal(assistCandidate(w,1.5),null);
});

test('a designated screen receiver remains an emergency initiator without taking the primary duty',()=>{
 const {plans:[plan],cards}=fixture(),p=cards[2];
 const weight=()=>initiationWeight(p,plan,2,95,true,'spatial');
 const normal=weight();
 plan.playerTactics={[p.n]:{role:'roller',usage:'high'}};
 assert.ok(weight()>0&&weight()<normal);
 plan.handler=p.n;
 assert.ok(weight()>normal);
});

test('a set-up transfer requires an available creator, time, a safe route and a compatible assignment',()=>{
 const {w,cards}=fixture(),plan=w.plans[0];
 Object.assign(w,{phase:'set',phaseAge:1,drove:false,partner:4,handler:0});
 Object.assign(w.players[0],{x:21.6,y:7.6});
 plan.handler=cards[1].n;
 plan.playerTactics={[plan.handler]:{role:'organize',usage:'high'}};
 const read=changes=>setupExchange({...w,...changes},cards,playerSize);
 assert.equal(read().i,1);
 for(const patch of [{partner:1},{handler:1},{transition:true},{relayed:true},{boards:1},{passes:1},
   {phase:'drive'},{phaseAge:.9},{clock:8},{shotClock:5}]){
  assert.equal(read(patch),null);
 }
 w.form[1]=20;
 assert.equal(read(),null);
 w.form[1]=100;
 Object.assign(w.players[6],{x:23.1,y:4.15});
 assert.equal(read(),null);
});

test('a genuine set-up pass consumes time, survives a save, and never credits the carrier for a subsequent play',()=>{
 const teams=mechanismRosters(),g=createEngine(teams,{}, {simulation:'spatial'});
 const plans=teams.map(team=>({lineup:team.slice(0,5).map(a=>a.n),handler:team[0].n,
  playerTactics:{[team[0].n]:{role:'organize',usage:'high',playbook:['roll','offball']}},
  defense:'stay',playFocus:'roll',pace:0,crash:'balanced',emphasis:'balanced'}));
 for(let i=1;i<=100;i++){
  const s=g.make(Math.imul(i,0x9e3779b9)>>>0);
  while(s.clock>0){
   const {record,events}=g.step(s,plans);
   if(record)break;
   const pass=events.find(e=>e.earlyRead==='setup');
   if(!pass)continue;
   assert.equal(spatialEvent(pass).earlyRead,'setup');
   const saved=g.restore(JSON.parse(JSON.stringify(g.snapshot(s))));
   const end=g.play(s,plans);
   assert.deepEqual(g.play(saved,plans),end);
   const after=end.events.slice(end.events.indexOf(pass)+1);
   const caught=after.find(e=>e.event==='catch');
   if(!caught)break;
   const call=after.find(e=>e.event==='call');
   assert.equal(call.p,plans[0].handler);
   assert.ok(caught.tick>pass.tick&&call.tick===caught.tick&&call.shotClock<pass.shotClock);
   assert.equal(end.events.filter(e=>e.earlyRead==='setup').length,1);
   const next=after.find(e=>['pass','shot'].includes(e.event));
   if(next?.event==='shot')assert.equal(next.assist,undefined);
   g.validate(s);return;
  }
 }
 assert.fail('no completed set-up pass observed');
});

test('paint protection responds to repeated penetration, never points or a rebound sequence',()=>{
 const {g,plans,cards}=fixture(),id=cards[0].n;
 const drive=[{event:'drive',p:id},{event:'release',p:id,x:25.9,y:7.6}];
 const shot={event:'shot',p:id};
 for(const made of [false,true])assert.equal(paintEntry([...drive,{...shot,made}],1),id);
 assert.equal(paintEntry([{event:'orb'},...drive],1),null);
 assert.equal(paintEntry(drive,-1),null);
 assert.equal(paintEntry([drive[0],{event:'pass',p:id,x:25.9,y:7.6}],1),id);
 const check=entries=>{
  const s=g.make(42);s.spatial.recentPaint=[entries,[]];
  const w=g.begin(s,plans,false);
  w.handler=w.ball.owner=0;w.partner=w.screener=1;w.phase='set';
  movePlayers(w,cards,playerSize);
  return w;
 };
 const normal=check([id]),loaded=check([id,null,id]),j=loaded.motion.lowMan;
 assert.equal(paintThreat([id,id,null],loaded.players,0),0);
 assert.equal(paintThreat([id,id,null,null],loaded.players,0),-1);
 assert.equal(paintThreat([id,id],loaded.players,1),-1);
 assert.equal(paintThreat(['sub','sub'],loaded.players,0),-1);
 assert.equal(normal.motion.lowMan,undefined);
 assert.ok(j>=5&&j<10);
 assert.deepEqual(normal.map,loaded.map);
 assert.equal(loaded.helper,-1);
 assert.ok(Math.abs(loaded.players[j].ty-7.62)<Math.abs(normal.players[j].ty-7.62));
 const other=cards[2].n,denied=check([other,other]);
 assert.equal(denied.players[7].action,'deny');
 assert.notEqual(normal.players[7].action,'deny');
});
