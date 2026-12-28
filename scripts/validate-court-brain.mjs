/** Reproducible full-game diagnostics; optionally compare a pinned baseline checkout. */
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {generateExampleRosters,database} from '../src/data.mjs';
import {playGame,summarize} from '../src/simulate.mjs';
import {npcCoach} from '../src/npc.mjs';
import {courtBrain,validPlaybook} from '../src/playbook.mjs';

const n=Number(process.argv[2]??32);
assert.ok(Number.isSafeInteger(n)&&n>=1);
const seedAt=i=>(Math.imul(i+1,0x9e3779b9)+1410127)>>>0||1;
const baseline=process.env.BASELINE_ROOT&&{
 playGame:(await import(pathToFileURL(resolve(process.env.BASELINE_ROOT,'src/simulate.mjs')))).playGame,
 npcCoach:(await import(pathToFileURL(resolve(process.env.BASELINE_ROOT,'src/npc.mjs')))).npcCoach
};
const report=()=>({games:0,pts:0,poss:0,assists:0,turnovers:0,callerEvents:0,byLevel:{},margin:0,wins:0});
const now=report(),old=report(),mirror=report();
function tally(r,g,teams,verify){
 r.games++;r.pts+=g.score[0]+g.score[1];r.poss+=g.possessions[0]+g.possessions[1];
 r.assists+=summarize(g).reduce((s,t)=>s+t.ast,0);r.turnovers+=summarize(g).reduce((s,t)=>s+t.to,0);
 r.margin+=g.score[0]-g.score[1];r.wins+=g.winner===0?1:0;
 const roster=new Map(teams.flat().map(p=>[p.n,p]));
 if(verify)for(const d of g.decisions)for(const plan of d.plans)
  for(const [id,z] of Object.entries(plan.playerTactics??{}))if(z.playbook){
   assert.ok(plan.lineup.includes(id)&&validPlaybook(roster.get(id),z.playbook));
  }
 let current,at=0;
 for(const f of g.history){
  while(at<g.decisions.length&&(g.decisions[at].quarter<f.q||
   g.decisions[at].quarter===f.q&&g.decisions[at].clock>=(f.start??f.clock))){
    current=g.decisions[at++].plans;
  }
  for(const e of f.events??[])if(e.playCaller){
   r.callerEvents++;
   if(verify){
    const level=courtBrain(roster.get(e.playCaller));
    assert.equal(e.playCallerLevel,level.id);
    const book=current[e.team].playerTactics?.[e.playCaller]?.playbook;
    assert.ok(validPlaybook(roster.get(e.playCaller),book)&&book.includes(e.tactic),JSON.stringify({e,book}));
    assert.ok((e.onCourt??f.lineup)[e.team].includes(e.playCaller));
    r.byLevel[level.id]=(r.byLevel[level.id]??0)+1;
   }
  }
 }
}
for(let i=0;i<n;i++){
 const teams=generateExampleRosters({teamCount:2,rosterSize:10,draftSeed:seedAt(i*2),candidateSpan:Object.keys(database.players).length});
 const seed=seedAt(i*2+1),levels=i%2?['normal','hard']:['hard','normal'];
 const compare={teams,seed,rules:{handCheck:false,defensiveContact:'strict',strictInitiation:true}};
 const current=await playGame({...compare,coaches:levels.map(level=>npcCoach(level))});
 tally(now,current,teams,true);
 if(baseline)tally(old,await baseline.playGame({...compare,coaches:levels.map(level=>baseline.npcCoach(level))}),teams,false);
 const twins=[teams[0],teams[0].map(p=>({...structuredClone(p),n:'mirror-'+p.n,canonicalId:'mirror-'+p.n}))];
 tally(mirror,await playGame({...compare,teams:twins,coaches:[npcCoach('normal'),npcCoach('normal')]}),twins,true);
}
for(const r of [now,old,mirror])if(r.games){r.pointsPer100=100*r.pts/r.poss;r.meanMargin=r.margin/r.games;}
console.log(JSON.stringify({current:now,baseline:baseline?old:null,mirror},null,2));
