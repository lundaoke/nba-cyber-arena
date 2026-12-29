import test from 'node:test';
import assert from 'node:assert/strict';
import {recruitEvaluator,recommendRecruits} from '../src/recruit-fit.mjs';
import {createExpedition,expeditionAction,expeditionView,identity} from '../src/expedition.mjs';
import {mechanismRosters} from '../test-support/mechanism-rosters.mjs';

const act=(s,type,data={})=>expeditionAction(s,{revision:s.revision,type,...data});
async function ready(options={}){
  let s=createExpedition({seed:42,...options});
  s=await act(s,'hireCoach',{id:s.coachOffer.find(id=>id!=='grandma')});
  while(s.phase==='draft')s=await act(s,'draft',{id:s.offer[0]});
  assert.equal(s.phase,'ready');
  Object.assign(s.cards,{recruit:2,scout:1,refresh:1});
  return s;
}
// All mechanism cards used here are single-position players.
const covered=team=>new Set(team.flatMap(p=>p.pos)).size;
const choose=(team,pool,options={})=>recommendRecruits({
  pool,count:3,evaluate:recruitEvaluator({roster:team,limit:12,coverage:covered}),
  weight:()=>1,draw:rows=>rows[0],...options
});

test('a missing position takes priority, including when a full team must release a legal player',()=>{
  const [home,away]=mechanismRosters(),roster=home.filter(p=>!p.pos.includes(4));
  const evaluate=recruitEvaluator({roster,limit:roster.length,coverage:covered,
    protectedIds:[roster[0].n,roster[1].n],temporaryIds:[roster.at(-1).n]});
  const fit=evaluate(away[4]);
  assert.ok(fit.score>0&&fit.slots===1);
  assert.match(fit.reason,/中锋/);
  assert.ok(roster.slice(2).some(p=>p.n===fit.replaceId));
  const picks=choose(roster,away,{evaluate});
  assert.ok(away.find(p=>p.n===picks[0]).pos.includes(4));
  const oneBig=[...roster,home[4]];
  const depth=recruitEvaluator({roster:oneBig,limit:12,coverage:covered})(away[4]);
  assert.match(depth.reason,/仅一人能打中锋/);
  assert.equal(depth.replaceId,null);
});

test('a shooting deficit favors a real shooting threat over the same rating with no attempts',()=>{
  const [roster,candidates]=mechanismRosters();
  for(const p of roster){p.r[2]=55;p.w[2]=0;}
  const shooter={...candidates[1],r:[83,87,97,62],w:[20,20,55,5]};
  const inside={...shooter,n:'non-shooter',w:[75,20,0,5]};
  const evaluate=recruitEvaluator({roster,limit:12,coverage:covered});
  assert.ok(evaluate(shooter).score>evaluate(inside).score);
  assert.match(evaluate(shooter).reason,/外线投射/);
  assert.equal(choose(roster,[inside,shooter,candidates[3]])[0],shooter.n);
});

test('identity aliases and retained stars cannot occupy additional recommendation slots',()=>{
  const [team,away]=mechanismRosters();
  const pool=away.map((p,i)=>({...p,valueScore:i<5?8:2}));
  pool[6].canonicalId=pool[5].n;
  const star=p=>p.valueScore>=6;
  const ids=choose(team,pool,{count:5});
  const selected=ids.map(id=>pool.find(p=>p.n===id));
  assert.equal(new Set(selected.map(identity)).size,5);
  assert.equal(selected.filter(star).length,1);
  const reroll=choose(team,pool,{retained:[pool[0]],count:3});
  assert.ok(reroll.every(id=>!star(pool.find(p=>p.n===id))));
});

test('pregame suggestions replay without changing the roster, skip locked people and support safe replacement',async()=>{
  const s=await ready();
  const [gone]=Object.keys(s.pool).filter(id=>!s.roster.includes(id)&&!s.locked.includes(identity(s.pool[id])));
  s.eliminated.push(gone);
  s.shielded=s.roster[0];
  s.boundGift=s.roster[1];
  const before=structuredClone(s),opened=await act(s,'recruitOpen');
  assert.deepEqual(s,before);
  assert.deepEqual(await act(JSON.parse(JSON.stringify(s)),'recruitOpen'),opened);
  assert.deepEqual(opened.roster,before.roster);
  assert.equal(opened.cards.recruit,2);
  const publicCards=expeditionView(opened).recruitOffer;
  assert.equal(publicCards.length,3);
  const forbidden=new Set([...s.locked,...s.roster.concat(s.eliminated).map(id=>identity(s.pool[id]))]);
  for(const p of publicCards){
    assert.ok(!forbidden.has(p.canonicalId));
    assert.ok(p.recruitFit.reason.length>0);
    assert.ok(s.roster.includes(p.recruitFit.replaceId));
    assert.ok(![s.shielded,s.boundGift].includes(p.recruitFit.replaceId));
    assert.ok(!Object.hasOwn(p.recruitFit,'score'));
  }
  const pick=publicCards[0];
  for(const release of [null,s.shielded,s.boundGift])
    await assert.rejects(act(opened,'recruit',{id:pick.id,release}));
  await assert.rejects(act(opened,'recruit',{id:gone,release:pick.recruitFit.replaceId}));
  const accepted=await act(opened,'recruit',{id:pick.id,release:pick.recruitFit.replaceId});
  assert.ok(accepted.roster.includes(pick.id)&&!accepted.roster.includes(pick.recruitFit.replaceId));
  assert.equal(accepted.cards.recruit,1);
  assert.equal(accepted.recruitOffer,null);
});

test('five-player scouting, single redraw, batch redraw and archived choices preserve their costs',async()=>{
  const s=await ready({poolPreset:'2000-2019',challenge:'no-superstar'});
  const opened=await act(s,'recruitOpen',{useScout:true});
  assert.equal(opened.cards.scout,0);
  assert.equal(opened.recruitOffer.length,5);
  const next=await act(opened,'refreshOne',{id:opened.recruitOffer[2]});
  assert.ok(!opened.recruitOffer.includes(next.recruitOffer[2]));
  for(const i of [0,1,3,4])assert.equal(next.recruitOffer[i],opened.recruitOffer[i]);
  const batch=await act(next,'recruitRefresh');
  assert.equal(batch.cards.refresh,0);
  assert.equal(batch.cards.recruit,2);
  assert.equal(batch.recruitOffer.length,5);
  const archived=JSON.parse(JSON.stringify(batch));
  const view=expeditionView(archived);
  assert.equal(view.singleRefreshes,0);
  assert.deepEqual(view.recruitOffer.map(p=>p.id),batch.recruitOffer);
  for(const p of view.recruitOffer){
    assert.ok(p.valueScore<6);
    assert.ok(!next.recruitOffer.includes(p.id));
    const year=Number(p.season.slice(0,4));
    assert.ok(year>=2000&&year<=2019);
  }
  await assert.rejects(act(archived,'refreshOne',{id:archived.recruitOffer[0]}));
});

test('short legal pools fail atomically and a suitable player above the former ceiling can appear immediately',async()=>{
  const s=await ready();
  const allowed=Object.values(s.pool).filter(p=>!s.locked.includes(identity(p))&&!s.roster.includes(p.n));
  const retained=[allowed.find(p=>p.valueScore>3),...allowed.filter(p=>p.valueScore<=3).slice(0,2)];
  const people=new Set(retained.map(identity));
  s.locked.push(...allowed.filter(p=>!people.has(identity(p))).map(identity));
  const before=structuredClone(s);
  await assert.rejects(act(s,'recruitOpen',{useScout:true}),/合法补强候选不足/);
  assert.deepEqual(s,before);
  const offered=await act(s,'recruitOpen');
  assert.ok(offered.recruitOffer.includes(retained[0].n));
  await assert.rejects(act(offered,'recruitRefresh'),/合法补强候选不足/);
  assert.equal(offered.cards.refresh,1);
  assert.equal(offered.cards.recruit,2);
});
