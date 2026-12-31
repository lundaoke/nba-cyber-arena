/** Manager policy: roster identity and strategic preference, not a rating boost.
 * Recommendation uses role-aware composite ability (best two scoring skills
 * and best two defense skills, playmaking, rebounding, breadth and stamina).
 * It does not punish a historic center just because he is not a three-point
 * shooter. Historical value is a modest focal-point prior, preventing elite role-player defense from outranking an offensive superstar. Raw composites stay internal. */
import {canCallPlays,authorizedBook} from './playbook.mjs';
import {validatePlan} from './coach.mjs';
import {interiorPlan,postOption} from './core-tactics.mjs';
import {hasTrait} from './traits.mjs';
import {positionFit} from './positions.mjs';
const id=p=>p.n??p.id;
const mean=xs=>xs.length?xs.reduce((s,x)=>s+x,0)/xs.length:0;
const valid=xs=>xs.filter(Number.isFinite);
const bestTwo=xs=>mean([...valid(xs)].sort((a,b)=>b-a).slice(0,2));
const quality=p=>mean(valid([...(p.r??[]),...(p.d??[]),p.handle,p.pass,p.reb]));
export function coreAbility(p){
 const r=p.r??[],d=p.d??[],creator=mean(valid([p.handle,p.pass])),energy=mean(valid([p.stam,p.recovery]));
 const capability=.32*bestTwo(r)+.20*bestTwo(d)+.17*creator+.12*(p.reb??0)+.10*quality(p)+.09*energy;
 return Number.isFinite(p.valueScore)?.8*capability+.2*Math.max(0,Math.min(100,p.valueScore*10)):capability;
}
const rank=roster=>[...roster].sort((a,b)=>coreAbility(b)-coreAbility(a)||(b.valueScore??0)-(a.valueScore??0)||String(id(a)).localeCompare(String(id(b))));
export function recommendTeamCores(roster){
 const sorted=rank(roster),top=sorted[0];if(!top)return {primary:[],auxiliary:null,reason:'尚未选人'};
 const score=coreAbility(top),primary=[id(top)],second=sorted[1];
 if(second&&coreAbility(second)>=score*.95)primary.push(id(second));
 const candidate=sorted.find(p=>!primary.includes(id(p))),auxiliary=candidate&&coreAbility(candidate)>=score*.85?id(candidate):null;
 return {primary,auxiliary,reason:(primary.length===2?'两名球员综合能力相近，建议并列核心':'综合能力最突出者担任核心')+(auxiliary?'；另有实力接近者分担辅助职责':'；暂无满足辅助核心条件的球员')};
}
export function validateTeamCores(roster,config){
 if(config===null)return null;
 if(!config||typeof config!=='object'||Array.isArray(config)||Object.keys(config).some(k=>!['primary','auxiliary'].includes(k))||
    !Array.isArray(config.primary)||config.primary.length<1||config.primary.length>2||
    !config.primary.every(x=>typeof x==='string')||new Set(config.primary).size!==config.primary.length||
    config.auxiliary!=null&&typeof config.auxiliary!=='string')throw Error('核心名单须指定1–2名并列核心及至多1名辅助核心');
 const ids=new Set(roster.map(id)),auxiliary=config.auxiliary??null;
 if(config.primary.some(x=>!ids.has(x))||auxiliary!==null&&(!ids.has(auxiliary)||config.primary.includes(auxiliary)))throw Error('核心球员必须在本队且不可重复');
 return {primary:[...config.primary],auxiliary};
}
export function resolveTeamCores(roster,config=null){
 const recommended=recommendTeamCores(roster);
 if(config===null||config===undefined)return {...recommended,automatic:true,recommended};
 const ids=new Set(roster.map(id)),primary=(config.primary??[]).filter(x=>ids.has(x)).slice(0,2);
 const auxiliary=ids.has(config.auxiliary)&&!primary.includes(config.auxiliary)?config.auxiliary:null;
 if(!primary.length&&roster.length){const best=rank(roster).find(p=>id(p)!==auxiliary)??rank(roster)[0];primary.push(id(best));}
 return {primary,auxiliary:primary.includes(auxiliary)?null:auxiliary,automatic:false,recommended};
}
/** Only gently favour healthy, legal, position-compatible cores in rotation.
 * A tired/fouled player can and should sit; never auto-replace an entire unit. */
export function coreRotationBonus(view,p,slot){
 const c=view.teamCores;if(!c||!p.pos?.includes(slot))return 0;
 const primary=c.primary.includes(id(p)),support=c.auxiliary===id(p);
 if(!primary&&!support)return 0;
 const i=view.ownRoster.findIndex(x=>id(x)===id(p)),energy=view.ownEnergy[i]??0,pf=view.ownStats[i]?.pf??0;
 if(energy<45||pf>=5&&view.quarter<4)return 0;
 return (primary?8:4)*positionFit(p,slot)*Math.min(1,Math.max(0,(energy-45)/35));
}
function profile(p,defender,journey){
 const pos=p.pos??[],big=pos.some(x=>x>=3),passing=.55*p.pass+.45*p.handle;
 const shooting=p.r[2],post=p.r[3],rim=p.r[0];
 if(postOption(p)&&post>=shooting+7)return {role:'post',emphasis:'post',focus:'post',edge:post-(defender?.d[1]??85)};
 // A scoring creator can initiate his own attack. Pure distributors and
 // spot-up threats keep their distinct jobs even when they can call plays.
 const drive=(rim+p.r[1]+p.handle)/3;
 if(journey&&canCallPlays(p)&&drive>=90&&drive>passing&&drive>shooting&&p.w[0]+p.w[1]>p.w[2])
  return {role:'organize',emphasis:'balanced',focus:'isolation',edge:drive-(defender?.d[0]??85)};
 if(passing>=87&&canCallPlays(p))return {role:'organize',emphasis:'balanced',focus:'roll',edge:passing-(defender?.d[3]??80)};
 if(shooting>=85&&shooting>=rim-6)return {role:'spacer',emphasis:'perimeter',focus:'offball',edge:shooting-(defender?.d[0]??85)};
 if(rim>=84)return {role:big?'roller':'cutter',emphasis:'rim',focus:'roll',edge:rim-(defender?.d[2]??85)};
 return {role:'balanced',emphasis:'balanced',focus:'isolation',edge:quality(p)-85};
}
/** Add core usage through existing structural plan fields. The core-specific
 * set play is a preference only for autonomous/neutral coaches, not a forced
 * outcome. Equal primary cores both get high usage; the better opportunity
 * establishes the current set, with no permanently fixed lead core. */
export function applyTeamCorePlan(plan,view,{preferTactics=true,journey=false}={}){
 const c=view.teamCores;if(!c||!c.primary?.length)return plan;
 const own=view.ownRoster,active=plan.lineup.map(n=>own.find(p=>id(p)===n));
 const usable=p=>{const i=own.indexOf(p);return p&&view.eligibleOwnNames.includes(id(p))&&(view.ownEnergy[i]??100)>=35};
 const primary=active.filter(p=>usable(p)&&c.primary.includes(id(p))),aux=active.find(p=>usable(p)&&c.auxiliary===id(p));
 const opponent=view.opponentRoster;
 const assess=p=>{
  const slot=plan.lineup.indexOf(id(p)),def=opponent.find(x=>id(x)===(view.lineups?.[1-view.side]??[])[slot])??opponent[slot];
  return {p,...profile(p,def,journey),energy:view.ownEnergy[own.indexOf(p)]??100};
 };
 const leaders=primary.length?primary:aux?[aux]:[],candidates=leaders.map(assess);
 const t=Object.assign(Object.create(null),plan.playerTactics),out={...plan,playerTactics:t};
 const suffix=' · 专属羁绊：',at=String(plan.reason??'').indexOf(suffix);
 const chasing=view.quarter>=4&&view.clock<=360&&view.score[1-view.side]-view.score[view.side]>=8&&plan.emphasis==='perimeter';
 const autonomous=preferTactics&&candidates.length&&at<0&&!chasing;
 for(const x of [...primary.map(assess),...(aux?[assess(aux)]:[])]){
  const n=id(x.p),old=t[n]??{};
  const role=old.role&&(!autonomous||old.role==='organize'&&old.playbook)?old.role:x.role;
  t[n]={...old,role,usage:primary.includes(x.p)||!primary.length?'high':'normal'};
 }
 const lead=autonomous?[...candidates].sort((a,b)=>b.edge-a.edge+(b.energy-a.energy)*.12||String(id(a.p)).localeCompare(String(id(b.p))))[0]:null;
 const inside=autonomous&&interiorPlan(plan,view,active.filter(usable),leaders);
 if(inside){
  const n=id(inside.target);
  out.emphasis=inside.emphasis;out.playFocus=inside.focus;
  t[n]={usage:'normal',...t[n],role:inside.role};
  // A post receiver cannot simultaneously be the player delivering the pass.
  const current=active.find(p=>id(p)===plan.handler);
  // A screen by the supporting big should leave the initiating core
  // on the ball, with the option to keep it if the lane opens.
  const initiator=journey&&inside.focus==='roll'&&lead.role==='organize'&&lead.p!==inside.target&&lead.edge>=-7;
  const handler=initiator?lead.p:current!==inside.target&&usable(current)&&current.pass>=76?current:inside.feeder;
  if(plan.handler!==id(handler)){
   out.handler=id(handler);
   if(plan.handler)out.secondary=plan.handler;
   else if(out.secondary===out.handler)delete out.secondary;
  }
  if(canCallPlays(handler)){
   const prior=t[out.handler]??{role:'organize',usage:'normal'};
   const second=inside.shooters.length>=2&&inside.focus!=='offball'?'offball':
     inside.focus==='roll'?'handoff':'roll';
   const options=[inside.focus,...(initiator&&lead.focus==='isolation'?['isolation']:[]),second,...(prior.playbook??[]),'handoff','offball','roll'];
   t[out.handler]={...prior,playbook:authorizedBook(handler,options)};
  }
  for(const shooter of inside.shooters.filter(p=>p!==handler).slice(0,2)){
   const key=id(shooter);
   if(!t[key])t[key]={role:'spacer',usage:'normal'};
  }
 }else if(autonomous){
  if(lead.edge>=-7){
   out.emphasis=lead.emphasis;out.playFocus=lead.focus;
   if(lead.role==='organize'&&canCallPlays(lead.p)){
    const n=id(lead.p);if(out.handler!==n){out.secondary=out.handler===n?out.secondary:out.handler;out.handler=n;}
    // A primary creator who can beat the first line may keep the ball.
    // Only authorize the pop when a real screen-and-pop option is available.
    const slash=hasTrait(lead.p,'slasher');
    const stretch=slash&&active.some(a=>a!==lead.p&&usable(a)&&a.pos.some(k=>k>=3)&&hasTrait(a,'spacer'));
    const book=lead.focus==='isolation'?['isolation','roll',stretch?'pop':'handoff','offball']:
      ['roll',...(slash?['isolation']:[]),...(stretch?['pop']:[]),'post','offball'];
    t[n]={...t[n],role:'organize',playbook:authorizedBook(lead.p,book)};
   }else if(out.handler&&t[out.handler]?.playbook){
    const p=own.find(x=>id(x)===out.handler);
    if(p&&canCallPlays(p))t[out.handler]={...t[out.handler],playbook:authorizedBook(p,[lead.focus,'roll','offball','handoff'].filter((x,i,a)=>a.indexOf(x)===i))};
   }
  }
 }
 const label=primary.map(p=>p.cn??p.fullName??id(p)).join('、'),extra=aux?(aux.cn??aux.fullName??id(aux)):'';
 const note='核心安排：'+(label||'主要核心休息')+(extra?' · 辅助 '+extra:'')+
  (inside?' · '+inside.why:candidates.length?' · 根据对位与体力安排球权':' · 由可用阵容执行');
 out.reason=at<0?(plan.reason??'自动执教')+' · '+note:plan.reason.slice(0,at)+' · '+note+plan.reason.slice(at);
 return validatePlan(out,view);
}
