import {createExpedition,expeditionAction} from '../src/expedition.mjs';
import {createExpeditionCoach} from '../src/expedition-coaches.mjs';
import {waltonBoostRoster} from '../src/coach-attributes.mjs';
import {npcCoach} from '../src/npc.mjs';
import {playGame} from '../src/simulate.mjs';
import assert from 'node:assert/strict';
const count=Number(process.argv[2]??8),act=(s,type,id)=>expeditionAction(s,{type,id,revision:s.revision});
let s;
for(let seed=1;seed<200;seed++){const q=createExpedition({seed});if(q.coachOffer.includes('walton')){s=q;break}}
assert.ok(s);s=await act(s,'hireCoach','walton');while(s.phase==='draft')s=await act(s,'draft',s.offer[0]);
const base=s.roster.map(id=>s.pool[id]),op=s.opponent.players,original=structuredClone(base);
const low=base.filter(p=>p.valueScore<=2);
const candidates=Object.values(s.pool).filter(p=>p.valueScore<=2&&!op.some(q=>(q.canonicalId??q.n)===(p.canonicalId??p.n)));
const allRole=[];for(let j=0;j<2;j++)for(let k=0;k<5;k++){const p=candidates.find(p=>p.pos.includes(k)&&!allRole.includes(p));assert.ok(p);allRole.push(p)}
for(const [name,roster] of [['actual-drafted',base],['all-low-value-stress',allRole]]){
 let noWins=0,boostWins=0,noMargin=0,boostMargin=0,boostPts=0,basePts=0;
 for(let i=0;i<count;i++){
  const seed=Math.imul(i+1,0x9e3779b9)>>>0||1;
  for(const enabled of [false,true]){
   const result=await playGame({teams:[enabled?waltonBoostRoster(roster,seed):roster,op],seed,coaches:[createExpeditionCoach('walton','trust'),npcCoach('normal')]});
   const margin=result.score[0]-result.score[1];if(enabled){boostWins+=Number(result.winner===0);boostMargin+=margin;boostPts+=result.score[0]}else{noWins+=Number(result.winner===0);noMargin+=margin;basePts+=result.score[0]}
  }
 }
 console.log(JSON.stringify({name,roster:roster.length,eligible:roster.filter(p=>p.valueScore<=2).length,seeds:count,noWins,boostWins,baseMargin:noMargin/count,boostMargin:boostMargin/count,deltaMargin:(boostMargin-noMargin)/count,deltaPts:(boostPts-basePts)/count}));
}
assert.deepEqual(base,original);
