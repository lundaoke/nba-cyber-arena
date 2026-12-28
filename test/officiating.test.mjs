import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/engine.mjs';
import { normalizeRules, handPressure, shotContact, finishThroughContact } from '../src/officiating.mjs';
import { directReturn } from '../src/passing.mjs';
import { database, loadRosters, seeds } from '../src/data.mjs';
import { playGame } from '../src/simulate.mjs';
import { mechanismRosters } from '../test-support/mechanism-rosters.mjs';

const teams=mechanismRosters();
const defaults={handCheck:false,defensiveContact:'standard',strictInitiation:false};
const strict={handCheck:true,defensiveContact:'strict',strictInitiation:true};
const plansFor=rosters=>rosters.map(team=>({
  lineup:team.slice(0,5).map(p=>p.n),pace:0,emphasis:'balanced',playFocus:'isolation',
  defense:'stay',crash:'balanced'
}));
const seedFor=n=>Math.imul(n,0x9e3779b9)>>>0;

test('rules are copied and frozen before tipoff, with validated values and no player overrides',()=>{
  const input={...strict},engine=createEngine(teams,input),state=engine.make(13);
  Object.assign(input,defaults);
  assert.deepEqual(engine.rules,strict);
  assert.deepEqual(state.rules,strict);
  assert.ok(Object.isFrozen(engine.rules)&&Object.isFrozen(state.rules));
  assert.throws(()=>{state.rules.handCheck=false},TypeError);
  assert.deepEqual(createEngine(teams).rules,defaults);
  assert.deepEqual(normalizeRules({handCheck:true}),{...defaults,handCheck:true});
  for(const invalid of [null,[],false,'strict',{handCheck:1},{handCheck:'false'},
    {defensiveContact:'veryStrict'},{defensiveContact:null},{strictInitiation:'true'},
    {strictInitiation:0},{player:teams[0][0].n},{team:1}]){
    assert.throws(()=>createEngine(teams,invalid));
  }
});

test('whistle and hand-check decisions ignore identities across the built-in player pool',()=>{
  const cards=Object.values(database.players);
  const rules=normalizeRules(strict);
  for(const [i,a] of cards.entries()){
    const b=cards[(i+1)%cards.length];
    const anonymousA={...a,n:'anonymous A',cn:'甲'},anonymousB={...b,n:'anonymous B',cn:'乙'};
    assert.equal(handPressure(rules,a,b),handPressure(rules,anonymousA,anonymousB));
    for(const k of [0,1,2,3])for(const contest of [0,1,2]){
      const outcome=shotContact(rules,a,b,k,contest,true);
      assert.deepEqual(outcome,shotContact(rules,anonymousA,anonymousB,k,contest,true));
      const rates=[outcome.foulProb,outcome.offensive,outcome.noCall];
      assert.ok(rates.every(x=>Number.isFinite(x)&&x>=0)&&rates.reduce((x,y)=>x+y,0)<=1);
    }
  }
});

test('stricter defensive contact increases both shooting and early non-shooting calls',()=>{
  const engines=['loose','standard','strict'].map(defensiveContact=>createEngine(teams,{defensiveContact}));
  for(const k of [0,1,2,3]){
    const [loose,normal,tight]=engines.map(g=>shotContact(g.rules,teams[0][2],teams[1][2],k,1,true));
    assert.ok(loose.foulProb<normal.foulProb&&normal.foulProb<tight.foulProb);
  }
  // The draw before the first whistle is identical across all three variants.
  const plans=plansFor(teams),calls=[0,0,0];
  for(let n=1;n<=512;n++){
    const first=engines.map(g=>g.play(g.make(seedFor(n)),plans,false).events[0]);
    const called=first.map(e=>Number(e.event==='foul'));
    assert.ok(called[0]<=called[1]&&called[1]<=called[2]);
    called.forEach((x,i)=>{calls[i]+=x});
  }
  assert.ok(calls[0]<calls[1]&&calls[1]<calls[2]);
});

test('a shooting foul uses the contact finish for both the shot draw and its direct scoring value',()=>{
  const g=createEngine(teams),plans=plansFor(teams);
  const outcomes=new Set();
  for(let n=1;n<=1024&&outcomes.size<2;n++){
    const s=g.make(seedFor(n)),r=g.play(s,plans,false),[e,ft]=r.events;
    // A subsequent loose-ball effort can spend energy even at zero elapsed time.
    if(e.event!=='shot'||!e.foul||r.events.some(x=>x.event==='orb'))continue;
    const i=teams[0].findIndex(a=>a.n===e.p),a=teams[0][i];
    const sub=g.subNames.indexOf(e.subtype),pts=e.type==='三分'?3:2;
    assert.equal(e.shotForm,100,'first possession starts fully rested');
    const ordinary=g.conversionAtForm(a,sub,['空位','轻扰','强扰'].indexOf(e.contest),e.shotForm,0);
    assert.ok(e.prob>0&&e.prob<ordinary);
    assert.equal(e.prob,finishThroughContact(ordinary,sub));
    assert.equal(e.block,false);
    assert.equal(e.made,e.roll<e.prob);
    assert.equal(ft.event,'ft');
    assert.equal(ft.rolls.length,e.made?1:pts);
    const value=directReturn(pts,ordinary,e.blockP,1,a.ft,0,0,e.prob);
    const expected=e.prob*(pts+a.ft)+(1-e.prob)*pts*a.ft;
    assert.ok(Math.abs(value-expected)<1e-12);
    outcomes.add(e.made);
  }
  assert.equal(outcomes.size,2,'Exercise both an and-one and a missed fouled shot');
});

test('hand-check pressure changes half-court creation without changing fixed-contest conversion',()=>{
  const off=createEngine(teams),on=createEngine(teams,{handCheck:true}),plans=plansFor(teams);
  const ctx={vision:83,space:2,forced:false,trans:false,mo:0};
  function rows(g,context){
    const s=g.make(11),five=g.lineup(s,plans),map=g.matchups(five,0,plans);
    return g.opportunities(five,0,0,map,plans,context,'isolation',4,0,'stay',s.energy);
  }
  const without=rows(off,ctx),withCheck=rows(on,ctx);
  const drive=arr=>arr.find(x=>x.i===0&&x.k===0);
  assert.ok(drive(withCheck).open<drive(without).open);
  assert.ok(drive(withCheck).heavy>drive(without).heavy);
  const unaffected=arr=>arr.filter(x=>x.i!==0||x.k===3);
  assert.deepEqual(unaffected(withCheck),unaffected(without));
  for(const context of [{...ctx,trans:true},{...ctx,afterCatch:true}]){
    assert.deepEqual(rows(on,context),rows(off,context));
  }
  for(const sub of off.subNames.keys())for(const contest of [0,1,2]){
    assert.equal(on.conversion(teams[0][0],sub,contest,88,0),off.conversion(teams[0][0],sub,contest,88,0));
  }
});

test('strict initiation reallocates only eligible shooting calls to offensive fouls and no-calls',()=>{
  const a=teams[0][2],b=teams[1][2];
  const basic=normalizeRules(),enabled=normalizeRules({strictInitiation:true});
  for(const k of [0,1,2,3])for(const contest of [0,1,2])for(const dribble of [false,true]){
    const base=shotContact(basic,a,b,k,contest,dribble);
    const next=shotContact(enabled,a,b,k,contest,dribble);
    assert.equal(base.offensive,0);
    assert.equal(base.noCall,0);
    if(!dribble||contest===0||k===3){
      assert.deepEqual(next,base);
    }else{
      assert.ok(next.foulProb<base.foulProb&&next.offensive>0&&next.noCall>0);
      assert.ok(Math.abs(next.foulProb+next.offensive+next.noCall-base.foulProb)<1e-12);
    }
  }
});

test('a called initiation costs the shooter one foul and one turnover, a no-call leaves a live shot',()=>{
  const rosters=loadRosters(),plans=plansFor(rosters);
  const g=createEngine(rosters,{strictInitiation:true,defensiveContact:'strict'});
  let charge=false,noCall=false;
  // Inspect isolated first plays so previous fouls, putbacks and free throws cannot mask accounting errors.
  for(let n=1;n<=8192&&!(charge&&noCall);n++){
    const s=g.make(seedFor(n)),r=g.play(s,plans,false),[first,second]=r.events;
    if(first.event==='violation'&&second?.initiation==='offensive'){
      const player=s.stats[0].find(p=>p.n===second.p);
      assert.equal(first.p,second.p);
      assert.equal(second.event,'offfoul');
      assert.deepEqual([player.pf,player.to,player.fga,player.fta],[1,1,0,0]);
      assert.equal(s.stats.flat().reduce((v,p)=>v+p.to,0),1);
      assert.equal(s.stats.flat().reduce((v,p)=>v+p.pf,0),1);
      assert.deepEqual(s.qf,[0,0]);
      assert.deepEqual(s.score,[0,0]);
      assert.deepEqual(s.teamTo,[0,0]);
      assert.equal(s.ball,1);
      assert.ok(!r.events.some(e=>e.event==='shot'||e.event==='ft'));
      g.validate(s);
      charge=true;
    }
    if(first.initiation==='noCall'&&(first.made||second?.event==='drb')){
      const player=s.stats[0].find(p=>p.n===first.p);
      assert.equal(first.event,'shot');
      assert.equal(first.foul,false);
      assert.deepEqual([player.fga,player.fgm,player.to,player.pf,player.fta],[1,Number(first.made),0,0,0]);
      assert.deepEqual(s.qf,[0,0]);
      assert.deepEqual(s.score,[first.points,0]);
      assert.ok(!r.events.some(e=>e.event==='ft'||e.event==='offfoul'));
      g.validate(s);
      noCall=true;
    }
  }
  assert.ok(charge&&noCall,'Both strict-initiation outcomes must be exercised');
});

test('a fixed seed replays complete games under default and explicit officiating rules',async()=>{
  const options={teams,seed:seeds.exampleMatch};
  const standard=await playGame(options);
  assert.deepEqual(standard,await playGame({...options,rules:defaults}));
  assert.ok(!standard.history.some(r=>r.events?.some(e=>e.initiation)));
  const adjusted=await playGame({...options,rules:strict});
  assert.deepEqual(adjusted.rules,strict);
  assert.deepEqual(adjusted,await playGame({...options,rules:{...strict}}));
});
