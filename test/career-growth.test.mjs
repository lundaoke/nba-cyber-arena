import test from 'node:test';
import assert from 'node:assert/strict';
import {newGrowth,growthOffers,signOffer,beginSeason,growthOptions,applyGrowth,careerCard} from '../src/career-growth.mjs';
import {database} from '../src/data.mjs';
import {createEngine} from '../src/engine.mjs';
import {mechanismRosters} from '../test-support/mechanism-rosters.mjs';

const clubs=['CLE','MIA','LAL'];
const offerFor=(g,y,kind='stable',club='CLE')=>growthOffers(g,y,clubs).find(x=>x.club===club&&x.kind===kind);
const actionFor=(g,id)=>growthOptions(g,g.seasonEnd).find(x=>x.id===id);
function start(kind='stable'){
  const g=newGrowth();
  signOffer(g,2004,offerFor(g,2004,kind));
  beginSeason(g,2004);
  return g;
}
function unchanged(g,fn){
  const before=structuredClone(g);
  assert.throws(fn);
  assert.deepEqual(g,before);
}

test('offers use eligible clubs and preserve all three negotiation windows, even after bridge deals',()=>{
  const g=newGrowth();
  assert.deepEqual(growthOffers(g,2004,[]),[]);
  for(let year=2004;year<=2026;year++){
    const offers=growthOffers(g,year,[...clubs,clubs[0]]);
    const limit=[2010,2014,2018,2026].find(y=>y>=year);
    assert.deepEqual(new Set(offers.map(x=>x.club)),new Set(clubs));
    assert.equal(new Set(offers.map(x=>x.id)).size,offers.length);
    for(const o of offers){
      assert.ok(o.annual>0&&o.annualBudget>0&&o.detail&&o.label);
      assert.doesNotMatch(o.detail,/体力/);
      assert.ok(Number.isInteger(o.years)&&o.years>0&&year+o.years-1<=limit);
    }
    if(year<limit)assert.ok(offers.some(o=>o.years>1)&&offers.some(o=>o.years===1));
  }
  for(const year of [2004,2005,2009,2011,2013,2015,2017,2019,2023,2026]){
    signOffer(g,year,offerFor(g,year,'short'));
    assert.equal(g.contract.until,year);
    beginSeason(g,year);
  }
  assert.equal(g.age,41);
});

test('one salary payment per season, no double settlement, stale quotes or overwritten live contracts',()=>{
  const g=newGrowth(),offer=offerFor(g,2004);
  for(const invalid of [null,{...offer,years:99},{...offer,annual:999},{...offer,annualBudget:999}]){
    unchanged(g,()=>signOffer(g,2004,invalid));
  }
  unchanged(g,()=>signOffer(g,2005,offer));
  signOffer(g,2004,offer);
  assert.equal(g.contract.until,2007);
  offer.annual=0;
  assert.ok(g.contract.annual>0);
  for(let year=2004;year<=g.contract.until;year++){
    unchanged(g,()=>signOffer(g,year,offerFor(g,year,'short')));
    const cash=g.cash;
    beginSeason(g,year);
    assert.equal(g.cash,Math.round((cash+g.contract.annual)*100)/100);
    assert.equal(g.budget,g.contract.annualBudget);
    unchanged(g,()=>beginSeason(g,year));
    unchanged(g,()=>beginSeason(g,year-1));
    applyGrowth(g,year,'three');
  }
  signOffer(g,2008,offerFor(g,2008,'stable'));
  assert.equal(g.contract.until,2010);
});

test('short-term income, long security and salary concessions have different costs and rewards',()=>{
  const secure=start(),short=start('short'),cut=start('contend');
  assert.ok(short.cash>secure.cash&&secure.cash>cut.cash);
  assert.ok(short.contract.years<secure.contract.years);
  assert.ok(short.budget>secure.budget&&secure.budget>cut.budget);
  for(const g of [secure,short,cut])assert.equal(g.energy,100);
  assert.ok(cut.fame>secure.fame);
  assert.deepEqual(short.skills,secure.skills);
  assert.deepEqual(cut.skills,secure.skills);
  const ordinary=offerFor(short,2005,'stable');
  short.fame+=12;
  assert.ok(offerFor(short,2005,'stable').annual>ordinary.annual);
  assert.ok(offerFor(short,2005,'stable','CLE').annualBudget>offerFor(short,2005,'stable','MIA').annualBudget);
});

test('off-court choices ignore the stored match energy and never change it, even in old saves',()=>{
  const g=start();
  const choices=growthOptions(g,2004);
  assert.deepEqual(choices.map(o=>o.id),['coach','rim','mid','three','post','defense','conditioning','recover','commercial','rest']);
  for(const energy of [0,37.5,100])for(const {id,cost,detail,disabled} of choices){
    const copy=structuredClone(g);
    copy.energy=energy;
    assert.deepEqual(growthOptions(copy,2004),choices);
    assert.doesNotMatch(detail,/体力/);
    assert.equal(disabled,false);
    applyGrowth(copy,2004,id);
    assert.equal(copy.energy,energy);
    if(cost){
      assert.equal(copy.budget,g.budget-cost);
      assert.ok(Object.keys(copy.skills).some(k=>copy.skills[k]>g.skills[k]));
    }
  }
  g.energy=29;
  g.contract.load=10;
  delete g.annualActions;
  applyGrowth(g,2004,'recover');
  assert.ok(g.skills.recovery>newGrowth().skills.recovery);
  assert.equal(g.energy,29);
  beginSeason(g,2005);
  assert.equal(g.energy,100);
});

test('annual budgets buy distinct amounts of practice across a long season',()=>{
  function repeat(kind){
    const g=start(kind);
    const first=actionFor(g,'three').cost;
    let completed=0,spent=0;
    for(let i=0;i<16;i++){
      const option=actionFor(g,'three');
      if(option.disabled)break;
      assert.equal(option.cost,first+i);
      applyGrowth(g,2004,'three');
      spent+=option.cost;
      completed++;
    }
    assert.equal(g.budget,g.contract.annualBudget-spent);
    assert.ok(g.budget>=0&&g.budget<actionFor(g,'three').cost);
    assert.equal(g.energy,100);
    unchanged(g,()=>applyGrowth(g,2004,'three'));
    beginSeason(g,2005);
    assert.equal(actionFor(g,'three').cost,first);
    return completed;
  }
  const cut=repeat('contend'),secure=repeat('stable'),short=repeat('short');
  assert.ok(short>secure&&secure>cut);
});

test('a player can train past 94 and 100, with diminishing match impact and stable energy limits',()=>{
  const g=start();
  assert.ok(!('potential' in g));
  g.skills.three=94;
  applyGrowth(g,2004,'three');
  assert.equal(g.skills.three,95);
  assert.equal(actionFor(g,'three').disabled,false);
  g.skills.three=100;
  const before=careerCard(g,2004);
  applyGrowth(g,2004,'three');
  assert.equal(g.skills.three,101);
  const first=careerCard(g,2004);
  applyGrowth(g,2004,'three');
  const second=careerCard(g,2004);
  assert.ok(first.r[2]>100&&first.r[2]-before.r[2]>second.r[2]-first.r[2]);
  assert.ok(first.r[2]<second.r[2]);
  g.skills.recovery=100;g.skills.stam=101;
  applyGrowth(g,2004,'recover');
  assert.equal(g.skills.recovery,101);assert.equal(g.skills.stam,102);
  const card=careerCard(g,2004);
  assert.ok(card.recovery<100&&card.stam<100&&card.stam>card.recovery);
  assert.equal(g.energy,100);
  applyGrowth(g,2004,'rest');
  for(let n=0;n<16;n++)unchanged(g,()=>applyGrowth(g,2004,'rest'));
  g.budget=0;
  unchanged(g,()=>applyGrowth(g,2004,'recover'));
  unchanged(g,()=>applyGrowth(g,2004,'nonexistent'));
  unchanged(g,()=>applyGrowth(g,2005,'commercial'));
});

test('commercial and rest are each available once per season, including after save and reload',()=>{
  const g=start();
  assert.equal(actionFor(g,'rest').disabled,false);
  const before=structuredClone(g);
  applyGrowth(g,2004,'commercial');
  assert.ok(g.fame>before.fame&&g.cash>before.cash&&g.budget>before.budget);
  assert.equal(g.energy,before.energy);
  const restored=JSON.parse(JSON.stringify(g));
  unchanged(restored,()=>applyGrowth(restored,2004,'commercial'));
  const {fame,budget,skills}=restored;
  applyGrowth(restored,2004,'rest');
  assert.equal(restored.fame,fame);
  assert.equal(restored.budget,budget);
  assert.equal(restored.energy,100);
  assert.equal(restored.skills.stam+restored.skills.recovery,skills.stam+skills.recovery+1);
  applyGrowth(restored,2004,'mid');
  const again=JSON.parse(JSON.stringify(restored));
  unchanged(again,()=>applyGrowth(again,2004,'rest'));
  beginSeason(restored,2005);
  assert.equal(actionFor(restored,'commercial').disabled,false);
  assert.equal(actionFor(restored,'rest').disabled,false);
});

test('23 seasons use finite ratings without personal ceilings, with natural early growth and eventual physical decline',()=>{
  const g=newGrowth(),cards=[];
  for(let y=2004;y<=2026;y++){
    if((g.contract?.until??0)<y)signOffer(g,y,offerFor(g,y));
    beginSeason(g,y);
    assert.equal(g.age,y-1985);
    assert.equal(Object.keys(g.skills).length,11);
    assert.ok(!('potential' in g));
    for(const v of Object.values(g.skills))assert.ok(v>=0&&Number.isFinite(v));
    const p=careerCard(g,y);
    cards.push(p);
    assert.equal(p.yearEnd,y);
    assert.equal(p.yearStart,y-1);
    assert.equal(p.w.reduce((sum,x)=>sum+x,0),100);
    assert.ok([...p.d,...p.r,...p.w,p.draw,p.stam,p.recovery,p.reb,p.pass,p.handle].every(x=>x>=0&&x<110));
    assert.ok(p.ft>0&&p.ft<=1&&p.pos.includes(2));
  }
  const rookie=cards[0],year4=cards[3],prime=cards[9],last=cards.at(-1);
  assert.equal(year4.season,'2006–07');
  assert.ok(year4.r[0]>rookie.r[0]&&year4.pass>rookie.pass&&year4.handle>rookie.handle);
  assert.ok(year4.r[0]>year4.r[2]&&year4.r[3]<prime.r[3]&&year4.d[0]<prime.d[0]);
  assert.ok(last.r[0]<prime.r[0]&&last.d[0]<prime.d[0]&&last.stam<prime.stam);
  assert.ok(prime.stam<=100&&prime.recovery<=100);
  assert.ok(last.pass>last.stam);
  unchanged(g,()=>beginSeason(g,2027));
});

test('the 2007 card is independent from the shared roster and plays reproducibly in both engines',()=>{
  const stock=structuredClone(database.players.LeBron),g=newGrowth();
  const initial=structuredClone(g);
  signOffer(g,2004,offerFor(g,2004));
  for(let year=2004;year<=2007;year++)beginSeason(g,year);
  const teams=mechanismRosters(),card=careerCard(g,2007);
  assert.equal(card.n,'LeBron');
  assert.equal(card.canonicalId,stock.canonicalId);
  teams[0][2]=card;
  const plans=teams.map(t=>({lineup:t.slice(0,5).map(p=>p.n),defense:'stay',pace:0,emphasis:'balanced',crash:'balanced'}));
  for(const simulation of ['classic','spatial']){
    const G=createEngine(teams,{}, {simulation,halfCourt:true});
    const replay=()=>{
      const s=G.make(107,{LeBron:g.energy});
      const record=G.play(s,plans);
      assert.ok(s.seconds[0][2]>0);
      G.validate(s);
      return record;
    };
    assert.deepEqual(replay(),replay());
  }
  card.r[0]=0;card.d[1]=0;card.w[0]=0;card.profile.context='other';
  assert.ok(careerCard(g,2007).r[0]>0);
  assert.deepEqual(database.players.LeBron,stock);
  assert.deepEqual(newGrowth(),initial);
});
