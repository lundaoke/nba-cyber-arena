import test from 'node:test';
import assert from 'node:assert/strict';
import {initialPositions,movePlayers,avoidanceSide} from '../src/spatial-motion.mjs';
import {distance,DT,LENGTH,WIDTH,MID} from '../src/spatial-geometry.mjs';
import {mechanismRosters} from '../test-support/mechanism-rosters.mjs';

const cards=mechanismRosters().flatMap(t=>t.slice(0,5));
const ids=[0,1,2,3,4];
test('players sprinting to one spot keep the same passing shoulder across rounding noise',()=>{
  const a=avoidanceSide(3,4,.6,.8);
  for(const delta of [-1e-12,0,1e-12])assert.equal(avoidanceSide(3+delta,4,.6,.8),a);
  assert.notEqual(avoidanceSide(3.1,4,.6,.8),avoidanceSide(2.9,4,.6,.8));
});
function create(action='roll',defense='stay',team=0,dir=1){
  const players=initialPositions(team,dir).map((p,i)=>({...p,team:Math.floor(i/5),slot:i%5,
    id:cards[i].n,vx:0,vy:0,energy:100,angle:0}));
  const handler=team*5,partner=handler+(['offball','handoff'].includes(action)?1:4);
  const screener=action==='offball'?handler+4:action==='handoff'?handler:partner;
  const plans=[{},{}];plans[1-team].doubleTarget=players[handler].id;
  return {players,team,dir,action,defense,plans,handler,partner,screener,map:[...ids],
    ball:{owner:handler,target:-1,x:players[handler].x,y:players[handler].y,z:1,kind:'held'},
    age:0,phaseAge:0,phase:'set',shotClock:24,crash:'balanced',helper:-1,screened:false,switched:false};
}

function step(w,phase,n=1){
  const events=[];
  for(let i=0;i<n;i++){
    w.phaseAge=w.phase===phase?w.phaseAge+DT:0;
    w.phase=phase;w.age+=DT;
    const holder=w.players[w.ball.owner];
    if(holder)Object.assign(w.ball,{x:holder.x,y:holder.y});
    events.push(...movePlayers(w,cards));
  }
  return events;
}
function run(w){
  return [...step(w,'set',12),...step(w,'initiate',14),...step(w,'screen',20),...step(w,'read',12)];
}

test('seven attacks and ten defenses have bounded movement, independent destinations and deterministic continuation',()=>{
  const original=structuredClone(cards);
  for(const play of ['roll','pop','handoff','offball','isolation','post','transition']){
    for(const scheme of ['stay','help','switch','switchAll','drop','hedge','under','double','zone23','press']){
      const w=create(play,scheme,1,-1);
      for(const phase of ['advance','set','initiate','screen','read']){
        for(let tick=0;tick<12;tick++){
          const before=w.players.map(({x,y})=>({x,y}));
          step(w,phase);
          for(const [i,p] of w.players.entries()){
            assert.ok(p.x>=0&&p.x<=LENGTH&&p.y>=0&&p.y<=WIDTH);
            assert.ok(p.tx>=0&&p.tx<=LENGTH&&p.ty>=0&&p.ty<=WIDTH);
            assert.ok(Number.isFinite(p.angle)&&p.action);
            assert.ok(distance(p,before[i])<=7*DT&&Math.hypot(p.vx,p.vy)<=7);
            for(let j=0;j<i;j++)assert.ok(distance(p,w.players[j])>.45);
          }
        }
      }
      assert.equal(new Set(w.map).size,5);
      assert.ok(new Set(w.players.slice(5).map(p=>p.tx+','+p.ty)).size>=4);
      const copy=JSON.parse(JSON.stringify(w));
      assert.deepEqual(step(copy,'read',3),step(w,'read',3));
      assert.deepEqual(copy,w);
    }
  }
  assert.deepEqual(cards,original);
});

test('the carrier accelerates in open court, tired players move slower and shots brake after release',()=>{
  const fresh=create(),tired=create();
  for(const w of [fresh,tired]){
    w.players[0].x=2;w.aim={x:15,y:MID};
    if(w===tired)w.players[0].energy=0;
    for(let i=0;i<12;i++){
      const p=w.players[0],vx=p.vx;
      step(w,'drive');
      assert.ok(p.vx>0&&Math.abs(vx-p.vx)<=DT*10);
    }
  }
  assert.ok(fresh.players[0].x>tired.players[0].x);
  const a=fresh.players[0],x=a.x,v=a.vx;
  fresh.ball.owner=-1;
  step(fresh,'shoot');
  assert.equal(a.action,'shoot');
  assert.equal(a.tx,x);
  assert.ok(a.x>x&&a.vx<v);
  step(fresh,'shoot',10);
  assert.ok(Math.hypot(a.vx,a.vy)<.01&&a.x<x+3);
});

test('a ball screen must reach the defender and be stationary before switching, once only',()=>{
  const w=create('roll','switch');
  w.players[w.screener].x=2;
  assert.deepEqual(step(w,'screen',15),[]);
  assert.equal(w.screened,false);
  assert.deepEqual(w.map,ids);
  const formed=create('roll','switch');
  let hit=false;
  for(let i=0;i<45;i++){
    const events=step(formed,'screen');
    if(!events.length)continue;
    assert.equal(hit,false);
    assert.deepEqual(events.map(e=>e.event),['screen','switch']);
    const {screener,defender}=events[0],setter=formed.players[screener];
    assert.ok(distance(setter,formed.players[defender])<1.25);
    assert.ok(Math.hypot(setter.vx,setter.vy)<1.3);
    hit=true;
  }
  assert.ok(hit&&formed.switched);
  assert.deepEqual(formed.map,[4,1,2,3,0]);
  for(const scheme of ['switch','switchAll']){
    const away=create('offball',scheme);
    const events=run(away);
    assert.ok(events.some(e=>e.event==='screen'));
    assert.deepEqual(away.map,scheme==='switch'?[0,1,2,3,4]:[0,4,2,3,1]);
  }
});

test('screen counters have distinct paths and an actual pass overrides an off-ball assignment',()=>{
  for(const scheme of ['drop','hedge','under']){
    const w=create('roll',scheme);
    for(let n=0;n<40&&!w.screened;n++)step(w,'screen');
    assert.ok(w.players.some(p=>p.action===scheme),scheme);
    assert.deepEqual(w.map,ids);
  }
  const w=create('post','zone23');
  w.plans[0].playerTactics={[cards[1].n]:{role:'cutter'}};
  assert.equal(step(w,'read',12).filter(x=>x.event==='cut').length,1);
  assert.ok(w.players.slice(5).filter(p=>p.action==='zone').length>=4);
  w.ball.owner=-1;w.ball.target=1;w.aim={x:24.5,y:3.2};
  step(w,'pass');
  assert.deepEqual([w.players[1].tx,w.players[1].ty,w.players[1].action],[24.5,3.2,'receive']);
});

test('a real double arrives before credit and a third player takes the vacated matchup when closer',()=>{
  const w=create('isolation','double');
  step(w,'set');
  assert.ok(w.helpTarget>=5);
  assert.equal(w.helper,-1);
  const events=step(w,'set',22);
  assert.equal(events.length,1);
  const {helper,leftOpen,defender}=events[0];
  assert.equal(events[0].event,'double');
  assert.equal(w.helper,helper);
  assert.ok(distance(w.players[helper],w.players[0])<1.65);
  const cover=ids.map(i=>i+5).find(i=>i!==helper&&i!==defender);
  const target=w.players[leftOpen];
  Object.assign(w.players[cover],{x:target.x-1,y:target.y});
  w.ball.owner=-1;w.ball.target=leftOpen;w.aim={x:target.x,y:target.y};
  const hidden=structuredClone(w);
  hidden.ball.target=(leftOpen+1)%5;
  assert.deepEqual(step(w,'pass'),[]);
  step(hidden,'pass');
  assert.equal(w.helpTarget,-1);
  for(let j=5;j<10;j++){
    assert.equal(w.players[j].tx,hidden.players[j].tx);
    assert.equal(w.players[j].ty,hidden.players[j].ty);
  }
  const rotated=step(w,'pass',2);
  assert.equal(w.helpTarget,cover);
  assert.equal(w.players[cover].action,'rotate');
  assert.equal(rotated[0].event,'help');
  assert.notEqual(rotated[0].helper,helper);
});

test('zone and help initially see the ball, not its intended receiver',()=>{
  for(const scheme of ['zone23','help','stay']){
    const a=create('offball',scheme);
    step(a,'set',4);
    a.ball.owner=-1;a.ball.target=1;
    const b=structuredClone(a);b.ball.target=2;
    const defense=w=>w.players.slice(5).map(p=>[p.tx,p.ty,p.action]);
    for(let i=0;i<2;i++){
      // Hold observed movement identical. Running to meet the pass is
      // public evidence, even if the intended receiver's ID is private.
      b.players=structuredClone(a.players);
      step(a,'pass');step(b,'pass');
      assert.deepEqual(defense(a),defense(b));
    }
    for(let i=0;i<3;i++){
      b.players=structuredClone(a.players);
      step(a,'pass');step(b,'pass');
    }
    assert.notDeepEqual(defense(a),defense(b));
  }
});

test('a big shows to a trapped handler only after a real commitment and still has to reach the outlet',()=>{
  const w=create('isolation','double');
  Object.assign(w.players[9],{x:20.04,y:MID+.4});
  step(w,'set');
  assert.equal(w.motion.help.leftOpen,4);
  assert.equal(w.motion.help.reported,true);
  const sealed=structuredClone(w);
  step(sealed,'read');
  assert.notEqual(sealed.players[4].action,'roll','both passing lanes closed');
  Object.assign(w.players[5],{x:19.35,y:MID+1.05});
  const shadow=structuredClone(w);
  shadow.motion.help.reported=false;
  const before={...w.players[4]};
  step(w,'read');step(shadow,'read');
  assert.equal(w.players[4].action,'roll');
  assert.notEqual(shadow.players[4].action,'roll');
  assert.ok(distance(w.players[4],before)<=7*DT);
});

test('the nearest defender pursues a long rebound, while crashers lose time recovering on the next break',()=>{
  for(const policy of ['crash','balanced','retreat']){
    const w=create();
    w.plans[0].crash=policy;w.aim={x:16.7,y:4.9};w.ball.owner=-1;
    const nearest=w.players.slice(5).sort((a,b)=>distance(a,w.aim)-distance(b,w.aim))[0];
    step(w,'rebound');
    assert.equal(nearest.action,'pursue');
    assert.deepEqual([nearest.tx,nearest.ty],[w.aim.x,w.aim.y]);
    assert.equal(w.players.slice(0,5).filter(p=>p.action!=='retreat').length,
      policy==='crash'?3:policy==='retreat'?0:2);
    // A live catch ends this chase. An attacker can displace a defender again
    // if the test keeps running after the first opportunity to grab the ball.
    let reached=false;
    for(let n=0;n<23&&!reached;n++){
      step(w,'rebound');
      reached=w.players.slice(5).some(d=>distance(d,w.aim)<.5);
    }
    assert.ok(reached,'Defender never reached the long rebound under '+policy);
  }
  const advance=policy=>{
    const w=create('transition');
    w.players.forEach(p=>{p.x-=16;});
    w.crash=policy;step(w,'advance',10);
    return w.players.slice(5).reduce((v,p)=>v+p.x,0);
  };
  assert.ok(advance('retreat')>advance('crash'));
});

test('a zone defender can settle against an occupied seal and respond when the ball moves',()=>{
  const w=create('post','zone23');
  step(w,'read');
  const [ball,big,zone]=[w.players[0],w.players[4],w.players[8]];
  Object.assign(ball,{x:24.95,y:4.32,vx:0,vy:0});
  w.lastPass={from:2,to:0,at:1,role:'space'};
  w.motion.seal={i:4,x:24.95,y:10.2,hub:false};
  w.motion.cutter=-1;
  // Mirrored initial approach from #10. Both destinations are stable
  // and closer together than the diameter of either player.
  Object.assign(zone,{x:25.38,y:9.85,vx:-.67,vy:-.78});
  Object.assign(big,{x:24.75,y:10.39,vx:.72,vy:.64});
  step(w,'read',18);
  assert.equal(zone.action,'zone');
  assert.equal(big.action,'seal');
  assert.ok(Math.hypot(zone.tx-big.tx,zone.ty-big.ty)<.4);
  const start={...zone};
  for(let tick=0;tick<25;tick++){
    step(w,'read');
    assert.ok(distance(big,zone)>.63);
    assert.ok(Math.hypot(zone.vx,zone.vy)<.1);
  }
  assert.ok(distance(zone,start)<.07);
  w.ball.owner=1;
  step(w,'read',12);
  assert.ok(distance(zone,start)>.5);
});

test('two trailing defenders can share the same rim area without oscillating',()=>{
  const w=create('transition','stay');
  w.ball.owner=1;w.lastPass={from:3,to:1,at:1,role:'space'};
  const [a,b]=[w.players[5],w.players[9]];
  Object.assign(w.players[1],{x:20,y:5});
  Object.assign(w.players[0],{x:25.8,y:MID});
  Object.assign(w.players[4],{x:26.2,y:MID+1.3});
  Object.assign(a,{x:26.54,y:7.77,vx:-1.27,vy:.46});
  Object.assign(b,{x:26.31,y:6.96,vx:.83,vy:-.24});
  step(w,'read',25);
  assert.equal(a.action,'trail');assert.equal(b.action,'trail');
  assert.ok(Math.hypot(a.tx-b.tx,a.ty-b.ty)<.2);
  for(let tick=0;tick<20;tick++){
    step(w,'read');
    assert.ok(distance(a,b)>.63);
    assert.ok(Math.max(Math.hypot(a.vx,a.vy),Math.hypot(b.vx,b.vy))<.25);
  }
});

test('parallel breaks spread from the backcourt and never allocate the same sprint lane twice',()=>{
  for(const [team,dir] of [[0,1],[1,-1]]){
    const w=create('transition','stay',team,dir),off=team*5;
    const attack=w.players.slice(off,off+5);
    w.plans[team].playerTactics=Object.fromEntries(attack.slice(1).map(p=>[p.id,{role:'roller'}]));
    for(const [i,p] of attack.entries()){
      const [x,y]=[[2,0],[2,3],[2.68,.2],[2,-3],[2.2,.76]][i];
      Object.assign(p,{x:dir===1?x:LENGTH-x,y:MID+y});
    }
    step(w,'advance',9);
    assert.equal(new Set(attack.slice(1).map(p=>p.tx+','+p.ty)).size,4);
    assert.ok(Math.abs(attack[4].ty-MID-1.3)<.01);
    assert.ok(Math.max(distance(attack[0],attack[2]),distance(attack[0],attack[4]),distance(attack[2],attack[4]))>1.25);
    assert.equal(w.ball.owner,off);
  }
});
