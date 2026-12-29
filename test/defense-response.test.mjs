import assert from 'node:assert/strict';
import test from 'node:test';
import {defenseMemory,observeDefense,adjustPlan,floorWarning} from '../src/defense-response.mjs';
import {advanceGame,playGame} from '../src/simulate.mjs';
import {database,loadRosters} from '../src/data.mjs';
import {npcCoach} from '../src/npc.mjs';
import {createExpeditionCoach} from '../src/expedition-coaches.mjs';
import {ruleCoach} from '../src/coach.mjs';

const team=[database.players.Shaq,database.players.Klay];
const basket={event:'shot',p:'Shaq',type:'低位',made:true};
const relay=[{event:'double',p:'Shaq'},{event:'pass',from:'Shaq',to:'Klay'},
 {event:'catch',from:'Shaq',p:'Klay'},{event:'shot',p:'Klay',contest:'空位',type:'三分',made:true}];
const scored=(m,events=[basket],dead=true)=>observeDefense(m,{events},dead,team);
test('strong coaches react earlier, stop leaking threes earlier, and cannot count the same possession twice',()=>{
 for(const [level,threshold,release] of [['hard',2,2],['normal',3,3],['easy',4,4]]){
  const m=defenseMemory(level);
  for(let n=1;n<=threshold;n++){
   scored(m,[basket,basket]);assert.equal(m.stage,n===threshold?'help':'base');
  }
  scored(m);assert.equal(m.stage,'double');
  const plan={defense:'stay',reason:'常规'};
  assert.equal(adjustPlan(plan,m,['Shaq']).doubleTarget,'Shaq');
  assert.equal(adjustPlan(plan,m,['Klay']),plan);
  assert.equal(adjustPlan({...plan,defense:'press'},m,['Shaq']).defense,'press');
  for(let n=1;n<=release;n++){
   scored(m,relay);assert.equal(m.stage,n===release?'base':'double');
  }
  assert.equal(adjustPlan(plan,m,['Shaq']),plan);
  scored(m);assert.equal(m.stage,'base');
 }
});
test('live sequences delay coach action; a qualified floor leader can warn independently',()=>{
 const m=defenseMemory('normal');
 scored(m);scored(m);
 assert.equal(m.stage,'base');
 assert.equal(floorWarning(m,[database.players['Chris Paul']],[82]),'Shaq');
 assert.equal(floorWarning(m,[database.players['Chris Paul']],[15]),null);
 assert.equal(floorWarning(m,[database.players.ben_wallace],[90]),null);
 scored(m,[basket],false);assert.equal(m.stage,'base');
 scored(m);assert.equal(m.stage,'help');
 scored(m);assert.equal(m.stage,'double');
 scored(m,[relay[0],relay[1],{event:'to',p:'Shaq'}]);
 assert.equal(m.breaks,0);
 for(let i=0;i<5;i++)scored(m,[{...basket,made:false}]);
 assert.equal(m.stage,'base');
});
test('delayed adjustments and real shot history survive period saves and fast playback without extra coach calls',async()=>{
 const teams=loadRosters();teams[0][4]=database.players.Shaq;
 const opts={teams,seed:42,simulation:'spatial',coaches:[createExpeditionCoach('popovich','paint'),npcCoach('hard')]};
 const full=await playGame(opts);
 let saved,again;
 for(let i=0;i<12;i++){
  const {snapshot,result}=await advanceGame(opts,saved,{interactive:true,finishPeriod:true});
  if(result){again=result;break}
  saved=JSON.parse(JSON.stringify(snapshot));
  assert.equal(saved.s.coverage[1].level,'hard');
 }
 assert.deepEqual(JSON.parse(JSON.stringify(again)),JSON.parse(JSON.stringify(full)));
 const {history,...expected}=full;
 assert.deepEqual(await playGame({...opts,keepHistory:false}),expected);
 const {snapshot}=await advanceGame({...opts,coaches:[ruleCoach(),ruleCoach()]},null,{interactive:true});
 assert.equal(snapshot.s.coverage,undefined);
});
