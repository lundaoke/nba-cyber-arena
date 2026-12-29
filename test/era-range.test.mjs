import test from 'node:test';
import assert from 'node:assert/strict';
import {database} from '../src/data.mjs';
import {projectedShooter,plannedWeights} from '../src/shot-profile.mjs';
import {reboundOpportunity} from '../src/floor-balance.mjs';
import {createEngine} from '../src/engine.mjs';
import {publicView} from '../src/coach.mjs';
const pool=database.players;

test('projected shooting raises both skill and willingness for sound-touch pre-2010 interiors',()=>{
 for(const id of ['yao_ming','Garnett','Dave Cowens']){
  const a=pool[id],source=structuredClone(a),modern=projectedShooter(a);
  assert.ok(modern.r[2]>a.r[2]&&modern.w[2]>a.w[2]);
  assert.ok(modern.w[2]<modern.w[3]);
  const pop=plannedWeights(modern,{},'pop');
  assert.ok(pop[2]>modern.w[2]);
  assert.equal(pop.reduce((a,b)=>a+b,0),100);
  assert.equal(projectedShooter(modern),modern);
  assert.deepEqual(projectedShooter({...a,n:'different'}).r,modern.r);
  assert.deepEqual(a,source);
 }
 for(const p of Object.values(pool)){
  const q=projectedShooter(p);
  if(p.pos.includes(2)&&p.pos.includes(3)||p.yearEnd>=2010||p.w[2]>=12&&p.yearEnd>=1980)
   assert.equal(q,p);
  assert.equal(q.w.reduce((a,b)=>a+b),p.w.reduce((a,b)=>a+b));
  assert.ok(q.r[2]>=0&&q.r[2]<=100&&q.w.every(v=>v>=0));
 }
 for(const pos of [[3,2],[2,3],[0,3],[2,3,4]]){
  const hybrid={...pool.yao_ming,pos};
  assert.equal(projectedShooter(hybrid),hybrid);
 }
 const custom={...pool.yao_ming,custom:true};
 assert.equal(projectedShooter(custom),custom);
 assert.equal(projectedShooter(pool.Shaq).w[2],0);
 assert.equal(projectedShooter(pool.Wilt).w[2],0);
});

test('no line and dated scarcity are distinct; a coach sees the projection and the base card stays intact',()=>{
 const teams=[['West','Klay','Tatum','Dirk','yao_ming'],['Curry','Harden','Pippen','Love','Shaq']]
  .map(t=>t.map(id=>pool[id]));
 const base=structuredClone(teams);
 for(const simulation of ['classic','spatial']){
  const g=createEngine(teams,{}, {simulation}),s=g.make(10);
  const view=publicView(s,teams,0,'opening');
  assert.equal(view.ownRoster[4].r[2],projectedShooter(pool.yao_ming).r[2]);
  assert.ok(view.ownRoster[4].projectedRange);
  assert.deepEqual(teams,base);
 }
 const guard={...pool.West,r:[90,90,35,70],w:[40,50,0,10]};
 assert.ok(projectedShooter(guard).r[2]>70);
 assert.equal(projectedShooter(guard).w[2],0);
});
test('historical rebound opportunity uses misses only once and is independent of identity',()=>{
 assert.equal(reboundOpportunity(pool.Wilt),46.7/57.6);
 assert.equal(reboundOpportunity({...pool.Wilt,n:'other',yearEnd:1962}),46.7/61.8);
 assert.ok(reboundOpportunity({yearEnd:1966})<reboundOpportunity({yearEnd:1967}));
 for(const card of [pool.Shaq,pool.Jokic,{}, {...pool.Wilt,custom:true},{...pool.Wilt,eraFixed:true}])
  assert.equal(reboundOpportunity(card),1);
});
