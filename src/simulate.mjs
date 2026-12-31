import {initializeTactics} from './tactical-skills.mjs';
import { createEngine, MODEL_VERSION } from './engine.mjs';
import { valuesByPlayer } from './energy.mjs';
import { publicView, validatePlan, ruleCoach } from './coach.mjs';
import {defenseMemory,observeDefense,adjustPlan} from './defense-response.mjs';
export function normalizeSimulation(value='classic'){
 if(value!=='classic'&&value!=='spatial')throw Error('Invalid simulation mode');
 return value;
}
// Product creation is spatial-only. Classic remains usable by the internal
// analysis runner, but a stale client cannot create a new classic match.
export function newPlayerSimulation(value){
 normalizeSimulation(value===undefined?'spatial':value);
 return 'spatial';
}
/** Public orchestration: independent agents receive identical checkpoint time, private team perspective. */
export async function playGame(options){
 return (await advanceGame(options)).result;
}
/** Resume only from a server-owned snapshot. A playback boundary by itself never
 * calls a coach, takes a timeout, or consumes a random number. */
export async function advanceGame({teams,seed,coaches=[ruleCoach('space'),ruleCoach('balanced')],keepHistory=true,rules,initialEnergyByPlayer,simulation,onSpatialFrame,homeReview=null,responseLevels,tacticalCoach=null},
 snapshot=null,{interactive=false,changed=false,finishPeriod=false,onFrame,scenario=null,segmentLength=4}={}){
 if(teams.length!==2||teams.some(t=>t.length<5)||new Set(teams.flat().map(p=>p.n)).size!==teams.flat().length)throw Error('Invalid game rosters');
 if(!Number.isInteger(seed)||seed<1||seed>0xffffffff)throw Error('Seed must be uint32 nonzero');
 if(!Array.isArray(coaches)||coaches.length!==2||coaches.some(c=>typeof c!=='function'))throw Error('Two independent coach functions required');
 const mode=normalizeSimulation(simulation===undefined&&snapshot?.s?.spatial?'spatial':simulation);
 if(snapshot&&!!snapshot.s.spatial!==(mode==='spatial'))throw Error('Simulation and snapshot differ');
 const G=createEngine(teams,rules,{simulation:mode,scenario}),s=snapshot?.s??G.start(G.make(seed,initialEnergyByPlayer));
 if(snapshot&&mode==='spatial'){
   if(s.initialSeed!==seed)throw Error('Spatial snapshot seed mismatch');
   G.validate(s);
 }
 let {plans,actions=[],quarters=[],steps=0,lastTimeout=[null,null],before=[0,0],midDone=false,pending='opening',periodEnd=null,homeReviewState=null}=snapshot??{};
 if(!snapshot&&scenario?.start)before=[...s.score];
 if(mode==='spatial'&&tacticalCoach)initializeTactics(s,tacticalCoach.id,tacticalCoach.mode,teams);
 const levels=responseLevels??coaches.map(c=>c.responseLevel);
 if(!Array.isArray(levels)||levels.length!==2||levels.some(v=>v!=null&&!['easy','normal','hard'].includes(v)))
  throw Error('Unknown defensive response level');
 if(!s.coverage&&levels.some(Boolean))s.coverage=levels.map(defenseMemory);
 let basePlans=snapshot?.basePlans??plans;
 function applyReads(reason){
   const previous=plans;
   plans=basePlans.map((p,t)=>adjustPlan(p,s.coverage?.[t],basePlans[1-t].lineup));
   if(!reason&&previous.every((p,t)=>p.defense===plans[t].defense&&p.doubleTarget===plans[t].doubleTarget))return;
   actions.push({reason:reason??'defense-review',quarter:s.q,clock:s.clock,score:[...s.score],plans:structuredClone(plans)});
 }
 const offset=s.history.length,startStep=steps;
 async function choose(reason,reset=false){
   const req=teams.map((_,t)=>publicView(s,teams,t,reason));
   if(homeReview){
     homeReviewState=homeReview.resolve(req[0],s.poss,homeReviewState,reset);
     if(s.coverage){
      if(homeReviewState?.effective==='arc')s.coverage[0]=null;
      else if(!s.coverage[0])s.coverage[0]=defenseMemory(levels[0]);
     }
     const home=await coaches[0](req[0],homeReviewState);
     let away;
     if(reason==='coach-review'&&basePlans?.[1])try{away=validatePlan(basePlans[1],req[1])}catch{}
     away??=await coaches[1](req[1]);
     plans=[validatePlan(home,req[0]),validatePlan(away,req[1])];
   }else{
     const x=await Promise.all(coaches.map((c,t)=>c(req[t])));
     plans=x.map((p,t)=>validatePlan(p,req[t]));
   }
   basePlans=plans;
   applyReads(reason);
 }
 if(pending||changed)await choose(pending||'gm-directive',changed);
 pending=null;periodEnd=null;
 onFrame?.(s);
 do {
  const mid=s.q<=4?360:150;
  while(s.clock>0){
   const record=mode==='spatial'?G.play(s,plans,true,onSpatialFrame,keepHistory||interactive):G.play(s,plans);
   if(s.coverage){
    observeDefense(s.coverage[1-record.team],record,s.dead&&s.clock>0,teams[record.team]);
    if(s.dead&&s.clock>0)applyReads();
   }
   onFrame?.(s);
   if(++steps>3000)throw Error('Simulation exceeded possession limit');
   for(let t=0;t<2;t++){let p=plans[t];const last=lastTimeout[t];
    const gap=scoreGap(s,t);
    const cooldown=!last||last.q!==s.q||last.clock-s.clock>=(p.timeoutCooldown??150);
    if(s.clock>0&&cooldown&&(s.dead||s.ball===t)&&(s.run[1-t]>=(p.timeoutRun??8)||gap>=(p.timeoutDeficit??12))){
      if(G.timeout(s,t,'coach threshold')){onFrame?.(s);lastTimeout[t]={q:s.q,clock:s.clock};pending='team-timeout-'+t;break;}
    }
   }
   if(!midDone&&s.clock<=mid&&s.clock>0&&s.dead){midDone=true;pending??='rotation-checkpoint'}
   if(homeReview&&s.clock>0&&s.dead&&homeReview.due(s.poss,homeReviewState))pending??='coach-review';
   if(interactive&&!finishPeriod&&s.clock>0&&s.dead&&(pending||steps-startStep>=(s.q>=4&&s.clock<=120?1:segmentLength)))return checkpoint();
   if(pending){await choose(pending);pending=null}
  }
  G.validate(s);
  quarters.push({quarter:s.q,score:[...s.score],points:s.score.map((n,i)=>n-before[i])});
  // Preserve what actually happened before advancing/resting. The coach
  // still receives the next period's real, post-rest state.
  periodEnd={run:[...s.run],energy:s.energy.map(row=>[...row]),qf:[...s.qf]};
  if(!G.advance(s))break;
  before=[...s.score];midDone=false;
  if(interactive){pending='period-break';return checkpoint()}
  await choose('period-break');
 }while(true);
 function checkpoint(){return {offset,snapshot:{s,plans,actions,quarters,steps,lastTimeout,before,midDone,pending,...(s.coverage?{basePlans}:{}),...(homeReview?{homeReviewState}:{}),...(pending==='period-break'&&periodEnd?{periodEnd}:{})}}}
 return {offset,result:{version:MODEL_VERSION,...(mode==='spatial'?{simulation:mode}:{}),rules:G.rules,seed,score:s.score,winner:s.score[0]>s.score[1]?0:1,quarters,
   initialEnergyByPlayer:s.initialEnergyByPlayer,finalEnergyByPlayer:valuesByPlayer(s.stats,s.energy),
   ...(s.pacing?{onCourtRecovery:valuesByPlayer(s.stats,s.pacing.map(team=>team.map(r=>r?.gained??0))),
    recoveryPossessions:valuesByPlayer(s.stats,s.pacing.map(team=>team.map(r=>r?.count??0)))}:{}),
   ...(s.defenseWork?{defenseWorkByPlayer:valuesByPlayer(s.stats,s.defenseWork)}:{}),
   secondsByPlayer:valuesByPlayer(s.stats,s.seconds),
   possessions:s.poss,stats:s.stats,seconds:s.seconds,teamTurnovers:s.teamTo,timeouts:s.timeouts,
   decisions:actions,...(keepHistory?{history:s.history}:{})}};
}
function scoreGap(s,t){return s.score[1-t]-s.score[t]}
export function summarize(game){
 return game.stats.map((p,t)=>{
  const k=['pts','fgm','fga','tpm','tpa','ftm','fta','orb','drb','ast','to','stl','blk','pf'];
  const z=Object.fromEntries(k.map(key=>[key,p.reduce((a,b)=>a+b[key],0)]));
  z.to+=game.teamTurnovers[t];z.rebounds=z.orb+z.drb;return z;
 });
}
