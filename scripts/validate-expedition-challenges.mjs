import assert from 'node:assert/strict';
import {createExpedition,expeditionAction,expeditionView,expeditionChallengeCatalog} from '../src/expedition.mjs';
import {countryEligibility} from '../src/draft.mjs';
const seeds=[42,123,31415,2026,9001,187];
const mode=process.argv[2]??'normal',interactive=process.argv.includes('--interactive');
if(!['easy','normal','hard'].includes(mode))throw Error('Difficulty must be easy, normal or hard');
const perChallenge=Number(process.argv[3]??4);
if(!Number.isInteger(perChallenge)||perChallenge<1||perChallenge>seeds.length)throw Error('1–6 campaigns per challenge');
const act=(s,type,extra={})=>expeditionAction(s,{type,revision:s.revision,...extra});
function choose(s,ids){
 const eligible=p=>s.challenge.id==='no-superstar'?p.valueScore<6:s.challenge.id==='international'?countryEligibility(p).international:s.challenge.id==='twin-towers'?p.pos.includes(3)||p.pos.includes(4):p.valueScore<=2.5;
 const own=s.roster.map(k=>s.pool[k]),qualified=own.filter(eligible).length,need=qualified<Math.ceil(own.length*.55)+1,score=p=>p.valueScore+Number(eligible(p))*(need?5:1)+Number(p.pos.some(pos=>!own.some(o=>o.pos.includes(pos))))*1.5;
 return [...ids].filter(id=>s.challenge.id!=='no-superstar'||s.pool[id].valueScore<6).sort((a,b)=>score(s.pool[b])-score(s.pool[a])||a.localeCompare(b))[0];
}
const reports=[];
for(const challenge of expeditionChallengeCatalog())for(const seed of seeds.slice(0,perChallenge)){
 let s=createExpedition({seed,difficulty:mode,challenge:challenge.id});
 s=await act(s,'hireCoach',{id:s.coachOffer.find(id=>id!=='grandma')??s.coachOffer[0]});
 while(s.phase==='draft'){
  const id=choose(s,s.offer);assert.ok(id,'no eligible draft candidate');s=await act(s,'draft',{id});
 }
 let steps=0;
 while(!['won','lost'].includes(s.phase)&&steps++<65){
  if(s.phase==='reward'){
   const card=['seat','recruit','rest','revive','shield'].find(c=>s.reward.includes(c))??s.reward[0];
   s=await act(s,'reward',{card});continue;
  }
  assert.equal(s.phase,'ready');
  if(s.route[s.round].hidden){s=await act(s,'skipHidden');continue}
  if(s.cards.seat&&s.rosterLimit<12)s=await act(s,'restoreSeat');
  if(s.cards.recruit>0&&s.roster.length<(s.rosterLimit??12)){
   s=await act(s,'recruitOpen');const id=choose(s,s.recruitOffer);if(id)s=await act(s,'recruit',{id});
  }
  if(s.cards.rest&&!s.restBoost)s=await act(s,'rest');
  if(s.cards.revive>0&&s.roster.length<(s.rosterLimit??12)&&s.eliminated.length){const id=choose(s,s.eliminated);if(id)s=await act(s,'restore',{id})}
  if(s.cards.shield&&!s.shielded){const id=choose(s,s.roster.filter(id=>!s.autoBench.includes(id)));if(id)s=await act(s,'shield',{id})}
  const directive=challenge.id==='twin-towers'?'paint':challenge.id==='underdog'?'depth':challenge.id==='international'?'trust':'control';
  if(s.directive!==directive)s=await act(s,'directive',{directive});
  if(interactive){
   s=await act(s,'liveStart');let segments=0;
   while(s.phase==='live'&&segments++<30)s=await act(s,'liveNext',s.live.intermission?{}:{fast:true});
   assert.equal(s.phase,'review','interactive match reaches review');
  }else s=await act(s,'play');
  const last=s.matches.at(-1);
  assert.ok(last.challengeEvidence?.verified,'actual match has no challenge evidence');
  assert.equal(last.challengeEvidence.qualified,last.result.winner===0&&last.challengeEvidence.conditionMet);
  assert.ok(last.scoutingReview?.findings.some(x=>x.title==='比赛结果'),'actual match has no review');
  if(interactive){
   s=await act(s,'reviewContinue');
   if(s.phase==='postgame'){const id=choose(s,s.postOffer),worst=s.roster.filter(k=>k!==s.shielded).sort((a,b)=>s.pool[a].valueScore-s.pool[b].valueScore)[0];
    if(id&&(s.roster.length<(s.rosterLimit??12)||s.pool[id].valueScore>s.pool[worst].valueScore))s=await act(s,'postPick',{id,release:s.roster.length<(s.rosterLimit??12)?null:worst});
    else s=await act(s,'postSkip');
   }
  }
 }
 assert.ok(['won','lost'].includes(s.phase),'nonterminal bounded run');
 const progress=expeditionView(s).challenge;
 const report={id:challenge.id,seed,phase:s.phase,played:s.matches.length,qualified:progress.progress.qualifiedWins,status:progress.status,finalQualified:progress.progress.finalQualified};
 reports.push(report);console.log(JSON.stringify(report));
}
console.log('SUMMARY',JSON.stringify({difficulty:mode,interactive,runs:reports.length,games:reports.reduce((sum,r)=>sum+r.played,0),cleared:reports.filter(r=>r.phase==='won').length,achieved:reports.filter(r=>r.status==='achieved').length,byChallenge:expeditionChallengeCatalog().map(c=>({id:c.id,qualifiedMax:Math.max(...reports.filter(r=>r.id===c.id).map(r=>r.qualified)),cleared:reports.filter(r=>r.id===c.id&&r.phase==='won').length,achieved:reports.filter(r=>r.id===c.id&&r.status==='achieved').length}))}));
