// The cloned control changes only stamina/recovery. Never write to the
// database, career or saved match. Both runs use the same center's ID.
import {loadRosters,database} from '../src/data.mjs';
import {advanceGame} from '../src/simulate.mjs';
import {createExpeditionCoach} from '../src/expedition-coaches.mjs';
import {applyTeamCorePlan,resolveTeamCores} from '../src/team-cores.mjs';
import {npcCoach} from '../src/npc.mjs';
import {parseArgs} from 'node:util';
import assert from 'node:assert/strict';
const {values}=parseArgs({options:{seeds:{type:'string'},id:{type:'string'}}});
const id=values.id??'Wilt',card=database.players[id],original=JSON.stringify(card);
const seeds=(values.seeds??'42,107,271,812,3912,7129,520,9001,113,766,3000,239').split(',').map(Number);
const rows=[];
const conditions=[
 {name:'original',initial:100},{name:'low',initial:50},
 {name:'control',stam:89,recovery:75,initial:100}
];
for(const mode of ['free','fixed'])for(const condition of conditions)for(const seed of seeds){
 const teams=loadRosters();
 teams[0][4]={...structuredClone(card),stam:condition.stam??card.stam,recovery:condition.recovery??card.recovery??75};
 if(mode==='fixed')teams.forEach(t=>t.splice(5));
 const manager=resolveTeamCores(teams[0],{primary:[id],auxiliary:null});
 const coach=createExpeditionCoach('popovich','trust');
 const coaches=[async view=>{
  const v={...view,teamCores:manager},plan=await coach(v);
  if(mode==='fixed')plan.lineup=teams[0].map(a=>a.n);
  return applyTeamCorePlan(plan,v);
 },npcCoach('normal')];
 let snapshot=null,prior={pts:0,fga:0,fta:0,to:0,seconds:0};
 const quarters=[];
 for(let q=1;q<=4;q++){
  let horn;
  const step=await advanceGame({teams,seed,simulation:'spatial',coaches,initialEnergyByPlayer:{[id]:condition.initial}},
   snapshot,{interactive:true,finishPeriod:true,onFrame:s=>{
    if(s.clock!==0)return;
    const {pts,fga,fta,to}=s.stats[0][4];
    horn={pts,fga,fta,to,seconds:s.seconds[0][4],energy:s.energy[0][4]};
   }});
  assert.ok(horn);
  const delta=Object.fromEntries(Object.keys(prior).map(k=>[k,horn[k]-prior[k]]));
  quarters.push({...delta,energy:horn.energy});
  for(const k of Object.keys(prior))prior[k]=horn[k];
  snapshot=step.snapshot;
 }
 if(mode==='fixed')assert.equal(prior.seconds,2880);
 rows.push({mode,condition:condition.name,seed,...prior,quarters});
}
assert.equal(JSON.stringify(card),original);
function mean(rows){
 const sum=k=>rows.reduce((n,r)=>n+r[k],0),avg=k=>sum(k)/rows.length;
 const ts=sum('fga')+.44*sum('fta');
 const result={min:avg('seconds')/60,pts:avg('pts'),fga:avg('fga'),fta:avg('fta'),to:avg('to'),
  pts36:sum('seconds')?sum('pts')*2160/sum('seconds'):null,tsPct:ts?sum('pts')*50/ts:null};
 if('energy' in rows[0])result.energy=avg('energy');
 for(const key of Object.keys(result))if(result[key]!=null)result[key]=Number(result[key].toFixed(2));
 return result;
}
const summary=[];
for(const mode of ['free','fixed'])for(const {name} of conditions){
 const r=rows.filter(x=>x.mode===mode&&x.condition===name);
 summary.push({mode,condition:name,...mean(r),quarters:[0,1,2,3].map(i=>mean(r.map(x=>x.quarters[i])))});
}
console.log(JSON.stringify({id,stam:card.stam,recovery:card.recovery??75,conditions,seeds,summary,rows},null,2));
