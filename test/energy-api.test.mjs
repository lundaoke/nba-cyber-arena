import test from 'node:test';
import assert from 'node:assert/strict';
import {playGame,summarize} from '../src/simulate.mjs';
import {ruleCoach} from '../src/coach.mjs';
import {createEngine} from '../src/engine.mjs';
import {recover,ENERGY_RATES} from '../src/energy.mjs';
import {mechanismRosters} from '../test-support/mechanism-rosters.mjs';

const teams=mechanismRosters(),ids=teams.flat().map(p=>p.n);
const full=Object.fromEntries(ids.map(id=>[id,100]));

test('implicit, partial and explicit full percentages produce identical complete games',async()=>{
  for(const seed of [1,2069942275]){
    const g=await playGame({teams,seed});
    assert.deepEqual(g.initialEnergyByPlayer,full);
    for(const initialEnergyByPlayer of [{},full,{[ids[0]]:100}]){
      assert.deepEqual(await playGame({teams,seed,initialEnergyByPlayer}),g);
    }
  }
});

test('bad energy fails before opening coaches, even if the bad key is a reserve',async()=>{
  let invoked=0;
  const coach=()=>{invoked++;throw Error('unexpected coach call')};
  const check=input=>playGame({teams,seed:9,initialEnergyByPlayer:input,coaches:[coach,coach]});
  const id=ids.at(-1);
  for(const value of [null,undefined,NaN,Infinity,-Infinity,-.001,100.001,120,'95',true,{},[],new Number(84)]){
    await assert.rejects(check({[id]:value}),e=>e.message.includes('initialEnergyByPlayer')&&e.message.includes(id));
  }
  for(const value of [null,[],new Map(),new Set(),new Date(),true,50,'',Object.create({[id]:50})]){
    await assert.rejects(check(value),/initialEnergyByPlayer/);
  }
  for(const name of ['','not-on-roster',id+' ',teams[1][9].cn,'__proto__','toString',Symbol('not-a-player')]){
    await assert.rejects(check({[name]:50}),/unknown player ID/);
  }
  const getter={[id]:80};
  Object.defineProperty(getter,id,{get(){throw Error('must not execute getter')}});
  await assert.rejects(check(getter),/finite number/);
  assert.equal(invoked,0);
});

test('each side sees the real opening state, detached from the caller, roster and other coach',async()=>{
  const unchanged=structuredClone(teams),input=Object.create(null);
  input[ids[0]]=35;input[ids[10]]=62.375;input[ids.at(-1)]=100;
  const openings=[];
  function coach(side){
    const choose=ruleCoach();
    return async v=>{
      if(v.reason==='opening'){
        openings.push(side);
        assert.equal(v.ownEnergy[0],side===0?35:62.375);
        assert.equal(v.opponentEnergy[0],side===0?62.375:35);
        assert.equal(v.ownEnergy[8],100);
        input[ids[0]]=88;
        v.opponentEnergy[0]=0;
      }
      return choose(v);
    };
  }
  const g=await playGame({teams,seed:88,coaches:[coach(0),coach(1)],initialEnergyByPlayer:input,keepHistory:false});
  assert.deepEqual(openings,[0,1]);
  assert.equal(g.initialEnergyByPlayer[ids[0]],35);
  assert.equal(g.initialEnergyByPlayer[ids[10]],62.375);
  assert.equal(g.initialEnergyByPlayer[ids[9]],100);
  assert.ok(!Object.hasOwn(g,'history'));
  assert.deepEqual(summarize(g).map(t=>t.pts),g.score);
  assert.deepEqual(teams,unchanged);
  assert.deepEqual((await playGame({teams,seed:88,keepHistory:false})).initialEnergyByPlayer,full);
});

test('same display names and historical identities stay distinct by match ID, including prototype-like keys',async()=>{
  const rosters=mechanismRosters();
  const same=[rosters[0][0],rosters[1][0],rosters[0][9],rosters[1][9]];
  const names=['home-17','away-17','__proto__','constructor'];
  same.forEach((p,i)=>Object.assign(p,{n:names[i],cn:'同名',fullName:'Twin',canonicalId:'shared'}));
  const initialEnergyByPlayer=Object.freeze(Object.fromEntries(names.map((id,i)=>[id,40.5+10*i])));
  const opts={teams:rosters,seed:19,initialEnergyByPlayer};
  const g=await playGame(opts);
  assert.deepEqual(JSON.parse(JSON.stringify(g.initialEnergyByPlayer)),g.initialEnergyByPlayer);
  for(const key of ['initialEnergyByPlayer','finalEnergyByPlayer','secondsByPlayer']){
    assert.equal(Object.keys(g[key]).length,20);
    for(const id of names)assert.ok(Object.hasOwn(g[key],id));
  }
  for(const [t,team] of rosters.entries())for(const [i,p] of team.entries()){
    assert.equal(g.initialEnergyByPlayer[p.n],initialEnergyByPlayer[p.n]??100);
    assert.equal(g.secondsByPlayer[p.n],g.seconds[t][i]);
    assert.ok(g.finalEnergyByPlayer[p.n]>=0&&g.finalEnergyByPlayer[p.n]<=100);
  }
  await assert.rejects(playGame({...opts,initialEnergyByPlayer:{shared:68}}),/unknown player ID/);
  rosters[1][0].n=rosters[0][0].n;
  await assert.rejects(playGame(opts),/rosters/);
  assert.throws(()=>createEngine(rosters).make(1),/unique/);
});

test('reserves with zero minutes still recover and are present in every output map',async()=>{
  const rosters=mechanismRosters(),reserve=rosters[0].at(-1);
  const fixed=async v=>({lineup:v.eligibleOwnNames.slice(0,5),pace:0,emphasis:'balanced',defense:'stay',crash:'balanced'});
  const g=await playGame({teams:rosters,seed:55,coaches:[fixed,fixed],initialEnergyByPlayer:{[reserve.n]:0}});
  assert.equal(g.secondsByPlayer[reserve.n],0);
  assert.equal(g.initialEnergyByPlayer[reserve.n],0);
  const ot=g.quarters.length-4;
  const effectiveSeconds=2880+ot*300+ENERGY_RATES.half+(2+ot)*ENERGY_RATES.period+
    g.history.filter(r=>r.event==='timeout').length*ENERGY_RATES.timeout;
  assert.ok(Math.abs(g.finalEnergyByPlayer[reserve.n]-recover(0,effectiveSeconds))<1e-9);
});
