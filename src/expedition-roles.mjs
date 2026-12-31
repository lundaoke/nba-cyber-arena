import {suggestedPoints} from './participation.mjs';
import {canCallPlays,authorizedBook} from './playbook.mjs';
import {coachAbilities,DIRECTIVE_FOCUS} from './coach-attributes.mjs';
import {postOption} from './core-tactics.mjs';
import {validatePlan} from './coach.mjs';

const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
const shooting=p=>p.r[2]>=85&&p.w[2]>=24;
const creator=p=>.6*p.pass+.4*p.handle;
const attack=p=>Math.max(...p.r.filter((v,i)=>p.w[i]>=12));
export function suggestedRoles(p){
 const create=creator(p),score=attack(p);
 // Leave the extremes for an explicit instruction or a situational read.
 const offense=shooting(p)&&p.w[2]>=40||score>=88&&score>create+2?4:
   canCallPlays(p)&&create>=85&&create>=score?2:3;
 const gap=p.d[0]-p.d[2];
 return {offense,defense:gap>=7?4:gap<=-7?2:3};
}

export function validRole(x){return Number.isInteger(x)&&x>=1&&x<=5}

// Only completed, visible possessions. Do not sample future readiness rolls.
export function recentForm(view,id){
 let trend=0;
 for(const h of view.recent??[]){
  if(h.team!==view.side)continue;
  for(const e of h.events??[]){
   if(e.p!==id)continue;
   if(e.event==='shot')trend+=e.made?1:e.foul?0:-1;
   if(e.event==='to')trend--;
  }
 }
 return clamp(trend,-2,2);
}

function reserveRoles(view,p,a,baseline,lead){
 const i=view.ownRoster.indexOf(p),energy=view.ownEnergy[i],fouls=view.ownStats[i]?.pf??0;
 const pressure=view.quarter>=4&&view.clock<=360;
 const range=shooting(p),fit=lead<0&&pressure&&range?1:0;
 const trend=recentForm(view,p.n);
 const workload=(energy<60?1:0)+(energy<40?1:0);
 const read=(a.adaptability.effective-50)/50;
 const adjustment=Math.round(read*(trend*.7+fit)-workload*a.rotation.effective/90);
 const defense=(fouls>=5||energy<45)?3:
  pressure&&lead>0&&p.d[0]>=85&&a.defense.effective>=90?4:baseline.defense;
 return {offense:clamp(baseline.offense+adjustment,1,5),defense};
}

// Always start from the saved allocation. No cumulative cuts, no changes
// to the player's ratings, shooting preferences or manager settings.
function paceCore(p,view,order){
 const energy=view.ownEnergy[view.ownRoster.indexOf(p)];
 if(!p.pacingCore||energy>=70)return;
 const cut=energy<40?3:energy<55?2:1;
 order.saving=true;
 order.attackPoints=Math.max(0,order.attackPoints-2*cut);
 order.defensePoints=Math.max(0,order.defensePoints-cut);
 if(cut>=2)order.usage=cut===3?'low':'normal';
}

// Opponents follow the same spending ceiling, with no manager overrides.
export function automaticPoints(plan,view){
 const t=Object.assign(Object.create(null),plan.playerTactics);
 for(const id of plan.lineup){
  const p=view.ownRoster.find(p=>p.n===id);
  if(p.effortPool){
   t[id]={...(t[id]??{role:'balanced',usage:'normal'}),...suggestedPoints(p)};
   paceCore(p,view,t[id]);
  }
 }
 return {...plan,playerTactics:t};
}

// Compile preferences into a legal plan at the same checkpoint as rotation.
// A starter's assignment follows his identity even after a rest. Substitutes
// receive fresh instructions, never the preferences of the player they replace.
export function journeyRolePlan(plan,view,starters,coachId,directive){
 const a=coachAbilities(coachId,DIRECTIVE_FOCUS[directive]);
 const lead=view.score[view.side]-view.score[1-view.side];
 const line=plan.lineup.map(id=>view.ownRoster.find(p=>p.n===id));
 const energy=p=>view.ownEnergy[view.ownRoster.indexOf(p)]??100;
 const core=p=>view.teamCores?.primary.includes(p.n);
 const t=Object.assign(Object.create(null),plan.playerTactics);
 const out={...plan,playerTactics:t};
 for(const p of line){
  const base=suggestedRoles(p),fixed=starters.find(row=>row.id===p.n);
  const {offense,defense}=fixed??reserveRoles(view,p,a,base,lead);
  const prev=t[p.n]??{role:'balanced',usage:'normal'};
  const points=fixed?.attackPoints!=null?{attackPoints:fixed.attackPoints,defensePoints:fixed.defensePoints}:
   suggestedPoints(p,Math.sign(offense-base.offense));
  t[p.n]={...prev,finish:offense,mark:defense,...(p.effortPool?points:{})};
  paceCore(p,view,t[p.n]);
  if(!fixed&&p.effortPool&&!p.pacingCore){
   const i=view.ownRoster.indexOf(p);
   if(energy(p)<55)t[p.n].attackPoints=Math.max(0,points.attackPoints-1);
   if(energy(p)<55||view.ownStats[i]?.pf>=5)t[p.n].defensePoints=Math.max(0,points.defensePoints-2);
  }
 }
 const free=!['three','paint','teamwork','adaptive'].includes(directive)&&
  !plan.reason.includes('专属羁绊')&&!(view.quarter>=4&&view.clock<=360&&lead<=-8&&plan.emphasis==='perimeter');
 const late=view.quarter>=4&&view.clock<=180&&Math.abs(lead)<=8;
 const available=line.filter(p=>energy(p)>=45&&t[p.n].attackPoints!==0);
 const priority=p=>attack(p)+2*((t[p.n].attackPoints??5)-5)+(core(p)?(a.stars.effective-60)/3:0)+(energy(p)-80)*.2;
 const target=available.filter(p=>!t[p.n].saving&&t[p.n].finish===5&&starters.some(x=>x.id===p.n)).sort((x,y)=>priority(y)-priority(x))[0];
 const organize=available.filter(p=>canCallPlays(p)&&t[p.n].finish<=2)
  .sort((x,y)=>creator(y)-creator(x)+12*(t[x.n].finish-t[y.n].finish))[0];
 const handTo=(p,book)=>{
  if(out.handler!==p.n){out.secondary=out.handler;out.handler=p.n}
  t[p.n]={...t[p.n],role:'organize',playbook:authorizedBook(p,book)};
 };
 if(free&&organize&&(t[organize.n].finish===1||t[out.handler]?.finish>=4&&shooting(line.find(p=>p.n===out.handler)))){
  const previous=line.find(p=>p.n===out.handler);
  if(previous!==organize&&shooting(previous)&&t[previous.n].finish>=4){
   t[previous.n].role='spacer';
   out.playFocus='offball';out.emphasis='perimeter';
  }
  handTo(organize,[out.playFocus,'roll','offball','handoff']);
 }
 if(free&&target){
  const order=t[target.n];
  if(shooting(target)||postOption(target)){
   const feeder=available.filter(p=>p!==target&&canCallPlays(p))
    .sort((x,y)=>creator(y)-creator(x)+6*(t[x.n].finish-t[y.n].finish))[0];
   if(feeder){
    const arc=shooting(target);
    order.role=arc?'spacer':'post';
    out.playFocus=arc?'offball':'post';out.emphasis=arc?'perimeter':'post';
    handTo(feeder,[out.playFocus,arc?'handoff':'roll','offball','pop']);
   }
  }else if(canCallPlays(target)&&target.handle>=85&&(!organize||t[organize.n].finish!==1||late)){
   out.playFocus='isolation';out.emphasis='balanced';
   handTo(target,['isolation','roll','handoff','offball']);
  }else if(target!==line.find(p=>p.n===out.handler)){
   order.role=target.pos.some(k=>k>=3)?'roller':'cutter';
  }
  out.reason+=' · '+(target.cn??target.n)+(late?' 关键球优先':' 优先终结');
 }
 // Offload primary ball handling when the designated creator opts out.
 if(t[out.handler]?.attackPoints===0||t[out.handler]?.saving){
  const other=available.filter(p=>canCallPlays(p)&&!t[p.n].saving).sort((x,y)=>creator(y)-creator(x))[0];
  if(other)handTo(other,[out.playFocus,'roll','offball','handoff']);
 }
 return validatePlan(out,view);
}
