import test from 'node:test';
import assert from 'node:assert/strict';
import {database,loadRosters} from '../src/data.mjs';
import {playGame} from '../src/simulate.mjs';
import {drawGMEvent,GM_EVENT_CATALOG,recordedPossessionTurnover} from '../src/expedition-gm-events.mjs';
import {createExpedition,expeditionAction,expeditionView} from '../src/expedition.mjs';
const own=['Magic','Jordan','LeBron','Duncan','Shaq','Curry'].map(n=>database.players[n]);
const cp={key:'q3-mid',quarter:3,clock:350,stage:'mid'};
function fixture(){
 const stats=own.map(p=>({n:p.n,fgm:5,fga:10,tpm:0,tpa:1,pts:10,ast:2,to:0,orb:1,drb:2,pf:0}));
 return {score:[60,60],stats:[stats,[]],energy:[[80,80,80,80,80,99],[]],seconds:[own.map(()=>600),[]],lastLineups:[own.slice(0,5).map(p=>p.n),[]],run:[0,0]};
}
function eventFor(game,id,checkpoint=cp){
 const used=GM_EVENT_CATALOG.map(x=>x.id).filter(x=>x!==id);
 // Force desired event if eligible, otherwise normal fallback pool.
 const e=drawGMEvent({seed:42,checkpoint,game,teams:[own,[]],used});
 return e.id===id?e:null;
}
test('fatigue and cold target actual on-court player, missing compatible reserve and small sample not misdiagnosed',()=>{
 const g=fixture();g.energy[0][0]=30;g.energy[0][5]=20;
 const e=eventFor(g,'tired');assert.equal(e.evidence.subject.id,'Magic');assert.match(e.evidence.facts[1].value,/无体力/);
 g.energy[0][0]=90;g.energy[0][5]=10;assert.equal(eventFor(g,'tired'),null);
 g.stats[0][1].fga=8;g.stats[0][1].fgm=1;g.stats[0][1].tpa=3;g.stats[0][1].tpm=1;
 const cold=eventFor(g,'cold');assert.equal(cold.evidence.subject.id,'Jordan');assert.match(cold.evidence.facts[1].value,/0\/5 · 1\/3/);assert.match(cold.evidence.note,/不能区分/);
 g.stats[0][1].fga=5;assert.equal(eventFor(g,'cold'),null);
 g.stats[0][5].fga=10;g.stats[0][5].fgm=0;assert.equal(eventFor(g,'cold'),null);
});
test('actual team facts separate rebounds and individual organization clues; fallback carries strategy not diagnosis',()=>{
 const g=fixture();g.stats[1]=[{orb:12,drb:24,tpm:3,tpa:7}];g.stats[0][2].to=4;
 const reb=eventFor(g,'rebound');assert.deepEqual(reb.evidence.facts.map(f=>f.value),['6 / 12','12 / 24']);assert.equal(reb.options[0].directive,'rebound');
 const to=eventFor(g,'turnovers');assert.equal(to.evidence.subject.id,'LeBron');assert.match(to.evidence.note,/不单凭/);
 const scout=eventFor(g,'scout');assert.equal(scout.evidence.kind,'策略选择');assert.match(scout.description,/并非已确认/);
});
test('all 25 catalog options have unique directives; actual evidence populated on eligible phase without modifying source',()=>{
 for(const row of GM_EVENT_CATALOG){assert.equal(new Set(row.options.map(x=>x.directive)).size,3,row.id);}
 const g=fixture(),before=structuredClone(g);
 for(let i=0;i<300;i++){const e=drawGMEvent({seed:i+1,checkpoint:cp,game:g,teams:[own,[]]});assert.ok(e.evidence.kind);assert.ok(e.evidence.facts.every(f=>typeof f.value==='string'));assert.ok(e.evidence.note);}
 assert.deepEqual(g,before);
});
const act=(s,type,extra={})=>expeditionAction(s,{revision:s.revision,type,...extra});
for(const simulation of ['classic','spatial'])test('actual checkpoint previews do not mutate state, replay and choice record real plan: '+simulation,async()=>{
 let s=createExpedition({seed:42,heartMode:true,fullDraft:true,legendStories:true,gmDecisionMode:'interactive',simulation});
 s=await act(s,'hireCoach',{id:s.coachOffer.find(x=>x!=='grandma')});
 while(s.phase==='draft')s=await act(s,'draft',{id:s.offer[0]});
 s=await act(s,'liveStart',{storyKey:expeditionView(s).story.key,storyChoice:'skip'});
 for(let i=0;!s.gmDecision&&i<60;i++)s=await act(s,'liveNext',{fast:!s.live.intermission});
 assert.ok(s.gmDecision);
 const before=JSON.stringify(s),view=expeditionView(s).live.decision;
 assert.equal(JSON.stringify(s),before);assert.deepEqual(expeditionView(s).live.decision,view);
 assert.equal(view.options.length,3);
 for(const o of view.options){assert.equal(o.preview.lineup.length,5);assert.equal(new Set(o.preview.lineup).size,5);assert.ok(o.preview.lineup.includes(o.preview.handler));}
 // All three actual alternatives, from identical saved checkpoint.
 for(const o of view.options){
  const next=await act(JSON.parse(before),'gmEventChoice',{key:view.key,choice:o.id}),row=next.gmDecisionLog.at(-1);
  assert.deepEqual(row.preview,o.preview);assert.ok(row.applied,'missing actual first coach plan');
  for(const key of ['lineup','handler','secondary','pace','emphasis','playFocus','crash','playerTactics','timeoutRun','timeoutDeficit'])assert.deepEqual(row.applied[key],o.preview[key],key);
 }
 s=await act(s,'gmEventChoice',{key:view.key,choice:view.options[0].id});
 for(let i=0;!s.gmDecision&&i<60;i++)s=await act(s,'liveNext',{fast:!s.live.intermission});
 assert.equal(s.gmDecision.stage,'end');
 s=await act(s,'decisionLineup',{strategy:'energy'});
 const saved=JSON.stringify(s),end=expeditionView(s).live.decision;
 assert.equal(end.manualLineup,true);assert.ok(end.previous.applied);assert.equal(JSON.stringify(s),saved);
 const o=end.options[0],next=await act(JSON.parse(saved),'gmEventChoice',{key:end.key,choice:o.id});
 assert.deepEqual(next.gmDecisionLog.at(-1).applied.lineup,o.preview.lineup);
});

test('each of the 25 event types has a reachable deterministic fixture and populated evidence',()=>{
 const roster=[...own,database.players.Kobe],seen=new Set();
 for(const {id} of GM_EVENT_CATALOG){
  const g=fixture(),checkpoint={...cp,quarter:4,clock:350,key:'q4-mid'};
  g.stats[0].push({n:'Kobe',fgm:2,fga:3,pts:5,pf:0});g.energy[0].push(99);g.seconds[0].push(120);
  g.stats[0][0].to=5;g.stats[0][1].fga=9;g.stats[0][1].fgm=2;g.stats[0][2].pf=4;
  g.stats[0][5].pts=12;g.stats[0][0].tpm=2;g.stats[0][0].tpa=4;g.energy[0][0]=30;
  g.stats[1]=[{n:'Opp',orb:15,drb:25,tpm:6,tpa:8,fga:12,fgm:8,ast:0,to:0}];
  g.run=id==='surge'?[8,0]:[0,8];g.score=id==='protect'?[68,60]:[60,68];
  const used=GM_EVENT_CATALOG.map(x=>x.id).filter(x=>x!==id);
  const event=drawGMEvent({seed:42,checkpoint,game:g,teams:[roster,[{n:'Opp',cn:'对手'}]],used});
  assert.equal(event.id,id);assert.ok(event.evidence.facts.length>0,id);assert.ok(event.evidence.note,id);seen.add(id);
 }
 assert.equal(seen.size,25);
});

test('recent turnover evidence counts canonical loss per possession, not tag count, and includes team shot-clock violations',()=>{
 const g=fixture();g.stats[0][0].to=1;g.teamTo=[3,0];
 const record=(team,events)=>({team,events,before:[0,0],score:[0,0]});
 const violation=(reason,team=0)=>({event:'violation',team,reason});
 g.history=[
  record(0,[violation('进攻撞人'),{event:'offfoul',team:0}]),
  record(1,[{event:'shot',team:1}]),
  record(0,[violation('24秒/14秒进攻时限违例')]),
  record(1,[{event:'technical',team:0,reason:'防守三秒'},{event:'ft',team:1}]),
  record(0,[violation('24秒/14秒进攻时限违例')]),
  record(1,[{event:'ft',team:1}]),
  record(0,[violation('24秒/14秒进攻时限违例')]),
  record(1,[{event:'violation',team:0,reason:'防守三秒'}])
 ];
 const row=eventFor(g,'turnovers').evidence.facts;
 assert.equal(row.find(f=>f.label==='失误 我/对').value,'4 / 0');
 assert.equal(row.find(f=>f.label==='近 8 球权记录失误').value,'4 / 0');
 // Classic/spatial chronological tag variants and legacy fallback, including
 // spatial offensive foul followed by canonical marker and technical FT.
 g.history=[
  record(0,[{event:'to',team:0,steal:true}]),
  record(1,[{event:'offfoul',team:1},violation('进攻犯规',1),{event:'technical',team:1},{event:'ft',team:0}]),
  record(0,[violation('走步')]),
  record(1,[{event:'offfoul'}]),
  record(0,[{event:'technical',team:1,reason:'防守三秒'},{event:'ft',team:0}]),
  record(1,[violation('八秒违例',1)]),
  record(0,[violation('进攻三秒')]),
  record(1,[{event:'violation',reason:'防守三秒'}]),
  record(0,[{event:'offfoul',team:0},{event:'to',team:0}]),
  record(1,[{event:'shot',team:1}])
 ];
 assert.equal(eventFor(g,'turnovers').evidence.facts.find(f=>f.label==='近 10 球权记录失误').value,'4 / 3');
});

test('rebound headline states observed split, not nonexistent loss of second chances',()=>{
 const g=fixture();g.stats[1]=[{orb:6,drb:19}];
 const e=eventFor(g,'rebound');
 assert.match(e.description,/进攻篮板 6 : 6，防守篮板 12 : 19/);
 assert.doesNotMatch(e.description,/二次机会正在流失/);
 assert.match(e.evidence.note,/未中球数量/);
});

for(const simulation of ['classic','spatial'])test('actual '+simulation+' complete game turnover history reconciles to player + team totals',async()=>{
 const result=await playGame({teams:loadRosters(),seed:42,simulation});
 const counts=[0,1].map(t=>result.history.filter(r=>r.team===t).reduce((sum,r)=>sum+recordedPossessionTurnover(r),0));
 const official=result.stats.map((team,t)=>team.reduce((sum,p)=>sum+p.to,0)+result.teamTurnovers[t]);
 assert.deepEqual(counts,official);
});
