// Controlled workload probe. Clone the card before draft, never mutate a save
// or change stamina, rules or lineups inside a possession.
import assert from 'node:assert/strict';
import {database} from '../src/data.mjs';
import {advanceGame} from '../src/simulate.mjs';
import {createExpedition,expeditionAction,expeditionView} from '../src/expedition.mjs';
const [mode='spatial',id='Jordan',start='41',count='12']=process.argv.slice(2);
const act=(s,type,extra={},runner)=>expeditionAction(s,{revision:s.revision,type,...extra},{runner});
const stock={...database.players,[id]:{...database.players[id],stam:100}};
const rows=[];
for(let seed=+start;seed<+start+(+count);seed++){
 let s=createExpedition({seed,stock,simulation:mode,heartMode:true,fullDraft:true,legendStories:true,template:id});
 s=await act(s,'hireCoach',{id:s.coachOffer.find(c=>!['walton','grandma'].includes(c))});
 while(s.phase==='draft')s=await act(s,'draft',{id:s.offer[0]});
 const q=expeditionView(s).openingLineup,role=q.roles.find(r=>r.id===id);
 assert.equal(s.pool[id].stam,100);
 const slot=s.coreSlot,lineup=s.roster.slice(1,5);lineup.splice(slot,0,id);
 const replacement=s.roster.slice(5).find(k=>s.pool[k].pos.includes(slot));
 for(const variant of (id==='Jordan'?['default','attack','restDefense','rotation','rotationAttack','rotationLight']:['default','rotation'])){
  const rotate=variant.startsWith('rotation');
  const defaults=['default','rotation'].includes(variant);
  const tendencies=defaults?[]:[{id,offense:5,defense:role.defaults.defense,attackPoints:10,defensePoints:['restDefense','rotationLight'].includes(variant)?0:8}];
  const ready=await act(s,'openingLineup',{strategy:'manual',lineup,tendencies});
  const row={mode,id,variant,seed,first70:null,first55:null,first40:null,bad:0,minutes:0,minEnergy:100};
  await act(ready,'play',{},async options=>{
   const i=options.teams[0].findIndex(p=>p.n===id);
   assert.equal(options.initialEnergyByPlayer[id],100);
   const [home,away]=options.coaches;
   // Keep the same starter on until ineligible except for the planned
   // first half of Q2/Q4. Respect legal coach checkpoints and foul-outs.
   const fixed=async(v,review)=>{
    const rest=rotate&&[2,4].includes(v.quarter)&&v.clock>360;
    const chosen=lineup.map(n=>n===id&&rest?replacement:n);
    const legal=chosen.filter(n=>v.eligibleOwnNames.includes(n));
    for(const n of v.eligibleOwnNames)if(legal.length<5&&!legal.includes(n)&&!(rest&&n===id))legal.push(n);
    return home({...v,eligibleOwnNames:legal},review);
   };
   const {result}=await advanceGame({...options,coaches:[fixed,away]},null,{onFrame:g=>{
    if(g.q>4)return;
    const now=g.seconds[0][i]/60,e=g.energy[0][i];
    if(now>row.minutes){
     if(e<55)row.bad+=now-row.minutes;
     for(const k of [70,55,40])if(e<k)row['first'+k]??=now;
     row.minEnergy=Math.min(row.minEnergy,e);
    }
    row.minutes=now;row.end=e;
   }});
   row.gained=result.onCourtRecovery[id];row.quiet=result.recoveryPossessions[id];
   return result;
  });
  rows.push(row);
 }
}
console.log(JSON.stringify(rows));
