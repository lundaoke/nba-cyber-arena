import test from 'node:test';
import assert from 'node:assert/strict';
import {createExpedition,expeditionAction,expeditionView} from '../src/expedition.mjs';
import {planRotation,recommendOpeningFive} from '../src/expedition-coaches.mjs';

function fixture(){
 const players=Array.from({length:15},(_,i)=>{
  const value=i<5?90:i<10?84:78;
  return {n:'p'+i,pos:[i%5],r:Array(4).fill(value),d:Array(4).fill(value),pass:value,handle:value,reb:value,stam:90};
 });
 const ids=players.map(p=>p.n),line=ids.slice(0,5);
 return {side:0,reason:'coach-review',quarter:2,clock:400,score:[42,40],ownRoster:players,
  ownStats:players.map(()=>({pf:0})),ownSeconds:players.map((_,i)=>i<5?720:i<10?320:0),
  eligibleOwnNames:ids,ownEnergy:players.map((_,i)=>i<5?76:100),
  lineups:[line,[]],teamCores:{primary:['p1'],auxiliary:'p3'}};
}
test('rotation plans protect starters and named cores, cover backup positions and ignore source order',()=>{
 const v=fixture(),starters=v.lineups[0];
 for(const [coach,n] of [['rivers',8],['carlisle',9],['ramsay',10],['holzman',10]]){
  const group=planRotation(v,coach,starters);
  assert.equal(new Set(group.regulars).size,n);
  assert.ok(starters.every(id=>group.regulars.includes(id)));
  if(n===10)assert.deepEqual(new Set(group.regulars),new Set(v.eligibleOwnNames.slice(0,10)));
  const reversed={...v,ownRoster:v.ownRoster.slice().reverse(),ownEnergy:v.ownEnergy.slice().reverse()};
  assert.deepEqual(planRotation(reversed,coach,starters),group);
 }
 v.teamCores={primary:['p14','p13'],auxiliary:'p12'};
 assert.deepEqual(new Set(planRotation(v,'rivers',starters).regulars),new Set([...starters,'p14','p13','p12']));
});
test('a fresh reserve does not displace a healthy regular; manual requests and genuine shortages allow reserve minutes',()=>{
 const v=fixture(),starters=v.lineups[0];
 v.rotation=planRotation(v,'popovich',starters);
 const next=()=>recommendOpeningFive(v,'popovich');
 assert.ok(next().includes('p1'));
 v.ownEnergy[1]=30;
 assert.ok(next().includes('p6'));
 assert.ok(!next().includes('p11'));
 const manual={force:true,strategy:'manual',lineup:['p0','p11',...starters.slice(2)]};
 assert.deepEqual(recommendOpeningFive(v,'popovich','trust',null,manual),manual.lineup);
 assert.ok(!next().includes('p11'));
 v.eligibleOwnNames=v.eligibleOwnNames.filter(n=>n!=='p6');
 assert.ok(next().includes('p11'));
 assert.ok(!next().includes('p6'));
 v.eligibleOwnNames=v.eligibleOwnNames.slice(-5);
 assert.deepEqual(new Set(next()),new Set(v.eligibleOwnNames));
});
test('rotation preview matches the frozen group and survives resume; the full 15 remain available for manual changes',async()=>{
 const act=(s,type,data={})=>expeditionAction(s,{type,revision:s.revision,...data});
 let s=createExpedition({seed:42,template:'Jordan',heartMode:true,fullDraft:true});
 s=await act(s,'hireCoach',{id:s.coachOffer.find(id=>id!=='grandma')});
 while(s.phase==='draft')s=await act(s,'draft',{id:s.offer[0]});
 const q=expeditionView(s).openingLineup;
 assert.ok(q.rotation.length>=8&&q.rotation.length<=10);
 assert.equal(q.options.length,15);
 assert.ok(q.rotation.includes('Jordan'));
 const live=await act(s,'liveStart');
 assert.deepEqual(live.live.match.rotation.regulars,q.rotation);
 assert.deepEqual(live.live.match.rotation.starters,q.lineup);
 const paused=await act(JSON.parse(JSON.stringify(live)),'liveNext',{fast:true});
 assert.deepEqual(paused.live.match.rotation,live.live.match.rotation);
 assert.ok(expeditionView(paused).decisionLineup.players.some(p=>!q.rotation.includes(p.id)));
});
