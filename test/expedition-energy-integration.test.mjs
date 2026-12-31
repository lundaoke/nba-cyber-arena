import test from 'node:test';import assert from 'node:assert/strict';
import {createExpedition,expeditionAction,expeditionView} from '../src/expedition.mjs';
import {openingEnergy} from '../src/mode-awards.mjs';
import {database} from '../src/data.mjs';
const act=(s,type,extra={})=>expeditionAction(s,{type,revision:s.revision,...extra});
async function draft(seed){
 let s=createExpedition({seed});
 s=await act(s,'hireCoach',{id:s.coachOffer.find(id=>id!=='grandma')});
 for(let i=0;i<5;i++)s=await act(s,'draft',{id:s.offer[0]});
 return s;
}
test('actual 0.3.9 engine consumes Flu Game opening 65, returns final percentages and seconds; no base mutation',async()=>{
 let s=await draft(50);if(!s.roster.includes('Jordan'))s.roster[s.roster.length-1]='Jordan';
 s.events.flu.scheduled=1;
 const before=structuredClone(s.pool.Jordan);
 assert.equal(expeditionView(s).roster.find(p=>p.id==='Jordan').openingEnergy,65);
 s=await act(s,'play');const result=s.matches[0].result;
 assert.equal(result.initialEnergyByPlayer.Jordan,65);
 assert.ok(Number.isFinite(result.finalEnergyByPlayer.Jordan));
 assert.equal(result.secondsByPlayer.Jordan,result.seconds[0][s.matches[0].teams[0].findIndex(p=>p.id==='Jordan')]);
 assert.deepEqual(s.pool.Jordan,before);
});
test('actual consecutive games accept derived player-specific opening percentages; Wilt max recovery from shared data',async()=>{
 let s=await draft(40);s=await act(s,'play');const first=s.matches[0],actual=first.result.secondsByPlayer;
 assert.ok(Object.values(actual).some(x=>x>20*60));
 // A deep rotation can leave all players below the rounded carryover
 // threshold after game one. Verify both transitions, including a real load.
 let sawFatigue=false;
 for(let game=1;game<=2;game++){
  while(s.phase==='reward')s=await act(s,'reward',{card:s.reward[0]});
  assert.equal(s.phase,'ready');
  const expected=Object.fromEntries(s.roster.map(id=>[id,openingEnergy(s.matches,s.pool[id])]));
  s=await act(s,'play');const result=s.matches[game].result;
  for(const [id,energy] of Object.entries(expected))assert.equal(result.initialEnergyByPlayer[id],energy);
  sawFatigue||=Object.values(expected).some(x=>x<100);
 }
 assert.ok(sawFatigue);
 assert.equal(database.players.Wilt.stam,100);assert.equal(database.players.Wilt.recovery,100);
});
