/** Actual engine, new journey. Deterministic example GM takes strong recruits while preserving positional fit. */
import {createExpedition,expeditionAction,expeditionView} from '../src/expedition.mjs';
import {seriesStatus} from '../src/expedition-series.mjs';
const act=(s,type,extra={})=>expeditionAction(s,{revision:s.revision,type,...extra});
const value=p=>p.valueScore??0;
const progress=[];
for(const [difficulty,seed] of [['easy',42],['normal',53],['hard',77]]){
 let s=createExpedition({seed,difficulty,heartMode:true,conquestEnabled:true});
 s=await act(s,'hireCoach',{id:s.coachOffer.find(x=>x!=='grandma')??s.coachOffer[0]});
 for(let i=0;i<5;i++){
  const p=s.offer.map(id=>s.pool[id]).sort((a,b)=>value(b)-value(a))[0];
  s=await act(s,'draft',{id:p.n});
 }
 const release=p=>s.roster.filter(id=>s.pool[id].pos.some(x=>p.pos.includes(x))).sort((a,b)=>value(s.pool[a])-value(s.pool[b]))[0]??null;
 for(let n=0;n<140&&!['won','lost'].includes(s.phase);n++){
  if(s.phase==='conquest'){const p=s.conquestOffer,r=release(p);s=await act(s,r&&value(p)>value(s.pool[r])?'conquestClaim':'conquestSkip',{id:p.n,release:r});continue}
  if(s.phase==='postgame'){
   const p=s.postOffer.map(id=>s.pool[id]).sort((a,b)=>value(b)-value(a))[0],r=release(p);
   s=await act(s,r&&value(p)>value(s.pool[r])?'postPick':'postCard',r&&value(p)>value(s.pool[r])?{id:p.n,release:r}:{card:s.postCard});continue;
  }
  if(s.phase!=='ready')throw Error('Unexpected '+s.phase);
  if(s.cards.revive&&s.hearts<3)s=await act(s,'healHeart');
  if(s.cards.rest&&!s.restBoost&&expeditionView(s).roster.some(p=>p.openingEnergy<85))s=await act(s,'rest');
  if(seriesStatus(s).played===0&&s.cards.recruit){s=await act(s,'recruitOpen');const p=s.recruitOffer.map(id=>s.pool[id]).sort((a,b)=>value(b)-value(a))[0],r=release(p);if(r&&value(p)>value(s.pool[r]))s=await act(s,'recruit',{id:p.n,release:r});}
  const card=['trainAll','trainThree','trainMid','trainInterior','trainDefense','trainPlaymaking'].find(c=>s.cards[c]>0&&!s.trainingCard);
  if(card)s=await act(s,'train',{card});
  s=await act(s,'play');
 }
 if(!['won','lost'].includes(s.phase))throw Error('Run did not terminate: '+s.phase);
 const data={difficulty,seed,round:s.round+1,hearts:s.hearts,games:s.matches.length,opponents:s.matches.filter(x=>x.seriesComplete&&!x.hidden).length,
  seriesWins:s.matches.filter(x=>x.seriesComplete&&!x.hidden&&x.seriesWinner===0).length,status:s.phase,size:Buffer.byteLength(JSON.stringify(s))};
 console.log(JSON.stringify(data));progress.push(data);
}
console.log('SUMMARY',JSON.stringify(progress))
