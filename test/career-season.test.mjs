import {test} from 'node:test';
import assert from 'node:assert/strict';
import {database} from '../src/data.mjs';
import {newCareer,careerAction,careerView,eligibleClubs,careerFilm} from '../src/career-season.mjs';
import {careerDeck} from '../src/career-deck.mjs';
const deck=careerDeck(database.players);
const choose=(s,id)=>careerAction(s,{revision:s.revision,id},deck);
const view=s=>careerView(s,deck);
const saved=s=>JSON.parse(JSON.stringify(s));

test('transfer windows reflect an early hometown championship, actual departure and actual return',async()=>{
 const a=newCareer(2);a.yearEnd=2011;a.flags.earlyTitle=a.flags.homeCrown=true;
 assert.deepEqual(eligibleClubs(a),['CLE']);
 const json=saved(a);await assert.rejects(choose(a,'MIA-2011-stable'));assert.deepEqual(a,json);
 const local=await choose(a,'CLE-2011-stable');
 assert.equal(view(local).title,'家乡已经圆梦');
 local.yearEnd=2015;
 assert.deepEqual(eligibleClubs(local),['CLE']);
 assert.doesNotMatch(view(local).title,/回到|救赎/);
 local.yearEnd=2016;assert.doesNotMatch(view(local).title,/救赎/);
 local.yearEnd=2019;assert.deepEqual(eligibleClubs(local),['CLE','LAL']);
 const b=newCareer(2);b.yearEnd=2011;
 const miami=await choose(b,'MIA-2011-stable');
 assert.equal(miami.club,'MIA');assert.equal(miami.growth.contract.until,2014);
 assert.match(view(miami).title,/迈阿密/);
 miami.yearEnd=2015;miami.phase='contract';
 const home=await choose(miami,'CLE-2015-stable');
 assert.equal(home.flags.returned,true);home.yearEnd=2016;assert.match(view(home).title,/救赎/);
 const stay=await choose(miami,'MIA-2015-stable');
 stay.yearEnd=2016;assert.doesNotMatch(view(stay).title,/救赎/);
});
test('birth of an athlete, market, training limits and serialized shared match replay',async()=>{
 let s=newCareer(107);
 s=await choose(s,'CLE-2004-short');
 const opening=s.growth.budget;
 s=await choose(s,'team');s=await choose(s,'commercial');
 assert.ok(s.growth.budget>opening&&s.growth.fame>20);
 const before=saved(s);await assert.rejects(choose(s,'commercial'));assert.deepEqual(s,before);
 assert.equal(s.growth.energy,100);
 assert.equal(s.phase,'match');assert.equal(s.actionsLeft,0);
 await assert.rejects(choose(s,'three'));
 await assert.rejects(careerAction(s,{revision:0,id:'score'},deck));
 let record,frames;
 const r=await careerAction(s,{revision:s.revision,id:'score'},deck,(input,history)=>{record=input;frames=history});
 assert.deepEqual(r,await choose(saved(s),'score'));
 assert.deepEqual((await careerFilm(saved(record))).history,frames);
 assert.ok(r.last.minutes>0&&r.last.score[0]!==r.last.score[1]&&r.last.pts<=r.last.score[0]);
 assert.equal(view(s).phase,'match');
 assert.equal(r.phase,'training');assert.equal(r.actionsLeft,1);
 assert.equal(r.last.mvp.side,r.last.won?0:1);
 assert.ok(r.last.mvp.points<=r.last.score[r.last.mvp.side]);
 assert.deepEqual(view(r).last.mvp,r.last.mvp);
 assert.equal(r.regular.played,1);assert.equal(r.last.startEnergy,100);
 const next=await choose(r,'mid');
 assert.equal(next.phase,'match');assert.equal(next.growth.energy,100);
 await assert.rejects(choose(next,'recover'));
});
test('season deck covers all 23 years and branches with legal opponents and no protagonist clones',()=>{
 for(const [y,clubs] of Object.entries(deck.rivals)){
  for(const [club,candidates] of Object.entries(clubs)){
   assert.ok(candidates.length>=2&&!candidates.includes(club));
   for(const code of [club,...candidates]){
    const roster=deck.teams[y][code];
    assert.ok(roster.length>=8);
    assert.ok(roster.every(p=>p.n!=='LeBron'&&p.canonicalId!=='lebron_james'));
    assert.equal(new Set(roster.map(p=>p.n)).size,roster.length);
   }
  }
 }
 assert.equal(Object.keys(deck.rivals).length,23);
 assert.equal(deck.rivals[2007].CLE[0],'SAS');
});
test('final recap leads to a terminal state without a new salary or match',async()=>{
 let s=newCareer(27);s.yearEnd=2026;s.phase='recap';
 const next=await choose(s,'next');
 assert.equal(next.phase,'retired');assert.equal(view(next).options.length,0);
 await assert.rejects(choose(next,'next'));
});
