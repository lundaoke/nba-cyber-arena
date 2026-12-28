/** Coaching personalities and draft preferences, with no engine changes. */
import {npcCoach,npcPick} from './npc.mjs';
import {getDraftView} from './draft.mjs';
export const MODE_STYLES=['balanced','space','post','defense','twin-towers','creator','star'];
const mean=v=>v.reduce((a,b)=>a+b,0)/v.length;
const prefer={
 defense:p=>mean(p.d), 'twin-towers':p=>p.pos.some(x=>x>=3)?(p.reb+p.d[2]+p.r[3])/3+10:mean(p.d)-4,
 creator:p=>(p.handle+p.pass)/2,star:p=>mean([...p.r,...p.d,p.handle,p.pass])+4*(p.valueScore??0)
};
export function modeNpcPick(state,difficulty,style){
 const f=prefer[style];if(!f)return npcPick(state,difficulty);
 const v=getDraftView(state),own=v.teams[v.currentTeam].map(id=>state.pool.find(p=>p.n===id));
 const count=Array(5).fill(0);for(const p of own)for(const slot of p.pos)count[slot]++;
 
 const score=p=>f(p)+(difficulty==='easy'?4:12)*Math.max(0,...p.pos.map(pos=>count[pos]===0?1:count[pos]===1?.2:0))+
 (style==='twin-towers'&&own.filter(p=>p.pos.includes(4)||p.pos.includes(3)).length>=Math.ceil(v.rosterSize*.45)&&!p.pos.some(pos=>pos>=3)?22:0);
 return [...v.available].sort((a,b)=>score(b)-score(a)||a.n.localeCompare(b.n))[0]?.n??npcPick(state,difficulty)
}
export function modeNpcCoach(difficulty,style){
 const core=npcCoach(difficulty,style==='space'||style==='post'?style:'balanced');
 if(!prefer[style])return core;
 return async view=>{
  const plan=await core(view),line=plan.lineup.map(n=>view.ownRoster.find(p=>p.n===n));
  if(style==='defense'){const {doubleTarget,...rest}=plan;return {...rest,defense:line.every(p=>p.d[0]>=78)?'switchAll':'help',crash:'retreat',reason:'防守优先：保护半场并尽量减少转换失位'}}
  // Omit undefined doubleTarget property; validatePlan checks key presence.
  if(style==='twin-towers'){
   const available=view.ownRoster.filter(p=>view.eligibleOwnNames.includes(p.n)&&p.pos.some(x=>x>=3)).sort((a,b)=>prefer[style](b)-prefer[style](a));
   const wanted=[...plan.lineup];
   for(const [slot,p] of available.slice(0,2).entries()){
    const i=wanted.indexOf(p.n),target=3+slot;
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

export function npcTradeAccept(before,after,style='balanced'){
 const utility=t=>{const coverage=Array(5).fill(0);for(const p of t)for(const slot of p.pos)coverage[slot]++;return t.reduce((s,p)=>s+(prefer[style]?.(p)??mean([...p.r,...p.d,p.pass,p.handle,p.reb]))+2*(p.valueScore??0),0)+coverage.reduce((s,n)=>s+(n>0?10:0)+(n>1?3:0),0)};
 return utility(after)>=utility(before)-3;
}
