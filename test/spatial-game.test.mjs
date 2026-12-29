import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mechanismRosters} from '../test-support/mechanism-rosters.mjs';
import {createEngine} from '../src/engine.mjs';
import {advanceGame,playGame} from '../src/simulate.mjs';
import {ruleCoach} from '../src/coach.mjs';
import {restartShotClock} from '../src/spatial.mjs';
import {LENGTH,progress} from '../src/spatial-geometry.mjs';

const teams=mechanismRosters();
const simulation='spatial';
const engine=(halfCourt=false,teamsIn=teams,rules={})=>createEngine(teamsIn,rules,{simulation,halfCourt});
const G=engine(),H=engine(true);
const plans=teams.map(a=>({lineup:a.slice(0,5).map(p=>p.n),handler:a[0].n,pace:0,crash:'balanced',
  defense:'stay',emphasis:'balanced',playFocus:'roll'}));
const json=x=>JSON.parse(JSON.stringify(x));
const by=(r,key)=>r.events.filter(e=>e.event===key);
function atClock(g,quarter,clock,lead=0,energy){
 const s=g.make(712,energy);
 s.q=quarter;s.clock=clock;
 const seconds=Math.min(quarter-1,4)*720+Math.max(0,quarter-5)*300+(quarter<=4?720:300)-clock;
 const t=lead>=0?0:1,points=Math.abs(lead);
 s.score[t]=points;
 Object.assign(s.stats[t][0],{pts:points,ftm:points,fta:points});
 for(let n=0;n<2;n++)for(let i=0;i<5;i++){
  s.seconds[n][i]=seconds;
  s.stats[n][i].pm=n===0?lead:-lead;
 }
 g.validate(s);return s;
}
test('a live rebound and outlet preserve ten positions and a single owner across possessions',()=>{
 let outlet=0,board=0,breaks=0;
 for(const seed of [991,42,107]){
 const s=G.make(seed);
 let last=null;
 for(let n=0;n<55&&s.clock>0;n++){
  const w=G.begin(s,plans);
  if(last){
   for(const p of w.players){
    const prev=last.players.find(a=>a.id===p.id);
    if(prev)assert.deepEqual([p.x,p.y],[prev.x,prev.y]);
   }
   assert.equal(w.ball.x,last.ball.x);assert.equal(w.ball.y,last.ball.y);
   if(!s.spatial.world.flight)assert.equal(w.players[w.handler].id,last.players[last.ball.owner].id);
  }
  if(w.transition)breaks++;
  let record;
  do{
   const old=w.players.map(p=>[p.x,p.y]);
   ({record}=G.step(s,plans));
   G.validate(s);
   w.players.forEach((p,i)=>assert.ok(Math.hypot(p.x-old[i][0],p.y-old[i][1])<.73));
  }while(!record);
  for(const e of by(record,'pass'))if(e.passRoute==='后场接应')outlet++;
  for(const e of by(record,'orb')){
   board++;
   const row=record.spatial.frames.find(row=>row[0]===e.tick);
   if(!e.blocked)assert.equal(row[2],14);
   assert.equal(record.spatial.ids[row[4]],e.p);
  }
  last=G.current(s);
  assert.equal(s.ball,1-record.team);
 }
 }
 assert.ok(outlet>0&&board>0&&breaks>0,JSON.stringify({outlet,board,breaks}));
});
test('clock expiration distinguishes a released shot, an expired possession and a backcourt violation',()=>{
 const s=atClock(H,4,.3);
 H.step(s,plans);
 assert.ok(s.spatial.world.shot);
 while(s.clock>0)H.step(s,plans);
 assert.throws(()=>H.advance(s),/live/);
 const restored=H.restore(json(H.snapshot(s)));
 const finish=H.play(s,plans);
 assert.deepEqual(H.play(restored,plans),finish);
 assert.equal(by(finish,'shot').length,1);
 assert.equal(H.step(s,plans),null);assert.equal(H.play(s,plans),null);
 H.validate(s);
 const end=atClock(G,3,.1);
 assert.equal(G.play(end,plans).events.at(-1).event,'buzzer');
 assert.equal(end.teamTo[0],0);
 const v=G.make(85),w=G.begin(v,plans);
 w.shotClock=.1;
 assert.match(G.step(v,plans).record.events.at(-1).reason,/24秒/);
 assert.deepEqual(v.teamTo,[1,0]);
 const b=G.make(2),u=G.begin(b,plans);u.age=7.9;
 assert.match(G.step(b,plans).record.events.at(-1).reason,/八秒/);
 assert.deepEqual(b.teamTo,[1,0]);
});
test('late foul, sixth foul, bonus throws, five-man exception and stopped clock',()=>{
 const intentional=[plans[0],{...plans[1],lateFoul:true}];
 for(const count of [5,8]){
  const g=engine(true,teams.map(a=>a.slice(0,count)));
  const s=atClock(g,4,16,3);s.qf[1]=4;
  for(const a of s.stats[1].slice(0,5))a.pf=5;
  let saved;
  for(let n=0;n<40;n++){
   g.step(s,intentional);
   if(s.spatial.world.phase==='freeThrow'){saved=g.snapshot(s);break}
  }
  assert.ok(saved);
  const clock=s.clock;
  assert.equal(g.timeout(s,0,'during free throws'),false);
  const other=g.restore(json(saved));
  const record=g.play(s,intentional);
  assert.deepEqual(g.play(other,intentional),record);
  assert.equal(by(record,'foul')[0].bonus,true);
  assert.equal(by(record,'technical').length,count===5?1:0);
  assert.equal(by(record,'sub').length,count===5?0:1);
  assert.ok(by(record,'ft').length>=(count===5?3:2));
  const stop=by(record,'ft')[0].tick;
  assert.equal(record.spatial.frames.find(f=>f[0]===stop)[1],clock);
  if(count===8)assert.ok(record.spatial.frames.some(f=>f[101]?.includes(by(record,'sub')[0].to)));
  g.validate(s);
 }
 const trailing=atClock(H,4,16,-3);
 assert.ok(!by(H.play(trailing,intentional),'foul').some(e=>e.reason==='战术犯规'));
});
test('three seconds is determined by paint occupancy and proximity to an opponent',()=>{
 for(const attack of [true,false]){
  const s=H.make(9),w=H.begin(s,plans);
  const i=attack?(w.handler===4?3:4):9;
  for(const [j,p] of w.players.entries())Object.assign(p,{x:17+Math.floor(j/5)*2,y:2+j%5*2.5});
  Object.assign(w.players[i],{x:25,y:7.5});
  w.paint=Array(10).fill(0);w.paint[i]=30;
  const x=H.step(s,plans);
  if(attack){
   assert.equal(x.record.events.at(-1).reason,'进攻三秒');
   assert.equal(s.stats[0][i].to,1);
  }else{
   assert.equal(x.record,null);
   const r=H.play(s,plans);
   assert.equal(by(r,'technical')[0].reason,'防守三秒');
   const free=by(r,'ft')[0];
   assert.ok(r.events.some(e=>e.tick>free.tick&&e.event==='advance'));
   assert.equal(s.poss[0],1);
  }
  H.validate(s);
 }
});
test('overtime clock, bonus and timeout limits; no period or timeout grants unlimited energy',()=>{
 const id=teams[0][0].n;
 const s=atClock(G,4,0,0,{[id]:8});
 assert.equal(G.advance(s),true);
 assert.equal(s.q,5);assert.equal(s.clock,300);
 assert.ok(s.energy[0][0]>8&&s.energy[0][0]<100);
 s.qf[0]=3;assert.equal(G.bonus(s,0),false);
 assert.equal(G.defenseFoul(s,0,0),true);
 assert.deepEqual([0,1,2].map(()=>G.timeout(s,0,'rest')),[true,true,false]);
 while(s.clock>0)G.play(s,plans);
 G.validate(s);
 assert.equal(G.advance(s),s.score[0]===s.score[1]);
});
test('reject mismatched cards, rules, seed, mode and corrupted owner in a spatial save',async()=>{
 const s=G.make(31);G.step(s,plans);
 const save=G.snapshot(s),other=structuredClone(teams);
 other[0][0].pass--;
 assert.throws(()=>engine(false,other).restore(save),/rosters/);
 assert.throws(()=>engine(false,teams,{handCheck:true}).restore(save),/rules/);
 assert.throws(()=>H.restore(save),/court/);
 save.state.spatial.world.ball.owner=9;
 assert.throws(()=>G.restore(save),/owner/);
 const opts={teams,seed:31,simulation};
 const {snapshot}=await advanceGame(opts,null,{interactive:true});
 await assert.rejects(advanceGame({...opts,seed:30},snapshot),/seed/);
 await assert.rejects(advanceGame({...opts,simulation:'classic'},snapshot),/snapshot/);
});
test('frame rate, pausing, observer mutation, checkpoint resumes and fast periods do not change any result',async()=>{
 const id=teams[0][0].n,views=[];
 const coaches=[ruleCoach('space'),ruleCoach('post')].map(coach=>view=>{
  assert.ok(!('seed' in view)&&view.recent.every(r=>!r.spatial));
  if(view.side===0)views.push([view.reason,view.ownEnergy[0]]);
  // Exercise a timeout independently of whether the seed produces a long run.
  return Promise.resolve(coach(view)).then(p=>({...p,timeoutRun:4,timeoutDeficit:4}));
 });
 const opts={teams,seed:356,simulation,coaches,initialEnergyByPlayer:{[id]:17}};
 let ticks=0;
 const full=await playGame({...opts,onSpatialFrame(row,events,context){
  assert.equal(row[0],++ticks);
  assert.equal(context.ids.length,10);
  if(row[101])row[101].fill('wrong');
  row[8]=-100;context.ids.splice(0);
  if(events.length)events[0].event='corrupt';
 }});
 assert.deepEqual(views[0],['opening',17]);
 assert.equal(views.length,full.decisions.length);
 assert.ok(views.length<full.possessions[0]&&ticks>=28800);
 let resume=null,restarted=0;
 do{
  const {snapshot,result}=await advanceGame(opts,resume,{interactive:true,finishPeriod:restarted>=2});
  if(result){assert.deepEqual(json(result),json(full));break}
  resume=json(snapshot);restarted++;
  assert.ok(restarted<20);
 }while(true);
 const {history,...expected}=full;
 assert.deepEqual(await playGame({...opts,keepHistory:false}),expected);
 assert.ok(history.some(r=>r.event==='timeout'));
 assert.ok(history.every(r=>!r.spatial||r.spatial.frames.every(row=>row[8]>=0)));
});

test('retained-ball clock rules classify restart types independently of receiver position',()=>{
 for(const clock of [0,8,14,18,24])for(const front of [true,false]){
  assert.equal(restartShotClock(clock,'personal',front),front?Math.max(14,clock):24);
  assert.equal(restartShotClock(clock,'looseBallAfterRim',front),front?14:24);
  assert.equal(restartShotClock(clock,'outAfterRim',front),14);
  assert.equal(restartShotClock(clock,'defensiveTechnical',front),Math.max(14,clock));
  assert.equal(restartShotClock(clock,'retain',front),clock);
 }
});
test('actual nonbonus contact: both directions, both halves, low/equal/high clocks and saved restart',()=>{
 for(const side of [0,1])for(const front of [false,true])for(const clock of [8,14,18,23]){
  const p=plans.map((plan,t)=>({...plan,lateFoul:t!==side})),s=atClock(G,4,35,side===0?3:-3),lead=side;
  s.ball=side;
  const w=G.begin(s,p),h=w.handler,j=(1-side)*5;
  const x=w.dir>0?(front?20:7):(front?LENGTH-20:LENGTH-7);
  for(const [i,a] of w.players.entries())Object.assign(a,{x,y:1+(i%5)*2.7,vx:0,vy:0});
  Object.assign(w.players[h],{x,y:7});Object.assign(w.players[j],{x:x+.2,y:7.2});
  Object.assign(w,{shotClock:clock+.1,phaseAge:.3,phase:front?'read':'advance',wait:4,crossed:!front});
  if(front)Object.assign(w,{drove:true,reset:true,rollTiming:.04});
  Object.assign(w.ball,{x,y:7});
  const old=s.clock,step=G.step(s,p);
  assert.ok(step.events.some(e=>e.event==='foul'&&!e.bonus));
  const inbound=step.events.find(e=>e.event==='inbound');
  assert.equal(w.drove,false);assert.equal(w.reset,false);
  assert.equal(inbound.frontcourt,front);assert.equal(inbound.previousShotClock,clock);
  const expected=front?Math.max(14,clock):24;
  assert.equal(w.shotClock,expected);assert.equal(s.clock,old-.1);
  const restored=G.restore(json(G.snapshot(s)));
  for(let k=0;w.phase==='dead'&&k<200;k++){
   const a=G.step(s,p),b=G.step(restored,p);assert.deepEqual(a,b);assert.equal(w.shotClock,expected);assert.equal(s.clock,old-.1);
  }
  assert.notEqual(w.phase,'dead');assert.equal(w.crossed,front);assert.equal(w.ball.owner,h);
  assert.equal(w.rollTiming,undefined);
  // Disable repeated late intentional fouling for a clean first live tick.
  w.plans[1-lead].lateFoul=false;G.step(s,p);
  assert.equal(w.shotClock,expected-.1);
  G.validate(s);
 }
});
test('sixth personal foul with five-player exception retains original backcourt restart after technical FT',()=>{
 const g=engine(false,teams.map(a=>a.slice(0,5))),p=[plans[0],{...plans[1],lateFoul:true}],s=atClock(g,4,35,3);
 s.stats[1].forEach(a=>a.pf=5);
 const w=g.begin(s,p),x=w.dir>0?7:LENGTH-7,h=w.handler;
 for(const [i,a] of w.players.entries())Object.assign(a,{x,y:1+(i%5)*2.7,vx:0,vy:0});
 Object.assign(w.players[h],{x,y:7});Object.assign(w.players[5],{x:x+.2,y:7});
 Object.assign(w.ball,{x,y:7});Object.assign(w,{shotClock:9.1,phaseAge:.3});
 g.step(s,p);assert.equal(w.phase,'freeThrow');assert.equal(w.follow.restart.frontcourt,false);
 let inbound;
 for(let i=0;i<1000&&!inbound;i++)inbound=g.step(s,p).events.find(e=>e.event==='inbound');
 assert.ok(inbound);assert.equal(inbound.frontcourt,false);assert.equal(w.shotClock,24);
 for(let i=0;i<500&&w.phase==='dead';i++)g.step(s,p);
 assert.notEqual(w.phase,'dead');assert.equal(w.crossed,false);assert.ok(progress(w.ball,w.dir)<LENGTH/2);g.validate(s);
});
test('period checkpoint observes horn run and pre-rest energy while the next coach sees advanced state',async()=>{
 for(const simulation of ['classic','spatial']){
  const observed=[];
  const coaches=[ruleCoach('space'),ruleCoach('balanced')].map(c=>v=>{if(v.side===0)observed.push({reason:v.reason,energy:v.ownEnergy.slice()});return c(v)});
  const opts={teams,seed:356,simulation,coaches};
  let horn;
  const {snapshot}=await advanceGame(opts,null,{interactive:true,finishPeriod:true,onFrame:g=>{if(g.clock===0)horn={run:[...g.run],energy:g.energy.map(a=>[...a]),qf:[...g.qf]}}});
  assert.equal(snapshot.pending,'period-break');
  assert.deepEqual(snapshot.periodEnd,horn);
  assert.deepEqual(snapshot.s.run,[0,0]);
  assert.ok(snapshot.s.energy[0].some((e,i)=>e>horn.energy[0][i]));
  const saved=json(snapshot);
  const next=await advanceGame(opts,saved,{interactive:true});
  assert.equal(observed.at(-1).reason,'period-break');
  assert.deepEqual(observed.at(-1).energy,snapshot.s.energy[0]);
  assert.equal(next.snapshot?.periodEnd,undefined);
 }
});
