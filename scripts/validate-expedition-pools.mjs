import assert from 'node:assert/strict';
import {createExpedition,expeditionAction,expeditionPoolOptions,identity} from '../src/expedition.mjs';
const n=Number(process.argv[2]??2);
assert.ok(Number.isSafeInteger(n)&&n>0);
const act=(s,type,more={})=>expeditionAction(s,{revision:s.revision,type,...more});
const valid=(p,preset)=>{const y=Number(p.season.slice(0,4));return (preset.from==null||y>=preset.from)&&(preset.to==null||y<=preset.to)};
for(const preset of expeditionPoolOptions())for(let i=0;i<n;i++){
 const seed=(Math.imul(i+1,0x9e3779b9)+92817)>>>0||1;
 let s=createExpedition({seed,poolPreset:preset.id});
 s=await act(s,'hireCoach',{id:s.coachOffer.find(c=>c!=='grandma')??s.coachOffer[0]});
 while(s.phase==='draft')s=await act(s,'draft',{id:s.offer[0]});
 const final=s.route.at(-1).bossId;
 while(!['won','lost'].includes(s.phase)){
  if(s.phase==='reward'){
   s=await act(s,'reward',{card:s.reward.includes('recruit')?'recruit':s.reward[0]});continue
  }
  assert.equal(s.phase,'ready');
  if(s.route[s.round].hidden){s=await act(s,'skipHidden');continue}
  assert.ok(s.roster.every(id=>valid(s.pool[id],preset)));
  if(s.opponent.kind==='ordinary'){
   assert.ok(s.opponent.players.every(p=>valid(p,preset)));
   if(s.round<9)assert.ok(s.opponent.players.every(p=>!s.roster.some(id=>identity(s.pool[id])===identity(p))));
  }
  if(s.cards.seat&&s.rosterLimit<12)s=await act(s,'restoreSeat');
  if(s.cards.recruit>0&&s.roster.length<(s.rosterLimit??12)){
   s=await act(s,'recruitOpen');assert.ok(s.recruitOffer.every(id=>valid(s.pool[id],preset)));
   s=await act(s,'recruit',{id:s.recruitOffer.sort((a,b)=>s.pool[b].valueScore-s.pool[a].valueScore)[0]});
  }
  s=await act(s,'play');
 }
 console.log(JSON.stringify({pool:preset.id,seed,final,games:s.matches.length,result:s.phase}));
}
