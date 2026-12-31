/** NBA Cyber Arena — deterministic discrete-event experimental simulation. */
import { passRoute, passLoss, doubleTeam, directReturn } from './passing.mjs';
import { normalizeRules, whistleScale, handPressure, shotContact, finishThroughContact } from './officiating.mjs';
import { validPlaybook, callPlay, initiationWeight } from './playbook.mjs';
import { threePointWeight,projectedShooter,plannedWeights } from './shot-profile.mjs';
import { reboundChance, transitionChance, transitionEdge,reboundOpportunity } from './floor-balance.mjs';
import { readProfile, lookWeight, deliveryWindow, windowRisk, gatherChance,
  primaryBlock, rotationChance, blockOutcomes, recoverOutlet, closeoutContest } from './execution.mjs';
import { synergyLedger, breakPair, perimeterExchange } from './traits.mjs';
import { beginLightPlay,endLightPlay,ENERGY_RATES, energyPercent, exert, liveEffort, openingEnergy, recover, recoveryOf, readiness } from './energy.mjs';
import { spatialMode } from './spatial.mjs';
import { scenarioRules } from './spatial-scenario.mjs';
import { comparePlayerId,positionFit } from './positions.mjs';
export const MODEL_VERSION='0.3.15';
const profiles={
 Curry:{size:0.6,styles:{8:1.55,9:2.1}}, "Chris Paul":{size:0.5,styles:{4:1.4,2:1.3}}, West:{size:1.0,styles:{4:1.35}},
 Magic:{size:2.8,styles:{1:1.3,10:1.35}}, Oscar:{size:2.0,styles:{4:1.2,10:1.15}}, Payton:{size:1.1,styles:{1:1.1,4:1.2}},
 Jordan:{size:1.8,styles:{4:1.25,5:1.55,12:1.2}}, Kobe:{size:1.8,styles:{4:1.25,5:1.55,12:1.2}}, Kawhi:{size:2.5,styles:{4:1.3,12:1.2}},
 LeBron:{size:3.0,styles:{0:1.35,1:1.3,10:1.2}}, Durant:{size:3.0,styles:{4:1.35,5:1.25,7:1.1}}, Bird:{size:2.8,styles:{3:1.3,7:1.2}}, Dirk:{size:3.5,styles:{5:1.6,12:1.6,7:1.2}},
 Klay:{size:1.9,styles:{6:1.5,7:1.5}}, Reggie:{size:1.7,styles:{6:1.5,7:1.55}}, "Ray Allen":{size:1.8,styles:{6:1.4,7:1.4,8:1.1}},
 Shaq:{size:4.5,styles:{0:1.7,10:2.0,11:.7,12:.45}}, Wilt:{size:4.5,styles:{0:1.6,10:1.7}}, Kareem:{size:4.3,styles:{11:2.8,10:.8}},
 Hakeem:{size:4.0,styles:{11:1.55,12:1.65}}, Duncan:{size:4.0,styles:{10:1.25,11:1.15,12:1.2}}, Garnett:{size:3.8,styles:{4:1.25,12:1.1}},
 Jokic:{size:4.0,styles:{2:1.25,11:1.25,12:1.15,7:1.2}}, Russell:{size:4.0,styles:{0:1.25,10:1.1}}, Robinson:{size:4.15,styles:{0:1.4,4:1.15}},
 Giannis:{size:3.8,styles:{0:1.6,1:1.35,8:.65}}, AD:{size:3.9,styles:{0:1.5,2:1.15}}, "Dwyane Wade":{size:1.7,styles:{1:1.45,2:1.15}}, "Dr J":{size:2.7,styles:{0:1.5,1:1.3}},
 Malone:{size:3.9,styles:{3:1.25,10:1.4}}, Love:{size:3.5,styles:{6:1.3,7:1.4}}, Harden:{size:1.8,styles:{8:1.4,2:1.2}}, Tatum:{size:2.6,styles:{7:1.2,8:1.1}}, Butler:{size:2.1,styles:{1:1.3,4:1.2}}, PG13:{size:2.6,styles:{7:1.2,8:1.1}}, Pippen:{size:2.7,styles:{1:1.2,3:1.1}}
};
export function playerSize(a){return profiles[a.signatureId??a.n]?.size??Math.min(4,Math.max(...a.pos)*.9+.4)}
export function eligibleIndices(stats){const normal=stats.map((x,i)=>({x,i})).filter(({x})=>x.pf<6&&!x.ejected).map(({i})=>i);if(normal.length>=5)return normal;const restored=stats.map((x,i)=>({x,i})).filter(({x})=>x.pf>=6&&!x.ejected).sort((a,b)=>(b.x.disqOrder??0)-(a.x.disqOrder??0)).slice(0,5-normal.length).map(({i})=>i);return normal.concat(restored)}
export function createEngine(players,settings,{synergies=true,simulation='classic',halfCourt=false,scenario=null}={}){
if(scenario&&simulation!=='spatial')throw Error('Scenario requires spatial mode');
const challenge=scenarioRules(scenario);
if(!['classic','spatial'].includes(simulation))throw Error('Unknown simulation mode');
const rules=normalizeRules(settings);
if(!Array.isArray(players)||players.length!==2||players.some(t=>!Array.isArray(t)||t.length<5))throw Error('Require two rosters with at least 5 players each');
const sourceCards=players;
players=players.map(team=>team.map(projectedShooter));
const recovery=players.map(team=>team.map(recoveryOf));
function restAll(s,seconds){
 for(let t=0;t<2;t++)for(let i=0;i<players[t].length;i++){
  s.energy[t][i]=recover(s.energy[t][i],seconds,recovery[t][i]);
 }
}

const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function make(seed,input){
 const initialEnergyByPlayer=Object.freeze(openingEnergy(players,input));
 const pacing=players.some(t=>t.some(p=>p.pacingCore))?players.map(t=>t.map(p=>p.pacingCore?{gained:0,count:0,quiet:false}:null)):null;
 return{rules,initialEnergyByPlayer,...(pacing?{pacing}:{}),...(players.some(t=>t.some(p=>p.effortPool))?{defenseWork:players.map(t=>t.map(()=>0))}:{}),seed:seed>>>0,initialSeed:seed>>>0,q:1,clock:720,ball:0,first:0,score:[0,0],poss:[0,0],qf:[0,0],lateF:[0,0],momentum:[0,0],run:[0,0],history:[],foulSerial:0,timeouts:[0,0],q4Timeouts:[0,0],lateTimeouts:[0,0],otTimeouts:[0,0],teamTo:[0,0],dead:true,prev:"tip",stats:players.map(t=>t.map(p=>({n:p.n,pts:0,fgm:0,fga:0,tpm:0,tpa:0,ftm:0,fta:0,orb:0,drb:0,ast:0,to:0,stl:0,blk:0,pf:0,disqOrder:null,flagrant:0,ejected:false,open:0,light:0,heavy:0,blocked:0,pm:0}))),energy:players.map(t=>t.map(p=>initialEnergyByPlayer[p.n])),seconds:players.map(t=>t.map(()=>0)),lastLineups:null}}
function rand(s){let x=s.seed||1;x^=x<<13;x^=x>>>17;x^=x<<5;s.seed=x>>>0;return s.seed/4294967296}
function pick(s,w){const total=w.reduce((a,b)=>a+b,0);if(!(total>0))throw Error("empty choice");let x=rand(s)*total;for(let i=0;i<w.length;i++){x-=w[i];if(x<0)return i}return w.length-1}
function start(s){s.first=rand(s)<.5?0:1;s.ball=s.first;return s}
function lineup(s,plans){
 return players.map((r,t)=>{
  const p=plans[t],seg=s.q<=4?(s.q-1)*3+Math.min(2,Math.floor((720-s.clock)/240)):11;
  const wants=p.lineup||p.rotation?.[seg]||r.slice(0,5).map(p=>p.n);
  const out=[],allowed=eligibleIndices(s.stats[t]);
  for(let k=0;k<5;k++){
   let i=r.findIndex(x=>x.n===wants[k]);
   if(i<0||out.includes(i)||!allowed.includes(i)){
    const available=allowed.filter(j=>!out.includes(j));
    const reserve=available.filter(j=>!wants.slice(k+1).includes(r[j].n));
    const fit=j=>positionFit(r[j],k)*70+s.energy[t][j];
    i=(reserve.length?reserve:available).sort((a,b)=>fit(b)-fit(a)||comparePlayerId(r[a],r[b]))[0];
    if(i===undefined)throw Error("fewer than five eligible players");
   }
   out.push(i);
  }
  return out;
 });
}
function matchups(active,t,plans){let o=1-t,used=new Set(),m=[];const custom=plans[o].matchups||{};for(let k=0;k<5;k++){const name=players[t][active[t][k]].n;const j=active[o].findIndex(i=>players[o][i].n===custom[name]);if(j>=0&&!used.has(j)){m[k]=j;used.add(j)}}for(let k=0;k<5;k++)if(m[k]==null){const j=!used.has(k)?k:[0,1,2,3,4].find(i=>!used.has(i));m[k]=j;used.add(j)}return m}
function tick(s,sec,act){
 sec=Math.min(s.clock,Math.max(0,sec));s.clock-=sec;
 if(simulation==='spatial')s.clock=Math.round(s.clock*10)/10;
 for(let t=0;t<2;t++)for(let i=0;i<players[t].length;i++){
  const current=s.energy[t][i],minutes=sec/60;
  if(act[t].includes(i)){
   s.seconds[t][i]+=sec;
   if(simulation==='spatial')s.seconds[t][i]=Math.round(s.seconds[t][i]*10)/10;
   s.energy[t][i]=exert(current,minutes*ENERGY_RATES.courtPerMinute,players[t][i].stam);
  }else s.energy[t][i]=recover(current,sec*(s.spatial?.world?.coreRecovery?.includes(t)&&players[t][i].pacingCore?3.5:1),recovery[t][i]);
 }
}
function ascore(s,t,i,p,act){s.score[t]+=p;s.stats[t][i].pts+=p;for(let a=0;a<2;a++)for(let j of act[a])s.stats[a][j].pm+=a===t?p:-p}
function bonus(s,t){return s.qf[t]>(s.q<=4?4:3)||(s.clock<=120&&s.lateF[t]>1)}
function personal(s,t,i){const z=s.stats[t][i];z.pf++;if(z.pf===6)z.disqOrder=++s.foulSerial;return z.pf>=6&&eligibleIndices(s.stats[t]).includes(i)}
function defenseFoul(s,t,i){personal(s,t,i);s.qf[t]++;if(s.clock<=120)s.lateF[t]++;return bonus(s,t)}
function timeout(s,t,reason){const q=s.q;if(!s.dead&&s.ball!==t)return false;if(q<=4&&(s.timeouts[t]>=7||(q===4&&s.q4Timeouts[t]>=4)||(q===4&&s.clock<=180&&s.lateTimeouts[t]>=2)))return false;if(q>4&&s.otTimeouts[t]>=2)return false;if(q<=4){s.timeouts[t]++;if(q===4){s.q4Timeouts[t]++;if(s.clock<=180)s.lateTimeouts[t]++}}else s.otTimeouts[t]++;s.momentum[1-t]*=.35;s.momentum[t]*=.8;s.run[1-t]=0;if(s.pacing)for(const row of s.pacing.flat())if(row)row.quiet=false;restAll(s,ENERGY_RATES.timeout);s.dead=true;s.prev="dead";s.lastMiss=null;s.history.push({event:"timeout",team:t,q:s.q,clock:s.clock,reason,score:[...s.score]});return true}
/* Version 2: opportunity generation and conversion are separate. Estimated style profiles; no player-specific win tuning. */
const subNames=["篮下扣篮","篮下上篮","抛投","接球中投","急停中投","后仰中投","底角接球三分","弧顶接球三分","持球三分","超远三分","低位强攻","勾手","低位翻身"];
const subTypes=[0,0,0,1,1,1,2,2,2,2,3,3,3];
const baseSub=[.59,.53,.435,.37,.343,.318,.312,.292,.265,.226,.43,.446,.393];
const slope=[.0057,.0057,.0052,.0055,.0056,.0058,.0058,.0059,.0060,.0061,.0062,.0064,.0061];
const size=playerSize;
function style(a,sub){return profiles[a.signatureId??a.n]?.styles?.[sub]??1}
function conversion(a,sub,contest,energy,mo,forced=false){
 const k=subTypes[sub];let learned=a.r[k];
 // Skill and signature type are retained across eras; contextual openness is not rewarded here a second time.
 // Signature style alters frequency only. Separate skill estimates for shot forms are not invented.
 return clamp(baseSub[sub]+(learned-70)*slope[sub]+[.060,0,-.112][contest]-(100-energyPercent(energy))*.00115+mo-(forced?.032:0),.045,.90);
}
function blockChance(a,b,sub,contest,energy=100){
 return primaryBlock(a,b,subTypes[sub],sub,contest,size(b)-size(a),energyPercent(energy));
}
function formWeights(a,k,action){
 let w=[0,0,0,0,0,0,0,0,0,0,0,0,0];const sz=size(a);
 if(k===0){w[0]=(sz>2.5?.30:.075)*(action==="roll"||action==="transition"?1.5:1);w[1]=.70;w[2]=action==="isolation"||action==="roll"?.32:.20}
 if(k===1){w[3]=action==="offball"||action==="pop"?.65:.30;w[4]=action==="isolation"||action==="roll"?.60:.35;w[5]=.15}
 if(k===2){let catchShot=action==="offball"||action==="handoff"||action==="pop";w[6]=catchShot?.36:.12;w[7]=catchShot?.48:.38;w[8]=catchShot?.14:.43;w[9]=.045}
 if(k===3){w[10]=sz>3?.58:.32;w[11]=sz>3?.34:.08;w[12]=sz>3?.22:.60}
 return w.map((v,i)=>v*style(a,i))
}
function switchPair(act,t,hi,partner,action,response){
 if(response!=='switchAll'&&response!=='switch')return null;
 if(['roll','pop','handoff'].includes(action))return [act[t].indexOf(hi),act[t].indexOf(partner)];
 if(response!=='switchAll'||action!=='offball')return null;
 // A third player screens for the runner away from the ball.
 const screen=act[t].filter(i=>i!==hi&&i!==partner).sort((a,b)=>size(players[t][b])-size(players[t][a]))[0];
 return [act[t].indexOf(screen),act[t].indexOf(partner)];
}
function opportunities(act,t,hi,map,plans,context,action,partner,screenSuccess,response,energy){
 const o=1-t,roster=players[t],opp=players[o],p=plans[t],d=plans[o],handler=roster[hi],creator=context.vision,space=context.space,trans=context.trans;
 const localMap=map.slice(),swap=switchPair(act,t,hi,partner,action,response);
 // The tactical reaction creates an actual switch, not a change to conversion probability.
 if(swap){const [a,b]=swap;[localMap[a],localMap[b]]=[localMap[b],localMap[a]]}
 const trap=context.trap,dropper=response==='drop'&&['roll','pop'].includes(action)?opp[act[o][map[act[t].indexOf(partner)]]]:null;
 let rows=[];
 for(let slot=0;slot<5;slot++){
  let i=act[t][slot],a=roster[i],j=act[o][localMap[slot]],b=opp[j],mismatch=size(a)-size(b);
  const weights=plannedWeights(a,p,action);
  const three=threePointWeight(weights===a.w?a:{...a,w:weights}),sumW=weights.reduce((x,y)=>x+y,0)+weights[2]*(three-1);
  for(let k=0;k<4;k++){
   if(!weights[k])continue;
   const natural=weights[k]*(k===2?three:1)/sumW;
   const pl=p.emphasis==="perimeter"?(k===2?1.5:k===1?1.08:.91):p.emphasis==="post"?(k===3?1.75:1):p.emphasis==="rim"?(k===0?1.5:1):1;
   let actionMul=1;
   const individual=p.playerTactics?.[a.n]||{},role=individual.role;
   const roleMul=role==='spacer'?(k===2?1.46:k===1?1.08:.72):role==='cutter'?(k===0?1.5:.85):role==='roller'?(k===0?1.45:.84):role==='post'?(k===3?1.55:.86):role==='organize'?.84:1;
   const usageMul=individual.usage==='high'?1.24:individual.usage==='low'?.78:1;
   const targetMul=individual.attackTarget===b.n?1.45:1;

   if(action==="transition")actionMul=k===0?1.7:k===3?.18:k===2?1.12:.65;
   if(action==="post")actionMul=k===3?(i===partner?2.4:1.05):k===2&&i!==partner?1.20:.70;
   if(action==="roll")actionMul=i===partner&&k===0?2.3:i===hi&&k===0?1.30:i!==hi&&i!==partner&&k===2?1.21:1;
   if(action==="pop")actionMul=i===partner&&(k===2||k===1)?2.0:i===hi&&k===0?1.2:1;
   if(action==="handoff"||action==="offball")actionMul=i===partner&&(k===1||k===2)?1.95:i===hi&&k===3?.65:1;
   if(action==="isolation")actionMul=i===hi?k===0||k===1||k===3?1.45:1.15:.80;
   // Select shots based on the concrete matchup. These are opportunity/decision weights, not accuracy bonuses.
   // Tendency affects the choice of finisher, never shooting accuracy.
   const willingness=individual.finish==null?1:1+.18*(individual.finish-3);
   actionMul*=roleMul*usageMul*targetMul*willingness*(1+.12*((individual.attackPoints??5)-5));
   let fit=1;
   if(k===0)fit=clamp(1+(a.r[0]-b.d[2])*.013+mismatch*.045,.42,1.65);
   if(k===1||k===2)fit=clamp(1+(a.r[k]-b.d[0])*.010+mismatch*.025,.50,1.50);
   if(k===3)fit=clamp(1+(a.r[3]-b.d[1])*.016+mismatch*.18,.14,1.95);
   // A player materially smaller than a superior post defender rarely chooses a deliberate backdown.
   if(k===3&&mismatch<-2)fit*=.24;
   const forms=formWeights(a,k,action);
   // A ball handler cannot catch his own pass. Keep group weight normalized.
   if(i===hi&&!context.afterCatch)forms[3]=forms[6]=forms[7]=0;
   const tw=forms.reduce((x,y)=>x+y,0);
   for(let sub=0;sub<forms.length;sub++)if(forms[sub]>0){
    let ds=[b.d[2],b.d[0],b.d[0],b.d[1]][k]-(100-energy[o][j])*.12;
    let screen=(i===partner||i===hi&&action!=='offball')?screenSuccess:screenSuccess*.35;
    if(action==="isolation"||action==="post")screen=0;
    let helper=act[o].map(ii=>opp[ii].d[2]).filter((_,ii)=>act[o][ii]!==j);
    const rimHelp=response==="help"&&(k===0||k===3)?Math.max(...helper):0;
    let arcFreedom=response==="help"&&k===2&&i!==hi&&i!==partner?.09:0;
    let sizeEdge=(k===3?mismatch*.035:k===0?mismatch*.012:mismatch*.007);
    // Spacing, passing, screen, reaction, matchup and fatigue of defender act ONLY at opportunity creation.
    let open=clamp(.205+(creator-83)*.0066+(space-2)*.032-(ds-80)*.006+sizeEdge+screen*.095+arcFreedom+(trans?.12:0)-(rimHelp?Math.max(0,rimHelp-80)*.0025:0),.045,.78);
    let heavy=clamp(.34+(ds-82)*.009-(creator-82)*.0044-(space-2)*.023-sizeEdge-screen*.070-(trans?.075:0)+(rimHelp?Math.max(0,rimHelp-68)*.0036:0)+(context.forced?.13:0),.08,.78);
    if(trans){
     // A trailing big cannot form the usual second line in transition.
     const gap=(context.edge??.30)-.30;
     open+=gap*(k===0?.36:.25);heavy-=gap*.20;
    }
    if(response==="drop"){
     if(k===2&&i===hi)open+=.035;
     if(k===0)heavy+=.06+(dropper&&i===hi?(dropper.d[2]-80)*.0025:0);
    }
    if(swap&&action!=='offball'&&i===hi&&(k===1||k===2))heavy+=.035;
    if(response==='hedge'){
     if(i===hi){open-=.07;heavy+=.12}
     if(i===partner){open+=.12;heavy-=.08}
    }
    if(response==='under'&&i===hi){
     if(k===0){open-=.08;heavy+=.15}
     if(k===1||k===2){open+=.15;heavy-=.09}
    }
    if(response==='zone23'){
     if(k===0||k===3){
      const back=act[o].slice(2).reduce((sum,id)=>sum+opp[id].d[2],0)/3;
      open-=.08;heavy+=.12+(back-80)*.003;
     }else{open+=sub===6||sub===3?.15:.075;heavy-=.055}
    }
    if(i===hi&&k!==3&&!trans&&!context.afterCatch){
     const resistance=handPressure(rules,a,b);
     open-=.05*resistance;heavy+=(k===0?.11:.075)*resistance;
    }
    if(trap&&i===trap.target){open*=.25;heavy+=.25+(opp[trap.helper].d[3]-80)*.003}
    if(trap&&i===trap.leftOpen){open+=.32;heavy*=.32}
    open=clamp(open,.045,.80);heavy=clamp(heavy,.07,.82);if(open+heavy>.95)heavy=.95-open;
    const pv=[open,1-open-heavy,heavy],pvConv=[0,1,2].map(c=>conversion(a,sub,c,energy[t][i],context.mo,context.forced)*(1-blockChance(a,b,sub,c,energy[o][j])));
    const expected=pv.reduce((z,x,c)=>z+x*pvConv[c]*(k===2?3:2),0);
    const fatigueWeight=.65+energy[t][i]/286;
    let raw=Math.pow((a.r[k]+10)/100,2)*natural*forms[sub]/tw*pl*actionMul*fit*fatigueWeight;
    // Expected value steers choices; never deterministically selects the top-ranked shot.
    // Route choice reflects role and matchup; shot value is evaluated once after reads.
    rows.push({i,j,k,sub,action,response,matchup:mismatch,open,heavy,pv,expected,raw,screen,screenSuccess,rimHelp:rimHelp||0});
   }
  }
 }
 return rows
}
function possessionForm(s){
 // Derive a separate stream without consuming any future play or shot draws.
 const stream={seed:(s.initialSeed^Math.imul(s.poss[0]+s.poss[1]+1,0x9e3779b9))>>>0||1};
 return s.energy.map(row=>row.map(percent=>readiness(percent,rand(stream))));
}
function chooseSet(s,act,t,hi,map,plans,forced,trans,reb,entry,form,trap){
 const o=1-t,roster=players[t],opp=players[o],p=plans[t],d=plans[o],h=roster[hi];
 const actions=["roll","pop","handoff","offball","post","isolation"],available=act[t].filter(i=>i!==hi);
 const w=actions.map((a,k)=>{
  let base=[1.6,0.8,1.0,1.1,.95,1.05][k];
  if(p.emphasis==="perimeter"&&["pop","handoff","offball"].includes(a))base*=1.6;
  if(p.emphasis==="post"&&a==="post")base*=2.3;
  if(p.emphasis==="rim"&&["roll","isolation"].includes(a))base*=1.45;
  if(reb&&a==="post")base*=1.35;
  return base
 });
 const book=p.playerTactics?.[h.n]?.playbook;
 const fixed=actions.includes(p.playFocus);
 const called=!p._tacticalForce&&validPlaybook(h,book);
 const runBreak=!entry&&trans;
 const scheme=d.defense==='double'&&!trap?'stay':d.defense;
 const call=entry?entry.call:!runBreak&&called?callPlay({book,attack:roster,defense:opp,
   active:act[t],opposing:act[o],energy:form[t],map,hi,scheme,emphasis:p.emphasis,focus:p.playFocus,
   playerTactics:p.playerTactics,forced,pressure:s.spatial?.pressureReads?.[t]}):null;
 const action=entry?entry.action:runBreak?'transition':call?.action??(fixed?p.playFocus:actions[pick(s,w)]);
 const partners=available.map(i=>{const a=roster[i];return action==="post"?Math.pow((a.r[3]+size(a)*6)/100,5)*(a.w[3]+2):action==="pop"?Math.pow(a.r[2]/80,4)*(a.w[2]+4)*(1+size(a)*.20):action==="offball"||action==="handoff"?Math.pow(a.r[2]/80,4)*(a.w[2]+6):Math.pow((a.r[0]+size(a)*7)/100,3)*(1+size(a)*.45)});
 if(p.playerTactics?.[h.n]?.attackTarget&&['switch','switchAll'].includes(d.defense)){for(let i=0;i<available.length;i++){const slot=act[t].indexOf(available[i]);if(opp[act[o][map[slot]]].n===p.playerTactics[h.n].attackTarget)partners[i]*=1.65}}
 for(const [index,i] of available.entries()){
  const role=p.playerTactics?.[roster[i].n]?.role;
  const usage=p.playerTactics?.[roster[i].n]?.usage;
  partners[index]*=1+.12*((p.playerTactics?.[roster[i].n]?.attackPoints??5)-5);
  if(action!=='isolation')partners[index]*=usage==='high'?1.35:usage==='low'?.65:1;
  if(action==='roll'&&role==='roller'||action==='post'&&role==='post'||
     action==='pop'&&role==='spacer'||action==='offball'&&role==='cutter')partners[index]*=1.6;
 }
 const partner=entry?entry.partnerIndex:call?.partner??available[pick(s,partners)],ps=act[t].indexOf(partner);
 return {action,partner,ps,call};
}
function decide(s,act,t,hi,map,plans,forced,trans,reb,entry=null,edge=0,form=possessionForm(s),links=null){
 const o=1-t,roster=players[t],opp=players[o],p=plans[t],d=plans[o],h=roster[hi],hs=act[t].indexOf(hi);
 const vision=h.pass*.60+h.handle*.40-(100-form[t][hi])*.10;
 const space=act[t].reduce((v,i)=>v+(roster[i].r[2]>=88&&roster[i].w[2]>=15?1:0),0);
 const ball=entry?entry.i:hi,passer=roster[ball];
 const trap=d.defense==='double'&&d.doubleTarget===passer.n?
   doubleTeam(roster,opp,act[t],act[o],map,ball):null;
 const readSkill=passer.pass*.70+passer.handle*.30-(100-form[t][ball])*.10;
 const profile=readProfile(readSkill,forced);
 const context={vision:entry?readSkill:vision,space,forced,trans,edge,mo:s.momentum[t]-s.momentum[o],trap,afterCatch:!!entry};
 const {action,partner,ps,call}=chooseSet(s,act,t,hi,map,plans,forced,trans,reb,entry,form,trap);
 const swap=switchPair(act,t,hi,partner,action,d.defense);
 const screenSlot=action==='offball'?switchPair(act,t,hi,partner,action,'switchAll')[0]:hs;
 const b=opp[act[o][map[screenSlot]]],bPartner=opp[act[o][map[ps]]];
 let screenSuccess=entry?entry.screenSuccess:0;
 if(!entry&&["roll","pop","handoff","offball"].includes(action)){
  const screener=action==='offball'?roster[act[t][screenSlot]]:roster[partner];
  const screenEnergy=form[t][action==='offball'?act[t][screenSlot]:partner];
  const bonus=action==='roll'?links?.activate('brain-roll',t,h,screener,act[t].map(i=>roster[i]))??0:0;
  const chance=clamp(.50+bonus+(h.handle-82)*.004+(screener.pass-80)*.002+size(screener)*.035
   -(100-screenEnergy)*.0025-(b.d[0]-80)*.004-(bPartner.d[0]-80)*.0014,.18,.85);
  screenSuccess=rand(s)<chance?1:0;
 }
 const screenCoverage=['hedge','under'].includes(d.defense)&&['roll','pop','handoff'].includes(action);
 const response=trap?'double':swap||screenCoverage||['drop','help','zone23','press'].includes(d.defense)?d.defense:'stay';
 const coverage={},nextMap=map.slice();
 if(call)Object.assign(coverage,{playCaller:h.n,playReason:call.reason,playCallerLevel:call.level});
 if(action==='offball')coverage.screener=roster[act[t][screenSlot]].n;
 if(action==='roll'||action==='pop')coverage.screener=roster[partner].n;
 if(['roll','pop','handoff','offball'].includes(action))coverage.screenWon=Boolean(screenSuccess);
 if(swap){
  const [a,b]=swap;
  coverage.switchFrom=opp[act[o][map[a]]].n;coverage.switchTo=opp[act[o][map[b]]].n;
  [nextMap[a],nextMap[b]]=[map[b],map[a]];
 }
 if(trap)Object.assign(coverage,{doubleTarget:passer.n,helper:opp[trap.helper].n,leftOpen:roster[trap.leftOpen].n,
   trapDef:opp[act[o][map[act[t].indexOf(ball)]]].n});
 // Actual response can remain primary or switch as instructed; no second random defense attribute deduction.
 const rows=opportunities(act,t,hi,map,plans,context,action,partner,screenSuccess,response,form);
 // Read a potential opening before selecting pass or shot. This determines actual contest once.
 // Only a small number of actual reads are available in the possession, not every geometric possibility.
 const group=new Map(),visible=new Map();
 const candidates=entry?rows.filter(x=>x.i!==ball||x.sub===entry.sub):rows;
 for(const x of candidates){
  x.key=x.i+":"+x.k;
  group.set(x.key,(group.get(x.key)||0)+x.raw);
  visible.set(x.key,(visible.get(x.key)||0)+lookWeight(x.raw,x.open,x.heavy,profile));
 }
 let groups=[...group].map(([key,w])=>({key,w,i:Number(key.split(':')[0])}));
 const reads=[];
 function read(pool){
  const option=pool[pick(s,pool.map(x=>reads.length?visible.get(x.key):x.w))];
  reads.push(option.key);
  groups=groups.filter(x=>x!==option);
 }
 if(trap){
  // The handler always has the option of forcing a shot. The outlet is not omniscient.
  read(groups.filter(x=>x.i===ball));
  const recognition=clamp(profile.outlet-(opp[trap.helper].d[3]-80)*.003
   -(entry?.details.reception==='gather'?.12:0),.12,.97);
  if(rand(s)<recognition){
   read(groups.filter(x=>x.i===trap.leftOpen));
   // Skilled organizers can also find a safety valve instead of always passing to the same player.
   if(!forced&&rand(s)<profile.rescue)
    read(groups.filter(x=>x.i!==ball&&x.i!==trap.leftOpen));
  }
 }else{
  // Read the called action first. The remaining reads can find a weak-side option.
  const first=groups.filter(x=>action==='isolation'?x.i===hi:
    ['post','offball','handoff'].includes(action)?x.i===partner:
    action==='transition'||x.i===hi||x.i===partner);
  read(first.length?first:groups);
  const limit=action==='isolation'||action==='transition'||rand(s)>=profile.third?2:3;
  while(groups.length&&reads.length<limit)read(groups);
 }
 const observed=candidates.filter(x=>reads.includes(x.key));
 const draws=new Map();
 for(const x of observed){
  if(!draws.has(x.key))draws.set(x.key,entry&&x.i===ball?entry.u:rand(s));
  x.u=draws.get(x.key);
  x.contest=x.u<x.open?0:x.u>1-x.heavy?2:1;
  const a=roster[x.i],pts=x.k===2?3:2;
  const def=opp[x.j];
  x.prob=conversion(a,x.sub,x.contest,form[t][x.i],context.mo,forced);
  x.blockP=blockChance(a,def,x.sub,x.contest,form[o][x.j]);
  if(x.i!==ball){
   const route=passRoute(x.k,action,x.i===partner,p.playerTactics?.[a.n]?.role,!!trap);
   const risk=passLoss(route,passer,def,{contest:x.contest,response,space,energy:form[t][ball],
     forced,escape:!!trap,released:x.i===trap?.leftOpen});
   x.pass={passRoute:route,passRisk:risk,receiver:a.n};
  }
  x.offDribble=(!entry&&x.i===ball)||[4,8,9].includes(x.sub)||x.pass?.passRoute==='外接突破';
  Object.assign(x,shotContact(rules,a,def,x.k,x.contest,x.offDribble));
  x.value=x.prob*(1-x.blockP)*pts;
  x.contactProb=finishThroughContact(x.prob,x.sub);
  x.expectedReturn=directReturn(pts,x.prob,x.blockP,x.foulProb,a.ft,x.pass?.passRisk??0,x.offensive,x.contactProb);
  const outlet=x.i===trap?.leftOpen?1.65:1;
  x.choice=x.raw/group.get(x.key)*Math.exp((x.expectedReturn-1.05)*profile.selectivity)*outlet;
 }
 const x=observed[pick(s,observed.map(v=>v.choice))];
 const handler=entry&&x.i===ball?hi:ball;
 if(entry&&x.i===ball){
  // Selection conditions on the successful entry. Report the value before that pass.
  x.pass=entry.pass;x.expectedReturn*=1-entry.pass.passRisk;
 }
 const extra=entry&&x.i!==ball?{entryHandler:h.n,entryRoute:entry.pass.passRoute,entryRisk:entry.pass.passRisk}:{};
 if(entry){
  if(x.i===ball)Object.assign(extra,{passWindow:entry.details.passWindow,reception:entry.details.reception});
  else Object.assign(extra,{entryWindow:entry.details.passWindow,entryReception:entry.details.reception});
 }
 const trace=["持球:"+h.n,"战术:"+action,"参与者:"+roster[partner].n,
  "掩护/切入:"+(['roll','pop','handoff','offball'].includes(action)?(screenSuccess?"形成优势":"未形成直接优势"):
    action==='post'?'低位卡位':action==='transition'?'转换跑位':'持球单打'),
  "防守回应:"+response,"对位:"+opp[x.j].n,"机会:"+["空位","轻扰","强扰"][x.contest],
  x.pass?'传给:'+roster[x.i].n:'持球出手','出手:'+subNames[x.sub]];
 return {...x,handler,partner:roster[partner].n,partnerIndex:partner,vision:handler===hi?vision:readSkill,
   space,reads:reads.length,trace,nextMap,call,details:{...coverage,...extra,...x.pass,tactic:action,response,expectedReturn:x.expectedReturn}};
}

const shotNames=["突破/篮下","中距离","三分","低位"];

// The called play and the receiver are already fixed. Do not let the chooser
// see the catch, the actual rotation, or the result of either block attempt.
function finishRead(s,act,t,q,forced,edge,charge,form,links=null,tactics,defensiveTactics){
 const o=1-t,a=players[t][q.i],opp=players[o],inside=q.k===0||q.k===3;
 const gather=q.details.reception==='gather',released=q.details.leftOpen===a.n;
 const grade=inside?2:0;
 const level=j=>opp[j].d[grade]-(100-form[o][j])*.17;
 // Two defenders committed to a trap cannot also be the weak-side rotation.
 const candidates=act[o].filter(j=>j!==q.j&&(!q.details.doubleTarget||
   q.details.doubleTarget===a.n||opp[j].n!==q.details.trapDef&&opp[j].n!==q.details.helper));
 const involvement=j=>defensiveTactics?.[opp[j].n]?.defensePoints??5;
 const cover=j=>involvement(j)===0?-Infinity:level(j)+5*(3-(defensiveTactics?.[opp[j].n]?.mark??3))+2*(involvement(j)-5);
 const helper=candidates.reduce((x,y)=>cover(y)>cover(x)?y:x);
 let primaryContest=Math.min(2,q.contest+(gather?1:0)),arrives=false;
 if(released){
  const {returnP,rotateP}=recoverOutlet({route:q.details.passRoute,window:q.details.passWindow,
    gather,forced,edge,space:q.space,helperSkill:level(q.j),rotationSkill:level(helper)});
  q.details.nominalDef=opp[q.j].n;
  if(rand(s)<returnP)q.details.recovery='return';
  else{
   if(involvement(helper))q.details.rotationAttempt=opp[helper].n;
   if(rand(s)<rotateP&&involvement(helper)){
    q.j=helper;
    q.details.rotator=opp[helper].n;
    q.details.recovery='rotate';
   }else{
    q.j=null;
    q.details.recovery='uncovered';
   }
  }
  primaryContest=q.j===null?0:closeoutContest({
   rating:opp[q.j].d[q.k===3?1:grade],energy:form[o][q.j],
   sizeGap:size(opp[q.j])-size(a),gather,screen:q.screen===1,edge
  },rand(s));
  q.contest=primaryContest;
  q.matchup=q.j===null?null:size(a)-size(opp[q.j]);
 }else{
  let rotate=rotationChance({response:q.response,inside,level:level(helper),
   space:q.space,gather,edge,screen:q.screen===1});
  if(involvement(helper)&&links&&q.k===0&&q.offDribble&&q.response!=='double'){
   // The actual primary defender and the selected rotating rim protector.
   const defensive=links.activate('lockdown-rim',o,opp[q.j],opp[helper],act[o].map(i=>opp[i]));
   // Use the actual helper's matchup, after any switch. A shooter elsewhere
   // does not automatically occupy this helper; intentional doubles remain legal.
   const slot=q.nextMap.indexOf(act[o].indexOf(helper));
   const spaced=slot>=0?players[t][act[t][slot]]:null;
   // Classic has no coordinates. A roll, post or cut is not a weak-side
   // perimeter assignment even if the player also qualifies as a shooter.
   const insideRoute=spaced?.n===q.partner&&['roll','post'].includes(q.action);
   const role=tactics?.[spaced?.n]?.role;
   const outside=!insideRoute&&!['cutter','roller','post'].includes(role)&&(role==='spacer'||spaced?.w[2]>=18);
   const offensive=outside?links.activate('slasher-space',t,a,spaced,act[t].map(i=>players[t][i])):0;
   rotate=clamp(rotate+defensive-offensive,.015,.87);
  }
  arrives=rand(s)<rotate&&involvement(helper)>0;
  if(arrives)q.details.rotator=opp[helper].n;
  // A closeout on a jumper changes the contest. At the rim the helper
  // attacks the ball without a second accuracy penalty.
  q.contest=Math.min(2,primaryContest+(!inside&&arrives?1:0));
 }
 q.trace[6]='机会:'+['空位','轻扰','强扰'][q.contest];
 if(q.details.rotationAttempt||arrives)charge(o,helper,'rotate');
 if(q.j!==null&&q.contest!==0)charge(o,q.j,'close');
 const def=opp[q.j];
 q.details.shotForm=form[t][q.i];
 if(def)q.details.defenderForm=form[o][q.j];
 q.prob=conversion(a,q.sub,q.contest,form[t][q.i],s.momentum[t]-s.momentum[o],forced);
 if(released){
  q.trace[5]=def?'对位:'+def.n:'无人到位';
  const label={return:'原包夹人回位',rotate:'第三人补防',uncovered:'包夹人未回位，第三人补防未到'};
  q.trace[6]+='（'+label[q.details.recovery]+'）';
 }
 if(!def){
  Object.assign(q,{contactProb:0,foulProb:0,offensive:0,noCall:0,blockP:0,primaryBlockP:0,secondary:null});
  return;
 }
 q.contactProb=finishThroughContact(q.prob,q.sub);
 Object.assign(q,shotContact(rules,a,def,q.k,q.contest,q.offDribble));
 const first=blockChance(a,def,q.sub,primaryContest,form[o][q.j]);
 const help=arrives?blockChance(a,opp[helper],q.sub,inside?1:0,form[o][helper]):0;
 const chances=blockOutcomes(first,help);
 q.blockP=chances.total;
 q.primaryBlockP=chances.primary;
 q.secondary=helper;
}

function pickHandler(s,act,t,p,form){
 const roster=players[t];
 const designated=act[t].some(i=>roster[i].n===p.handler);
 const weights=act[t].map((i,slot)=>initiationWeight(roster[i],p,slot,form[t][i],designated,simulation));
 return pick(s,weights);
}
function play(s,plans,keep=true){
 if(s.clock<=0)return null;
 const form=possessionForm(s);
 const t=s.ball,o=1-t,p=plans[t],d=plans[o],before=[...s.score],firstClock=s.clock,events=[];let act=lineup(s,plans),map=matchups(act,t,plans),names=act.map((a,j)=>a.map(i=>players[j][i].n));s.lastLineups=names;s.poss[t]++;s.dead=false;
 beginLightPlay(s,players,plans,act);
 const roster=players[t],opp=players[o];
 const press=d.defense==='press';
 const lastMiss=s.prev==='drb'?s.lastMiss:null;
 s.lastMiss=null;
 const links=synergyLedger(synergies,{events});
 let breakP=transitionChance({source:s.prev,pace:p.pace,press,...lastMiss});
 if(lastMiss){
  const live=act[t].map(i=>roster[i]),pair=breakPair(lastMiss,t,p.pace,live);
  if(pair)breakP=clamp(breakP+links.activate('rebound-runner',t,...pair,live),0,1);
 }
 let sc=24,trans=breakP>0&&rand(s)<breakP;
 const edge=lastMiss?transitionEdge(lastMiss):press?.85:.58;
 let done=false,tries=0,afterBoard=false,charge;
 const redraw=()=>{act=lineup(s,plans);map=matchups(act,t,plans);s.lastLineups=act.map((a,j)=>a.map(i=>players[j][i].n))};
 const ft=(i,n,keepBall=false,why="投篮犯规")=>{let z=s.stats[t][i],a=roster[i],rolls=[];for(let k=0;k<n;k++){let u=rand(s),made=u<a.ft;z.fta++;if(made){z.ftm++;ascore(s,t,i,1,act)}rolls.push({roll:u,made})}events.push({event:"ft",team:t,p:a.n,prob:a.ft,rolls,points:rolls.filter(x=>x.made).length,reason:why,retain:keepBall});return rolls.at(-1).made};
 const technicalForShortRoster=(offender,idx)=>{if(s.stats[offender][idx].pf<6||!eligibleIndices(s.stats[offender]).includes(idx))return;const recipient=1-offender;let shooter=act[recipient].reduce((i,j)=>players[recipient][j].ft>players[recipient][i].ft?j:i,act[recipient][0]);const a=players[recipient][shooter],z=s.stats[recipient][shooter],u=rand(s),made=u<a.ft;z.fta++;if(made){z.ftm++;ascore(s,recipient,shooter,1,act)}events.push({event:"technical",team:offender,p:players[offender][idx].n,reason:"阵容不足五人：六犯留场技术犯规"});events.push({event:"ft",team:recipient,p:a.n,prob:a.ft,rolls:[{roll:u,made}],points:made?1:0,reason:"六犯留场技术罚球",retain:true});};
 const rebound=(lastFT,shot)=>{
  if(s.clock<=0)return false;
  const strength=(side,i)=>players[side][i].reb*(.86+.14*form[side][i]/100)*
    Math.pow(reboundOpportunity(players[side][i]),.25);
  const avg=side=>act[side].reduce((v,i)=>v+strength(side,i),0)/5;
  const miss={crash:p.crash??'balanced',lastFT,three:!lastFT&&shot===2};
  const prob=reboundChance({...miss,own:avg(t),other:avg(o),zone:d.defense==='zone23'});
  const team=rand(s)<prob?t:o;
  const idx=act[team][pick(s,act[team].map((i,slot)=>
    Math.pow(strength(team,i)/72,4)*(slot>=3?1.35:1)))];
  // A failed pursuit costs energy too. Include the actual rebounder once,
  // even when a long carom goes outside the expected group.
  for(const side of [t,o]){
   const count=lastFT?1:side===o?2:miss.crash==='crash'?3:miss.crash==='retreat'?0:2;
   const participants=new Set([...act[side]].sort((a,b)=>strength(side,b)-strength(side,a)).slice(0,count));
   if(team===side)participants.add(idx);
   const work=lastFT?'freeThrow':side===o?'boxOut':miss.crash==='crash'?'crash':'pursue';
   for(const i of participants)charge(side,i,work);
  }
  s.stats[team][idx][team===t?'orb':'drb']++;
  events.push({event:team===t?'orb':'drb',team,p:players[team][idx].n,prob,...miss});
  s.prev=team===t?'orb':'drb';s.dead=false;
  if(team===t){sc=14;trans=false;afterBoard=true}
  else s.lastMiss={...miss,rebounder:players[team][idx].n,reboundTeam:team};
  return team===t;
 };
 const bad=(i,name,teamOnly=false)=>{if(teamOnly)s.teamTo[t]++;else s.stats[t][i].to++;events.push({event:"violation",team:t,p:teamOnly?"全队":roster[i].n,reason:name});s.prev="dead";s.dead=true;done=true};
 while(!done&&s.clock>0&&tries++<12){s.dead=false;
   const hs=pickHandler(s,act,t,p,form),hi=act[t][hs],handler=roster[hi],hj=act[o][map[hs]],hd=opp[hj];
   const trapped=d.defense==='double'&&d.doubleTarget===handler.n;
   const resistance=trans||afterBoard?0:handPressure(rules,handler,hd);
   const fullCourt=press&&tries===1;
   // One ledger per live action. A second pass does not restart the play.
   charge=liveEffort(players,s.energy,undefined,plans,s.defenseWork,s.pacing);
   function elapse(seconds){
    const scale=Math.min(seconds/6,1);
    tick(s,seconds,act);
    if(trans){
     for(const i of act[t])charge(t,i,'sprint',scale);
     for(const j of act[o])charge(o,j,'trail',scale);
    }else if(tries===1)charge(t,hi,'advance',scale);
    if(fullCourt)for(const j of act[o])charge(o,j,'press',scale);
    charge(o,hj,'guard',scale);
   }
   const movementDelay=(1-form[t][hi]/100)*(trans?1.8:1.2);
   const duration=Math.round(movementDelay+(trans?5+rand(s)*7:sc===14?5+rand(s)*8:9+rand(s)*11+(rand(s)<.045?8:0)-1.1*(p.pace||0)+Math.max(0,hd.d[3]-90)*.10));
   const late=s.q>=4&&s.clock<=45&&s.score[t]>s.score[o]&&s.score[t]-s.score[o]<=6&&d.lateFoul;
   let pressure=clamp(.044+(95-handler.handle)*.0020+(hd.d[3]-83)*.0014+(100-form[t][hi])*.00042+(trans?.01:0)+(trapped?.018:0)+(fullCourt&&!trans?.032:0)+resistance*.013,.035,.20);
   const early=rand(s),nonShoot=clamp((.046+(100-hd.d[3])*.00045+(d.defense==="help"?.013:0)+(fullCourt?.009:0)-resistance*.012)*whistleScale(rules),.018,.10);
   if(s.clock>2&&(late||early<nonShoot)){
      let secs=Math.min(s.clock-1,sc-1,late?2+Math.floor(rand(s)*3):4+Math.floor(rand(s)*6));elapse(secs);sc-=secs;const df=defenseFoul(s,o,hj),flag=!late&&rand(s)<.012;
      let reason=late?"战术犯规":flag?"一级恶意犯规":rand(s)<.5?"非法手部接触":"阻挡/拉拽";
      if(flag){s.stats[o][hj].flagrant++;if(s.stats[o][hj].flagrant>=2)s.stats[o][hj].ejected=true}
      events.push({event:"foul",team:o,p:hd.n,victim:handler.n,reason,bonus:df,retain:flag||!df,pf:s.stats[o][hj].pf,qf:s.qf[o]});technicalForShortRoster(o,hj);s.dead=true;
      if(flag){ft(hi,2,true,reason);sc=14;redraw();trans=false;continue}
      if(df){redraw();if(ft(hi,2,false,"球队犯规奖励")){done=true;s.prev="dead"}else done=!rebound(true,0);continue}
      sc=Math.max(14,sc);redraw();trans=false;continue;
   }
   if(s.clock>4&&early>=nonShoot&&early<nonShoot+(d.defense==="drop"?.012:d.defense==="help"?.008:.003)){
     let secs=Math.min(s.clock-1,sc-1,5+Math.floor(rand(s)*5));elapse(secs);sc-=secs;let tech=act[t].reduce((i,j)=>roster[j].ft>roster[i].ft?j:i,act[t][0]);events.push({event:"technical",team:o,p:opp[act[o][4]].n,reason:"防守三秒"});ft(tech,1,true,"防守三秒");sc=Math.max(14,sc);s.dead=true;trans=false;redraw();continue;
   }
   if(s.clock>2&&early>=nonShoot+.013&&early<nonShoot+.013+pressure){let secs=Math.min(s.clock-1,sc-1,4+Math.floor(rand(s)*9));
     const u=rand(s),backcourt=u>=.31&&u<.35&&!trans&&tries===1&&s.clock>8;
     if(backcourt)secs=8;
     elapse(secs);sc-=secs;
     if(u<.18){const exception=personal(s,t,hi);if(exception){s.qf[t]++;if(s.clock<=120)s.lateF[t]++;technicalForShortRoster(t,hi)}bad(hi,rand(s)<.55?"进攻撞人":"非法掩护");events.push({event:"offfoul",team:t,p:handler.n,pf:s.stats[t][hi].pf});continue}
     if(u<.31){bad(hi,rand(s)<.6?"走步":"进攻三秒");continue}
     if(backcourt){bad(hi,"八秒违例",true);continue}
     s.stats[t][hi].to++;const steal=rand(s)<.76;if(steal)s.stats[o][hj].stl++;events.push({event:"to",team:t,p:handler.n,def:hd.n,steal,prob:pressure,roll:early});s.prev=steal?"steal":"dead";s.dead=!steal;done=true;continue;
   }
   // A possession cannot execute after its shot clock. End-period shot has to release before the horn.
   if(duration>sc&&sc<s.clock){elapse(sc);bad(hi,"24秒/14秒进攻时限违例",true);continue}
   if(s.clock<=1){elapse(s.clock);events.push({event:"buzzer"});done=true;continue}
   let forced=duration>=s.clock;let actual=Math.min(duration,s.clock);elapse(actual);sc-=actual;
   let q=decide(s,act,t,hi,map,plans,forced,trans,afterBoard,null,trans?edge:0,form,links);
   const index=(side,id)=>act[side].find(i=>players[side][i].n===id);
   if(q.details.screener)charge(t,index(t,q.details.screener),'screen');
   if(q.action==='handoff')charge(t,q.partnerIndex,'handoff');
   if(['roll','pop','offball'].includes(q.action))charge(t,q.partnerIndex,q.action);
   if(s.lastLineups!==names)q.details.onCourt=s.lastLineups;
   if(q.response==='switchAll')map=q.nextMap;
   // First delivery and the optional pass out of a double are separate live-ball risks.
   function intercepted(read){
    if(read.details.helper){
     charge(o,index(o,read.details.trapDef),'trap');
     charge(o,index(o,read.details.helper),'trap');
    }
    if(!read.pass)return false;
    if(read.pass.passRoute==='空切接球')charge(t,read.i,'cut');
    const passer=roster[read.handler],receiver=roster[read.i];
    const exchange=perimeterExchange({action:read.action,route:read.pass.passRoute,
      three:read.k===2,first:!read.details.entryHandler,designated:read.i===read.partnerIndex,
      moving:read.details.screenWon!==undefined});
    const bonus=exchange?links.activate('brain-shooter',t,passer,receiver,act[t].map(i=>roster[i])):0;
    const window=deliveryWindow(rand(s),passer,read.contest,read.screen===1,forced,read.response==='double',bonus);
    const risk=windowRisk(read.pass.passRisk,window);
    read.pass.passRisk=risk;
    Object.assign(read.details,{passWindow:window,passRisk:risk});
    const roll=rand(s);
    if(roll>=risk){
     const delay=gatherChance(receiver,read.k,form[t][read.i],window);
     read.details.reception=rand(s)<delay?'gather':'ready';
     return false;
    }
    const steal=rand(s)<.70;
    s.stats[t][read.handler].to++;
    if(steal)s.stats[o][read.j].stl++;
    events.push({event:'to',team:t,p:roster[read.handler].n,def:opp[read.j].n,steal,
      reason:'传球路线被破坏',prob:read.pass.passRisk,roll,...read.details,
      trace:[...read.trace.slice(0,7),'传球被破坏']});
    s.prev=steal?'steal':'dead';s.dead=!steal;done=true;
    return true;
   }
   if(intercepted(q))continue;
   if(q.pass&&d.defense==='double'&&q.pass.receiver===d.doubleTarget){
    const entry=q;
    q=decide(s,act,t,hi,map,plans,forced,trans,afterBoard,entry,trans?edge:0,form,links);
    if(s.lastLineups!==names)q.details.onCourt=s.lastLineups;
    if(q.i!==entry.i){
     if(intercepted(q))continue;
    }else{
     charge(o,index(o,q.details.trapDef),'trap');
     charge(o,index(o,q.details.helper),'trap');
    }
   }
   charge(t,q.i,q.k===0?(q.offDribble?'drive':'inside'):q.k===3?'post':'shot');
   finishRead(s,act,t,q,forced,trans?edge:0,charge,form,links,p.playerTactics,d.playerTactics);
   const {i,j,k,contest,blockP,foulProb}=q,a=roster[i],b=opp[j],ps=s.stats[t][i];
   const whistle=rand(s);
   const foul=whistle<foulProb;
   const prob=foul?q.contactProb:q.prob;
   if(!foul&&whistle<foulProb+q.offensive){
    const exception=personal(s,t,i);
    if(exception){s.qf[t]++;if(s.clock<=120)s.lateF[t]++;technicalForShortRoster(t,i)}
    bad(i,'进攻方非自然主动接触');
    events.push({event:'offfoul',team:t,p:a.n,def:b.n,pf:ps.pf,initiation:'offensive',
      handler:roster[q.handler].n,...q.details,trace:[...q.trace.slice(0,8),'进攻犯规']});
    continue;
   }
   const blockRoll=foul?1:rand(s),block=blockRoll<blockP;
   const blocker=blockRoll<q.primaryBlockP?j:q.secondary;
   const roll=rand(s),made=!block&&roll<prob,pts=k===2?3:2;
   if(foul){defenseFoul(s,o,j);technicalForShortRoster(o,j);s.dead=true}
   if(made||!foul){ps.fga++;if(k===2)ps.tpa++;ps[["open","light","heavy"][contest]]++;if(block){
    s.stats[o][blocker].blk++;ps.blocked++;q.details.blocker=opp[blocker].n;
   }}
   const e={event:"shot",team:t,p:a.n,def:b?.n??null,handler:roster[q.handler].n,contest:["空位","轻扰","强扰"][contest],type:shotNames[k],subtype:subNames[q.sub],...q.details,trace:q.trace,expectedOpportunity:q.expected,actualMatchup:q.matchup,reads:q.reads,prob,blockP,roll,made,foul,trans,block,points:0};
   if(block)e.trace[8]+='（封盖：'+e.blocker+'）';
   if(made){ps.fgm++;if(k===2)ps.tpm++;ascore(s,t,i,pts,act);e.points=pts;if(i!==q.handler&&rand(s)<clamp(.48+(q.vision-80)*.009+(k===2?.16:k===3?-.12:0),.28,.9)){s.stats[t][q.handler].ast++;e.assist=roster[q.handler].n}}
   if(!foul&&whistle<foulProb+q.offensive+q.noCall)e.initiation='noCall';
   events.push(e);
   if(foul){redraw();let last=ft(i,made?1:pts,false,"投篮犯规");if(last){done=true;s.prev="dead"}else done=!rebound(true,k)}
   else if(made){done=true;s.prev="made";s.dead=true}else done=!rebound(false,k);
 }
 if(tries>=12&&!done&&s.clock>0){const step=Math.min(s.clock,sc);tick(s,step,act);bad(act[t][0],"进攻时限违例",true)}
 s.ball=o;
 const gain=s.score[t]-before[t];s.momentum=s.momentum.map(x=>x*.87);if(gain){s.momentum[t]=clamp(s.momentum[t]+gain*.006,0,.035);s.momentum[o]*=.62;s.run[t]+=gain;s.run[o]=0}
 const rec={q:s.q,start:firstClock,clock:s.clock,team:t,before,score:[...s.score],lineup:names,events,momentum:[...s.momentum],qf:[...s.qf]};
 const pairs=links.entries(),opportunities=links.opportunities();
 if(pairs.length)rec.synergies=pairs;
 if(opportunities.length)rec.synergyOpportunities=opportunities;
 endLightPlay(s,players,events);
 if(keep)s.history.push(rec);return rec;
}
function advance(s){if(s.clock!==0)throw Error("quarter not over");if(s.q>=4&&s.score[0]!==s.score[1])return false;s.q++;s.clock=s.q<=4?720:300;s.qf=[0,0];s.lateF=[0,0];s.otTimeouts=[0,0];s.lastMiss=null;s.prev="dead";s.dead=true;s.ball=s.q===2||s.q===3?1-s.first:s.q===4?s.first:rand(s)<.5?0:1;s.momentum=s.momentum.map(x=>x*.55);s.run=[0,0];restAll(s,s.q===3?ENERGY_RATES.half:ENERGY_RATES.period);return true}
function validate(s){
 const start=challenge?.start;
 const scored=start?s.score.map((v,i)=>v-start.score[i]):s.score;
 const elapsed=Math.min(s.q-1,4)*720+Math.max(0,s.q-5)*300+(s.q<=4?720:300)-s.clock-(start?2880-start.clock:0);
 for(let t=0;t<2;t++){if(s.energy[t].some(x=>!Number.isFinite(x)||x!==energyPercent(x)))throw Error("invalid player energy");
 if(s.stats[t].reduce((a,p)=>a+p.blk,0)!==s.stats[1-t].reduce((a,p)=>a+p.blocked,0))throw Error("block attribution mismatch");
 if(s.stats[t].reduce((a,p)=>a+p.pts,0)!==scored[t])throw Error("score mismatch");for(const p of s.stats[t])if(p.fgm>p.fga||p.tpm>p.tpa||p.ftm>p.fta||p.pts!==2*p.fgm+p.tpm+p.ftm||p.tpm>p.fgm||p.open+p.light+p.heavy!==p.fga||p.blocked>p.fga-p.fgm)throw Error("invalid box "+p.n);if(Math.abs(s.seconds[t].reduce((a,b)=>a+b,0)-5*elapsed)>1e-7)throw Error("playing time mismatch");if(s.stats[t].reduce((v,p)=>v+p.pm,0)!==5*(scored[t]-scored[1-t]))throw Error("plus minus mismatch")}return true}
if(simulation==='spatial')return spatialMode({version:MODEL_VERSION,players,sourceCards,rules,synergies,halfCourt,challenge,make,start,rand,pick,
 lineup,matchups,tick,ascore,personal,bonus,defenseFoul,eligibleIndices,timeout,advance,validate,
 possessionForm,chooseSet,pickHandler,size,formWeights,conversion,blockChance,subNames,subTypes,shotNames});
// Public probability probes accept percentages. Replay diagnostics may pass a recorded form.
return{rules,make,start,play,advance,validate,timeout,lineup,matchups,
 conversion:(a,sub,c,energy,mo,forced,draw)=>conversion(a,sub,c,readiness(energy,draw),mo,forced),
 blockChance:(a,b,sub,c,energy=100,draw)=>blockChance(a,b,sub,c,readiness(energy,draw)),
 conversionAtForm:conversion,blockChanceAtForm:blockChance,
 opportunities:(act,t,hi,map,plans,ctx,action,partner,success,response,energy)=>
   opportunities(act,t,hi,map,plans,ctx,action,partner,success,response,energy.map(row=>row.map(x=>readiness(x)))),
 decide,subNames,subTypes,bonus,defenseFoul};
}
