import test from 'node:test';
import assert from 'node:assert/strict';
import {draftCandidateCue,rosterChartData,rosterCharts,playerRadar,comparisonMetrics,decisionChart,decisionChartDetails} from '../web/expedition-charts.js';
import {decisionBrief,decisionCheckpoint,drawGMEvent} from '../src/expedition-gm-events.mjs';
import {database} from '../src/data.mjs';
const player=(id,positions,skills={rim:96,post:96,mid:80,three:90,pass:82,perimeter:90,rimDefense:72,reb:82})=>({id,name:id,positions,skills,handle:90});
test('radar uses qualitative bands, distinct position matching and empty state',()=>{
 const empty=rosterChartData([]);assert.equal(empty.filled,0);assert.ok(empty.dimensions.every(x=>x.grade==='未知'));
 const one=rosterChartData([player('A',[0,1,2,3,4],{rim:96,post:96,mid:80,three:90,pass:99})]);assert.equal(one.filled,1);assert.deepEqual(one.primary,[1,0,0,0,0]);assert.deepEqual(one.coverage,[1,1,1,1,1]);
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

test('draft cues use legal positions, visible qualitative strengths and incremental distinct-player coverage',async()=>{
 const {rosterMatchup,coachDecisionCue}=await import('../web/expedition-charts.js');
 const existing=[player('A',[0,1]),player('B',[0])];
 const cue=draftCandidateCue(existing,player('C',[2,3]),2);
 assert.equal(cue.fit,'主位置符合');assert.equal(cue.coverageGain,1);assert.equal(cue.contribution,'首发覆盖 +1');
 assert.equal(cue.strong[0].label,'内线进攻');assert.equal(cue.strong[0].grade,'顶尖');
 assert.equal(draftCandidateCue(existing,player('D',[0]),4).fit,'不同位置');
 assert.equal(draftCandidateCue(existing,player('D',[0]),1).coverageGain,0);
 assert.equal(draftCandidateCue(existing,player('D',[0,1]),1).fit,'可兼任本轮位置');
 const matchup=rosterMatchup(existing,[player('F',[3],{rim:50,post:50,three:90,mid:80,pass:82,perimeter:90,rimDefense:72,reb:82})]);
 assert.equal(matchup[0].label,'内线进攻');assert.ok(matchup[0].gap>0);assert.equal(matchup[0].opponent,'一般');
 const coach=coachDecisionCue({abilities:[{name:'进攻',grade:'顶尖'},{name:'防守',grade:'良好'},{name:'轮换',grade:'精通'}],specialAbility:{name:'特殊'}});
 assert.deepEqual(coach.strengths.map(x=>x.name),['进攻','轮换']);assert.equal(coach.weak.name,'防守');assert.equal(coach.special.name,'特殊');
});
test('recent-points display uses only last completed actual possessions, never future or timeout entries',()=>{
 const history=Array.from({length:12},(_,i)=>({q:1,clock:700-i*10,team:i%2,events:[],before:[i,i],score:[i+1,i+1]}));
 history.splice(8,0,{q:1,clock:625,event:'timeout',team:0,score:[8,8]});
 history.push({q:2,clock:700,team:0,events:[],before:[12,12],score:[100,100]});
 const s={q:2,clock:720,stats:[[],[]],score:[12,12],history,lastLineups:[[],[]]};
 const b=decisionBrief({s},{quarter:1,clock:0,stage:'end'});
 assert.deepEqual(b.recent,{count:10,score:[10,10]});
 assert.match(decisionChart(b,{quarter:1,clock:0,stage:'end',id:'rhythm',score:[12,12]},'对手'),/近 10 个球权/);
});

test('combo guards move to the vacancy then return to their stronger role, independent of pick order',()=>{
 const pg=player('PG',[0]),sg=player('SG',[1]);
 const creator=player('creator',[1,0],{pass:99,rim:78,mid:75,three:82});
 const scorer=player('scorer',[0,1],{pass:75,rim:97,mid:94,three:81});
 for(const [combo,preferred] of [[creator,0],[scorer,1]]){
  const base=structuredClone(combo);
  assert.deepEqual(rosterChartData([combo]).slots,[preferred]);
  assert.deepEqual(rosterChartData([combo,pg]).slots,[1,0]);
  assert.deepEqual(rosterChartData([sg,combo]).slots,[1,0]);
  assert.deepEqual(rosterChartData([pg,sg,combo]).slots,[0,1,preferred]);
  assert.deepEqual(rosterChartData([combo,sg,pg]).slots,[preferred,1,0]);
  assert.deepEqual(combo,base);
 }
 assert.deepEqual(rosterChartData([creator,pg,sg,scorer]).primary,[2,2,0,0,0]);
 assert.deepEqual(rosterChartData([creator,pg,sg,scorer]).slots,[0,0,1,1]);
 assert.equal(draftCandidateCue([pg],creator).depth,0);
});
test('whole roster rebalances across a chain of eligible slots when trading a center for a point guard',()=>{
 const chain=[player('a',[0,1]),player('b',[1,2]),player('c',[2,3]),player('d',[3,4])];
 const before=rosterChartData([...chain,player('C',[4])]),after=rosterChartData([...chain,player('PG',[0])]);
 assert.deepEqual(before.slots,[0,1,2,3,4]);assert.deepEqual(after.slots,[1,2,3,4,0]);
 assert.deepEqual(before.primary,after.primary);
 assert.equal(after.filled,5);assert.deepEqual(after.missing,[]);
});
