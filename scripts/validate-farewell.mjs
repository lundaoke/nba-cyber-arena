// Deterministic, score-aware coaching. No change to cards, seeds or outcomes.
import {storyDeck} from '../src/story-deck.mjs';
import {newStory,storyAction,storyView} from '../src/story-season.mjs';
import {database} from '../src/data.mjs';
import {parseArgs} from 'node:util';
import assert from 'node:assert/strict';
const {values}=parseArgs({options:{games:{type:'string'},start:{type:'string'},policy:{type:'string'}}});
const games=Number(values.games??60),first=Number(values.start??1);
const policy=values.policy??'adaptive';
if(!Number.isSafeInteger(games)||games<1||!Number.isInteger(first)||first<1||first+games-1>0xffffffff)
 throw Error('Expected positive games and start within the uint32 seed range');
if(!['adaptive','trust','star','curl','handoff'].includes(policy))throw Error('Unknown farewell policy');
const deck=storyDeck(database.players);
// Only information available to the manager at a real checkpoint enters this policy.
function suggest(v,p){
 if(policy!=='adaptive')return policy;
 if(p.pts>=60)return v.score[0]>=v.score[1]?'safe':'trust';
 if(v.context.includes('包夹'))return 'handoff';
 return v.q===1?'curl':'star';
}
const choices={},focuses={},defenses={};
function record(table,key){table[key]=(table[key]??0)+1}
const rows=[];
for(let seed=first;seed<first+games;seed++){
 const s=newStory('farewell',seed,deck);
 const cards=structuredClone(s.game.teams);
 let decisions=0,timeouts=0;
 while(s.phase==='live'){
  const v=storyView(s).game;
  const p=v.players[0].find(p=>p.id==='Kobe');
  const choice=suggest(v,p);
  const timeout=v.canTimeout&&p.energy<65&&(v.q>=4||v.timeoutsLeft>1);
  assert.ok(v.options.some(o=>o.id===choice));
  record(choices,choice);
  if(timeout)timeouts++;
  await storyAction(s,{type:'advance',revision:s.revision,choice,timeout},deck);
  decisions++;
 }
 assert.deepEqual(s.game.teams,cards);
 const r=s.reports[0],g=s.game.result,index=g.stats[0].findIndex(p=>p.n==='Kobe'),p=g.stats[0][index];
 assert.equal(r.kobe,p.pts);
 assert.equal(r.won,r.score[0]>r.score[1]);
 assert.equal(s.easter,r.won&&p.pts>=60);
 for(const {plans} of g.decisions){
  record(focuses,plans[0].playFocus);
  record(defenses,plans[1].defense);
 }
 rows.push({seed,score:r.score,kobe:r.kobe,success:s.easter,decisions,timeouts,
  fga:p.fga,tpa:p.tpa,fta:p.fta,minutes:g.seconds[0][index]/60,finalEnergy:g.finalEnergyByPlayer.Kobe,
  overtime:g.quarters.length>4});
}
const top=Math.max(...rows.map(r=>r.kobe)),success=rows.filter(r=>r.success).length;
const average=key=>Number((rows.reduce((sum,r)=>sum+r[key],0)/games).toFixed(2));
const means=Object.fromEntries(['kobe','fga','tpa','fta','minutes','finalEnergy','timeouts'].map(k=>[k,average(k)]));
console.log(JSON.stringify({policy,first,games,top,success,successPct:Number((100*success/games).toFixed(2)),
 wins:rows.filter(r=>r.score[0]>r.score[1]).length,sixty:rows.filter(r=>r.kobe>=60).length,
 overtime:rows.filter(r=>r.overtime).length,means,choices,focuses,defenses,rows},null,2));
