import test from 'node:test';
import assert from 'node:assert/strict';
import {loadRosters} from '../src/data.mjs';
import {createEngine} from '../src/engine.mjs';
import {publicView,validatePlan} from '../src/coach.mjs';
import {npcCoach} from '../src/npc.mjs';

function fixture({shooters=0,passing=75,late=false,leaderPoints=25,score=60}={}){
 const teams=structuredClone(loadRosters());
 for(const p of teams[0]){p.d[0]=75;p.d[2]=88}
 // These are final matchup ratings. Historical projection would add
 // unrequested shooters and invalidate the 0/2/3/4-shooter control.
 for(const [i,p] of teams[1].entries()){p.eraFixed=true;p.r[2]=i>0&&i<=shooters?92:65;p.pass=i===0?passing:74;p.handle=i===0?89:72}
 const state=createEngine(teams).make(45);
 state.lastLineups=teams.map(t=>t.slice(0,5).map(p=>p.n));
 state.q=late?4:3;state.clock=late?75:270;
 state.score=[late?score-10:score,score];
 state.stats[1][0].pts=leaderPoints;
 return publicView(state,teams,0,'defense-risk-fixture')
}
test('difficulty hard doubles a weak passer with little outside threat, but avoids leaving multiple good shooters free',async()=>{
 const coach=npcCoach('hard'),safe=fixture(),risky=fixture({shooters:3}),passing=fixture({passing:96});
 for(const view of [safe,risky,passing])validatePlan(await coach(view),view);
 const good=await coach(safe);assert.equal(good.defense,'double');assert.equal(good.doubleTarget,safe.opponentRoster[0].n);
 for(const view of [risky,passing]){const p=await coach(view);assert.notEqual(p.defense,'double');assert.ok(!Object.hasOwn(p,'doubleTarget'))}
});
test('difficulty hard does not use low-average shooting as a reason to leave several elite shooters open',async()=>{
 const coach=npcCoach('hard');
 for(const count of [2,3,4]){
  const view=fixture({shooters:count,leaderPoints:0});const plan=validatePlan(await coach(view),view);
  assert.equal(view.opponentRoster.slice(0,5).filter(p=>p.r[2]>=86).length,count);
  assert.ok(!['zone23','under'].includes(plan.defense));
 }
 const view=fixture({shooters:0,leaderPoints:0});assert.equal((await coach(view)).defense,'zone23');
});
test('difficulty hard prioritizes pressing when trailing late over a normal double, but keeps normal-game policy',async()=>{
 const coach=npcCoach('hard'),late=fixture({late:true}),regular=fixture();
 const p=validatePlan(await coach(late),late);assert.equal(p.defense,'press');assert.ok(!Object.hasOwn(p,'doubleTarget'));
 assert.equal((await coach(regular)).defense,'double');
});
