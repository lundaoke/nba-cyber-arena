// Paired diagnostic only. Both coaches inherit exactly the same game state,
// including the opponent, starter IDs, supporting cast and opening energy.
import assert from 'node:assert/strict';
import {createExpedition,expeditionAction,expeditionView} from '../src/expedition.mjs';

const act=(s,type,extra={})=>expeditionAction(s,{revision:s.revision,type,...extra});
const count=Number(process.argv[2]??24),start=Number(process.argv[4]??41);
const simulations=process.argv[3]?[process.argv[3]]:['classic','spatial'];
const choices=['default','finish','attack','restDefense'];
const results=[];
for(const simulation of simulations){
 for(let seed=start;seed<start+count;seed++){
  let s=createExpedition({seed,simulation,heartMode:true,fullDraft:true,legendStories:true,template:'Jordan'});
  s=await act(s,'hireCoach',{id:s.coachOffer.find(id=>!['grandma','walton'].includes(id))});
  while(s.phase==='draft')s=await act(s,'draft',{id:s.offer[0]});
  s=await act(await act(s,'play'),'postSkip');
  const lineup=[s.roster[1],'Jordan',...s.roster.slice(2,5)];
  assert.equal(s.roster.length,15);
  let frozen;
  for(const coachId of ['popovich','rivers']){
   const ready={...s,coachId};
   const role=expeditionView(ready).openingLineup.roles.find(x=>x.id==='Jordan');
   for(const choice of choices){
    const [attackPoints,defensePoints]=choice==='restDefense'?[10,0]:choice==='attack'?[10,8]:[9,9];
    const tendencies=choice==='default'?[]:[{id:'Jordan',offense:5,defense:role.defaults.defense,attackPoints,defensePoints}];
    const configured=await act(ready,'openingLineup',{strategy:'manual',lineup,tendencies});
    const m=(await act(configured,'play')).matches.at(-1),r=m.result;
    const inputs={seed:r.seed,teams:m.teams,energy:m.initialEnergyByPlayer,events:m.events};
    frozen??=inputs;assert.deepEqual(inputs,frozen);
    const opening=r.decisions[0].plans[0];assert.deepEqual(opening.lineup,lineup);
    const level=opening.playerTactics.Jordan.finish;
    assert.equal(level,choice==='default'?role.defaults.offense:5);
    const energy=r.initialEnergyByPlayer.Jordan;
    const cut=energy<40?3:energy<55?2:energy<70?1:0;
    assert.equal(!!opening.playerTactics.Jordan.saving,cut>0);
    assert.equal(opening.playerTactics.Jordan.attackPoints,Math.max(0,attackPoints-2*cut));
    assert.equal(opening.playerTactics.Jordan.defensePoints,Math.max(0,defensePoints-cut));
    const stats=r.stats[0],j=stats.findIndex(p=>p.n==='Jordan'),p=stats[j];
    const row={simulation,coachId,choice,seed,level,attackPoints,defensePoints,defense36:r.defenseWorkByPlayer.Jordan*2160/r.seconds[0][j],energy:r.finalEnergyByPlayer.Jordan,gained:r.onCourtRecovery.Jordan,quiet:r.recoveryPossessions.Jordan,min:r.seconds[0][j]/60,pts:p.pts,fga:p.fga,fta:p.fta,ast:p.ast,to:p.to,
     top:Number(p.fga===Math.max(...stats.map(x=>x.fga))),teamPts:r.score[0],oppPts:r.score[1],timeouts:r.timeouts[0],
     used:r.seconds[0].filter(n=>n>0).length,bench:r.seconds[0].reduce((v,n,i)=>v+(lineup.includes(stats[i].n)?0:n/60),0)};
    results.push(row);
   }
  }
 }
 const data=results.filter(r=>r.simulation===simulation);
 for(const coach of ['popovich','rivers','both'])for(const choice of choices){
  const group=data.filter(r=>(coach==='both'||r.coachId===coach)&&r.choice===choice);
  const mean=k=>Number((group.reduce((n,r)=>n+r[k],0)/group.length).toFixed(2));
  console.log(JSON.stringify({simulation,coach,choice,games:group.length,...Object.fromEntries(Object.keys(group[0]).slice(4).map(k=>[k,mean(k)]))}));
 }
}
if(process.env.DETAIL==='1')console.log(JSON.stringify(results));
