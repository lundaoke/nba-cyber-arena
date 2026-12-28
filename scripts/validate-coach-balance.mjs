/** Fixed-seed, paired coach diagnostics. Optional baseline checkout and generated final-stage fixtures. */
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {playGame} from '../src/simulate.mjs';
import {npcCoach} from '../src/npc.mjs';
import {COACH_POOL,createExpeditionCoach} from '../src/expedition-coaches.mjs';
import {generateExampleRosters,database} from '../src/data.mjs';

const mode=process.argv[2]??'npc';
const count=Number(process.argv[3]??(mode==='coaches'?6:mode==='mirror'?96:mode==='final'?16:64));
if(!['npc','coaches','mirror','final'].includes(mode)||!Number.isSafeInteger(count)||count<=0)throw Error('Usage: validate-coach-balance.mjs [npc|coaches|mirror|final] [count]');
const baseline=process.env.BASELINE_ROOT?(await import(pathToFileURL(resolve(process.env.BASELINE_ROOT,'src/npc.mjs')).href)).npcCoach:null;
const seedAt=i=>(Math.imul(i+1,0x9e3779b9)+789471)>>>0||1;
const generate=i=>generateExampleRosters({teamCount:2,rosterSize:10,draftSeed:seedAt(i),candidateSpan:Object.keys(database.players).length});
const emit=x=>console.log(JSON.stringify(x));
if(mode==='mirror'){
 for(let i=0;i<count;i++){
  const [a]=generate(i*2),b=a.map(p=>({...structuredClone(p),n:'mirror-'+p.n,canonicalId:'mirror-'+p.n}));
  const seed=seedAt(i*2+1),r=await playGame({teams:[a,b],seed,coaches:[npcCoach('normal'),npcCoach('normal')],keepHistory:false});
  emit({mode,i,seed,winner:r.winner,diff:r.score[0]-r.score[1]});
 }
}else if(mode==='coaches'){
 for(let i=0;i<count;i++){
  const teams=generate(i*2);
  for(let side=0;side<2;side++){
   const seed=seedAt(i*2+1+side),base=await playGame({teams,seed,coaches:[npcCoach('normal'),npcCoach('normal')],keepHistory:false});
   for(const c of COACH_POOL){
    const coaches=[npcCoach('normal'),npcCoach('normal')];coaches[side]=createExpeditionCoach(c.id);
    const r=await playGame({teams,seed,coaches,keepHistory:false}),diff=r.score[side]-r.score[1-side],diff0=base.score[side]-base.score[1-side];
    emit({mode,i,side,coach:c.id,seed,diff,diff0,delta:diff-diff0,won:r.winner===side});
   }
  }
 }
}else if(mode==='npc'){
 for(let i=0;i<count;i++){
  const teams=generate(i*3);
  for(let side=0;side<2;side++)for(const [label,policy,level] of [
   ...['easy','normal','hard'].map(d=>[d,npcCoach,d]),...(baseline?[['baseline-hard',baseline,'hard']]:[])
  ]){
   const seed=seedAt(i*3+1+side),coaches=[npcCoach('normal'),npcCoach('normal')];
   coaches[1-side]=createExpeditionCoach('popovich');coaches[side]=policy(level);
   const r=await playGame({teams,seed,coaches,keepHistory:false});emit({mode,i,side,seed,label,diff:r.score[side]-r.score[1-side],won:r.winner===side});
  }
 }
}else{
 if(!process.env.EXPEDITION_FINAL_SNAPSHOTS)throw Error('Set EXPEDITION_FINAL_SNAPSHOTS to a freshly generated local file');
 const snapshots=readFileSync(process.env.EXPEDITION_FINAL_SNAPSHOTS,'utf8').trim().split('\n').map(JSON.parse);
 for(const x of snapshots)for(let i=0;i<count;i++){
  const seed=(Math.imul(i+1,0x9e3779b9)^x.seed)>>>0||1;
  for(const [label,policy,level] of [...['easy','normal','hard'].map(d=>[d,npcCoach,d]),...(baseline?[['baseline-hard',baseline,'hard']]:[])]){
   const r=await playGame({teams:x.teams,rules:x.rules,initialEnergyByPlayer:x.initialEnergyByPlayer,seed,
    coaches:[createExpeditionCoach(x.coach,x.directive),policy(level,x.style)],keepHistory:false});
   emit({mode,campaignSeed:x.campaignSeed,boss:x.boss,seed,label,diff:r.score[0]-r.score[1],won:r.winner===0});
  }
 }
}
