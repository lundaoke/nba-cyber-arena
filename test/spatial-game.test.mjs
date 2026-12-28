import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mechanismRosters} from '../test-support/mechanism-rosters.mjs';
import {createEngine} from '../src/engine.mjs';
import {advanceGame,playGame} from '../src/simulate.mjs';
import {ruleCoach} from '../src/coach.mjs';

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
 const s=G.make(991);
 let last=null,outlet=0,board=0,breaks=0;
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
 assert.ok(outlet&&board&&breaks);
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
  return coach(view);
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
