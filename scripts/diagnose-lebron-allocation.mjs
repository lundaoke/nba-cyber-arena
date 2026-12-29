import {database} from '../src/data.mjs';
import {auditPossessions} from './possession-audit.mjs';
import {historicalDuelRosters} from '../src/expedition.mjs';
import {playGame} from '../src/simulate.mjs';
import {resolveTeamCores,applyTeamCorePlan} from '../src/team-cores.mjs';
import {createExpeditionCoach} from '../src/expedition-coaches.mjs';
import {npcCoach} from '../src/npc.mjs';
const {players}=database;
// Nine visible players; three postulated legal complementary wings. Not the user's actual roster.
const ids=['rajon_rondo','Allen Iverson','LeBron','PG13','AD','lamarcus_aldridge','Elvin Hayes','chris_bosh','Nate Thurmond','danny_green','shane_battier','draymond_green'];
const own=ids.map(id=>structuredClone(players[id]));
const {teams:[opp]}=historicalDuelRosters(['celtics-1986','top-ten']);
const core=resolveTeamCores(own), rivalCore=resolveTeamCores(opp);
const seeds=[42,107,271,812,3912,7129];
console.log(JSON.stringify({core,own:ids,opponent:opp.map(x=>x.n)}));
const planCoach=(coach,core,directive)=>async view=>{
 const cv={...view,teamCores:core};
 return applyTeamCorePlan(await coach(cv),cv,{preferTactics:['trust','star','offensive'].includes(directive)});
};
for(const [simulation,directive,coreCfg] of [['spatial','trust',core],['spatial','control',core],['spatial','star',resolveTeamCores(own,{primary:['LeBron'],auxiliary:null})],['classic','trust',core]]){
 const rows=[],audit={};
 for(const seed of seeds){
  const c=createExpeditionCoach('popovich',directive),r=npcCoach('normal','balanced');
  const g=await playGame({teams:[own,opp],seed,simulation,coaches:[planCoach(c,coreCfg,directive),planCoach(r,rivalCore,'trust')],responseLevels:[c.responseLevel,r.responseLevel??'normal']});
  const p=g.stats[0].find(x=>x.n==='LeBron'),a=g.stats[0].find(x=>x.n==='lamarcus_aldridge'),i=g.stats[0].indexOf(p),ia=g.stats[0].indexOf(a);
  const live=g.history.filter(x=>x.team===0&&x.events&&x.lineup?.[0]?.includes('LeBron'));
  for(const [k,n] of Object.entries(auditPossessions(live,'LeBron')))audit[k]=(audit[k]??0)+n;
  const calls=live.flatMap(x=>x.events.filter(e=>e.event==='call'));
  const catches=live.flatMap(x=>x.events.filter(e=>e.event==='catch'&&e.p==='LeBron'));
  const teamFga=g.stats[0].reduce((s,x)=>s+x.fga,0);
  rows.push({seed,minutes:g.seconds[0][i]/60,pts:p.pts,fga:p.fga,fgm:p.fgm,fta:p.fta,ast:p.ast,reb:p.orb+p.drb,turnovers:p.to,teamFga,aldridgePts:a.pts,aldridgeMinutes:g.seconds[0][ia]/60,aldridgeFga:a.fga,poss:live.length,calls:calls.filter(e=>e.p==='LeBron').length,catches:catches.length,partner:calls.filter(e=>e.calledPartner==='LeBron').length,score:g.score,
    roles:g.decisions.filter(d=>d.plans[0].lineup.includes('LeBron')).reduce((acc,d)=>{const plan=d.plans[0],k=(plan.playerTactics?.LeBron?.role??'none')+'/'+(plan.handler==='LeBron'?'handler':'other');acc[k]=(acc[k]??0)+1;return acc;},{})});
 }
 const mean=Object.fromEntries(Object.keys(rows[0]).filter(k=>Number.isFinite(rows[0][k])&&k!=='seed').map(k=>[k,+(rows.reduce((s,r)=>s+r[k],0)/rows.length).toFixed(2)]));
 console.log(JSON.stringify({simulation,directive,core:coreCfg.primary,mean,rows,audit}));
}
