import test from 'node:test';
import assert from 'node:assert/strict';
import {createEngine,playerSize,MODEL_VERSION} from '../src/engine.mjs';
import {assistCandidate,interceptionWindow} from '../src/spatial.mjs';
import {measure} from '../src/spatial-geometry.mjs';
import {driveRead,readCourt,screenOpening} from '../src/spatial-reads.mjs';
import {movePlayers} from '../src/spatial-motion.mjs';
import {publicView,validatePlan} from '../src/coach.mjs';
import {applyTeamCorePlan} from '../src/team-cores.mjs';
import {initiationWeight} from '../src/playbook.mjs';
import {mechanismRosters} from '../test-support/mechanism-rosters.mjs';
import {auditPossessions} from '../scripts/possession-audit.mjs';

function fixture(){
 const teams=mechanismRosters().map(row=>row.slice(0,5)),cards=teams.flat();
 const plans=teams.map(row=>({lineup:row.map(p=>p.n),pace:0,crash:'balanced',handler:row[2].n,
  secondary:row[0].n,emphasis:'balanced',defense:'stay',playFocus:'roll',playerTactics:{}}));
 const g=createEngine(teams,{}, {simulation:'spatial',halfCourt:true});
 const s=g.make(42),w=g.begin(s,plans,false);
 return {teams,cards,plans,g,s,w};
}

test('only a scoring organizer gets isolation in the autonomous core menu',()=>{
 const {teams,plans,s}=fixture(),v=publicView(s,teams,0,'opening');
 const a=v.ownRoster[2];
 v.teamCores={primary:[a.n],auxiliary:null};
 const decide=()=>validatePlan(applyTeamCorePlan(plans[0],v),v).playerTactics[a.n];
 a.r[0]=96;a.handle=94;a.pass=96;
 assert.ok(decide().playbook.includes('isolation'));
 a.r[0]=77;
 assert.ok(!decide().playbook.includes('isolation'));
});

test('the designated initiator has the same weight at PG and SF',()=>{
 const {cards,plans:[plan]}=fixture();
 for(const mode of ['classic','spatial']){
  const weight=(slot,active=true)=>initiationWeight(cards[2],plan,slot,100,active,mode);
  assert.equal(weight(0),weight(2));
  assert.ok(weight(0,false)>weight(2,false));
  assert.ok(weight(2)>initiationWeight(cards[2],{...plan,handler:cards[1].n},2,100,true,mode));
 }
});

test('a second rim protector and fatigue discourage the same first step',()=>{
 const {w,cards}=fixture();
 const xy=[[20,2],[24,14],[20,7.62],[24,1],[21,13],[18,1],[21,14],[19,8],[18,11],[26,14]];
 xy.forEach(([x,y],i)=>Object.assign(w.players[i],{x,y}));
 Object.assign(w,{handler:2,phase:'read',partner:4,passes:0,action:'isolation'});
 const read=()=>driveRead(w,cards,playerSize,measure(w,2,cards,playerSize));
 const clean=read();
 w.form[2]=32;
 assert.ok(read().attack<clean.attack);
 w.form[2]=100;
 Object.assign(w.players[9],{x:26.5,y:7.62});
 assert.ok(read().cover>clean.cover&&read().attack<clean.attack);
 w.shotClock=1;
 assert.equal(readCourt(w,cards,{size:playerSize},()=>assert.fail()).kind,'shoot');
});

test('an early perimeter read requires a real screen and separation',()=>{
 const {w,cards}=fixture();
 Object.assign(w,{screened:true,handler:0,action:'roll',phaseAge:.2,motion:{h:0}});
 Object.assign(w.players[0],{x:19.4,y:7.62});
 for(const p of w.players.slice(5))p.x=24;
 assert.equal(screenOpening(w,cards),true);
 Object.assign(w.players[6],{x:20,y:7.62});
 assert.equal(screenOpening(w,cards),false);
 w.players[6].x=24;
 for(const change of [{screened:false},{passes:1},{action:'offball'},{reset:true},{phaseAge:.1}])
  assert.equal(screenOpening({...w,...change},cards),false);
});

test('a flight uses the strongest reachable contest, independent of overlapping defenders',()=>{
 const {w,cards}=fixture();
 Object.assign(w.ball,{x:22,y:7,z:1.4});
 w.delivery={risk:.12};
 for(const p of w.players.slice(5))p.x=26;
 const look=()=>interceptionWindow(w,cards,.4);
 assert.equal(look(),null);
 Object.assign(w.players[6],{x:22,y:7.3});
 const close=look();
 assert.equal(close.j,6);
 Object.assign(w.players[5],{x:22,y:6.1});
 assert.deepEqual(look(),close);
 Object.assign(w.players[5],{x:22,y:7});
 assert.equal(look().j,5);
 assert.equal(interceptionWindow(w,cards,.05),null);
 w.ball.z=2.4;
 assert.equal(look(),null);
});

test('interceptions end dead or live, with one loss and only a secured steal',()=>{
 const {g,plans}=fixture();
 const outcomes=new Set();
 let resumed=false;
 for(let i=1;i<=512&&(!resumed||outcomes.size<2);i++){
  const s=g.make(Math.imul(i,0x9e3779b9)>>>0);
  let record;
  do{
   ({record}=g.step(s,plans,false,false,false));
   const w=s.spatial.world;
   if(!resumed&&w?.phase==='pass'&&Number.isFinite(w.delivery.interceptRoll)){
    const saved=g.restore(JSON.parse(JSON.stringify(g.snapshot(s))));
    assert.deepEqual(g.play(saved,plans,false),g.play(s,plans,false));
    assert.deepEqual(saved.stats,s.stats);resumed=true;
    break;
   }
  }while(!record);
  const e=record?.events.at(-1);
  if(e?.reason!=='传球路线被破坏')continue;
  outcomes.add(e.steal);
  assert.equal(s.stats[0].find(p=>p.n===e.p).to,1);
  assert.equal(s.stats[1].reduce((n,p)=>n+p.stl,0),Number(e.steal));
  assert.equal(s.dead,!e.steal);
  if(e.steal)assert.equal(s.spatial.previous.ownerId,e.def);
  else assert.equal(e.def,null);
 }
 assert.equal(outcomes.size,2);assert.ok(resumed);
});

test('last completed pass is judged at release, excluding regroups and independent drives',()=>{
 const p={from:0,to:2,at:20,catchSpot:{x:24,y:7}};
 const w={handler:2,lastPass:p,tick:54,ball:{x:26,y:7}};
 assert.equal(assistCandidate(w,7.5),0);
 assert.equal(assistCandidate({...w,tick:55},7.5),null);
 for(const patch of [{outlet:true},{regrouped:true},{from:2},{to:1}])
  assert.equal(assistCandidate({...w,lastPass:{...p,...patch}},2),null);
 assert.equal(assistCandidate({...w,postUp:2},2),null);
 const drive={...w,drove:true,tick:38};
 assert.equal(assistCandidate(drive,1.5),0);
 assert.equal(assistCandidate(drive,3),null);
 assert.equal(assistCandidate({...drive,ball:{x:26.7,y:7}},1.5),null);
});

test('retreat keeps a nearby rebound opportunity and sends the perimeter back',()=>{
 const {w,cards}=fixture();
 Object.assign(w,{phase:'rebound',aim:{x:26,y:7.6}});
 w.plans[0].crash='retreat';w.ball.owner=-1;
 Object.assign(w.players[4],{x:25,y:7});
 movePlayers(w,cards,playerSize);
 assert.equal(w.players[4].action,'pursue');
 assert.ok(w.players.slice(0,4).every(p=>p.action==='retreat'));
 w.phase='shoot';w.handler=4;w.plans[0].crash='balanced';
 movePlayers(w,cards,playerSize);
 assert.equal(w.players[4].action,'shoot');
 assert.equal(w.players.slice(0,4).filter(p=>p.action==='pursue').length,2);
});

test('audit distinguishes a re-pass, a shooting foul and a second chance from a new possession',()=>{
 const events=[{event:'catch',p:'a',tick:20},{event:'pass',from:'a',to:'b',passRisk:.1,passWindow:'normal'},
  {event:'catch',p:'b',tick:30},{event:'release',p:'b',tick:35},
  {event:'shot',p:'b',made:false,foul:true,contest:'轻扰',type:'中距离'},
  {event:'ft',team:0,rolls:[{},{}]},{event:'orb',p:'a'},
  {event:'release',p:'a',tick:80},{event:'shot',made:true,p:'a',contest:'空位',type:'突破/篮下'}];
 const x=auditPossessions([{team:0,lineup:[['a','b']],events}],'a');
 assert.deepEqual([x.poss,x.fga,x.fta,x.secondFga,x.fgm,x.madeAfterCatch??0],[1,1,2,1,1,0]);
});

test('a prior model cannot silently resume a partially played spatial game',()=>{
 const {s,g}=fixture(),saved=g.snapshot(s),definition=JSON.parse(saved.state.spatial.definition);
 assert.equal(definition.version,MODEL_VERSION);
 delete definition.version;
 saved.state.spatial.definition=JSON.stringify(definition);
 assert.throws(()=>g.restore(saved),/engine version/);
});
