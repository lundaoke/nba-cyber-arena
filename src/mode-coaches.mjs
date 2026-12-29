/** Coaching personalities and draft preferences, with no engine changes. */
import {npcCoach,npcPick} from './npc.mjs';
import {validatePlan} from './coach.mjs';
import {getDraftView} from './draft.mjs';
import {positionDepth,depthGain,depthValue,positionFit,comparePlayerId} from './positions.mjs';
export const MODE_STYLES=['balanced','space','post','defense','twin-towers','creator','star'];
const mean=v=>v.reduce((a,b)=>a+b,0)/v.length;
const prefer={
 defense:p=>mean(p.d), 'twin-towers':p=>p.pos.some(x=>x>=3)?(p.reb+p.d[2]+p.r[3])/3+10:mean(p.d)-4,
 creator:p=>(p.handle+p.pass)/2,star:p=>mean([...p.r,...p.d,p.handle,p.pass])+4*(p.valueScore??0)
};
export function modeNpcPick(state,difficulty,style){
 const f=prefer[style];if(!f)return npcPick(state,difficulty);
 const v=getDraftView(state),own=v.teams[v.currentTeam].map(id=>state.pool.find(p=>p.n===id));
 const count=positionDepth(own);
 
 const score=p=>f(p)+(difficulty==='easy'?4:12)*Math.max(0,...p.pos.map(pos=>depthGain(count,p,pos,1,.2)))+
 (style==='twin-towers'&&own.filter(p=>p.pos.includes(4)||p.pos.includes(3)).length>=Math.ceil(v.rosterSize*.45)&&!p.pos.some(pos=>pos>=3)?22:0);
 return [...v.available].sort((a,b)=>score(b)-score(a)||a.n.localeCompare(b.n))[0]?.n??npcPick(state,difficulty)
}
function styledCoach(difficulty,style){
 const core=npcCoach(difficulty,style==='space'||style==='post'?style:'balanced');
 if(!prefer[style])return core;
 return async view=>{
  const plan=await core(view),line=plan.lineup.map(n=>view.ownRoster.find(p=>p.n===n));
  if(style==='defense'){const {doubleTarget,...rest}=plan;return {...rest,defense:line.every(p=>p.d[0]>=78)?'switchAll':'help',crash:'retreat',reason:'防守优先：保护半场并尽量减少转换失位'}}
  // Omit undefined doubleTarget property; validatePlan checks key presence.
  if(style==='twin-towers'){
   const available=view.ownRoster.filter(p=>view.eligibleOwnNames.includes(p.n)&&p.pos.some(x=>x>=3))
    .sort((a,b)=>prefer[style](b)-prefer[style](a)||comparePlayerId(a,b)).slice(0,2);
   if(available.length===2){
    const [a,b]=available;
    if(positionFit(a,4)+positionFit(b,3)>positionFit(a,3)+positionFit(b,4))available.reverse();
   }
   const wanted=[...plan.lineup];
   for(const [slot,p] of available.entries()){
    const i=wanted.indexOf(p.n),target=available.length===1&&positionFit(p,4)>positionFit(p,3)?4:3+slot;
    if(i>=0)[wanted[target],wanted[i]]=[wanted[i],wanted[target]];else wanted[target]=p.n;
   }
   if(new Set(wanted).size===5){
    const ball=wanted.map(n=>view.ownRoster.find(p=>p.n===n)).sort((a,b)=>b.handle+b.pass-a.handle-a.pass),{doubleTarget,playerTactics,...rest}=plan;
    return {...rest,lineup:wanted,handler:ball[0].n,secondary:ball[1].n,matchups:{},defense:'drop',emphasis:'post',reason:'双塔：优先大个轮换与禁区攻防'};
   }
  }
  if(style==='creator'||style==='star'){
   const best=[...line].sort((a,b)=>prefer[style](b)-prefer[style](a))[0],tactics={...(plan.playerTactics??{})};
   tactics[best.n]={...(tactics[best.n]??{}),role:style==='creator'?'organize':'balanced',usage:'high'};
   return {...plan,handler:best.n,secondary:plan.handler===best.n?plan.secondary:plan.handler,playerTactics:tactics,reason:style==='creator'?'组织进攻：优先由高组织能力球员发起':'核心进攻：围绕当场最强核心'};
  }
  return plan
 }
}

// A general manager's single focus changes decision priorities, never player attributes.
export function modeNpcCoach(difficulty,style,focus=null){
 const core=styledCoach(difficulty,style);
 if(!focus)return core;
 return async view=>{
  let plan=await core(view);
  const line=plan.lineup.map(id=>view.ownRoster.find(p=>p.n===id)),op=view.opponentRoster;
  const lead=view.score[view.side]-view.score[1-view.side],late=view.quarter>=4&&view.clock<=240;
  if(focus==='offense'||focus==='adaptability'&&lead<0){
   const choices=[['perimeter','offball',mean(line.map(p=>p.r[2]))-mean(op.map(p=>p.d[0]))],['rim','roll',mean(line.map(p=>p.r[0]))-mean(op.map(p=>p.d[2]))],['post','post',mean(line.map(p=>p.r[3]))-mean(op.map(p=>p.d[1]))]].sort((a,b)=>b[2]-a[2]);
   plan={...plan,emphasis:choices[0][0],playFocus:choices[0][1]};
  }else if(focus==='defense'){
   const perimeter=mean(op.map(p=>p.r[2])),d=mean(line.map(p=>p.d[0])),rim=mean(line.map(p=>p.d[2]));
   plan={...plan,defense:perimeter>=85&&d>=80?'switchAll':perimeter<=77&&rim>=80?'zone23':rim>=85?'drop':'help'};delete plan.doubleTarget;
  }else if(focus==='stars'||focus==='teamwork'){
   const tactics={...plan.playerTactics},selected=focus==='stars'?[...line].sort((a,b)=>mean([...b.r,b.handle,b.pass])-mean([...a.r,a.handle,a.pass]))[0]:[...line].filter(p=>p.n!==plan.handler).sort((a,b)=>b.r[2]-a.r[2])[0];
   if(selected)tactics[selected.n]={...(tactics[selected.n]??{}),role:tactics[selected.n]?.role??(focus==='stars'?'balanced':'spacer'),usage:focus==='stars'?'high':'normal'};
   plan={...plan,playerTactics:tactics};
  }else if(focus==='rotation'){
   // Delegate the full eligible-lineup scoring to the strong rules coach, reducing
   // the selected group's workload when a suitable reserve is substantially fresher.
   const alternative=await styledCoach('hard',style)(view),energy=ids=>ids.reduce((n,id)=>n+view.ownEnergy[view.ownRoster.findIndex(p=>p.n===id)],0);
   if(energy(alternative.lineup)>energy(plan.lineup))plan=alternative;
   plan={...plan,pace:Math.min(plan.pace,0),crash:'retreat'};
  }else if(focus==='morale'){
   plan={...plan,timeoutRun:Math.max(4,(plan.timeoutRun??8)-2),timeoutCooldown:Math.max(80,(plan.timeoutCooldown??150)-30)};
  }else if(focus==='clutch'&&late){
   plan={...plan,pace:lead<0?1:-1,lateFoul:lead<0&&lead>=-8};
  }
  return validatePlan({...plan,reason:(plan.reason??'自动执教')+' · 总经理机动重点 '+focus},view);
 };
}

export function npcTradeAccept(before,after,style='balanced'){
 const utility=t=>t.reduce((s,p)=>s+(prefer[style]?.(p)??mean([...p.r,...p.d,p.pass,p.handle,p.reb]))+2*(p.valueScore??0),0)+
  positionDepth(t).reduce((s,n)=>s+depthValue(n,10,3),0);
 return utility(after)>=utility(before)-3;
}
