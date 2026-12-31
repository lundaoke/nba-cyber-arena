/** Journey-only coaching feedback. The memory is serialized with the match
 * checkpoint; it observes completed possessions and public stats, not RNG.
 * A recommendation is a trial, not a permanent constraint on future plans. */
import {coachAbilities,DIRECTIVE_FOCUS} from './coach-attributes.mjs';
import {GM_DIRECTIVES} from './expedition-coaches.mjs';
const name=id=>GM_DIRECTIVES.find(d=>d.id===id)?.name??id;
const mean=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:0;
const sum=(xs,k)=>xs.reduce((a,p)=>a+(Number.isFinite(p[k])?p[k]:0),0);
function facts(view,poss){
 const t=view.side,o=1-t;
 return {poss:[poss[t],poss[o]],score:[view.score[t],view.score[o]],reb:[sum(view.ownStats,'orb')+sum(view.ownStats,'drb'),sum(view.opponentStats,'orb')+sum(view.opponentStats,'drb')],to:sum(view.ownStats,'to'),oppThree:sum(view.opponentStats,'tpm')};
}
function replacement(view,old,delta){
 const eligible=view.ownRoster.filter(p=>view.eligibleOwnNames.includes(p.n));
 const active=view.lineups?.[view.side]??[],on=eligible.filter(p=>active.includes(p.n));
 const energy=mean(on.map(p=>view.ownEnergy[view.ownRoster.findIndex(x=>x.n===p.n)]).filter(Number.isFinite));
 const lead=view.score[view.side]-view.score[1-view.side],late=view.quarter>=4&&view.clock<180;
 const options=[];
 if(energy>0&&energy<51&&!late)options.push('rest');
 if(delta.oppThree>=2&&delta.defense>1.15)options.push('arc');
 if(delta.reb< -2)options.push('rebound');
 if(delta.to>=2)options.push('control');
 if(delta.defense>1.45)options.push('defensive');
 if(delta.offense<.9){
  const own=eligible.length?eligible:on,opp=view.opponentRoster;
  const three=mean(own.map(p=>p.r[2]))-mean(opp.map(p=>p.d[0]));
  const inside=mean(own.map(p=>Math.max(p.r[0],p.r[3])))-mean(opp.map(p=>Math.max(p.d[1],p.d[2])));
  options.push(three>inside?'three':'paint','teamwork','offensive');
 }
 if(late&&lead< -5)options.push('tempo','star');
 options.push('adaptive','teamwork','offensive','defensive','trust');
 return options.find(x=>x!==old)??'trust';
}
export function createJourneyReview(coachId,requested){
 const target=Math.max(3,Math.min(6,Math.round(6-(coachAbilities(coachId,DIRECTIVE_FOCUS[requested]??null).adaptability.effective-60)*.075)));
 const ready=(poss,m)=>!!m&&poss[0]-m.baseline.poss[0]>=target&&poss[1]-m.baseline.poss[1]>=target;
 return {
  due:(poss,m)=>ready(poss,m),
  resolve(view,poss,prior,reset=false){
   const now=facts(view,poss);
   if(!prior||reset||prior.requested!==requested)return {requested,effective:requested,baseline:now,target,reviewCount:0,note:requested==='trust'?'自主安排 · 根据场面持续评估':'试行建议 · '+name(requested)+'，观察双方各 '+target+' 个球权'};
   const n=now.poss.map((p,i)=>p-prior.baseline.poss[i]);
   if(!ready(now.poss,prior))return {...prior,note:prior.note};
   const pts=now.score.map((p,i)=>p-prior.baseline.score[i]);
   const offense=pts[0]/n[0],defense=pts[1]/n[1],net=offense-defense;
   const delta={offense,defense,reb:(now.reb[0]-prior.baseline.reb[0])-(now.reb[1]-prior.baseline.reb[1]),to:now.to-prior.baseline.to,oppThree:now.oppThree-prior.baseline.oppThree};
   const poor=net<-.28||offense<.65||defense>1.65;
   const effective=poor?replacement(view,prior.effective,delta):prior.effective;
   const observed='近 '+n.join('/')+' 球权 '+pts.join(':')+' 分';
   const note=poor?'自主调整 · '+name(prior.effective)+' → '+name(effective)+'（'+observed+'，本段效果不佳）':(net>.13?'效果较好 · 延续':'继续观察 · 延续')+' '+name(effective)+'（'+observed+'）';
   return {requested,effective,baseline:now,target,reviewCount:prior.reviewCount+1,note};
  }
 };
}
