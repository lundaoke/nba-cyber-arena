import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {selectChampions,prepareChampionOpponent} from '../src/expedition-champions.mjs';
const {teams}=JSON.parse(readFileSync(new URL('../data/historical-teams.json',import.meta.url),'utf8'));
const legal=new Set(['celtics-1986','bulls-1996','lakers-2001','spurs-2014','warriors-2017','cavaliers-2016']);
const seeded=seed=>()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32;};
test('all possible early Boss pairs permit 3 distinct genuine championship teams',()=>{
 for(const first of teams.filter(t=>t.kind==='historical'&&!t.finalBoss))for(const second of teams.filter(t=>t.kind==='historical'&&!t.finalBoss&&t.id!==first.id)){
  const exclusions=[first.id,second.id],before=structuredClone(teams);
  const picks=selectChampions(teams,exclusions,seeded(27));
  assert.equal(picks.length,3);assert.equal(new Set(picks).size,3);
  assert.ok(picks.every(id=>legal.has(id)&&!exclusions.includes(id)));
  assert.deepEqual(picks,selectChampions(teams,exclusions,seeded(27)));
  assert.deepEqual(teams,before);
 }
});
test('filters fantasy/Olympic/runner-up and malformed duplicates, validates RNG and shortage',()=>{
 const malformed=[{id:'celtics-1986',kind:'fantasy'},...teams,...teams];
 const picks=selectChampions(malformed,[],()=>0);
 assert.equal(new Set(picks).size,3);
 assert.ok(picks.every(id=>legal.has(id)));
 assert.throws(()=>selectChampions(teams,[...legal].slice(0,4),()=>0),/不足/);
 assert.throws(()=>selectChampions(teams,[],()=>1),/随机值/);
 assert.throws(()=>selectChampions(teams,[],()=>NaN),/随机值/);
});
const card=(n,canonicalId=n)=>({n,canonicalId,season:'2015–16',pos:[0,1],r:[70,70,70,70]});
test('preserves all original nonconflicting cards, handles own and intra-champion repeated identities/versions',()=>{
 const stage={name:'冠军队',season:'2015–16',players:['a','b','c','d','e','f','g'].map(n=>card(n))};
 stage.players[5].canonicalId='c';stage.players[6].n='d';
 const own=[card('edition-A','a'),card('b','b')];
 const extra=['replacement-a','replacement-b','replacement-c','replacement-d'].map(n=>card(n));
 const before=structuredClone({stage,own}),calls=[];
 const replace=(p,season,unavailable,slot)=>{
  calls.push(slot);assert.equal(season,stage.season);assert.ok(['a','b','c','d','e','g'].every(id=>unavailable.has(id)));
  return {player:extra.find(p=>!unavailable.has(p.canonicalId)),reason:'同季角色补位'};
 };
 const result=prepareChampionOpponent(stage,own,replace);
 assert.deepEqual(calls,[0,1,5,6]);assert.equal(result.replacements.length,4);
 for(const i of [2,3,4])assert.deepEqual(result.players[i],stage.players[i]);
 assert.equal(new Set(result.players.map(p=>p.n)).size,7);
 assert.equal(new Set(result.players.map(p=>p.canonicalId)).size,7);
 assert.ok(result.players.every(p=>!own.some(q=>q.canonicalId===p.canonicalId||q.n===p.n)));
 assert.equal(result.replacements[0].reason,'同季角色补位');
 assert.deepEqual({stage,own},before);assert.notEqual(result.players[2],stage.players[2]);
});
test('no unnecessary substitutions; contextual temporary identity understood',()=>{
 const stage={season:'2000–01',players:['a','b','c','d','e'].map(n=>card(n))};
 const safe=prepareChampionOpponent(stage,[card('temporary')],()=>{throw Error('unexpected')});
 assert.deepEqual(safe.players,stage.players);assert.deepEqual(safe.replacements,[]);
});
test('refuses insufficient or invalid replacements, including a canonical match hidden behind edition ID',()=>{
 const stage={season:'2000–01',players:['a','b','c','d','e'].map(n=>card(n))};
 const own=[card('a')];
 for(const candidate of [undefined,null,card('different-id','b'),card('b','unseen'),card('edition','a'),{}]){
  assert.throws(()=>prepareChampionOpponent(stage,own,()=>candidate),/无合法/);
 }
 const two=prepareChampionOpponent(stage,own,()=>card('x'));
 assert.deepEqual(two.players.map(p=>p.n),['x','b','c','d','e']);
});
