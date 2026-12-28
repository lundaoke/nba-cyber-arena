import test from 'node:test';
import assert from 'node:assert/strict';
import {TRAINING_CARDS,applyTrainingCard,trainedRoster,trainPlayer} from '../src/expedition-training.mjs';
import {loadRosters} from '../src/data.mjs';
import {playGame} from '../src/simulate.mjs';

const athlete={n:'fixture',canonicalId:'fixture',valueScore:6,r:[90,90,90,90],d:[90,90,90,90],pass:90,handle:90,reb:90,draw:90,stam:90,recovery:90,ft:.9,pos:[0,1],w:[1,2,3,4]};
const state=()=>({phase:'ready',cards:Object.fromEntries(TRAINING_CARDS.map(c=>[c.id,2])),trainingCard:null});
test('training catalog has six distinct cards; exactly one valid queue consumes one copy',()=>{
 assert.equal(new Set(TRAINING_CARDS.map(c=>c.id)).size,6);
 const source=state();
 for(const card of TRAINING_CARDS){
  assert.equal(card.grade,card.id==='trainAll'?'A':'B');
  const next=applyTrainingCard(source,card.id);
  assert.equal(next.trainingCard,card.id);
  assert.equal(next.cards[card.id],1);
  for(const other of TRAINING_CARDS.filter(x=>x.id!==card.id))assert.equal(next.cards[other.id],2);
  assert.deepEqual(source,state());
  for(const other of TRAINING_CARDS)assert.throws(()=>applyTrainingCard(next,other.id),/本场已安排/);
  assert.equal(next.cards[card.id],1);
 }
});
test('wrong phase, unknown cards and invalid inventory reject without mutation',()=>{
 for(const phase of ['coach','draft','live','review','postgame','reward','won','lost'])assert.throws(()=>applyTrainingCard({...state(),phase},'trainThree'),/仅可在赛前/);
 for(const key of ['unknown','constructor','__proto__',null,undefined,{},[]])assert.throws(()=>applyTrainingCard(state(),key),/未知训练卡/);
 for(const v of [0,-1,1.5,NaN,Infinity,'1',null,undefined])assert.throws(()=>applyTrainingCard({...state(),cards:{trainThree:v}},'trainThree'),/没有可用/);
 const old={phase:'ready',cards:{trainThree:1}};
 assert.equal(applyTrainingCard(old,'trainThree').trainingCard,'trainThree');
 assert.equal(old.cards.trainThree,1);
 assert.deepEqual(trainedRoster([athlete],null),[athlete]);
 assert.throws(()=>trainedRoster([athlete],'unknown'),/未知训练卡/);
});
test('each card changes exactly its existing performance attributes; value, tendencies, energy/FT unchanged',()=>{
 const effects={
  trainThree:{r:[90,90,93,90]},
  trainMid:{r:[90,93,90,90]},
  trainInterior:{r:[93,90,90,93],reb:93},
  trainPlaymaking:{pass:93,handle:93},
  trainDefense:{d:[93,93,93,93]},
  trainAll:{r:[92,92,92,92],d:[92,92,92,92],pass:92,handle:92,reb:92,draw:92}
 };
 for(const [key,expected] of Object.entries(effects))assert.deepEqual(trainPlayer(athlete,key),{...athlete,...expected});
 const enhanced={...athlete,r:[99,100,0,90],d:[99,100,0,90],pass:99,handle:100,reb:0};
 const next=trainPlayer(enhanced,'trainAll');
 assert.deepEqual(next.r,[100,100,0,92]);assert.deepEqual(next.d,[100,100,0,92]);
 assert.equal(next.pass,100);assert.equal(next.handle,100);assert.equal(next.reb,0);
 // Existing special bonuses must not be downgraded if caller passes an already boosted card.
 assert.equal(trainPlayer({...athlete,pass:105},'trainAll').pass,105);
 assert.equal(athlete.pass,90);
});
test('all actual roster members boosted, input remains intact, repeat preview is idempotent from base and next match untreated after clear',()=>{
 const teams=loadRosters(),before=structuredClone(teams),s=applyTrainingCard(state(),'trainThree');
 const snapshot=trainedRoster(teams[0],s.trainingCard);
 assert.equal(snapshot.length,teams[0].length);
 for(let i=0;i<snapshot.length;i++){
  assert.equal(snapshot[i].r[2],Math.min(100,Math.round(teams[0][i].r[2]*1.03)));
  assert.equal(snapshot[i].r[1],teams[0][i].r[1]);
 }
 assert.deepEqual(snapshot,trainedRoster(teams[0],s.trainingCard));
 assert.deepEqual(teams,before);
 snapshot[0].r[0]=0;snapshot[0].d[0]=0;snapshot[0].w[0]=0;
 assert.deepEqual(teams,before);
 const cleared={...s,trainingCard:null};
 assert.deepEqual(trainedRoster(teams[0],cleared.trainingCard),before[0]);
 assert.equal(cleared.cards.trainThree,1);
});
test('actual match with trained roster is legal, reproducible and does not change either original team',async()=>{
 const base=loadRosters(),copy=structuredClone(base);
 const teams=[trainedRoster(base[0],'trainAll'),base[1]];
 const a=await playGame({teams,seed:42}),b=await playGame({teams,seed:42});
 assert.deepEqual(a,b);assert.deepEqual(base,copy);
 for(let side=0;side<2;side++)assert.equal(a.stats[side].reduce((n,p)=>n+p.pts,0),a.score[side]);
});
