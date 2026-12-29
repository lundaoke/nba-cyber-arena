import test from 'node:test';
import assert from 'node:assert/strict';
import {database} from '../src/data.mjs';
import {positionOrder,primaryPosition,positionFit,positionDepth,assignFive} from '../src/positions.mjs';
import {createEngine} from '../src/engine.mjs';
import {publicView,validatePlan} from '../src/coach.mjs';
import {createExpeditionCoach} from '../src/expedition-coaches.mjs';
import {npcCoach} from '../src/npc.mjs';
import {resolveTeamCores,applyTeamCorePlan,coreRotationBonus} from '../src/team-cores.mjs';
import {generateCustomPlayer} from '../src/custom-player.mjs';
import {recommendPlayers} from '../web/scouting.js';
import {createExpedition,expeditionAction,expeditionView,historicalDuelRosters} from '../src/expedition.mjs';

const {players}=database;
const five=['LeBron','Allen Iverson','PG13','AD','Nate Thurmond'];
const twelve=['rajon_rondo',...five,'lamarcus_aldridge','Elvin Hayes','chris_bosh','danny_green','shane_battier','draymond_green'];
const coaches=[createExpeditionCoach('popovich','trust'),...['easy','normal','hard'].map(d=>npcCoach(d))];
function start(ids,{cores=null,fouled=null,tired=null}={}){
  const own=ids.map(id=>typeof id==='string'?players[id]:id);
  const teams=[own,['Chris Paul','Dwyane Wade','Paul Pierce','Malone','Robinson'].map(id=>players[id])];
  const engine=createEngine(teams,{}, {simulation:'spatial'}),s=engine.make(42);
  if(fouled)s.stats[0].find(p=>p.n===fouled).pf=6;
  if(tired)s.energy[0][own.findIndex(p=>p.n===tired)]=15;
  return {...publicView(s,teams,0,'opening'),teamCores:resolveTeamCores(own,cores)};
}

test('position tiers order the same eligible slots without mutating cards, including season aliases',()=>{
  const base=structuredClone(players.LeBron);
  assert.deepEqual(positionOrder(base),[2,3,0]);
  assert.deepEqual([0,1,2,3,4].map(k=>positionFit(base,k)),[.45,0,1,.85,0]);
  assert.deepEqual(positionDepth([base,players.rajon_rondo]),[1.45,0,1,.85,0]);
  for(const p of Object.values(players)){
    assert.deepEqual(new Set(positionOrder(p)),new Set(p.pos));
    assert.equal(positionFit(p,primaryPosition(p)),1);
  }
  const s=createExpedition({seed:42});
  assert.equal(primaryPosition(s.pool['lebron@2019–20']),0);
  assert.equal(primaryPosition(s.pool['lebron@2017–18']),2);
  assert.equal(primaryPosition(s.pool['lebron@2003–04']),1);
  const {teams}=historicalDuelRosters(['top-ten','bulls-1996']);
  const pippen=teams[1].find(p=>p.canonicalId==='scottie_pippen');
  assert.equal(primaryPosition(pippen),2);
  assert.equal(primaryPosition({...pippen,n:'historical@1:Pippen'}),2);
  assert.deepEqual(players.LeBron,base);
});

test('five-player issue #7 reproducer has one stable assignment and an independent SF handler',async()=>{
  const expected=['Allen Iverson','PG13','LeBron','AD','Nate Thurmond'];
  const permutations=arr=>arr.length===1?[arr]:
    arr.flatMap(p=>permutations(arr.filter(q=>q!==p)).map(rest=>[p,...rest]));
  for(const ids of permutations(five)){
    const view=start(ids);
    assert.deepEqual(view.ownRoster.find(p=>p.n==='LeBron').pos,[2,3,0]);
    for(const coach of coaches){
      const plan=applyTeamCorePlan(await coach(view),view);
      assert.deepEqual(plan.lineup,expected);
      assert.equal(plan.handler,'LeBron');
      // A legal manual lineup and its independent defensive assignment survive.
      const manual={...plan,lineup:five,matchups:{Robinson:'LeBron'}};
      assert.deepEqual(validatePlan(manual,view),manual);
    }
  }
});

test('a genuine point guard shortage permits the emergency slot without hard position limits',async()=>{
  const view=start(['LeBron','Klay','PG13','AD','Nate Thurmond']);
  for(const coach of coaches)assert.equal((await coach(view)).lineup[0],'LeBron');
});

test('forced on-court replacement respects remaining slots, fit and deterministic ties',()=>{
  const lineup=['Allen Iverson','Klay','PG13','AD','Nate Thurmond'];
  for(const bench of [['LeBron','rajon_rondo'],['rajon_rondo','LeBron']]){
    const teams=[[...lineup,...bench],['Chris Paul','Dwyane Wade','Paul Pierce','Malone','Robinson']]
      .map(ids=>ids.map(n=>players[n]));
    const engine=createEngine(teams),s=engine.make(42);
    s.stats[0][0].pf=6;
    const plans=[{lineup},{lineup:teams[1].map(p=>p.n)}];
    const actual=()=>engine.lineup(s,plans)[0].map(i=>teams[0][i].n);
    assert.deepEqual(actual(),['rajon_rondo',...lineup.slice(1)]);
    s.stats[0].find(p=>p.n==='rajon_rondo').ejected=true;
    assert.deepEqual(actual(),['LeBron',...lineup.slice(1)]);
  }
});

test('twelve-player rotations are stable across reordering, preserve dual cores and honor rest and disqualification',async()=>{
  const cores={primary:['LeBron','AD'],auxiliary:'PG13'};
  const open=start(twelve,{cores}),reverse=start([...twelve].reverse(),{cores});
  const lebron=open.ownRoster.find(p=>p.n==='LeBron');
  assert.ok(coreRotationBonus(open,lebron,2)>coreRotationBonus(open,lebron,0));
  for(const coach of coaches){
    const plan=await coach(open);
    assert.deepEqual(plan.lineup,(await coach(reverse)).lineup);
    assert.ok([2,3].includes(plan.lineup.indexOf('LeBron')));
    assert.ok(plan.lineup.includes('AD'));
    for(const restriction of [{fouled:'LeBron'},{tired:'LeBron'}]){
      const view=start(twelve,{cores,...restriction});
      assert.ok(!validatePlan(await coach(view),view).lineup.includes('LeBron'));
    }
  }
});

test('equal ratings and ties still respect custom priorities and stable IDs',async()=>{
  const custom=generateCustomPlayer({name:'Two Guards',basketballCountry:'CHN',season:'2025–26',positions:[1,0]},{seed:55});
  const point={...custom,n:'custom_point',canonicalId:'custom_point',pos:[0,1]};
  const group=[custom,point,'LeBron','AD','Nate Thurmond'];
  for(const coach of coaches){
    const plan=await coach(start(group));
    assert.deepEqual(plan.lineup.slice(0,2),[point.n,custom.n]);
  }
  const ties=five.map(n=>players[n]);
  assert.deepEqual(assignFive(ties,()=>1),assignFive([...ties].reverse(),()=>1));
});

test('expedition public card, core slot and remaining draft slots agree',async()=>{
  const s=createExpedition({seed:42,template:'LeBron'});
  const draft=await expeditionAction(s,{type:'hireCoach',id:s.coachOffer.find(n=>n!=='grandma'),revision:s.revision});
  const view=expeditionView(draft);
  assert.equal(draft.coreSlot,2);
  assert.deepEqual(view.roster.find(p=>p.id==='LeBron').positions,[2,3,0]);
  assert.equal(view.draftSlot,0);
  assert.deepEqual(draft.pool.LeBron.pos,players.LeBron.pos);
});

test('scout recommendations distinguish equivalent primary and emergency cover without excluding either',()=>{
  const own=[1,2,3,4].map(k=>({id:'own'+k,pos:[k]}));
  const available=[{id:'a',pos:[2,3,0]},{id:'z',pos:[0,2,3]}];
  const order=team=>recommendPlayers(available,team).map(x=>x.player.id);
  assert.deepEqual(order(own),['z','a']);
  assert.deepEqual(order([...own].reverse()),['z','a']);
});
