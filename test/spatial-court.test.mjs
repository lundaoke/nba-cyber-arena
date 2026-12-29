import test from 'node:test';
import assert from 'node:assert/strict';
import {sampleCourt,caption,durationMs,isSpatial,hasTracking,rosterAtFrame,markerRadii} from '../web/spatial-court.js';
import {spatialEvent,spatialProjection} from '../src/spatial-record.mjs';

const ids=Array.from({length:10},(_,i)=>'player'+i);
const changed=['reserve',...ids.slice(1)];
test('contact markers fit their half of the gap without moving players or depending on playback order',()=>{
  const players=[{x:1,y:4},{x:1.64,y:4},{x:1.64,y:5},{x:8,y:5}];
  const original=structuredClone(players),r=markerRadii(players);
  assert.ok(Math.abs(r[0]-11.3)<1e-8);
  assert.equal(r[1],r[0]);
  assert.equal(r[2],18.5);assert.equal(r[3],25);
  for(const [i,a] of players.entries())for(let j=0;j<i;j++){
    const b=players[j];
    assert.ok(r[i]+r[j]+3<=Math.hypot(a.x-b.x,a.y-b.y)*40+1e-8);
  }
  assert.deepEqual(markerRadii([...players].reverse()).reverse(),r);
  assert.deepEqual(players,original);
});
function frame(tick,x,subs){
  const f=[tick,30-(tick-10)/10,tick>=12?14:2,'read',tick<12?0:1,x,8,2.5,tick>=12?3:0,0,'pass'];
  for(let i=0;i<10;i++)f.push(x+i,3+i,1,0,0,x+1,6,'screen',80);
  if(subs)f.push(subs);
  return f;
}
function possession(){
  const teams=[ids.slice(0,5).concat('reserve'),ids.slice(5)].map(side=>side.map(id=>({id})));
  const project=spatialProjection(teams);
  return {q:1,spatial:project({v:1,dir:1,action:'pop',defense:'hedge',focus:'roll',ids,
    frames:[frame(10,1),frame(12,2),frame(14,8,changed),frame(16,10)]}),
    events:[{tick:10,text:'接球'},{tick:13,text:'分球'},{text:'终结'}]};
}

test('court uses the 10 Hz game clock, interpolates position, and keeps discrete events on their ticks',()=>{
  const row=possession(),initial=structuredClone(row);
  const mid=sampleCourt(row.spatial,100);
  assert.equal(mid.tick,11);
  assert.equal(mid.players[0].x,1.5);
  assert.equal(mid.players[0].targetX,2);
  assert.equal(mid.ball.x,1.5);
  assert.equal(mid.clock,29.9);
  assert.equal(mid.owner,0);
  assert.equal(mid.score[0],0);
  assert.equal(mid.shotClock,2);
  assert.equal(caption(row,mid),'接球');
  const scored=sampleCourt(row.spatial,200);
  assert.equal(scored.owner,1);
  assert.equal(scored.score[0],3);
  assert.equal(scored.shotClock,14);
  assert.equal(caption(row,scored),'接球');
  assert.match(caption(row,sampleCourt(row.spatial,300)),/分球$/);
  const end=sampleCourt(row.spatial,durationMs(row,true));
  assert.equal(end.tick,16);
  assert.match(caption(row,end),/终结$/);
  assert.deepEqual(row,initial);
});

test('seeking across an in-possession substitution never blends two different players',()=>{
  const {spatial}=possession();
  const after=sampleCourt(spatial,500),at=sampleCourt(spatial,400),before=sampleCourt(spatial,399);
  assert.equal(after.players[0].id,'reserve');
  assert.equal(after.players[0].x,9);
  assert.equal(at.players[0].id,'reserve');
  assert.equal(at.players[0].x,8);
  assert.equal(before.players[0].id,ids[0]);
  assert.equal(before.players[0].x,2);
  assert.deepEqual(sampleCourt(spatial,500),after);
  assert.deepEqual(sampleCourt(spatial,-1),sampleCourt(spatial,0));
});

test('stripped and missing coordinates are distinguished from classic game records',()=>{
  const row=possession();
  assert.ok(hasTracking({history:[{event:'timeout'},row]}));
  assert.ok(isSpatial({history:[row]}));
  const stripped={simulation:'spatial',history:[{q:1,lineup:[ids.slice(0,5),ids.slice(5)]}]};
  assert.ok(isSpatial(stripped));
  assert.equal(hasTracking(stripped),false);
  assert.equal(isSpatial({history:stripped.history}),false);
  assert.equal(sampleCourt(null,0),null);
  assert.equal(sampleCourt({...row.spatial,v:2},0),null);
  assert.equal(sampleCourt({...row.spatial,frames:[]},0),null);
  assert.equal(sampleCourt({...row.spatial,frames:[[10,11]]},0),null);
  assert.equal(sampleCourt({...row.spatial,frames:[frame(10,1),frame(9,2)]},0),null);
});

test('status uses the active frame by identity and leaves player statistics at the completed possession',()=>{
  const status=[['reserve',...ids.slice(0,5)],ids.slice(5)].map(team=>team.map(id=>({id,energy:97,pts:4})));
  const {spatial}=possession();
  spatial.frames[1][19]=76;
  spatial.frames[2][19]=51;
  spatial.frames[2][18]='rotate';
  const live=rosterAtFrame(status,sampleCourt(spatial,100));
  assert.equal(live[0][1].energy,78);
  assert.equal(live[0][0].energy,97);
  const after=rosterAtFrame(status,sampleCourt(spatial,400));
  assert.deepEqual(after[0][0],{id:'reserve',energy:51,pts:4,movement:'轮转'});
  assert.equal(after[0][1].energy,97);
  assert.equal(status[0][0].energy,97);
  assert.equal(rosterAtFrame(status,null),status);
});

test('free throws and offensive rebounds inside a possession advance on ticks even with the game clock stopped',()=>{
  const row=possession();
  row.events=[
    {tick:10,p:ids[0],event:'ft',text:'罚球命中'},
    {tick:12,p:ids[0],event:'ft',text:'罚球未中'},
    {tick:14,p:ids[4],event:'orb',text:'进攻篮板'},
    {tick:16,p:ids[4],event:'shot',text:'补篮命中'}
  ];
  row.spatial.frames.forEach((f,i)=>{
    f[1]=i<2?30:29.8;
    f[2]=i<2?1:14;
    f[3]=i<2?'freeThrow':'rebound';
    f[8]=i===3?3:1;
  });
  const at=ms=>sampleCourt(row.spatial,ms);
  assert.equal(at(100).clock,30);
  assert.equal(at(100).score[0],1);
  assert.equal(caption(row,at(100)),ids[0]+' · 罚球命中');
  assert.match(caption(row,at(200)),/罚球未中$/);
  assert.equal(at(399).shotClock,1);
  assert.equal(at(400).shotClock,14);
  assert.match(caption(row,at(400)),/进攻篮板$/);
  assert.equal(at(500).score[0],1);
  assert.equal(at(600).score[0],3);
  assert.match(caption(row,at(600)),/补篮命中$/);
  assert.equal(caption({event:'timeout'},null),'球队暂停');
});

test('public post events keep observed matchup and delivery details without probabilities or private state',()=>{
  const observed={target:ids[4],receiver:ids[4],def:ids[9],tick:10,text:'卡位要球',sizeGap:1.2,
    postEdge:0.35,bigMismatch:true,mismatch:1.1,coverage:'double',insideChoice:'pass',
    postAction:'勾手',fronted:true,receivedAs:'seal',rollCatch:false,passWindow:'clear',
    leftOpen:ids[1],passRoute:'低位喂球'};
  assert.deepEqual(spatialEvent({...observed,passRisk:.42,prob:.83,roll:.7,blockP:.1,
    expectedReturn:1.5,seed:23,nextAction:'finish',nextScore:[2,0]}),observed);
  assert.deepEqual(spatialEvent({target:{n:ids[4]},insideChoice:['pass'],postEdge:Infinity}),{});
});

test('seal, entry, double and outlet captions respect event ticks on forward and reverse seek',()=>{
  const row=possession();
  const [guard,wing,,,big,helper,,,,def]=ids;
  const labels={[guard]:'后卫',[big]:'中锋',[wing]:'侧翼',[def]:'防守人',[helper]:'协防人'};
  const show=(event,p,tick,text,extra)=>({event,p,...spatialEvent({tick,text,...extra})});
  row.events=[
    show('postRequest',big,10,'卡位要球',{def}),
    show('front',def,11,'绕前封传',{target:big}),
    show('sealRead',guard,12,'观察传球线路',{receiver:big,def}),
    show('pass',guard,13,'低位喂球',{receiver:big}),
    show('insideRead',big,14,'内线观察',{def,insideChoice:'post',coverage:'single'}),
    show('postMove',big,15,'背身推进',{def}),
    show('double',big,16,'包夹落位',{helper,def,leftOpen:wing}),
    show('postOutlet',big,17,'内线分球',{receiver:wing})
  ];
  const at=tick=>caption(row,{tick,ended:false},id=>labels[id]);
  const first=at(10);
  assert.match(first,/中锋.*要球.*防守人/);
  assert.match(at(11),/防守人.*绕前.*中锋/);
  assert.match(at(12),/后卫.*观察.*中锋/);
  assert.doesNotMatch(at(12.9),/喂球|背打|包夹|分球/);
  assert.match(at(13),/后卫 → 中锋.*喂球/);
  assert.match(at(14),/单防.*背打/);
  assert.match(at(15),/背身推进/);
  assert.match(at(16),/协防人.*包夹.*中锋.*放空.*侧翼/);
  assert.doesNotMatch(at(16.9),/分球/);
  assert.match(at(17),/中锋.*分球.*侧翼/);
  assert.equal(at(10),first);
});

test('post finishes are named at release, outcome only at resolution, and new motion codes have Chinese labels',()=>{
  for(const postAction of ['低位强攻','勾手','低位翻身']){
    const row={events:[
      {tick:10,event:'postMove',p:'甲',text:'背打',postAction},
      {tick:12,event:'release',p:'甲',text:'出手',distance:3,postAction},
      {tick:15,event:'shot',p:'甲',text:'命中 +2',postAction}
    ]};
    assert.ok(!caption(row,{tick:11}).includes(postAction));
    assert.ok(caption(row,{tick:12}).includes(postAction));
    assert.doesNotMatch(caption(row,{tick:14.99}),/命中/);
    assert.match(caption(row,{tick:15}),/命中/);
  }
  const frame=sampleCourt(possession().spatial,0);
  frame.phase='postUp';
  assert.equal(caption({events:[]},frame),'背身处理');
  ['seal','deny','backdown','hub'].forEach((action,i)=>{frame.players[i].action=action});
  const [rows]=rosterAtFrame([ids.slice(0,4).map(id=>({id}))],frame);
  assert.deepEqual(rows.map(p=>p.movement),['卡位要球','绕前防守','背身推进','内线策应']);
});
