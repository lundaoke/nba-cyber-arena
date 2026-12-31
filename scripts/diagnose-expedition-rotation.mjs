// Repeatable consecutive-game probe using normal automatic starters. Both
// carryover calculations use the same actual minutes. No save files are read.
import assert from 'node:assert/strict';
import {createExpedition,expeditionAction,expeditionView} from '../src/expedition.mjs';
import {openingEnergy} from '../src/mode-awards.mjs';
import {seriesGames} from '../src/expedition-series.mjs';
import {playGame} from '../src/simulate.mjs';

const [simulation='spatial',start='41',count='4']=process.argv.slice(2);
const act=(s,type,extra={})=>expeditionAction(s,{revision:s.revision,type,...extra},
 {runner:options=>playGame({...options,keepHistory:false})});
for(let seed=+start;seed<+start+(+count);seed++){
 let base=createExpedition({seed,simulation,heartMode:true,fullDraft:true,legendStories:true,template:'Jordan'});
 base=await act(base,'hireCoach',{id:base.coachOffer.find(id=>!['grandma','walton'].includes(id))});
 while(base.phase==='draft')base=await act(base,'draft',{id:base.offer[0]});
 for(let i=0;i<3;i++)base=await act(await act(base,'play'),'postSkip');
 for(const coachId of ['popovich','rivers']){
  let s={...base,coachId};
  while(s.phase==='ready'&&s.round===3){
   const v=expeditionView(s),games=seriesGames(s),old=openingEnergy(games,s.pool.Jordan);
   const flu=v.activeEvents.some(e=>e.id==='flu');
   const initial=v.roster.find(p=>p.id==='Jordan').openingEnergy;
   s=await act(s,'play');
   const m=s.matches.at(-1),r=m.result,first=r.decisions[0].plans[0];
   assert.equal(r.initialEnergyByPlayer.Jordan,initial);
   assert.ok(flu||initial>=old);
   assert.deepEqual(v.openingLineup.lineup,first.lineup);
   const row={simulation,seed,coachId,game:games.length+1,flu,old:flu?Math.min(old,65):old,initial,
    starter:first.lineup.includes('Jordan'),minutes:r.secondsByPlayer.Jordan/60,
    used:r.seconds[0].filter(n=>n>0).length,planned:v.openingLineup.rotation.length};
   console.log(JSON.stringify(row));
  }
 }
}
