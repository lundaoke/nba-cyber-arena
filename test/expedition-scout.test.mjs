import test from 'node:test';
import assert from 'node:assert/strict';
import {scoutOpponent,reviewMatch} from '../src/expedition-scout.mjs';
import {database,generateExampleRosters} from '../src/data.mjs';
import {playGame,summarize} from '../src/simulate.mjs';
const lookup=(r,t)=>r.findings.find(x=>x.title===t);
test('roster threats select distinct, truthful qualitative specialties, deterministic and no secret ratings',()=>{
 const p=database.players,opp=[p.Curry,p.Shaq,p.Jordan],own=[p.Kawhi,p.Wilt];
 const snap=structuredClone({opp,own});
 const r=scoutOpponent(opp,own);
 assert.equal(r.threats.length,3);assert.equal(r.recommendations.length,3);
 assert.equal(new Set(r.threats.map(t=>t.title)).size,3);
 assert.ok(r.threats.some(t=>t.detail.includes(p.Curry.cn)||t.detail.includes(p.Shaq.cn)));
 assert.ok(r.threats.every(t=>['advice,detail,title','advice,detail,directive,title'].includes(Object.keys(t).sort().join(','))));
 assert.ok(r.threats.every(t=>t.directive===undefined||['arc','paint','three','control'].includes(t.directive)));
 assert.ok(r.threats.some(t=>t.directive));
 assert.ok(!/\b(?:88|90|93|98|99)\b/.test(JSON.stringify(r)));
 assert.deepEqual(r,scoutOpponent(opp,own));assert.deepEqual({opp,own},snap);
});
test('temporary editions and actual roster attributes, not canonical DB lookup, drive scout results',()=>{
 const mk=(n,cn,r,w)=>({n,canonicalId:'Curry',cn,r,w});
 const clone=mk('Curry@clone','镜像','none',[]),actual=mk('Curry@real','实际版本',[60,60,99,60],[10,10,80,0]);
 const own=[{n:'myguest',canonicalId:'Curry',cn:'临时本队球员',d:[99,50,50,50]}];
 const r=scoutOpponent([clone,actual],own);
 assert.deepEqual(r.threats.map(x=>x.title),['外线投射']);
 assert.match(r.threats[0].detail,/实际版本/);assert.doesNotMatch(r.threats[0].detail,/镜像/);
 assert.match(r.threats[0].advice,/本队可优先/);
 assert.equal(scoutOpponent([mk('no-use','极少投射',[60,60,99,60],[70,20,5,5])]).threats.length,0);
});
test('missing and low skills do not manufacture three strengths; public snapshot works',()=>{
 assert.deepEqual(scoutOpponent(null,undefined).threats,[]);
 assert.deepEqual(scoutOpponent([null,{}, {r:[60,60,60,60]}]).threats,[]);
 const r=scoutOpponent([{id:'temporary',name:'临时球员',skills:{three:98}}]);
 assert.equal(r.threats.length,1);assert.match(r.threats[0].detail,/临时球员/);
});
function fixture(){
 const teams=[0,1].map(t=>Array.from({length:7},(_,i)=>({id:`side${t}-${i}`,canonicalId:i===0?'same-name':`c${i}`,name:'球员'+i})));
 const rows=teams.map((team,t)=>team.map((p,i)=>({n:p.id,pts:i===0?30:i===6?(t?12:8):i===5?4:0})).reverse());
 const lineup=teams.map(t=>[t[6].id,t[0].id,t[1].id,t[2].id,t[3].id]);
 rows[0].find(p=>p.n===teams[0][4].id).pts=5;
 rows[1].find(p=>p.n===teams[1][4].id).pts=10;
 return {teams,result:{score:[101,99],possessions:[100,50],stats:rows,decisions:[{plans:lineup.map(lineup=>({lineup}))}]},teamStats:[
  {orb:10,drb:40,to:12,fgm:40,fga:90,tpm:10,tpa:20},
  {orb:8,drb:20,to:9,fgm:35,fga:70,tpm:15,tpa:25}
 ]};
}
test('recorded score, turnover rate, credited rebound denominator, eFG and exact starters used independently',()=>{
 const record=fixture(),snap=structuredClone(record),r=reviewMatch(record);
 assert.match(lookup(r,'比赛结果').detail,/101 : 99.*净胜 2/);
 assert.match(lookup(r,'失误与球权').detail,/12，对手 9.*每百回合失误 本队 12，对手 18/);
 assert.match(lookup(r,'失误与球权').advice,/保持稳健/);
 assert.match(lookup(r,'进攻篮板').detail,/10，对手 8.*33.3%.*16.7%/);
 assert.match(lookup(r,'投篮效率').detail,/50.0%.*60.7%.*10\/20 对 15\/25/);
 assert.match(lookup(r,'投篮效率').advice,/不能凭命中率单独归因/);
 assert.match(lookup(r,'替补得分').detail,/本队 9，对手 14/);
 assert.match(lookup(r,'替补得分').advice,/不必然/);
 assert.deepEqual(record,snap);
 const reverse=reviewMatch(record,1);
 assert.match(lookup(reverse,'比赛结果').detail,/净负 2/);
 assert.match(lookup(reverse,'替补得分').detail,/本队 14，对手 9/);
 assert.match(lookup(reverse,'失误与球权').advice,/减少高风险传球/);
});
test('ties, missing denominators, invalid lineups and absent stats never fabricated',()=>{
 const r=fixture();r.result.score=[99,99];r.result.possessions=[0,50];r.result.decisions[0].plans[0].lineup[0]='missing';
 const review=reviewMatch(r);
 assert.match(lookup(review,'比赛结果').detail,/打平/);
 assert.doesNotMatch(lookup(review,'失误与球权').detail,/每百回合/);
 assert.equal(lookup(review,'替补得分'),undefined);
 assert.deepEqual(reviewMatch(null).findings,[]);
 assert.deepEqual(reviewMatch({result:{}}).findings,[]);
 assert.equal(lookup(reviewMatch({result:{score:[100,null]}}),'比赛结果'),undefined);
 r.teamStats[0].fga=0;assert.equal(lookup(reviewMatch(r),'投篮效率'),undefined);
});
test('team turnovers fallback includes actual team turnovers, absent totals omitted',()=>{
 const r={result:{stats:[[{to:3}],[{to:2}]],teamTurnovers:[2,1],possessions:[50,40]}};
 assert.match(lookup(reviewMatch(r),'失误与球权').detail,/本队 5，对手 3.*本队 10，对手 7.5/);
 delete r.result.teamTurnovers;
 assert.equal(lookup(reviewMatch(r),'失误与球权'),undefined);
});
test('one actual deterministic game: review equals official recorded boxscore, including bench',async()=>{
 const teams=generateExampleRosters({draftSeed:35,rosterSize:8});
 const result=await playGame({teams,seed:29});
 const record={result,teams:teams.map(t=>t.map(p=>({id:p.n,canonicalId:p.n,name:p.cn}))),teamStats:summarize(result)};
 const findings=reviewMatch(record);
 assert.equal(findings.findings.length,5);
 assert.match(lookup(findings,'比赛结果').detail,new RegExp(result.score.join(' : ')));
 const expected=record.teamStats.map(t=>t.to);
 assert.ok(lookup(findings,'失误与球权').detail.includes(`本队 ${expected[0]}，对手 ${expected[1]}`));
 const benchScores=result.stats.map((rows,t)=>rows.filter(p=>!result.decisions[0].plans[t].lineup.includes(p.n)).reduce((a,p)=>a+p.pts,0));
 assert.ok(lookup(findings,'替补得分').detail.includes(`本队 ${benchScores[0]}，对手 ${benchScores[1]}`));
});
