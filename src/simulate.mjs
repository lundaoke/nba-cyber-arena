import { createEngine, MODEL_VERSION } from './engine.mjs';
import { valuesByPlayer } from './energy.mjs';
import { publicView, validatePlan, ruleCoach } from './coach.mjs';
/** Public orchestration: independent agents receive identical checkpoint time, private team perspective. */
export async function playGame({teams,seed,coaches=[ruleCoach('space'),ruleCoach('balanced')],keepHistory=true,rules,initialEnergyByPlayer}){
 if(teams.length!==2||teams.some(t=>t.length<5)||new Set(teams.flat().map(p=>p.n)).size!==teams.flat().length)throw Error('Invalid game rosters');
 if(!Number.isInteger(seed)||seed<1||seed>0xffffffff)throw Error('Seed must be uint32 nonzero');
 if(!Array.isArray(coaches)||coaches.length!==2||coaches.some(c=>typeof c!=='function'))throw Error('Two independent coach functions required');
 const G=createEngine(teams,rules),s=G.start(G.make(seed,initialEnergyByPlayer)); let plans,actions=[],quarters=[],steps=0;
 const lastTimeout=[null,null];
 async function choose(reason){
   const req=teams.map((_,t)=>publicView(s,teams,t,reason));
   const x=await Promise.all(coaches.map((c,t)=>c(req[t])));
   plans=x.map((p,t)=>validatePlan(p,req[t]));
   actions.push({reason,quarter:s.q,clock:s.clock,score:[...s.score],plans:structuredClone(plans)});
 }
 await choose('opening');
 do {
  const before=[...s.score],mid=Math.floor(s.clock/2);let midDone=false;
  while(s.clock>0){
   G.play(s,plans);
   if(++steps>3000)throw Error('Simulation exceeded possession limit');
   let stopped=false;
   for(let t=0;t<2;t++){let p=plans[t];const last=lastTimeout[t];
    const gap=scoreGap(s,t);
    const cooldown=!last||last.q!==s.q||last.clock-s.clock>=(p.timeoutCooldown??150);
    if(s.clock>0&&cooldown&&(s.dead||s.ball===t)&&(s.run[1-t]>=(p.timeoutRun??8)||gap>=(p.timeoutDeficit??12))){
      if(G.timeout(s,t,'coach threshold')){lastTimeout[t]={q:s.q,clock:s.clock};await choose('team-timeout-'+t);stopped=true;break;}
    }
   }
   if(!midDone&&s.clock<=mid&&s.clock>0&&s.dead){midDone=true;if(!stopped)await choose('rotation-checkpoint');}
  }
  G.validate(s);
  quarters.push({quarter:s.q,score:[...s.score],points:s.score.map((n,i)=>n-before[i])});
  if(!G.advance(s))break;
  await choose('period-break');
 }while(true);
 return {version:MODEL_VERSION,rules:G.rules,seed,score:s.score,winner:s.score[0]>s.score[1]?0:1,quarters,
   initialEnergyByPlayer:s.initialEnergyByPlayer,finalEnergyByPlayer:valuesByPlayer(s.stats,s.energy),
   secondsByPlayer:valuesByPlayer(s.stats,s.seconds),
   possessions:s.poss,stats:s.stats,seconds:s.seconds,teamTurnovers:s.teamTo,timeouts:s.timeouts,
   decisions:actions,...(keepHistory?{history:s.history}:{})};
}
function scoreGap(s,t){return s.score[1-t]-s.score[t]}
export function summarize(game){
 return game.stats.map((p,t)=>{
  const k=['pts','fgm','fga','tpm','tpa','ftm','fta','orb','drb','ast','to','stl','blk','pf'];
  const z=Object.fromEntries(k.map(key=>[key,p.reduce((a,b)=>a+b[key],0)]));
  z.to+=game.teamTurnovers[t];z.rebounds=z.orb+z.drb;return z;
 });
}
