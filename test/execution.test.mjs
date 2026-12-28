import test from 'node:test';
import assert from 'node:assert/strict';
import {createEngine} from '../src/engine.mjs';
import {canCallPlays} from '../src/playbook.mjs';
import {readProfile,lookWeight,gatherChance,windowRisk,rotationChance,blockOutcomes,closeoutContest} from '../src/execution.mjs';
import {mechanismRosters} from '../test-support/mechanism-rosters.mjs';

const seed=i=>(Math.imul(i+1,0x9e3779b9)+42133791)>>>0||1;
function setup(){
  const teams=mechanismRosters(),G=createEngine(teams);
  const P=teams.map(players=>({lineup:players.slice(0,5).map(p=>p.n),pace:0,
    emphasis:'balanced',defense:'stay',crash:'balanced'}));
  const s=G.make(81),active=G.lineup(s,P),map=G.matchups(active,0,P);
  return {teams,G,P,s,active,map};
}

test('permission changes by level, perception and choice remain continuous without a book',()=>{
  const {G,teams,P,active,map}=setup(),a=teams[0][0];
  P[0].playFocus='roll';
  P[1].defense='double';P[1].doubleTarget=a.n;
  function sample(pass){
    a.pass=pass;
    const counts={open:0,passed:0};
    for(let i=0;i<1000;i++){
      const q=G.decide(G.make(seed(i)),active,0,0,map,P,false,false,false);
      assert.equal(q.action,'roll');assert.equal(q.details.playCaller,undefined);
      if(q.pass)counts.passed++;
      if(q.pass?.receiver===q.details.leftOpen)counts.open++;
    }
    return counts;
  }
  const ordinary=sample(70);
  assert.equal(canCallPlays(a),false);
  const below=sample(93.99);
  assert.equal(canCallPlays(a),true);
  const above=sample(94);
  assert.equal(canCallPlays(a),true);
  assert.ok(ordinary.open>0&&above.passed>ordinary.passed);
  assert.ok(Math.abs(above.passed-below.passed)<10);
  for(let skill=55;skill<100;skill++){
    const x=readProfile(skill),y=readProfile(skill+.01);
    for(const key of Object.keys(x))assert.ok(y[key]>=x[key]&&y[key]-x[key]<.001);
    assert.ok(lookWeight(1,.65,.10,x)>lookWeight(1,.10,.65,x));
  }
});

test('choosing the same authorized play does not settle its screen, delivery, reception or rotation',()=>{
  const {G,teams,P}=setup(),id=teams[0][0].n;
  P[0].handler=id;P[0].playerTactics={[id]:{role:'organize',usage:'normal',playbook:['roll','pop']}};
  P[1].defense='hedge';
  const screens=new Set(),windows=new Set(),catches=new Set(),help=new Set(),actions=new Set();
  let denied=false;
  for(let i=0;i<900;i++){
    const s=G.make(seed(i)),e=G.play(s,P,false).events[0];
    if(!e.passRoute||e.playCaller!==id)continue;
    actions.add(e.tactic);screens.add(e.screenWon);
    if(!e.screenWon)continue;
    windows.add(e.passWindow);
    if(e.event==='to'){assert.equal(e.reception,undefined);denied=true;continue}
    catches.add(e.reception);
    if(e.reception==='ready')help.add(Boolean(e.rotator));
  }
  assert.deepEqual([...actions],['roll']);
  assert.deepEqual(screens,new Set([false,true]));
  assert.deepEqual(windows,new Set(['clear','normal','tight']));
  assert.deepEqual(catches,new Set(['ready','gather']));
  assert.deepEqual(help,new Set([true,false]));
  assert.ok(denied,'successful screens can still lead to an intercepted pass');
  assert.ok(windowRisk(.05,'tight')>windowRisk(.05,'clear'));
  assert.ok(gatherChance(teams[0][4],0,60,'tight')>gatherChance(teams[0][4],0,100,'clear'));
  const cover={response:'stay',inside:true,space:2,edge:0,level:85};
  assert.ok(rotationChance({...cover,gather:true})>rotationChance(cover));
  const closing={energy:90,sizeGap:0,gather:false,screen:false,edge:0};
  assert.equal(closeoutContest({...closing,rating:65},.20),1);
  assert.equal(closeoutContest({...closing,rating:98},.20),2);
});

test('under, hedge, help, drop and zone each leave a counter available',()=>{
  const {G,s,P,active,map}=setup();
  const ctx={vision:83,space:2,forced:false,trans:false,mo:0};
  const get=(response,i,sub)=>G.opportunities(active,0,0,map,P,ctx,'roll',4,0,response,s.energy)
    .find(x=>x.i===i&&x.sub===sub);
  const delta=(def,i,sub,key)=>get(def,i,sub)[key]-get('stay',i,sub)[key];
  assert.ok(delta('under',0,1,'heavy')>0&&delta('under',0,8,'open')>0);
  assert.ok(delta('hedge',0,8,'heavy')>0&&delta('hedge',4,1,'open')>0);
  assert.ok(delta('help',0,1,'heavy')>0&&delta('help',1,6,'open')>0);
  assert.ok(delta('drop',0,1,'heavy')>0&&delta('drop',0,8,'open')>0);
  assert.ok(delta('zone23',4,1,'heavy')>0&&delta('zone23',2,3,'open')>0);
  assert.ok(delta('zone23',1,6,'open')>delta('zone23',1,7,'open'));
});

test('the missed shot owns the crash choice, which expires on a timeout or new period',()=>{
  const {G,P}=setup();
  P[0].crash='crash';
  let sample;
  for(let i=0;i<100;i++){
    const s=G.make(seed(i)),r=G.play(s,P,false);
    if(r.events.at(-1)?.event==='drb'&&!s.lastMiss.lastFT){sample=s;break}
  }
  assert.ok(sample);assert.equal(sample.lastMiss.crash,'crash');
  const after=structuredClone(sample),other=structuredClone(sample);
  const original=G.play(after,P,false);
  P[0].crash='retreat';
  assert.deepEqual(G.play(other,P,false),original);
  const timed=structuredClone(sample);
  assert.ok(G.timeout(timed,timed.ball,'stop break'));
  assert.equal(timed.lastMiss,null);assert.equal(timed.prev,'dead');
  sample.clock=0;G.advance(sample);
  assert.equal(sample.lastMiss,null);
});

test('extra pressure spends energy and gives up transition, while retreat limits open chances',()=>{
  const {G,P,s,active,map}=setup();
  const edgeRow=edge=>G.opportunities(active,0,0,map,P,{vision:83,space:2,trans:true,edge,mo:0},
    'transition',4,0,'stay',s.energy).find(x=>x.i===0&&x.sub===1);
  assert.ok(edgeRow(.85).open>edgeRow(.05).open);
  P[1].defense='press';
  // Isolate the actual defenders from the attackers' separate running and shooting loads.
  const control=structuredClone(P);control[1].defense='stay';
  const a=G.make(3123),b=G.make(3123);
  a.clock=b.clock=1;
  G.play(a,P,false);G.play(b,control,false);
  for(let j=0;j<5;j++)assert.ok(a.energy[1][j]<b.energy[1][j]);
  assert.deepEqual(a.energy[0],b.energy[0]);
  let broken=false;
  for(let i=0;i<300;i++){
    const press=G.make(seed(i));press.prev='made';
    const e=G.play(press,P,false).events[0];
    if(!e.trans)continue;
    assert.equal(e.tactic,'transition');
    for(let j=0;j<5;j++)assert.ok(press.energy[1][j]<100);
    broken=true;break;
  }
  assert.ok(broken);
});

test('a rotating big can block an interior shot without granting a second block to the primary defender',()=>{
  const {G,P,teams}=setup(),a=teams[0][0],b=teams[1][4];
  assert.ok(G.blockChance(a,b,1,2)>G.blockChance(a,b,1,1));
  assert.ok(G.blockChance(a,b,1,1)>G.blockChance(a,b,8,1));
  assert.ok(G.blockChance(a,b,1,1,95)>G.blockChance(a,b,1,1,40));
  assert.ok(G.blockChance(a,b,0,2)<G.blockChance(a,b,1,2));
  const {total}=blockOutcomes(.1,.2);assert.ok(Math.abs(total-.28)<1e-10);
  P[1].defense='help';
  let found=false;
  for(let i=0;i<1500&&!found;i++){
    const s=G.make(seed(i)),r=G.play(s,P,false);
    G.validate(s);
    const e=r.events.find(e=>e.block&&e.blocker!==e.def);
    if(!e)continue;
    assert.equal(e.blocker,e.rotator);
    assert.equal(s.stats[1].find(p=>p.n===e.blocker).blk,r.events.filter(x=>x.blocker===e.blocker).length);
    assert.equal(s.stats[1].reduce((n,p)=>n+p.blk,0),r.events.filter(e=>e.block).length);
    found=true;
  }
  assert.ok(found);
});
