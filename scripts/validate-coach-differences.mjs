import {loadRosters} from '../src/data.mjs';
import {createExpeditionCoach} from '../src/expedition-coaches.mjs';
import {npcCoach} from '../src/npc.mjs';
import {playGame,summarize} from '../src/simulate.mjs';
import assert from 'node:assert/strict';
const teams=loadRosters('example-duel'),original=structuredClone(teams);
const count=Number(process.argv[2]??6);if(!Number.isInteger(count)||count<1||count>100)throw Error('expected 1–100 seeds');
const cells=[['popovich','trust',null],['popovich','star','stars'],['popovich','morale','morale'],['thibodeau','trust',null],['thibodeau','offensive','offense'],['jackson','trust',null],['walton','trust',null]];
const reports=[];
for(const [coach,directive,focus] of cells){
 const totals={games:0,wins:0,margin:0,points:0,against:0,threes:0,turnovers:0,assists:0,maxMinutes:0,timeouts:0,highUsage:0,offensive:{},defense:{},lineups:new Set()};
 for(let i=0;i<count;i++){
  const seed=Math.imul(i+1,0x9e3779b9)>>>0||1;
  const g=await playGame({teams,seed,coaches:[createExpeditionCoach(coach,directive,null,focus),npcCoach('hard')]});
  assert.equal(g.stats[0].reduce((a,p)=>a+p.pts,0),g.score[0]);assert.equal(g.stats[1].reduce((a,p)=>a+p.pts,0),g.score[1]);
  const own=summarize(g)[0];totals.games++;totals.wins+=Number(g.winner===0);totals.margin+=g.score[0]-g.score[1];totals.points+=g.score[0];totals.against+=g.score[1];totals.threes+=own.tpa;totals.turnovers+=own.to;totals.assists+=own.ast;totals.maxMinutes+=Math.max(...g.seconds[0])/60;
  totals.timeouts+=g.history.filter(h=>h.event==='timeout'&&h.team===0).length;
  for(const decision of g.decisions){const p=decision.plans[0];totals.highUsage+=Object.values(p.playerTactics??{}).filter(t=>t.usage==='high').length;totals.offensive[p.emphasis]=(totals.offensive[p.emphasis]??0)+1;totals.defense[p.defense]=(totals.defense[p.defense]??0)+1;totals.lineups.add(p.lineup.join('|'))}
 }
 const {lineups,...summary}=totals;const report={coach,directive,focus,...summary,uniqueLineups:lineups.size,maxMinutesPerGame:totals.maxMinutes/count};reports.push(report);console.log(JSON.stringify(report));
}
assert.deepEqual(teams,original);console.log('SUMMARY',JSON.stringify({games:reports.length*count,seedCount:count,baseRatingsUnchanged:true,notice:'Same rosters and paired seeds; no win-rate tuning; Walton here isolates coaching decisions, match perks are separately tested.'}));
