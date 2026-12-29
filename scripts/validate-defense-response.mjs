import {database} from '../src/data.mjs';
import {playGame} from '../src/simulate.mjs';
import {ruleCoach} from '../src/coach.mjs';
import {createExpeditionCoach} from '../src/expedition-coaches.mjs';
import assert from 'node:assert/strict';

const seeds=[42,107,271,812,3912,7129];
const controls=['easy','normal','hard'];
const rows=[];
for(const center of ['Shaq','Jokic'])for(const level of controls)for(const seed of seeds){
 const teams=[['Chris Paul','Klay','rick_fox','robert_horry',center],
  ['West','Harden','Rick Barry','Durant','nikola_vucevic']].map(ids=>ids.map(id=>database.players[id]));
 const coaches=[createExpeditionCoach('jackson','paint'),ruleCoach('balanced')];
 const game=await playGame({teams,seed,coaches,simulation:'spatial',responseLevels:[null,level]});
 const switches=game.decisions.filter(x=>x.reason==='defense-review');
 const events=game.history.filter(r=>r.team===0).flatMap(r=>r.events??[]);
 const calls=events.filter(e=>e.event==='adjustDefense');
 const traps=events.filter(e=>e.event==='double'&&e.p===center);
 for(const x of switches){
  const p=x.plans[1];
  assert.ok(p.defense!=='double'||teams[0].some(a=>a.n===p.doubleTarget));
 }
 rows.push({level,seed,center,poss:game.possessions[0],coachChanges:switches.length,
   calls:calls.length,firstHelp:calls.find(e=>e.action==='help')?.tick??null,
   firstDouble:calls.find(e=>e.action==='double')?.tick??null,
   floorAlerts:events.filter(e=>e.event==='floorRead').length,
   switchesToDouble:calls.filter(e=>e.action==='double').length,traps:traps.length,
   outlets:events.filter(e=>e.event==='postOutlet'&&e.p===center).length});
}
const summary=controls.map(level=>{
 const sample=rows.filter(r=>r.level===level),total=k=>sample.reduce((a,r)=>a+r[k],0);
 return {level,games:sample.length,defensiveChanges:total('coachChanges'),calls:total('calls'),
  switchesToDouble:total('switchesToDouble'),traps:total('traps'),floorAlerts:total('floorAlerts')};
});
console.log(JSON.stringify({seeds,summary,rows},null,2));
