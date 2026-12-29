// Issue #7. Observe actual court time, including both ends and overtime.
// Uses the proxy roster from the allocation diagnostic, not a player's save.
import assert from 'node:assert/strict';
import {database} from '../src/data.mjs';
import {historicalDuelRosters} from '../src/expedition.mjs';
import {playGame} from '../src/simulate.mjs';
import {resolveTeamCores,applyTeamCorePlan} from '../src/team-cores.mjs';
import {createExpeditionCoach} from '../src/expedition-coaches.mjs';
import {npcCoach} from '../src/npc.mjs';

const own=['rajon_rondo','Allen Iverson','LeBron','PG13','AD','lamarcus_aldridge','Elvin Hayes',
  'chris_bosh','Nate Thurmond','danny_green','shane_battier','draymond_green'].map(id=>database.players[id]);
const {teams:[opponent]}=historicalDuelRosters(['celtics-1986','top-ten']);
const teams=[own,opponent],seeds=[42,107,271];
const coaches=[createExpeditionCoach('popovich','trust'),npcCoach('normal')].map((coach,t)=>{
  const teamCores=resolveTeamCores(teams[t]);
  return Object.assign(async view=>{
    const cv={...view,teamCores};
    return applyTeamCorePlan(await coach(cv),cv);
  },{responseLevel:coach.responseLevel});
});
const stats=own.map(p=>({id:p.n,seconds:[0,0,0,0,0],poss:0,calls:0,fga:0,fgm:0}));
for(const seed of seeds){
  const game=await playGame({teams,seed,simulation:'spatial',coaches});
  for(const row of stats){
    const p=game.stats[0].find(p=>p.n===row.id);
    row.fga+=p.fga;row.fgm+=p.fgm;
    let seconds=0;
    for(const play of game.history){
      const k=play.lineup?.[0].indexOf(p.n);
      if(!(k>=0))continue;
      const time=play.start-play.clock;
      seconds+=time;row.seconds[k]+=time;
      if(play.team!==0)continue;
      row.poss++;
      row.calls+=play.events.filter(e=>e.event==='call'&&e.p===p.n).length;
    }
    assert.ok(Math.abs(seconds-game.secondsByPlayer[p.n])<1e-6,p.n+' court time mismatch');
  }
}
console.log(JSON.stringify({seeds,stats:stats.map(({seconds,...p})=>({...p,
  minutes:seconds.map(sec=>+(sec/60/seeds.length).toFixed(2)),
  fgPct:p.fga?+(100*p.fgm/p.fga).toFixed(2):null}))}));
