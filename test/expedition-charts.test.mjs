import test from 'node:test';
import assert from 'node:assert/strict';
import {rosterChartData,rosterCharts,playerRadar,comparisonMetrics,decisionChart,decisionChartDetails} from '../web/expedition-charts.js';
import {decisionBrief,decisionCheckpoint,drawGMEvent} from '../src/expedition-gm-events.mjs';
import {database} from '../src/data.mjs';
const player=(id,positions,skills={rim:96,post:96,mid:80,three:90,pass:82,perimeter:90,rimDefense:72,reb:82})=>({id,name:id,positions,skills,handle:90});
test('radar uses qualitative bands, distinct position matching and empty state',()=>{
 const empty=rosterChartData([]);assert.equal(empty.filled,0);assert.ok(empty.dimensions.every(x=>x.grade==='未知'));
 const one=rosterChartData([player('A',[0,1,2,3,4])]);assert.equal(one.filled,1);assert.deepEqual(one.primary,[1,0,0,0,0]);assert.deepEqual(one.coverage,[1,1,1,1,1]);
 assert.equal(one.dimensions[0].grade,'顶尖');assert.equal(one.dimensions[1].grade,'优秀');
 const full=rosterChartData([player('A',[0,1]),player('B',[0]),player('C',[2]),player('D',[3]),player('E',[4])]);assert.equal(full.filled,5);
 const incomplete=rosterChartData([player('A',[0]),player('B',[0]),player('C',[1]),player('D',[2]),player('E',[3])]);assert.equal(incomplete.filled,4);assert.ok(incomplete.missing.includes('中锋'));
 assert.doesNotMatch(rosterCharts(full),/style=/);assert.match(rosterCharts(full),/5\/5/);
 assert.match(playerRadar(player('<x>',[0])),/查看 &lt;x&gt; 能力详情/);
});
test('actual match facts use horn observation, exclude ineligible bench, keep cumulative turnovers and bounded trend',()=>{
 const p=(n,extra={})=>({n,pf:0,pts:3,fgm:1,fga:2,tpm:1,tpa:2,orb:1,drb:2,ast:1,to:1,...extra});
 const s={q:2,clock:720,dead:true,score:[21,20],run:[0,0],energy:[[90,90,90],[100]],qf:[0,0],teamTo:[2,0],
 stats:[[p('a'),p('b',{pf:6}),p('c')],[p('d')]],lastLineups:[['a'],['d']],history:[{q:1,clock:720,score:[0,0]},{q:1,clock:200,score:[15,15]},{q:1,clock:0,score:[21,20]},{q:2,clock:719,score:[30,30]}]};
 const snapshot={s,quarters:[{quarter:1}],pending:'period-break',periodEnd:{run:[6,0],energy:[[60,55,80],[70]],qf:[3,4]}};
 const cp=decisionCheckpoint(snapshot),brief=decisionBrief(snapshot,cp),copy=JSON.parse(JSON.stringify(snapshot));
 assert.equal(brief.teams[0].energy,60);assert.equal(brief.teams[0].benchEnergy,80);assert.equal(brief.teams[0].to,5);assert.equal(brief.teams[0].run,6);assert.equal(brief.teams[0].qf,3);
 assert.deepEqual(brief.trend.at(-1),{elapsed:720,score:[21,20]});assert.ok(brief.trend.every(x=>x.elapsed<=720));assert.deepEqual(snapshot,copy);
 assert.deepEqual(comparisonMetrics(brief,'tired').map(x=>x.key),['energy','benchEnergy','foulRisk']);
 assert.match(decisionChart(brief,{...cp,id:'tired',score:s.score},'<op>'),/&lt;op&gt;/);
 assert.doesNotMatch(decisionChart(brief,{...cp,id:'tired',score:s.score},'对手'),/style=/);
 assert.match(decisionChartDetails(brief,{...cp,id:'tired'}),/双方累计数据/);
 const empty=decisionBrief({s:{...s,stats:[[],[]],lastLineups:[[],[]],history:[]}}, {...cp,stage:'mid'});
 assert.equal(comparisonMetrics(empty,'rhythm')[0].values[0],null);
});
test('Kobe named event remains possible for eligible roster, never for fouled out or ejected player',()=>{
 const own=[database.players.Kobe,database.players.Jordan,database.players.Duncan,database.players.Curry,database.players.LeBron,database.players.Shaq].filter(Boolean);
 const cp={key:'q4-mid',quarter:4,clock:358,stage:'mid'};
 for(const status of ['starter','bench','fouled','ejected']){
  const stats=own.map((p,i)=>({n:p.n,pf:i===0&&status==='fouled'?6:0,ejected:i===0&&status==='ejected',fgm:2,fga:4,pts:4}));
  const game={score:[80,80],stats:[stats,[]],energy:[own.map(()=>80),[]],seconds:[own.map(()=>100),[]],lastLineups:[own.slice(status==='starter'?0:1,status==='starter'?5:6).map(p=>p.n),[]]};
  const seen=Array.from({length:512},(_,i)=>drawGMEvent({seed:i+1,checkpoint:cp,game,teams:[own,[]]}).id).includes('mamba');
  assert.equal(seen,status==='starter'||status==='bench');
 }
});
