import test from 'node:test';
import assert from 'node:assert/strict';
import {createExpedition,expeditionAction,expeditionView,identity,HEART_CARD_GRADES} from '../src/expedition.mjs';
import {seriesStatus} from '../src/expedition-series.mjs';
import {aggregateExpeditionHall} from '../src/expedition-hall.mjs';
const act=(s,type,data={},runner)=>expeditionAction(s,{revision:s.revision,type,...data},runner?{runner}:{});
async function draft(extra={}){
 let s=createExpedition({seed:42,heartMode:true,...extra});
 s=await act(s,'hireCoach',{id:s.coachOffer.find(x=>x!=='grandma')});
 while(s.phase==='draft')s=await act(s,'draft',{id:s.offer[0]});
 return s;
}
const fake=(winner=0,margin=4,verify=()=>{})=>async options=>{
 const {teams,seed,initialEnergyByPlayer}=options;verify(options);
 return {seed,winner,score:winner?[100,100+margin]:[100+margin,100],
  stats:teams.map(t=>t.map((p,i)=>({n:p.n,pts:i===0?100:0,fgm:0,fga:0,tpm:0,tpa:0,ftm:0,fta:0,orb:0,drb:0,ast:0,to:0,stl:0,blk:0,pf:0}))),
  seconds:teams.map(t=>t.map((p,i)=>i<5?2880:0)),
  teamTurnovers:[0,0],quarters:[],history:[],decisions:[{plans:[{lineup:teams[0].slice(0,5).map(p=>p.n)}]}]};
};
const play=(s,w=0,verify)=>act(s,'play',{},fake(w,4,verify));
async function advance(s){
 if(s.phase==='conquest')s=await act(s,'conquestSkip');
 if(s.phase==='postgame')s=await act(s,'postSkip');
 return s;
}
async function sweep(s){
 while(s.phase==='ready')s=await play(s);
 return s;
}

test('full draft across era pools/difficulties, each of 12 roster entries selected manually',async()=>{
 const pools=['all','1980-now','1990-now','1980-2019','1990-2019','2000-2019'];
 for(const [i,poolPreset] of pools.entries())for(const [j,difficulty] of ['easy','normal','hard'].entries()){
  let s=createExpedition({seed:77+i*3+j,heartMode:true,fullDraft:true,poolPreset,difficulty});
  const initial=s;
  s=await act(s,'hireCoach',{id:s.coachOffer.find(x=>x!=='grandma')});
  for(let k=0;k<12;k++){
   assert.equal(s.phase,'draft');assert.equal(s.roster.length,k);
   assert.equal(s.offer.length,3);assert.equal(new Set(s.offer.map(id=>identity(s.pool[id]))).size,3);
   const view=expeditionView(s);assert.equal(view.draftTarget,12);assert.equal(view.draftPath.length,12);
   if(view.draftSlot!==null)assert.ok(s.offer.slice(0,2).every(id=>s.pool[id].pos.includes(view.draftSlot)));
   if(k>=5)assert.ok(s.offer.every(id=>!s.locked.includes(identity(s.pool[id]))));
   const selected=s.offer[(k+i+j)%3];
   s=await act(s,'draft',{id:selected});
   assert.equal(s.roster.at(-1),selected);
  }
  assert.equal(s.phase,'ready');assert.equal(s.roster.length,12);assert.equal(s.autoBench.length,0);
  assert.equal(new Set(s.roster.map(id=>identity(s.pool[id]))).size,12);
  assert.equal(s.draftBudget.selectedIds.length,5);
  assert.ok(expeditionView(s).draftBudget.complete);
  assert.equal(expeditionView(s).warmup,true);assert.equal(initial.roster.length,0);
 }
});
test('preset core counts toward 12; grandma extra joins last; restore draft and refresh',async()=>{
 let s=createExpedition({seed:42,heartMode:true,fullDraft:true,template:'Jordan'});
 s=await act(s,'hireCoach',{id:s.coachOffer.find(x=>x!=='grandma')});assert.equal(s.roster.length,1);
 for(let i=0;i<11;i++)s=await act(s,'draft',{id:s.offer[0]});
 assert.equal(s.roster.length,12);assert.equal(s.draftedStar,'Jordan');
 let g;for(let seed=1;seed<100;seed++){const x=createExpedition({seed,heartMode:true,fullDraft:true});if(x.coachOffer.includes('grandma')){g=x;break;}}
 assert.ok(g);g=await act(g,'hireCoach',{id:'grandma'});assert.equal(g.roster.length,0);assert.equal(expeditionView(g).draftTarget,12);assert.equal(g.rosterLimit,13);
 for(let k=0;k<12;k++){
  assert.ok(g.offer.every(id=>id!=='Shaq'));assert.ok(!g.roster.includes('Shaq'));
  if(k===5){const old=g, offer=g.offer.slice();g=JSON.parse(JSON.stringify(g));g=await act(g,'refreshOne',{id:offer[0]});assert.notEqual(g.offer[0],offer[0]);assert.deepEqual(g.offer.slice(1),offer.slice(1));assert.equal(g.refreshes,old.refreshes-1);await assert.rejects(act(g,'draft',{id:offer[0]}));}
  g=await act(g,'draft',{id:g.offer[0]});
 }
 assert.equal(g.phase,'ready');assert.equal(g.roster.length,13);assert.equal(g.roster.at(-1),'Shaq');assert.equal(g.roster.filter(id=>id==='Shaq').length,1);
 assert.equal(g.autoBench.length,0);const game=await act(g,'play');assert.equal(game.matches[0].teams[0].length,13);assert.equal(game.hearts,3);
 if(game.phase==='postgame')await assert.rejects(act(game,'postPick',{id:game.postOffer[0],release:'Shaq'}),/绑定赠送/);
});
test('warmup wins/losses retain three hearts and earn exactly one win reroll, old saves unchanged',async()=>{
 for(const winner of [0,1]){
  let s=await draft({fullDraft:true,challenge:'underdog'});
  assert.deepEqual(expeditionView(s).activeEvents,[]);
  s=await play(s,winner);assert.equal(s.hearts,3);assert.equal(s.matches[0].warmup,true);assert.equal(s.matches[0].heartLoss,undefined);
  assert.equal(s.winRefreshes,Number(winner===0));assert.equal(expeditionView(s).challenge.progress.regularPlayed,0);
  const offer=s.postOffer.slice(),card=s.postCard;
  if(winner===0){
   s=JSON.parse(JSON.stringify(s));
   s=await act(s,'refreshOne',{id:offer[0]});
   assert.notEqual(s.postOffer[0],offer[0]);assert.equal(s.postOffer[1],offer[1]);assert.equal(s.postCard,card);
  }
  assert.equal(s.winRefreshes,0);await assert.rejects(act(s,'refreshOne',{id:s.postOffer[1]}));
  s=await advance(s);assert.equal(expeditionView(s).warmup,false);s=await play(s,1);assert.equal(s.hearts,2);
 }
 let old=await draft();old=await play(old,1);assert.equal(old.hearts,2);assert.ok(!old.matches[0].warmup);
});
test('wins inside series save credits; losses, stale actions and refreshes cannot duplicate them',async()=>{
 let s=await draft({fullDraft:true,seriesFormat:'5'});
 for(let i=0;i<3;i++){s=await play(s,0);s=await advance(s);}
 assert.equal(s.round,3);assert.equal(s.winRefreshes,3);
 s=await play(s,0);assert.equal(s.phase,'ready');assert.equal(s.winRefreshes,4);
 s=await play(s,1);assert.equal(s.winRefreshes,4);
 s=await play(s,0);s=await play(s,0);assert.equal(s.phase,'postgame');assert.equal(s.winRefreshes,6);
 let saved=JSON.parse(JSON.stringify(s)),old=saved.postOffer[0];
 s=await act(saved,'refreshOne',{id:old});assert.equal(s.winRefreshes,5);
 await assert.rejects(expeditionAction(s,{revision:saved.revision,type:'refreshOne',id:old}));
 s=await advance(s);assert.equal(s.winRefreshes,5);
});
