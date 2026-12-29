import {test} from 'node:test';
import assert from 'node:assert/strict';
import {movePlayers} from '../src/spatial-motion.mjs';
import {DT,LENGTH,MID,rim,distance} from '../src/spatial-geometry.mjs';
import {mechanismRosters} from '../test-support/mechanism-rosters.mjs';

// A trailing point defender, a strong-side shooter and a weak-side
// corner. Every defender starts outside the actual help radius.
function fixture(dir=1){
 const cards=mechanismRosters().flatMap(team=>team.slice(0,5));
 for(const c of cards.slice(1,5)){
  c.w=[20,25,50,5];c.r[2]=90;
 }
 const x=n=>dir>0?n:LENGTH-n;
 const spots=[[20.82,5.87,5.08,-1.86],[20.4,9.37,-1.4,4.62],[20.9,12.87],
  [24.6,.7],[24.6,14.54],[20,6.78,2.82,-1.99],[21.62,7.92,.3,3.36],
  [22.04,11.21],[24.56,2.31],[24.56,12.71]];
 const players=spots.map(([px,y,vx=0,vy=0],i)=>({id:cards[i].n,x:x(px),y,vx:vx*dir,vy,
  team:Math.floor(i/5),slot:i%5,angle:0,energy:100}));
 const w={players,team:0,dir,action:'pop',handler:0,screener:1,partner:1,defense:'stay',
  plans:[{},{doubleTarget:players[0].id}],map:[0,1,2,3,4],form:Array(10).fill(100),
  ball:{owner:0,target:-1,kind:'held'},phase:'drive',aim:{x:x(26.225),y:MID-.55},
  age:12,phaseAge:0,screened:true,switched:false,
  motion:{team:0,dir,age:12,action:'pop',h:0,partner:1,runner:0,screener:1,side:1,
    cutter:-1,cut:-1,contactAge:1.2,help:null,rotation:null}};
 return {w,cards};
}

function step({w,cards}){
 const a=w.players[0];
 Object.assign(w.ball,{x:a.x,y:a.y});
 w.phaseAge+=DT;w.age+=DT;
 const before=w.players.map(p=>({...p}));
 const events=movePlayers(w,cards);
 w.players.forEach((p,i)=>assert.ok(distance(p,before[i])<7*DT));
 return events;
}

test('a beat off a screen draws a rim-side rotation, never an instant double',()=>{
 for(const dir of [1,-1]){
  const f=fixture(dir),{w}=f,goal=rim(dir);
  assert.deepEqual(step(f),[]);
  assert.equal(w.helper,-1);
  const j=w.helpTarget;
  assert.ok(j>5);
  const helper=w.players[j],outlet=w.players[j-5];
  assert.equal(helper.action,'rotate');
  assert.ok(distance({x:helper.tx,y:helper.ty},goal)<=1.01);
  assert.equal(w.motion.help.leftOpen,j-5);
  const initial=distance(helper,outlet);
  let seen=0;
  for(let i=0;i<10;i++){
   const gap=distance(helper,w.players[0]);
   for(const event of step(f)){
    assert.notEqual(event.event,'double');
    if(event.event!=='help')continue;
    assert.ok(gap<1.55);
    assert.equal(event.helper,j);
    seen++;
   }
  }
  assert.equal(seen,1);
  assert.ok(distance(helper,outlet)>initial+2);
  assert.deepEqual(w.map,[0,1,2,3,4]);
 }
});

test('an intact first line anticipates visible velocity, not the future dribble target',()=>{
 const run=(speed,aim)=>{
  const f=fixture(),{w}=f;
  Object.assign(w.players[0],{x:23.6,y:MID,vx:speed,vy:0});
  Object.assign(w.players[5],{x:24.6,y:MID,vx:0,vy:0});
  w.aim=aim;
  step(f);
  return w;
 };
 const straight=run(4,{x:26.2,y:MID}),turn=run(4,{x:23,y:4});
 const targets=w=>w.players.slice(5).map(p=>[p.tx,p.ty,p.action]);
 assert.equal(straight.helpTarget,-1);
 assert.deepEqual(targets(straight),targets(turn));
 const slow=run(1.2,{x:26.2,y:MID});
 assert.ok(straight.players[5].tx>slow.players[5].tx);
});

test('no pre-rotation on a retreating dribble or while a switch is settling',()=>{
 const away=fixture(),switched=fixture(),trap=fixture();
 away.w.players[0].vx=-4;
 switched.w.switched=true;
 switched.w.motion.contactAge=.2;
 trap.w.defense='double';
 for(const f of [away,switched]){
  step(f);
  assert.equal(f.w.helpTarget,-1);
 }
 step(trap);
 assert.equal(trap.w.players[trap.w.helpTarget].action,'trap');
 assert.equal(trap.w.helper,-1);
});

test('a defender already moving away from the rim cannot claim priority by distance alone',()=>{
 const run=vx=>{
  const f=fixture(),{w}=f;
  Object.assign(w.players[6],{vx,vy:0});
  assert.ok(distance(w.players[6],w.players[0])<distance(w.players[9],w.players[0]));
  step(f);
  return w.helpTarget;
 };
 assert.equal(run(4),6);
 assert.equal(run(-4),9);
});
