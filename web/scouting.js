/** Browser-only scouting logic. Ratings are internal model estimates;
 * presentation exposes qualitative bands, never raw ability numbers.
 */
import {positionOrder,positionDepth,depthGain} from '../src/positions.mjs';
export {rosterPositions} from '../src/positions.mjs';
export const LEVELS=Object.freeze([
 {id:'elite',label:'顶尖',description:'能够成为该专项的核心优势，显著影响比赛'},
 {id:'expert',label:'精通',description:'具备稳定的高水平表现，可承担主要专项任务'},
 {id:'excellent',label:'优秀',description:'可靠的阵容能力，有助于形成清晰战术优势'},
 {id:'good',label:'良好',description:'基本胜任该专项，适合在合理战术中使用'},
 {id:'ordinary',label:'一般',description:'该专项相对不是强项，需要与其他能力互补'},
 {id:'unknown',label:'未知',description:'资料不足，不据此判定表现'}
].map(Object.freeze));
const BANDS=[95,88,80,70,0];
export const SKILLS=Object.freeze([
 {id:'rim',label:'篮下终结',get:p=>p.r?.[0]},
 {id:'mid',label:'中距离',get:p=>p.r?.[1]},
 {id:'three',label:'三分',get:p=>p.r?.[2]},
 {id:'post',label:'低位进攻',get:p=>p.r?.[3]},
 {id:'perimeter',label:'外线防守',get:p=>p.d?.[0]},
 {id:'interior',label:'低位防守',get:p=>p.d?.[1]},
 {id:'rimProtection',label:'护筐',get:p=>p.d?.[2]},
 {id:'pressure',label:'防守压迫',get:p=>p.d?.[3]},
 {id:'playmaking',label:'组织',get:p=>p.pass},
 {id:'rebounding',label:'篮板',get:p=>p.reb}
].map(Object.freeze));
export const ROLES=Object.freeze({
 creator:'组织核心',pointwing:'组织锋线',pointbig:'内线策应',scoring_wing:'得分锋线',
 twoway_guard:'攻防后卫',twoway_wing:'攻防锋线',shooter:'专职射手',range:'远投核心',
 stretch:'空间内线',slasher:'突破手',midwing:'中投锋线',defwing:'防守锋线',
 defbig:'防守内线',mobilebig:'机动内线',post:'低位核心',power:'强力内线'
});
const POSITIONS=['控卫','分卫','小前锋','大前锋','中锋'];
const ROLE_LABEL=p=>ROLES[p?.profile?.role]??'其他角色';
const playerId=p=>p?.id??p?.n;
export const roleLabel=ROLE_LABEL;
export function abilityLevel(value){
 if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>100)return LEVELS.at(-1);
 return LEVELS[BANDS.findIndex(floor=>value>=floor)];
}
// A qualitative sub-band does not expose the underlying estimated rating.
export function abilityDisplay(value){
 const base=abilityLevel(value),i=LEVELS.findIndex(x=>x.id===base.id);
 if(i>=BANDS.length)return base;
 const lo=BANDS[i],hi=i===0?100:BANDS[i-1]-1;
 const modifier=value>=hi-1?'+':value<=lo+1?'−':'';
 return {...base,modifier,label:base.label+modifier};
}
function gradeFor(p,skill){
 const explicit=p?.abilityLevels?.[skill.id];
 if(typeof explicit==='string'){return LEVELS.find(x=>x.id===explicit)??LEVELS.at(-1);}
 return abilityLevel(skill.get(p));
}
const BAND_PROXY={elite:98,expert:91,excellent:84,good:75,ordinary:60};
const proxyValue=(p,skill)=>p?.abilityLevels?BAND_PROXY[gradeFor(p,skill).id]:skill.get(p);
export function abilityTag(p,id){
 const s=SKILLS.find(x=>x.id===id);if(!s)return null;const band=gradeFor(p,s),given=p?.abilityGrades?.[id];const display=[band.label,band.label+'+',band.label+'−'].includes(given)?given:typeof s.get(p)==='number'?abilityDisplay(s.get(p)).label:band.label;return {skillId:s.id,skillLabel:s.label,level:band.id,label:display,description:band.description};
}
// Role/skill filters are presentation-only; input must be engine's legal pool.
export function filterPlayers(available,filters={},extraText=()=>[]){
 const {query='',position='',decade='',country='',role='',skill='',level='',minValue='',maxValue=''}=filters;
 const q=String(query).trim().toLowerCase(),wantMin=minValue===''?-Infinity:Number(minValue),wantMax=maxValue===''?Infinity:Number(maxValue);
 const levelIndex=LEVELS.findIndex(x=>x.id===level);
 const selected=SKILLS.find(x=>x.id===skill);
 return available.filter(p=>{
  if(position!==''&&!p.pos?.includes(Number(position)))return false;
  if(decade!==''&&Number(p.decade)!==Number(decade))return false;
  const known=(p.nationalities??[]).filter(x=>typeof x==='string'&&/^[A-Z]{3}$/.test(x));
  if(country!==''&&!(known.length?known.includes(country):p.basketballCountry===country))return false;
  if(role!==''&&p.profile?.role!==role)return false;
  if(q&&![p.cn,p.fullName,playerId(p),p.season,roleLabel(p),p.profile?.strengths,p.profile?.weaknesses,...(p.nationalities??[]),p.basketballCountry,...extraText(p)].some(v=>String(v??'').toLowerCase().includes(q)))return false;
  if(Number.isNaN(wantMin)||Number.isNaN(wantMax)||wantMin>wantMax)return false;
  if((minValue!==''||maxValue!=='')&&(!Number.isFinite(p.valueScore)||p.valueScore<wantMin||p.valueScore>wantMax))return false;
  if(selected&&levelIndex>=0){
   const idx=LEVELS.findIndex(x=>x.id===gradeFor(p,selected).id);
   if(level==='unknown'?idx!==levelIndex:idx>levelIndex||idx===LEVELS.length-1)return false;
  }
  return true;
 });
}
function slotFit(roster){
 const matches=Array(5).fill(-1);
 const tryAssign=(i,visited)=>{
  for(const slot of positionOrder(roster[i])){
   if(!Number.isInteger(slot)||slot<0||slot>4||visited.has(slot))continue;
   visited.add(slot);
   if(matches[slot]===-1||tryAssign(matches[slot],visited)){
    matches[slot]=i;return true;
   }
  }
  return false;
 };
 roster.forEach((_,i)=>tryAssign(i,new Set()));
 return matches;
}
const prioritySkills=['playmaking','three','perimeter','rimProtection','rebounding','rim'];
const skillValue=(p,id)=>{const skill=SKILLS.find(x=>x.id===id);return skill?proxyValue(p,skill):undefined};
const soundValue=p=>Number.isFinite(p.valueScore)?p.valueScore:null;
/** Return at most `limit` legal candidates with defensible, qualitative reasons.
 * Does not mutate rosters, consume random seeds, or make picks.
 */
export function recommendPlayers(available,roster=[],{remainingBudget=null,rosterSize=10,limit=5}={}){
 const actual=available.filter(Boolean),own=roster.filter(Boolean).sort((a,b)=>String(playerId(a)).localeCompare(String(playerId(b))));
 const fit=slotFit(own),open=fit.map((i,j)=>i<0?j:null).filter(j=>j!==null);
 const depth=positionDepth(own);
 const targetCoverage=own.length>=5?2:1;
 const coverage=Object.fromEntries(prioritySkills.map(id=>[id,own.filter(p=>['elite','expert','excellent'].includes(gradeFor(p,SKILLS.find(x=>x.id===id)).id)).length]));
 const slots=Math.max(1,rosterSize-own.length),average=remainingBudget===null?null:remainingBudget/slots;
 const ranked=actual.map(p=>{
  const reasons=[],fitNew=slotFit([...own,p]),gain=fitNew.filter(i=>i>=0).length-fit.filter(i=>i>=0).length;
  const positions=positionOrder(p);
  const direct=positions.filter(i=>open.includes(i)),depthPositions=positions.filter(i=>POSITIONS[i]&&depth[i]<targetCoverage);
  const openPositions=direct.length?direct:open.filter(i=>fitNew[i]>=0);
  let score=gain*24+depthPositions.reduce((sum,k)=>sum+depthGain(depth,p,k,3,targetCoverage===2?3:0),0);
  if(gain&&openPositions.length)reasons.push('加入后可补首发位置：'+openPositions.map(i=>POSITIONS[i]).join(' / '));
  else if(depthPositions.length)reasons.push('补充'+depthPositions.map(i=>POSITIONS[i]).join(' / ')+'轮换深度');
  const strengths=SKILLS.map(s=>({id:s.id,label:s.label,raw:proxyValue(p,s),level:gradeFor(p,s)})).filter(s=>Number.isFinite(s.raw)&&['elite','expert','excellent'].includes(s.level.id)).sort((a,b)=>b.raw-a.raw);
  const needs=strengths.filter(s=>prioritySkills.includes(s.id)&&coverage[s.id]<targetCoverage).sort((a,b)=>(coverage[a.id]-coverage[b.id])||b.raw-a.raw);
  for(const s of needs.slice(0,3))score+=10+Math.max(0,s.raw-80)*.35;
  for(const s of needs.slice(0,2))reasons.push((coverage[s.id]===0?'本队缺':'本队需加强')+s.label+'，该球员'+s.level.label);
  if(!needs.length||reasons.length<2){
   const s=strengths[0];if(s&&!reasons.some(x=>x.includes(s.label)))reasons.push(s.label+s.level.label+'，可形成专项优势');
  }
  const raw=SKILLS.map(s=>proxyValue(p,s)).filter(x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=100);
  const quality=raw.length?raw.reduce((a,b)=>a+b,0)/raw.length:0;
  score+=quality*.19;
  if(average!==null&&soundValue(p)!==null){
   if(p.valueScore<=average){score+=7+Math.min(5,average-p.valueScore);reasons.push('价值分在当前平均每席预算内')}
   // Expensive stars can still rank for fit; leave future feasible choices to engine.
   else score-=Math.min(6,(p.valueScore-average)*1.5);
  }
  if(!reasons.length)reasons.push('根据位置和阵容需求纳入比较，尚无明显专项优势');
  return {player:p,score,reasons:reasons.slice(0,3),focus:needs[0]?.id??strengths[0]?.id??roleLabel(p)};
 }).sort((a,b)=>b.score-a.score||String(playerId(a.player)).localeCompare(String(playerId(b.player))));
 // A stable small diversified shortlist: first best fit, then close alternatives
 // that cover a different need, without discarding significantly better fits.
 const result=[],seen=new Set(),max=Math.max(0,Math.min(5,Math.floor(limit)));
 while(ranked.length&&result.length<max){
  const first=ranked[0];const i=ranked.findIndex(x=>!seen.has(x.focus)&&x.score>=first.score-7);
  const [picked]=ranked.splice(i>=0?i:0,1);seen.add(picked.focus);
  result.push({player:picked.player,reasons:picked.reasons});
 }
 return result;
}

// Card-side advisory only; the engine derives and checks its own live pairings.
export function pairingOptions(cards=[],definitions=[]){
 const members=cards.filter(Boolean).map(p=>({id:p.id??p.n,traits:new Set((p.traits??[]).map(t=>t.id))}));
 return definitions.filter(d=>members.some(a=>a.id&&a.traits.has(d.actorTrait)&&members.some(b=>
   b.id&&a.id!==b.id&&b.traits.has(d.partnerTrait))));
}
export function visibleTraits(card){
 const list=card?.traits??[];
 return list.filter(t=>t.id!=='brain'&&!(t.id==='spacer'&&list.some(x=>x.id==='shooter')));
}

// Explain candidate-specific partners, not unrelated pairings already on the roster.
export function candidatePairings(candidate,roster=[],definitions=[]){
 const id=p=>p?.id??p?.n, person=p=>p?.canonicalId??id(p), has=(p,t)=>(p?.traits??[]).some(x=>x.id===t);
 if(!id(candidate))return [];
 return definitions.flatMap(d=>{
  const partners=roster.filter(p=>id(p)&&person(p)!==person(candidate)&&
   (has(candidate,d.actorTrait)&&has(p,d.partnerTrait)||has(candidate,d.partnerTrait)&&has(p,d.actorTrait)));
  return partners.length?[{...d,partners}]:[];
 });
}
