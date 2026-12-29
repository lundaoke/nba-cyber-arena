import test from 'node:test';
import assert from 'node:assert/strict';
import {database} from '../src/data.mjs';
import {createEngine,playerSize} from '../src/engine.mjs';
import {measure} from '../src/spatial-geometry.mjs';
import {chooseSeal,interiorRead,onBlock,doublePressure,rimContest} from '../src/spatial-post.mjs';
import {passingWindow,readCourt,projectedWindow} from '../src/spatial-reads.mjs';
import {spatialEvent} from '../src/spatial-record.mjs';
import {describeCourtEvent} from '../web/spatial-court.js';

const seed=i=>Math.imul(i+1,0x9e3779b9)>>>0;
const kit={size:playerSize};
function fixture(center='Wilt',play='pop',defense='stay',pivot='Robinson'){
  const teams=[['Chris Paul','Klay','Tatum','Dirk',center],['West','Harden','Rick Barry','Durant',pivot]]
    .map(ids=>ids.map(id=>database.players[id]));
  const plans=teams.map((team,t)=>({lineup:team.map(p=>p.n),handler:team[0].n,
    pace:0,crash:'balanced',emphasis:'balanced',defense:t?defense:'stay',playFocus:play}));
  const g=createEngine(teams,{}, {simulation:'spatial',halfCourt:true});
  return {g,cards:teams.flat(),plans};
}

// Geometry-only fixtures freeze a single observation. No changes to ratings,
// gameplay draws, or a possession in progress during the integration tests.
function floor(center='Wilt',pivot='Robinson'){
  const {g,plans,cards}=fixture(center,'pop','stay',pivot);
  const w=g.begin(g.make(42),plans,false);
  const points=[[18.9,6],[24.5,.8],[20.9,13],[25.2,14.3],[24.25,6],
    [25.15,6],[22.6,2.2],[22,11],[24.5,11.3],[20.4,9]];
  points.forEach(([x,y],i)=>Object.assign(w.players[i],{x,y,action:i===4?'seal':'space'}));
  Object.assign(w,{handler:4,partner:1,touch:{i:4,from:'pass'},passes:1,phase:'read',lastPass:{from:0,to:4,at:0}});
  Object.assign(w.ball,{owner:4,x:w.players[4].x,y:w.players[4].y});
  return {w,cards};
}
function distribution({w,cards}){
  const counts={shoot:0,post:0,drive:0,pass:0};
  // Paired draws across alternatives, always read the very same location.
  for(let i=1;i<=512;i++){
    let x=seed(i);
    const draw=()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)/4294967296};
    const choice=readCourt(w,cards,kit,draw);
    assert.ok(Object.hasOwn(counts,choice.kind));
    counts[choice.kind]++;
  }
  return counts;
}
const read=({w,cards})=>interiorRead(w,cards,4,playerSize);

test('a closing defender changes a pass read at identical starting coordinates',()=>{
 const {w,cards}=floor('Jokic');
 Object.assign(w.players[4],{x:23.9,y:5});
 Object.assign(w.players[0],{x:17,y:7});
 Object.assign(w.players[1],{x:24.3,y:.64,action:'space'});
 Object.assign(w.players[6],{x:22.5,y:.64});
 Object.assign(w.ball,{x:23.9,y:5});
 const count=v=>{
  w.players[6].vx=v;
  const path=passingWindow(w,cards,1,playerSize);
  const future=projectedWindow(w,1,path);
  let n=0;
  for(let i=1;i<=512;i++){
   let x=seed(i);
   const result=readCourt(w,cards,kit,()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)/4294967296});
   if(result.kind==='pass'&&result.i===1)n++;
  }
  return {n,...future};
 };
 const receding=count(-4),closing=count(4);
 assert.ok(receding.gap>closing.gap);
 assert.ok(receding.n>closing.n);
});

test('a post call identifies its intended partner even when the pass is never completed',()=>{
 const {g,plans,cards}=fixture('Wilt','post');
 const targets=new Set(),windows=new Set();
 let incomplete=false;
 for(let i=0;i<512;i++){
  const s=g.make(seed(i)),w=g.begin(s,plans);
  if(w.handler!==0)continue;
  const e=w.events[0],target=cards[w.partner].n;
  assert.equal(e.calledPartner,target);
  const projected={event:'call',p:e.p,...spatialEvent(e)};
  assert.equal(projected.calledPartner,target);
  assert.ok(describeCourtEvent(projected).includes(target));
  targets.add(w.partner===4?'center':'other');
  for(const marked of [true,false]){
   const trial=structuredClone(w);
   Object.assign(trial.players[0],{x:19,y:5});
   Object.assign(trial.players[w.partner],{x:25,y:6,action:'seal'});
   for(const [k,p] of trial.players.slice(5).entries())Object.assign(p,{x:16+k,y:11});
   if(marked)Object.assign(trial.players[9],{x:24,y:5.83});
   const path=passingWindow(trial,cards,w.partner,playerSize);
   windows.add(path.window);
   assert.equal(path.entry.fronted,marked);
   assert.equal(trial.events[0].calledPartner,target);
  }
  const record=g.play(s,plans);
  if(!record.events.some(a=>a.event==='catch'&&a.p===target))incomplete=true;
  if(incomplete&&targets.size===2)break;
 }
 assert.equal(targets.size,2);assert.ok(incomplete);
 assert.ok(windows.has('clear')&&windows.has('tight'));
});

test('opposite shoulders, time established and deep seals change real double pressure',()=>{
  function probe(name,depth,together,angle){
    const f=floor(name),{w,cards}=f;
    const x=27.075-depth,y=7.62;
    for(const [i,p] of w.players.entries())Object.assign(p,{x:17+i*.2,y:1+i});
    Object.assign(w.players[4],{x,y});Object.assign(w.ball,{x,y});
    Object.assign(w.players[9],{x:x+.85,y});
    Object.assign(w.players[5],{x:x+Math.cos(angle),y:y+Math.sin(angle)});
    w.touch.together=together;
    return {pressure:doublePressure(w,cards,4,playerSize).load,
      contest:rimContest(w,cards,4,playerSize),pass:distribution(f).pass};
  }
  const pinch=probe('Shaq',3,5,Math.PI),late=probe('Shaq',3,1,Math.PI);
  assert.ok(pinch.pressure>late.pressure&&pinch.contest.effective<late.contest.effective);
  assert.ok(pinch.pressure>probe('Shaq',3,5,.84).pressure);
  assert.ok(pinch.pressure>probe('Shaq',1.2,5,Math.PI).pressure);
  assert.ok(probe('Jokic',3,5,Math.PI).pass>pinch.pass);
});

test('trailing pressure is different from contesting between rim and attacker',()=>{
  const {w,cards}=floor();
  Object.assign(w.players[4],{x:25,y:7.62});
  Object.assign(w.players[5],{x:21,y:5});
  Object.assign(w.players[9],{x:25.9,y:7.62});
  const ahead=rimContest(w,cards,4,playerSize);
  w.players[9].x=24.1;
  const behind=rimContest(w,cards,4,playerSize);
  assert.equal(behind.j,9);
  assert.ok(behind.effective>ahead.effective&&behind.contest<ahead.contest);
});

test('a clean big-on-small seal favors attack; real help and doubles encourage passing out',()=>{
  const f=floor(),{w}=f;
  // The nominal marker is still the center, but the actual closest defender is West.
  assert.equal(w.map[4],4);
  const clean=read(f),single=distribution(f);
  assert.equal(clean.j,5);
  assert.ok(clean.bigMismatch&&clean.clean&&clean.coverage==='single');
  assert.ok(single.post+single.drive+single.shoot>512*.90);
  Object.assign(w.players[9],{x:24.25,y:8.2});
  const help=read(f),a=distribution(f);
  assert.equal(help.coverage,'help');
  Object.assign(w.players[9],{x:24.25,y:7.4});
  const doubled=read(f),b=distribution(f);
  assert.equal(doubled.coverage,'double');
  assert.ok(!doubled.clean&&doubled.outlet>help.outlet&&help.outlet>clean.outlet);
  assert.ok(b.pass>a.pass&&a.pass>single.pass);
  assert.ok(b.post+b.drive+b.shoot>0,'A second defender must not force an automatic kick-out');
  // Move the small defender away but leave the switched assignment on paper.
  [w.map[4],w.map[0]]=[w.map[0],w.map[4]];
  Object.assign(w.players[5],{x:19,y:8});
  assert.equal(read(f).j,9);
  assert.equal(read(f).bigMismatch,false);
  Object.assign(w.players[9],{x:20,y:9});
  assert.equal(read(f).coverage,'open');
  assert.equal(distribution(f).post,0,'An uncovered player need not back down a phantom defender');
});

test('post resistance matters at fixed distance, size and rim protection',()=>{
  const weak=floor('Wilt','nic_claxton'),strong=floor('Wilt','yao_ming');
  for(const f of [weak,strong]){
    Object.assign(f.w.players[5],{x:19,y:8});
    Object.assign(f.w.players[9],{x:25.2,y:6});
  }
  const a=weak.cards[9],b=strong.cards[9];
  assert.equal(playerSize(a),playerSize(b));
  assert.equal(a.d[2],b.d[2]);
  assert.ok(b.d[1]>a.d[1]);
  assert.equal(read(strong).gap,read(weak).gap);
  assert.ok(read(strong).backdown<read(weak).backdown);
  assert.ok(distribution(strong).post<distribution(weak).post);
});

test('the passing line, teammate congestion and a second defender constrain the entry and the lob',()=>{
  const {w,cards}=floor();
  Object.assign(w,{handler:0,touch:null,lastPass:null,passes:0});
  Object.assign(w.ball,{owner:0,x:w.players[0].x,y:w.players[0].y});
  const window=()=>passingWindow(w,cards,4,playerSize);
  const clear=window();
  assert.ok(clear.entry.sizeRead&&clear.entry.bigMismatch&&!clear.entry.fronted);
  assert.ok(clear.clearance>.8&&clear.entry.coverage==='single');
  Object.assign(w.players[1],{x:24.25,y:6.85});
  const crowded=window();
  assert.ok(!crowded.entry.sizeRead&&crowded.entry.value<clear.entry.value);
  Object.assign(w.players[1],{x:24.5,y:.8});
  Object.assign(w.players[5],{x:23.35,y:6});
  const lob=window();
  assert.ok(lob.entry.fronted&&lob.lob&&lob.entry.highWindow);
  assert.ok(lob.clearance<clear.clearance&&lob.risk>clear.risk);
  Object.assign(w.players[9],{x:24.25,y:7.4});
  const covered=window();
  assert.ok(covered.entry.fronted&&!covered.lob&&!covered.entry.sizeRead);
  assert.ok(covered.risk>lob.risk&&covered.entry.value<lob.entry.value);
});

test('interior roles distinguish scorers, passing hubs, stretch centers and defenders away from the called play',()=>{
  function seal(center,extra={}){
    const {w,cards}=floor(center);
    Object.assign(w,{handler:0,touch:null,...extra});
    const m={h:0,runner:0,partner:1,screener:1,side:1};
    return chooseSeal(w,m,w.players,[0,1,2,3,4],cards,playerSize);
  }
  for(const id of ['Wilt','Shaq','Kareem']){
    const s=seal(id);
    assert.equal(s.i,4);assert.equal(s.hub,false);
    assert.equal(seal(id,{transition:true}),null);
    assert.equal(seal(id,{boards:1}),null);
  }
  assert.equal(seal('Jokic').hub,true);
  for(const id of ['brook_lopez','ben_wallace'])assert.equal(seal(id),null);
  assert.equal(distribution(floor('ben_wallace')).post,0);
  const f=floor();
  f.w.touch=null;
  assert.equal(read(f),null);
  f.w.touch={i:4,from:'pass'};f.w.drove=true;
  assert.equal(read(f),null);
});

test('shot classification follows executed motion and range, not the called play',()=>{
  const {w,cards}=floor();
  const type=()=>measure(w,4,cards,playerSize).k;
  w.action='post';w.postUp=null;
  assert.equal(type(),1);
  w.action='pop';w.postUp=4;
  assert.equal(type(),3);
  Object.assign(w.players[4],{x:26.45,y:7.62});
  assert.equal(type(),0);
  Object.assign(w.players[4],{x:19.2,y:7.62});
  assert.equal(type(),2);
  w.dir=-1;
  Object.assign(w.players[4],{x:4.4,y:6});
  assert.ok(onBlock(w,w.players[4]));
  assert.equal(type(),3);
});

function checkBox(g,s,record){
  g.validate(s);
  assert.deepEqual(s.poss,[1,0]);
  assert.deepEqual(record.score,s.score);
  for(const stat of s.stats[0]){
    const events=record.events.filter(e=>e.p===stat.n);
    const shots=events.filter(e=>e.event==='shot');
    const attempts=shots.filter(e=>!e.foul||e.made);
    const freeThrows=events.filter(e=>e.event==='ft');
    assert.equal(stat.fga,attempts.length);
    assert.equal(stat.fgm,shots.filter(e=>e.made).length);
    assert.equal(stat.tpa,attempts.filter(e=>e.type==='三分').length);
    assert.equal(stat.fta,freeThrows.reduce((n,e)=>n+e.rolls.length,0));
    assert.equal(stat.pts,[...shots,...freeThrows].reduce((n,e)=>n+e.points,0));
    assert.equal(stat.orb,events.filter(e=>e.event==='orb').length);
    assert.equal(stat.to,events.filter(e=>e.event==='to'||e.event==='violation').length);
    for(const shot of shots)assert.equal(shot.type==='低位',['勾手','低位强攻','低位翻身'].includes(shot.subtype));
  }
}

test('a non-post call can produce a real seal, entry, backdown and classified shot; mid-post snapshot replays exactly',()=>{
  const {g,plans}=fixture();
  for(let n=1;n<=128;n++){
    const s=g.make(seed(n));
    for(let tick=0;tick<300;tick++){
      const x=g.step(s,plans);
      if(x.record)break;
      const w=s.spatial.world;
      if(w.phase!=='postUp'||w.players[w.postUp]?.id!=='Wilt'||w.phaseAge<.2)continue;
      const history=w.events.filter(e=>e.p==='Wilt');
      const request=history.find(e=>e.event==='postRequest'),catchEvent=history.find(e=>e.event==='catch');
      if(!request||!catchEvent||history.some(e=>e.event==='orb'))break;
      assert.ok(request.tick<catchEvent.tick);
      assert.equal(w.action,'pop');
      assert.ok(w.ball.owner===w.postUp&&onBlock(w,w.players[w.postUp]));
      const saved=JSON.parse(JSON.stringify(g.snapshot(s)));
      const end=g.play(s,plans);
      const shot=end.events.find(e=>e.tick>saved.state.spatial.tick&&['pass','shot','orb','violation','to'].includes(e.event));
      if(shot?.event!=='shot'||shot.p!=='Wilt'||shot.type!=='低位')break;
      const move=history.find(e=>e.event==='postMove');
      assert.ok(move&&move.tick>catchEvent.tick);
      assert.equal(shot.tactic,'pop');
      assert.equal(shot.postAction,shot.subtype);
      checkBox(g,s,end);
      const restored=g.restore(saved);
      assert.deepEqual(g.play(restored,plans),end);
      assert.deepEqual(restored.stats,s.stats);
      assert.deepEqual(g.play(g.make(seed(n)),plans),end);
      return;
    }
  }
  assert.fail('No off-plan seal and post finish in the seeded scenarios');
});

test('a real switch can lead to a roll delivery, a catch and a new defensive read',()=>{
  const {g,plans}=fixture('Wilt','roll','switch');
  for(let n=1;n<=96;n++){
    const s=g.make(seed(n)),r=g.play(s,plans,false);
    checkBox(g,s,r);
    const sw=r.events.find(e=>e.event==='switch'&&e.p==='Chris Paul'&&e.screener==='Wilt');
    if(!sw)continue;
    const pass=r.events.find(e=>e.event==='pass'&&e.from===sw.p&&e.to===sw.screener&&e.passRoute==='顺下接球');
    if(!pass)continue;
    const caught=r.events.find(e=>e.event==='catch'&&e.p===pass.to&&e.from===pass.from&&e.rollCatch);
    if(!caught)continue;
    const decision=r.events.find(e=>e.tick>caught.tick&&['insideRead','pass','release','violation','to','orb'].includes(e.event));
    if(decision?.event!=='insideRead'||decision.p!==caught.p||decision.def!==sw.def||!decision.bigMismatch)continue;
    assert.ok(sw.tick<pass.tick&&pass.tick<caught.tick);
    assert.ok(caught.bigMismatch&&caught.sizeGap>0);
    assert.ok(['finish','post','drive','pass'].includes(decision.insideChoice));
    return;
  }
  assert.fail('No delivered roll against the switched small defender');
});

test('a close offensive rebound can be finished directly without an extra pass or possession',()=>{
  const {g,plans}=fixture();
  for(let n=1;n<=96;n++){
    const s=g.make(seed(n)),r=g.play(s,plans,false);
    checkBox(g,s,r);
    const i=r.events.findIndex(e=>e.event==='orb'&&e.p==='Wilt'&&!e.blocked);
    if(i<0)continue;
    const next=r.events.slice(i+1).filter(e=>['pass','insideRead','release','shot','violation','to'].includes(e.event));
    const [read,release,shot]=next;
    if(read?.event!=='insideRead'||read.insideChoice!=='finish'||release?.event!=='release'||shot?.event!=='shot')continue;
    assert.equal(read.p,'Wilt');
    assert.ok(read.shotClock<=14&&read.shotClock>0);
    assert.ok(read.tick<=release.tick&&release.tick<shot.tick);
    assert.equal(shot.p,read.p);
    assert.equal(shot.assist,undefined);
    return;
  }
  assert.fail('No direct second chance from a real offensive rebound');
});
