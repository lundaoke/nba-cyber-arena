/** Fixed-step implementation of the existing possession contract.
 * All mutable state, including partly completed flights, is in s.spatial.
 * Never consult the renderer or a wall clock. Coordinates are metres.
 */
import {coachEffects,prepareBalance,temporarySkillCard,playerAvailable,usePlayerSkill} from './tactical-skills.mjs';
import {DT,LENGTH,WIDTH,MID,clamp,distance,rim,progress,nearest,arc,fly,measure,surrounded} from './spatial-geometry.mjs';
import {movePlayers,initialPositions} from './spatial-motion.mjs';
import {readCourt,passingWindow,screenOpening,catchWindow,pocketOpen,driveOutlet,
  disruptionChance,receptionLoss,setupExchange} from './spatial-reads.mjs';
import {onBlock,matchup,rimContest} from './spatial-post.mjs';
import {leadRisk} from './spatial-scenario.mjs';
import {floorWarning} from './defense-response.mjs';
import {pressureRead} from './core-tactics.mjs';
import {liveEffort,beginLightPlay,endLightPlay} from './energy.mjs';
import {shotContact,finishThroughContact,handPressure,whistleScale} from './officiating.mjs';
import {transitionChance,reboundOpportunity} from './floor-balance.mjs';
import {gatherChance,readProfile} from './execution.mjs';
import {synergyLedger,breakPair,perimeterExchange} from './traits.mjs';

const calls={roll:'挡拆顺下',pop:'挡拆外弹',handoff:'手递手',offball:'无球掩护',post:'低位',isolation:'单打',transition:'快攻'};
const motions={screen:'掩护到位',switch:'交换防守人',cut:'空切',double:'包夹落位',help:'协防到位',
 postRequest:'低位卡位要球',front:'绕前封锁入球',floorRead:'防守提醒 · 注意内线落位'};
const matchLoad={seal:'post',deny:'guard',backdown:'post',power:'inside',drive:'drive',sprint:'sprint',cut:'cut',roll:'roll',pop:'pop',offball:'offball',screen:'screen',
 handoff:'handoff',guard:'guard',zone:'trail',under:'trail',drop:'trail',trail:'trail',close:'close',rotate:'rotate',post:'post',shoot:'shot',switch:'rotate',trap:'trap',press:'press',hedge:'rotate',
 crash:'crash',pursue:'pursue',boxOut:'boxOut'};
const round=x=>Math.round(x*100)/100+0;
const tenth=x=>Math.round(x*10)/10;
const evidence=m=>({postEdge:round(m.postEdge),sizeGap:round(m.sizeGap),bigMismatch:m.bigMismatch,coverage:m.coverage});
const group=i=>i<5?0:1;
const idx=(w,i)=>w.act[group(i)][i%5];
const ids=w=>w.players.map(p=>p.id);
export function runningExchange(w,i,route,three){
 const p=w.players[i],dx=p.tx-p.x,dy=p.ty-p.y;
 // Require progress along the actual route. A stationary spot-up, a
 // collision sideways, or a shooter moving away from the target is not it.
 const moving=p.action===w.action&&p.vx*dx+p.vy*dy>.45*Math.hypot(dx,dy);
 return perimeterExchange({action:w.action,route,three,moving,
   first:w.phase==='read'&&w.passes===0&&!w.reset&&!w.drove,
   designated:w.motion?.h===w.handler&&i===w.partner});
}
// One draw follows the ball for the whole flight. A later, better angle
// can still spoil the pass, but overlapping reach does not multiply risk.
export function interceptionWindow(w,cards,u){
 const ball=w.ball;
 if(u<.1||ball.z>2.35)return null;
 let best=null;
 for(let j=(1-w.team)*5;j<(1-w.team)*5+5;j++){
  const gap=distance(w.players[j],ball);
  if(gap>.95)continue;
  const skill=cards[j].d[3]-(100-w.form[j])*.12;
  const chance=disruptionChance(gap,w.delivery.risk,skill,w.pressure);
  const control=clamp(.70+(.55-gap)*.35+(skill-85)*.005,.35,.95);
  if(!best||chance>best.chance)best={j,chance,control};
 }
 return best;
}
// Decide at release, so the flight of the shot cannot erase an assist.
// A short continuation to the rim can still be part of the catch.
export function assistCandidate(w,range){
 const pass=w.lastPass;
 if(!pass||pass.outlet||pass.regrouped||pass.to!==w.handler||pass.from===pass.to||w.postUp===w.handler)return null;
 const age=w.tick-pass.at;
 if(age<0||age>34)return null;
 if((w.drove||pass.continuation)&&(age>18||range>=2.35||!pass.catchSpot||distance(pass.catchSpot,w.ball)>2.35))return null;
 return pass.from;
}

// One piece of scouting evidence per half-court possession. The defense
// observes who actually got deep, regardless of any later make or miss.
export function paintEntry(events,dir){
 let attack=null;
 for(const e of events){
  if(e.event==='orb')break;
  if(e.event==='call'||e.event==='inbound')attack=null;
  if(e.event==='drive'||e.event==='postMove')attack=e.p;
  if(e.event==='catch')attack=null;
  if(e.event==='insideRead'&&e.coverage==='single'&&e.bigMismatch)return e.p;
  if(attack&&e.p===attack&&['pass','release'].includes(e.event)&&distance(e,rim(dir))<2.35)return attack;
 }
 return null;
}
// Retain a pattern through one quiet possession. An alternative route
// should not erase a previously observed threat in a single step.
export function paintThreat(recent,players,team){
 for(const id of recent.slice(-2).reverse()){
  if(!id||recent.filter(entry=>entry===id).length<2)continue;
  const i=players.findIndex(p=>p.team===team&&p.id===id);
  if(i>=0)return i;
 }
 return -1;
}
// Rule 7 IV: the designated restart spot (not the receiver or the old
// crossed flag) determines which half of the court an ordinary foul uses.
export function restartShotClock(remaining,reason,frontcourt){
 if(reason==='personal')return frontcourt?Math.max(14,remaining):24;
 if(reason==='looseBallAfterRim')return frontcourt?14:24;
 if(reason==='outAfterRim')return 14;
 if(reason==='defensiveTechnical')return Math.max(14,remaining);
 if(reason==='retain')return remaining;
 throw Error('Unknown shot clock restart');
}
function restartContext(w,reason){
 const b=w.ball;
 const x=clamp(b.x,5.79,LENGTH-5.79);
 const frontcourt=progress({x},w.dir)>LENGTH/2;
 const catchX=frontcourt?(w.dir>0?Math.max(b.x,LENGTH/2+.05):Math.min(b.x,LENGTH/2-.05)):(w.dir>0?Math.min(b.x,LENGTH/2-.05):Math.max(b.x,LENGTH/2+.05));
 return {reason,spot:{x,y:b.y<MID?0:WIDTH,z:1.18},catch:{x:catchX,y:b.y},frontcourt};
}
const setPhase=(w,phase)=>{w.phase=phase;w.phaseAge=0;w.aim=null};
function hold(w,i){
 const p=w.players[i];
 w.handler=i;
 Object.assign(w.ball,{owner:i,target:-1,kind:'held',x:p.x,y:p.y,z:1.18});
 w.flight=null;
}
function emit(w,event,fields={}){
 w.events.push({event,team:w.team,tick:w.tick,phase:w.phase,shotClock:w.shotClock,
   x:round(w.ball.x),y:round(w.ball.y),z:round(w.ball.z),...fields});
}
function frame(s,w){
 const b=w.ball;
 const row=[w.tick,s.clock,w.shotClock,w.phase,b.owner,round(b.x),round(b.y),round(b.z),s.score[0],s.score[1],b.kind];
 for(const p of w.players)row.push(round(p.x),round(p.y),round(p.vx),round(p.vy),round(p.angle),
   round(p.tx),round(p.ty),p.action,round(p.energy));
 if(w.lineupChanged){row.push(ids(w));w.lineupChanged=false}
 return row;
}
function player(card,i,spot,energy){
 return {id:card.n,slot:i%5,team:group(i),x:spot.x,y:spot.y,vx:0,vy:0,angle:0,tx:spot.x,ty:spot.y,action:'idle',energy};
}
function positionSnapshot(s){
 const w=s.spatial.world??s.spatial.previous;
 if(!w)return null;
 return {tick:s.spatial.tick,q:s.q,clock:s.clock,team:s.ball,dir:w.dir,phase:w.phase,
   shotClock:w.shotClock,action:w.action,defense:w.defense,score:[...s.score],
   players:structuredClone(w.players),ball:structuredClone(w.ball)};
}

export function spatialMode(K){
 const {players:rosters,rules,rand,pick}=K;
 // Check the exact cards, including any expedition upgrades.
 const definition=JSON.stringify({version:K.version,rosters:K.sourceCards,synergies:K.synergies,...(K.challenge?{scenario:K.challenge}:{})});
 function make(seed,energy){
  if(!Number.isInteger(seed)||seed<1||seed>0xffffffff)throw Error('Seed must be uint32 nonzero');
  const start=K.challenge?.start;
  return {...K.make(seed,energy),spatial:{v:1,definition,tick:0,world:null,previous:null},
    ...(start?{q:4,clock:start.clock,score:[...start.score],ball:start.ball,first:start.ball}:{})};
 }
 function link(w,cards,key,t,i,j){
  w.synergyOpportunities??=[];
  return synergyLedger(K.synergies,w).activate(key,t,cards[i]._skillBase??cards[i],cards[j]._skillBase??cards[j],cards.slice(t*5,t*5+5).map(p=>p._skillBase??p));
 }
 function validate(s){
  if(s.spatial?.v!==1||s.spatial.definition!==definition||JSON.stringify(s.rules)!==JSON.stringify(rules))
   throw Error('Spatial snapshot requires the same rosters, rules and engine version');
  K.validate(s);
  if(!Number.isSafeInteger(s.spatial?.tick)||s.spatial.tick<0||![0,1].includes(s.ball)||
    !Number.isFinite(s.clock)||s.clock<0||s.clock>(s.q<=4?720:300))throw Error('Invalid spatial clock');
  const w=s.spatial.world;
  if(!w)return true;
  if(w.tick!==s.spatial.tick||w.team!==s.ball||w.players.length!==10||new Set(ids(w)).size!==10)throw Error('Spatial possession mismatch');
  const b=w.ball;
  if(![b.x,b.y,b.z,w.shotClock].every(Number.isFinite)||b.x<0||b.x>LENGTH||b.y<0||b.y>WIDTH||b.z<0||w.shotClock<0||w.shotClock>24)
   throw Error('Invalid spatial ball or shot clock');
  if(!Number.isInteger(b.owner)||b.owner< -1||b.owner>9||(b.owner>=0)!==(b.kind==='held')||
    b.owner>=0&&(group(b.owner)!==(w.ft?.team??w.team)||w.handler!==b.owner||w.flight||
      distance(w.players[b.owner],b)>.001))throw Error('Invalid spatial owner');
  if((w.phase==='shoot')!==!!w.shot||w.shot&&(!w.flight||w.shot.i!==w.handler||b.kind!=='shot'))
   throw Error('Invalid spatial release');
  for(const [i,p] of w.players.entries()){
   if(p.id!==rosters[group(i)][idx(w,i)]?.n||![p.x,p.y,p.vx,p.vy,p.tx,p.ty,p.angle,p.energy].every(Number.isFinite)||
     p.x<0||p.x>LENGTH||p.y<0||p.y>WIDTH||p.energy!==s.energy[group(i)][idx(w,i)]||
     p.tx<0||p.tx>LENGTH||p.ty<0||p.ty>WIDTH)throw Error('Invalid player position');
  }
  return true;
 }
 function snapshot(s){
  validate(s);
  return structuredClone({schema:1,simulation:'spatial',halfCourt:K.halfCourt,state:s});
 }
 function restore(saved){
  if(saved?.schema!==1||saved.simulation!=='spatial'||saved.halfCourt!==K.halfCourt)
    throw Error('Spatial snapshot requires the same rosters, rules and court');
  const s=structuredClone(saved.state);
  validate(s);return s;
 }
 const activeCards=new WeakMap();
 function cardsFor(w){
  if(!activeCards.has(w))activeCards.set(w,w.act.flatMap((team,t)=>team.map(i=>temporarySkillCard(rosters[t][i],w,t))));
  return activeCards.get(w);
 }
 function select(s,w,cards,second=false){
  const t=w.team,h=w.handler;
  const d=w.plans[1-t];
  const selected=K.chooseSet(s,w.act,t,idx(w,h),w.map,w.plans,Math.min(s.clock,w.shotClock)<4,
    !second&&w.transition,second,null,w.forms,d.defense==='double'&&d.doubleTarget===cards[h].n);
  // Only the actual ball-handler may independently make a counter-call.
  // No override of a coach's explicitly activated attacking skill.
  if(!second&&!w.brainUsed&&!w.coachAttack&&!w.transition&&playerAvailable(s,cards[h],'counter-read')){
   const counters={drop:'pop',under:'pop',zone23:'offball',press:'handoff',double:'handoff',hedge:'roll'};
   const counter=counters[d.defense],book=w.plans[t].playerTactics?.[cards[h].n]?.playbook;
   if(counter&&counter!==selected.action&&book?.includes(counter)){
    const skill=usePlayerSkill(s,cards[h],'counter-read');
    if(skill){
     const modified=w.plans.map((p,i)=>i===t?{...p,playFocus:counter,_tacticalForce:true}:p);
     Object.assign(selected,K.chooseSet(s,w.act,t,idx(w,h),w.map,modified,false,false,false,null,w.forms,false));
     w.brainUsed=true;w.brainNotice={p:cards[h].n,skill:skill.id,text:skill.name+' · '+calls[counter]};
    }
   }
  }
  w.partner=w.forcedPartner>=0&&w.forcedPartner!==h?w.forcedPartner:t*5+selected.ps;w.action=selected.action;w.call=selected.call??null;
  w.screener=w.action==='handoff'?h:w.action==='offball'?-1:w.partner;
  w.motion=null;w.screened=false;w.switched=false;w.helper=-1;delete w.rollTiming;
  w.passes=0;w.drove=false;w.reset=false;w.lastPass=null;w.paid=[{},{}];
  w.touch=null;w.postUp=null;w.exit=null;
 }
 function announce(w){
  const p=w.players[w.handler].id;
  emit(w,'call',{p,action:w.action,tactic:w.action,text:calls[w.action],
    calledPartner:w.action==='isolation'?null:w.players[w.partner].id,
    ...(w.call?{playCaller:p,playReason:w.call.reason,playCallerLevel:w.call.level}:{})});
  if(w.brainNotice){emit(w,'playerSkill',w.brainNotice);delete w.brainNotice;}
 }
 function begin(s,plans,capture=true){
  const space=s.spatial;
  if(space.world)return space.world;
  if(s.clock<=0)throw Error('Period over');
  const t=s.ball,prev=space.previous,dir=(t===0?1:-1)*(s.q>=3?-1:1);
  // A live change of possession is not a substitution window.
  const live=!!prev&&!s.dead&&['steal','drb'].includes(s.prev);
  const act=live?prev.act:K.lineup(s,plans);
  const cards=act.flatMap((team,k)=>team.map(i=>rosters[k][i]));
  const forms=K.possessionForm(s);
  const energy=act.flatMap((team,k)=>team.map(i=>s.energy[k][i]));
  const spots=initialPositions(t,dir);
  if(!prev&&!K.halfCourt)for(const [i,p] of spots.entries()){
   const relative=group(i)===t?5.2:10.4;
   p.x=dir>0?relative:LENGTH-relative;p.y=1.7+(i%5)*2.95;
  }
  const last=live?cards.findIndex(c=>c.n===prev.ownerId):-1;
  const h=last>=0&&group(last)===t?last:t*5+K.pickHandler(s,act,t,plans[t],forms);
  const lineup=act.map((a,side)=>a.map(i=>rosters[side][i].n));
  const vacancies=[0,1].map(t=>prev?.players.filter(p=>p.team===t&&!cards.some(c=>c.n===p.id)));
  const ps=cards.map((c,i)=>{
   const old=prev?.players.find(p=>p.id===c.n);
   if(old)return {...old,team:group(i),slot:i%5,energy:energy[i]};
   return player(c,i,vacancies[group(i)]?.shift()??spots[i],energy[i]);
  });
  const breakP=transitionChance({source:s.prev,pace:plans[t].pace,press:plans[1-t].defense==='press',...s.lastMiss});
  const world={tick:space.tick,team:t,dir,clock:s.clock,start:s.clock,before:[...s.score],lineup,act,
    players:ps,plans:structuredClone(plans),map:K.matchups(act,t,plans),handler:h,handCheck:rules.handCheck,
    forms,form:act.flatMap((a,k)=>a.map(i=>forms[k][i])),age:0,phaseAge:0,shotClock:24,helper:-1,
    ball:{},defense:plans[1-t].defense,transition:false,links:[],crash:s.lastMiss?.crash??'balanced',
    events:[],frames:[],capture,boards:0};
  const w=space.world=world;
  // A repeated perimeter target draws denial. Only completed possessions
  // are visible. Do not change the lineup, play, ratings or shooting odds.
  space.recentOutside??=[[],[]];
  w.marked=ps.findIndex(p=>p.team===t&&space.recentOutside[t].filter(id=>id===p.id).length>=3);
  const recentPaint=(space.recentPaint??=[[],[]])[t];
  w.paintThreat=paintThreat(recentPaint,ps,t);
  if(K.challenge?.pressureTeam===t)w.pressure=leadRisk(s,t,plans[t].pace);
  let push=0;
  if(live&&s.prev==='drb'&&s.lastMiss?.rebounder===cards[h].n){
   const pair=breakPair(s.lastMiss,t,plans[t].pace,cards.slice(t*5,t*5+5));
   if(pair)push=link(w,cards,'rebound-runner',t,h,cards.indexOf(pair[1]));
  }
  w.transition=!!prev&&breakP>0&&rand(s)<breakP+push;
  w.startTick=space.tick;
  const tacticalEvents=coachEffects(s,w,cards);
  prepareBalance(w,cards);
  for(let i=0;i<cards.length;i++)cards[i]=temporarySkillCard(cards[i],w,group(i));
  activeCards.set(w,cards);
  w.outlet=live&&s.prev==='drb'&&!K.halfCourt;
  w.outletAt=.5;
  w.crossed=progress(ps[h],dir)>=LENGTH/2;
  const margin=s.score[t]-s.score[1-t],late=s.q>=4&&s.clock<90;
  w.patience=clamp(1-.2*(w.plans[t].pace??0)+(late?margin>0?.35:margin<0?-.34:0:0),.54,1.55);
  // Formation and play development overlap: wait only while participants
  // are arriving, with a bounded fallback if traffic prevents formation.
  w.continuousEntry=!K.halfCourt||w.pattern==='rush';
  w.setupSeconds=w.pattern==='rush'?1.0:K.halfCourt?3.2:4.8;
  beginLightPlay(s,rosters,plans,act);
  space.previous=null;s.lastMiss=null;s.lastLineups=lineup;s.poss[t]++;s.dead=false;
  hold(w,h);select(s,w,cards);
  w.initialAction=w.action;
  setPhase(w,K.halfCourt?'set':'advance');
  if(prev&&!live){
   setPhase(w,'dead');
   const endpoint={x:ps[h].x,y:ps[h].y,z:1.18};
   w.ball={...prev.ball,owner:-1,target:h,kind:'inbound'};
   w.flight=arc(w.ball,endpoint,Math.max(.4,distance(w.ball,endpoint)/12),.8);
  }
  announce(w);
  for(const e of tacticalEvents)emit(w,e.event??'coachSkill',e);
  const defense=s.coverage?.[1-t],off=t*5;
  if(defense){
   if(defense.wing&&defense.stage===w.defense)
    w.marked=ps.findIndex(p=>p.team===t&&p.id===defense.target);
   const warning=floorWarning(defense,cards.slice(5-off,10-off),energy.slice(5-off,10-off));
   w.shadeTarget=ps.findIndex(p=>p.team===t&&p.id===warning);
   if(defense.notice){
    const {text,target}=defense.notice;
    const applied=!target||w.defense===defense.stage&&ps.some(p=>p.id===target);
    if(applied)emit(w,'adjustDefense',{team:1-t,target,action:w.defense,text});
    defense.notice=null;
   }
  }
  if(capture)w.frames.push(frame(s,w));
  return w;
 }
 function end(s,w,source,owner=-1){
  if(w.done)throw Error('Possession already closed');
  w.done=true;
  const t=w.team;
  s.prev=source;s.dead=!['steal','drb'].includes(source);
  s.ball=1-t;
  if(owner>=0)hold(w,owner);
  else {w.ball.owner=-1;w.ball.target=-1;w.ball.kind='dead';w.flight=null}
  w.ownerId=owner>=0?w.players[owner].id:null;
  if(s.dead)setPhase(w,'dead');
  const gain=s.score[t]-w.before[t];
  s.momentum=s.momentum.map(x=>x*.87);
  if(gain){
   s.momentum[t]=clamp(s.momentum[t]+gain*.006,0,.035);s.momentum[1-t]*=.62;
   s.run[t]+=gain;s.run[1-t]=0;
  }
 }
 function turnover(s,w,reason,stealer=-1,teamOnly=false){
  const i=w.handler;
  if(teamOnly)s.teamTo[w.team]++;else s.stats[w.team][idx(w,i)].to++;
  if(stealer>=0)s.stats[1-w.team][idx(w,stealer)].stl++;
  emit(w,stealer>=0||w.phase==='pass'&&!teamOnly?'to':'violation',{p:teamOnly?'全队':w.players[i].id,
   def:w.players[stealer]?.id??null,steal:stealer>=0,reason,text:reason});
  end(s,w,stealer>=0?'steal':'dead',stealer);
 }
 function onFoul(s,w,j){
  const t=group(j),id=idx(w,j);
  const penalty=K.defenseFoul(s,t,id);
  const stat=s.stats[t][id];
  if(stat.pf>=6&&K.eligibleIndices(s.stats[t]).includes(id)){
   w.shortRoster=true;
   emit(w,'technical',{team:t,p:stat.n,reason:'六犯留场',text:'五人下限，追加技术罚球'});
  }
  return penalty;
 }
 function substitute(s,w,cards){
  // Substitute before the last free throw, never during a live rebound.
  const next=K.lineup(s,w.plans);
  for(let team=0;team<2;team++){
   const allowed=K.eligibleIndices(s.stats[team]);
   for(let slot=0;slot<5;slot++){
    const i=5*team+slot,old=w.act[team][slot];
    if(allowed.includes(old))continue;
    const id=next[team].find(j=>!w.act[team].includes(j));
    if(id===undefined)throw Error('Missing eligible substitute');
    w.act[team][slot]=id;
    if(i===w.paintThreat)w.paintThreat=-1;
    cards[i]=temporarySkillCard(rosters[team][id],w,team);
    w.form[i]=w.forms[team][id];
    w.players[i]=player(cards[i],i,w.players[i],s.energy[team][id]);
    emit(w,'sub',{team,from:rosters[team][old].n,to:cards[i].n,text:'六犯离场，替补上场'});
    w.lineupChanged=true;
   }
  }
  if(w.skillBoosts?.includes('equalize')){
   const originals=w.act.flatMap((a,t)=>a.map(i=>rosters[t][i]));prepareBalance(w,originals);
   for(let i=0;i<cards.length;i++)cards[i]=temporarySkillCard(originals[i],w,group(i));
  }
  w.map=K.matchups(w.act,w.team,w.plans);
  s.lastLineups=[ids(w).slice(0,5),ids(w).slice(5)];
 }
 function inbound(w,receiver,restart){
  setPhase(w,'dead');
  const b=w.ball,oldClock=w.shotClock;
  w.handler=receiver;Object.assign(b,restart.spot,{owner:-1,target:receiver,kind:'inbound'});
  w.flight=arc(b,{...restart.catch,z:1.18},Math.max(.5,distance(b,restart.catch)/12),.65);
  w.shotClock=restartShotClock(oldClock,restart.reason,restart.frontcourt);
  w.transition=false;w.lastPass=null;w.restart=restart;
  // A retained ball keeps its possession and pairing ledger, but the
  // next catch is not the continuation of a drive stopped by the whistle.
  w.drove=false;w.reset=false;
  w.touch=null;w.postUp=null;
  w.paint=null;
  emit(w,'inbound',{reason:restart.reason,frontcourt:restart.frontcourt,previousShotClock:oldClock,text:restart.frontcourt?'前场发球':'后场发球'});
 }
 function contact(s,w,cards){
  const i=w.handler,t=w.team,near=nearest(w,1-t,w.players[i]);
  const j=near.index,d=cards[j],a=cards[i],delta=s.score[t]-s.score[1-t];
  const intentional=w.plans[1-t].lateFoul&&s.q>=4&&s.clock<=45&&delta>0&&delta<=6&&s.clock>1;
  if(near.distance>(intentional?1.85:1.25)||w.phaseAge<.2)return false;
  if(intentional||w.tick%5===0){
   const pressure=(w.defense==='press'?1.6:1)*(w.helper>=0&&surrounded(w,i)?1.45:1);
   const chance=.0036*whistleScale(rules)*pressure*(1+(90-d.d[3])*.015)*(rules.handCheck?.84:1);
   if(intentional||rand(s)<chance){
    const reason=intentional?'战术犯规':'防守接触';
    const restart=restartContext(w,'personal'),bonus=onFoul(s,w,j);
    emit(w,'foul',{team:1-t,p:d.n,victim:a.n,reason,bonus,pf:s.stats[1-t][idx(w,j)].pf,
     qf:s.qf[1-t],text:reason+(bonus?' · 进入罚球奖励':' · 保留球权')});
    substitute(s,w,cards);
    if(bonus||w.shortRoster)foulShots(s,w,i,bonus?2:0,'球队犯规奖励',restart);
    else inbound(w,i,restart);
    return true;
   }
   const strip=clamp(.0022+(88-a.handle)*.00009+(d.d[3]-85)*.00007+
      (100-w.form[i])*.00004+handPressure(rules,a,d)*.001,.0003,.013)*pressure;
   if(near.distance<1.1&&rand(s)<strip*(w.pressure??1)){
    turnover(s,w,'持球被抢断',j);return true;
   }
  }
  return false;
 }
 function pass(s,w,cards,i,path,earlyRead){
  const h=w.handler,b=w.ball,p=w.players[i];
  if(b.owner!==h||w.team!==p.team||i===h)throw Error('Illegal spatial pass');
  const duration=path.lob ? .33+path.length/14 : Math.max(.2,path.length/13);
  const to={x:clamp(p.x+p.vx*duration*.62,.4,LENGTH-.4),y:clamp(p.y+p.vy*duration*.62,.4,WIDTH-.4),z:path.lob?2.08:1.3};
  const hand=!path.outlet&&w.action==='handoff'&&i===w.partner&&path.length<=1.9;
  if(w.phase==='read'&&w.phaseAge<w.wait&&i===w.partner&&pocketOpen(w))earlyRead='pocket';
  const setupAt=earlyRead==='setup'?tenth(w.age-w.phaseAge):null;
  const route=hand?'手递手':path.route;
  const exchange=!path.outlet&&i===w.partner&&runningExchange(w,i,route,measure(w,i,cards,K.size).k===2);
  const timing=exchange?link(w,cards,'brain-shooter',w.team,h,i):0;
  w.flight=arc(b,to,hand?.2:duration,path.lob?1.45:hand?.08:.12+path.length*.04);
  setPhase(w,'pass');w.aim=to;
  w.delivery={from:h,to:i,outlet:!!path.outlet,window:path.window,risk:path.risk,route,timing,setupAt};
  w.delivery.role=p.action;
  if(w.pressure>1)w.delivery.risk=Math.min(.85,w.delivery.risk*w.pressure);
  if(w.touch)w.exit={i:h,at:w.tick};
  w.touch=null;w.postUp=null;
  b.kind='pass';b.owner=-1;b.target=i;
  emit(w,'pass',{p:cards[h].n,from:cards[h].n,to:cards[i].n,receiver:cards[i].n,passRoute:w.delivery.route,
    ...(earlyRead?{earlyRead}:{}),
    passRisk:w.delivery.risk,passWindow:path.window,fronted:!!path.entry?.fronted,
    clearance:round(path.clearance),distance:round(path.length),text:(path.lob?'越过绕前高吊 · ':'')+w.delivery.route});
 }
 function passStep(s,w,cards){
  const d=w.delivery,b=w.ball;
  const u=fly(b,w.flight);
  const look=interceptionWindow(w,cards,u);
  if(look){
   d.interceptRoll??=rand(s);
   if(d.interceptRoll<look.chance){
    const secured=rand(s)<look.control;
    return turnover(s,w,'传球路线被破坏',secured?look.j:-1);
   }
  }
  if(u<1)return;
  const target=w.players[d.to],gap=distance(target,b);
  if(gap>1.35||rand(s)<receptionLoss(d.risk))return turnover(s,w,'传球未接稳');
  hold(w,d.to);w.passes++;w.lastPass={from:d.from,to:d.to,window:d.window,role:d.role,
    at:w.tick,catchSpot:{x:target.x,y:target.y}};w.drove=false;
  const catchLook=measure(w,d.to,cards,K.size);
  // Better timing can shorten the actual catch. A deflection, bad pass
  // or interception never becomes a catch just because the pair qualified.
  const catchSkill=catchLook.k===2&&catchLook.gap>=1.4&&playerAvailable(s,cards[d.to],'catch-ready')?usePlayerSkill(s,cards[d.to],'catch-ready'):null;
  if(catchSkill)emit(w,'playerSkill',{p:cards[d.to].n,skill:catchSkill.id,text:catchSkill.name});
  const delay=Math.max(.025,gatherChance(cards[d.to],catchLook.k,w.form[d.to],d.window)-(d.timing??0)-(catchSkill?.id==='catch-ready'?.12:0));
  const ready=rand(s)>=delay;
  const reception=catchWindow(cards[d.to],catchLook,d.role,ready);
  const continuation=reception.continuation&&target.vx*w.dir>.5;
  Object.assign(w.lastPass,{ready,continuation});
  w.wait=continuation?clamp((catchLook.range-1.8)/4,.2,.7):reception.wait;
  if(w.pattern==='quick-pass')w.wait=Math.min(w.wait,.5);
  if(!d.outlet&&onBlock(w,target))w.touch={i:d.to,from:'pass'};
  emit(w,'catch',{p:target.id,from:cards[d.from].n,receivedAs:d.role,rollCatch:d.role==='roll',reception:ready?'ready':'gather',
    ...(continuation?{continuation:true}:{}),
    defenderDistance:round(catchLook.gap),distance:round(catchLook.range),
    ...(catchLook.k===2&&catchLook.range<=8.4&&!d.outlet&&!w.transition?{arcCatch:true}:{}),
    ...(w.touch?evidence(matchup(w,cards,d.to,K.size)):{}),text:continuation?'接球顺势攻筐':ready?'接球':'调整接球'});
  if(d.outlet){
   const paid=w.paid;
   select(s,w,cards);w.paid=paid;
   if(d.setupAt!=null){
    setPhase(w,'set');
    w.phaseAge=tenth(w.age-d.setupAt);
   }else setPhase(w,'advance');
   announce(w);return;
  }
  setPhase(w,'read');
 }
 function release(s,w,cards){
  const b=w.ball,i=w.handler,t=w.team;
  if(b.owner!==i||group(i)!==t||w.shot||s.clock<=0||w.shotClock<=0)throw Error('Shot without possession');
  const a=cards[i],m=measure(w,i,cards,K.size);
  const cover=m.k===0||m.k===3?rimContest(w,cards,i,K.size):m;
  const j=cover.j,contest=cover.contest;
  const forced=Math.min(s.clock,w.shotClock)<=1.5;
  const caught=!!w.lastPass&&!w.lastPass.regrouped&&w.tick-w.lastPass.at<12&&!w.drove&&w.postUp!==i;
  const weights=K.formWeights(a,m.k,w.action);
  if(!caught)weights[3]=weights[6]=weights[7]=0;
  if(m.k===0){
   const takeoff=1.02+K.size(a)*.15+(w.drove||w.touch?.step ? .15 : 0);
   weights[0]*=clamp((takeoff-m.range)/.42,0,1);
   if(m.range<1.5)weights[2]*=.2;
  }
  if(m.k===2){
   if(Math.abs(b.y-MID)<6.71)weights[6]=0;else weights[7]=0;
   if(m.range>8.6){weights.fill(0);weights[9]=1}else weights[9]=0;
  }
  const sub=pick(s,weights);
  const contact=cover.gap<1.35?shotContact(rules,a,cards[j],m.k,contest,!caught):{foulProb:0,offensive:0,noCall:0};
  const base=K.conversion(a,sub,contest,w.form[i],s.momentum[t]-s.momentum[1-t],forced);
  const prob=clamp(base-Math.max(0,m.range-7.6)*.043-Math.max(0,1.25-m.spacing)*.055,.008,.93);
  const fields={p:a.n,def:cover.gap<=2.5?cards[j].n:null,handler:cards[w.lastPass?.from??i].n,
    type:K.shotNames[m.k],subtype:K.subNames[sub],contest:['空位','轻扰','强扰'][contest],
    distance:round(m.range),defenderDistance:round(m.gap),spacing:round(m.spacing),mismatch:round(K.size(a)-K.size(cards[j])),
    tactic:w.action,response:w.defense,reads:w.reads??1,trans:w.transition,screenWon:w.screened,
    ...(m.k===3?{postAction:K.subNames[sub]}:{}),
    ...(cover.load>0?{doubleLoad:round(cover.load),helper:cards[cover.second===j?m.j:cover.second].n}:{})};
  // Store release conditions only. No make, miss or rebound is sampled here.
  w.shot={i,j,k:m.k,sub,fields,prob,contact,forced,passer:assistCandidate(w,m.range),
    blockP:cover.gap<1.55?K.blockChance(a,cards[j],sub,contest,w.form[j])*clamp((1.65-(cover.effective??cover.gap))/.8,.10,1.4):0};
  emit(w,'release',{...fields,text:'出手 · '+fields.subtype});
  b.z=2.12;b.owner=-1;b.target=-1;b.kind='shot';
  setPhase(w,'shoot');
  w.flight=arc(b,rim(w.dir),.45+m.range*.078,.42+m.range*.15);
 }
 function shotStep(s,w,cards){
  const shot=w.shot,{i,j,k,contact,fields}=shot;
  const u=fly(w.ball,w.flight);
  if(w.flight.n===1){
   const draw=rand(s);
   if(draw<contact.offensive){
    const short=K.personal(s,w.team,idx(w,i));
    w.shot=null;
    emit(w,'offfoul',{p:cards[i].n,def:cards[j].n,pf:s.stats[w.team][idx(w,i)].pf,reason:'主动造接触',text:'进攻犯规'});
    if(short){
     const t=w.team;
     s.stats[t][idx(w,i)].to++;s.qf[t]++;if(s.clock<=120)s.lateF[t]++;
     emit(w,'violation',{p:cards[i].n,reason:'进攻犯规',text:'进攻犯规失误'});
     emit(w,'technical',{team:t,p:cards[i].n,reason:'六犯留场',text:'五人下限，追加技术罚球'});
     foulShots(s,w,bestFT(w,cards,1-t),1,'六犯留场技术罚球');
     return;
    }
    return turnover(s,w,'进攻犯规');
   }
   shot.foul=draw<contact.offensive+contact.foulProb;
   if(shot.foul){
    onFoul(s,w,j);
    emit(w,'whistle',{team:1-w.team,p:cards[j].n,reason:'投篮犯规',text:'投篮犯规'});
   }
   const reach=distance(w.players[j],w.ball);
   shot.block=!shot.foul&&reach<=1.65&&w.ball.z<=3.15&&rand(s)<shot.blockP;
  }
  if(!shot.block&&u<1)return;
  const prob=shot.foul?finishThroughContact(shot.prob,shot.sub):shot.prob;
  const roll=rand(s),made=!shot.block&&roll<prob,points=k===2?3:2;
  const stat=s.stats[w.team][idx(w,i)];
  if(made||!shot.foul){
   stat.fga++;if(k===2)stat.tpa++;
   stat[({空位:'open',轻扰:'light',强扰:'heavy'})[fields.contest]]++;
  }
  const event={...fields,prob,roll,blockP:shot.blockP,made,foul:shot.foul,block:shot.block,
   points:made?points:0,text:shot.block?'封盖':made?'命中 +'+points:'投篮未中'};
  if(shot.block){
   stat.blocked++;s.stats[1-w.team][idx(w,j)].blk++;event.blocker=cards[j].n;
  }
  if(made){
   stat.fgm++;if(k===2)stat.tpm++;
   K.ascore(s,w.team,idx(w,i),points,w.act);
   if(shot.passer!=null){
    const passer=shot.passer;
    s.stats[w.team][idx(w,passer)].ast++;event.assist=cards[passer].n;
   }
  }
  emit(w,'shot',event);w.shot=null;
  if(shot.foul){substitute(s,w,cards);return foulShots(s,w,i,made?1:points,'投篮犯规')}
  if(made||s.clock<=0)return end(s,w,made?'made':'dead');
  loose(s,w,k,false,shot.block);
 }
 function loose(s,w,k,lastFT,blocked=false){
  setPhase(w,'rebound');
  const b=w.ball,angle=(rand(s)-.5)*Math.PI*1.45;
  const length=.65+rand(s)*(lastFT?1.7:k===2?6.8:k===1?4.8:3.1);
  w.aim={x:clamp(b.x-w.dir*Math.cos(angle)*length,.55,LENGTH-.55),
    y:clamp(b.y+Math.sin(angle)*length,.55,WIDTH-.55),z:.25};
  b.owner=-1;b.target=-1;b.kind='loose';w.flight=arc(b,w.aim,.7+length*.09,.38);
  w.miss={crash:w.plans[w.team].crash??'balanced',lastFT,three:k===2&&!lastFT,blocked};
 }
 function boardStep(s,w,cards){
  if(s.clock<=0)return end(s,w,'dead');
  const b=w.ball;
  if(w.flight.n<w.flight.ticks)fly(b,w.flight);
  if(b.z>2.65)return;
  const weights=w.players.map((p,i)=>{
   // Estimate each reachable interception, rather than awarding every
   // descending ball to the first height band crossed by a 100 ms step.
   const gap=distance(p,b),reach=.72+K.size(cards[i])*.060+cards[i].reb*.003;
   const jump=2.18+K.size(cards[i])*.08+cards[i].reb*.001;
   if(gap>reach||b.z>jump+.12)return 0;
   const control=clamp((jump+.13-b.z)/.30,.03,1);
   const sealed=p.action==='boxOut'&&w.players.some(a=>a.team!==p.team&&distance(p,a)<1.35&&
     (a.x-p.x)*(b.x-p.x)+(a.y-p.y)*(b.y-p.y)<0);
   const leverage=sealed?1.4:p.action==='crash'?1.15:1;
   return control*leverage*(1.6-gap)**2*(cards[i].reb/80)**2*reboundOpportunity(cards[i])*(.6+w.form[i]*.004);
  });
  if(!weights.some(Boolean)){
   if(w.phaseAge>4)return turnover(s,w,'争抢出界',-1,true);
   return;
  }
  if(b.z>2.3&&rand(s)>Math.min(1,weights.reduce((a,b)=>a+b,0)))return;
  const i=pick(s,weights),own=group(i)===w.team,key=own?'orb':'drb';
  s.stats[group(i)][idx(w,i)][key]++;
  emit(w,key,{p:cards[i].n,team:group(i),...w.miss,text:own?'进攻篮板 · 二次进攻':'防守篮板'});
  if(!own){
   s.lastMiss={...w.miss,reboundTeam:group(i),rebounder:cards[i].n};
   return end(s,w,'drb',i);
  }
  hold(w,i);w.boards++;w.transition=false;w.paint=null;
  if(!w.miss.blocked)w.shotClock=14;
  if(w.defense!=='switchAll')w.map=K.matchups(w.act,w.team,w.plans);
  select(s,w,cards,true);w.wait=.5;
  if(onBlock(w,w.players[i]))w.touch={i,from:'orb'};
  announce(w);
  setPhase(w,'read');
 }
 function bestFT(w,cards,t){
  return w.act[t].reduce((best,_,k)=>cards[t*5+k].ft>cards[best].ft?t*5+k:best,t*5);
 }
 function foulShots(s,w,i,count,reason,restart){
  if(w.shortRoster){
   w.shortRoster=false;
   w.follow={i,count,reason,restart};
   i=bestFT(w,cardsFor(w),w.team);count=1;reason='六犯留场技术罚球';
  }
  setPhase(w,'freeThrow');w.handler=i;w.ft={i,count,reason,team:group(i)};
  w.ball.kind='return';w.ball.owner=-1;w.ball.target=i;
  w.flight=null;
 }
 function freeThrowStep(s,w,cards){
  const {i,reason,team}=w.ft,b=w.ball,dir=team===w.team?w.dir:-w.dir;
  const p=w.players[i],card=cards[i];
  if(b.kind==='return'){
   const gap=distance(b,p),fraction=Math.min(1,1.5/Math.max(.01,gap));
   b.x+=(p.x-b.x)*fraction;b.y+=(p.y-b.y)*fraction;b.z+=(1.25-b.z)*fraction;
   if(gap<.45)hold(w,i);
   return;
  }
  if(b.owner===i){
   hold(w,i);
   if(w.phaseAge<1.1||distance(p,{x:dir===1?22.86:LENGTH-22.86,y:MID})>.55&&w.phaseAge<10)return;
   b.z=2;b.owner=-1;b.kind='ft';w.flight=arc(b,rim(dir),.8,.96);
   return;
  }
  if(fly(b,w.flight)<1)return;
  const stat=s.stats[team][idx(w,i)],roll=rand(s),made=roll<card.ft;
  stat.fta++;
  if(made){stat.ftm++;K.ascore(s,team,idx(w,i),1,w.act)}
  emit(w,'ft',{team,p:card.n,rolls:[{roll,made}],points:Number(made),prob:card.ft,reason,text:made?'罚球命中':'罚球未中'});
  if(team!==w.team)return end(s,w,'dead');
  if(w.follow){
   const next=w.follow;w.follow=null;w.ft=null;
   if(next.count)return foulShots(s,w,next.i,next.count,next.reason);
   return inbound(w,next.i,next.restart??restartContext(w,'defensiveTechnical'));
  }
  if(--w.ft.count>0){w.phaseAge=0;b.kind='return';b.target=i;return}
  w.ft=null;
  if(made||s.clock<=0)return end(s,w,'dead');
  loose(s,w,0,true);
 }
 function read(s,w,cards){
  const choice=readCourt(w,cards,K,()=>rand(s));w.reads=choice.reads;
  const {inside,noticed}=choice,i=w.handler;
  if(noticed)emit(w,'sealRead',{p:cards[i].n,receiver:cards[noticed.i].n,def:cards[noticed.j].n,
   ...evidence(noticed),fronted:noticed.fronted,text:noticed.sizeRead?'发现内线大打小':noticed.fronted?'入球线受阻':'观察内线接应'});
  if(inside){
   emit(w,'insideRead',{p:cards[i].n,def:cards[inside.j].n,...evidence(inside),
    insideChoice:choice.kind==='shoot'?'finish':choice.kind,
    text:w.postUp===i?'背打后再读防守':w.touch.from==='orb'?'前板后观察':'内线读防守'});
   if(choice.kind==='pass')emit(w,'postOutlet',{p:cards[i].n,receiver:cards[choice.i].n,
    text:inside.coverage==='double'?'包夹分球':'内线策应'});
  }
  if(choice.kind==='shoot'&&inside&&!w.touch.step&&!w.lastPass?.continuation&&w.postUp!==i&&inside.range>1.30&&
    inside.range<2.35&&inside.coverage!=='double'&&Math.min(s.clock,w.shotClock)>1.1){
   // One live power step. Contact or a new helper can still stop it.
   const p=w.players[i],hoop=rim(w.dir),d=cards[inside.j];
   const advantage=cards[i].r[0]-d.d[2]+inside.sizeGap*4-(100-inside.form)*.20;
   const stride=clamp(.73+advantage*.018,.24,1.10)/inside.range;
   w.touch.step=true;setPhase(w,'gather');
   w.aim={x:p.x+(hoop.x-p.x)*stride,y:p.y+(hoop.y-p.y)*stride};
   emit(w,'powerStep',{p:p.id,def:d.n,text:'护球迈步攻筐'});
  }else if(choice.kind==='post'){
   // The defender's post resistance limits actual displacement. Help can
   // arrive before the second read. The shot is not resolved at this step.
   const p=w.players[i],hoop=rim(w.dir);
   const fraction=clamp(.54+inside.postEdge*.018,.14,1.08)/inside.range;
   w.postUp=i;setPhase(w,'postUp');
   w.aim={x:p.x+(hoop.x-p.x)*fraction,y:p.y+(hoop.y-p.y)*fraction};
   emit(w,'postMove',{p:p.id,def:cards[inside.j].n,...evidence(inside),text:inside.clean?'错位背打':'背身攻坚'});
  }else if(choice.kind==='drive'){
   setPhase(w,'drive');w.drove=true;w.kickRead=false;
   const hoop=rim(w.dir);
   w.aim={x:hoop.x-w.dir*.85,y:hoop.y+(w.ball.y<MID?-.55:.55)};
   emit(w,'drive',{p:cards[w.handler].n,text:'持球突破'});
  }else if(choice.kind==='pass')pass(s,w,cards,choice.i,choice.path);
  else if(choice.kind==='reset'){
   w.reset=true;
   if(w.lastPass)w.lastPass.regrouped=true;
   w.wait=1;setPhase(w,'read');emit(w,'reset',{p:cards[w.handler].n,text:'收球重组'});
  }else release(s,w,cards);
 }
 // A rebounder remains in possession until an outlet is actually caught.
 function tryOutlet(s,w,cards){
  const h=w.handler,t=w.team,plan=w.plans[t],a=cards[h];
  const value=i=>cards[i].handle*.55+cards[i].pass*.45+.08*w.form[i]+
    (cards[i].n===plan.handler?6:plan.playerTactics?.[cards[i].n]?.role==='organize'?4:0);
  const options=[0,1,2,3,4].map(i=>t*5+i).filter(i=>i!==h&&value(i)>value(h)+2);
  let best=null;
  for(const i of options){
   const path=passingWindow(w,cards,i,K.size);
   if(path.length<1.4||path.length>11||path.clearance<.74||path.risk>.14)continue;
   const score=value(i)-path.risk*55;
   if(!best||score>best.score)best={i,path,score};
  }
  if(!best){
   // A packed rebound is often too early for a delivery. Look once
   // more as the guards separate. Never reroll a declined outlet.
   if(!w.transition&&w.outletAt===.5)w.outletAt=1.5;
   else w.outlet=false;
   return false;
  }
  w.outlet=false;
  if(rand(s)>readProfile(a.pass*.7+a.handle*.3).outlet)return false;
  pass(s,w,cards,best.i,{...best.path,outlet:true,route:'后场接应'});
  return true;
 }
 // Count unguarded time in the lane only under frontcourt control.
 // A drive towards the rim and an attempt in flight suspend this count.
 function paintViolation(s,w,cards){
  if(!w.crossed||w.phase==='drive'||w.shotClock<=.4){w.paint=null;return false}
  w.paint??=Array(10).fill(0);
  for(const [i,p] of w.players.entries()){
   const own=p.team===w.team;
   const inside=progress(p,w.dir)>22.86&&Math.abs(p.y-MID)<2.44;
   const count=inside&&(own||nearest(w,w.team,p).distance>1.55);
   w.paint[i]=count?w.paint[i]+1:0;
   if(w.paint[i]<=30)continue;
   if(own){
    s.stats[w.team][idx(w,i)].to++;
    emit(w,'violation',{p:p.id,reason:'进攻三秒',text:'进攻三秒'});
    end(s,w,'dead');
   }else{
    emit(w,'technical',{team:p.team,p:p.id,reason:'防守三秒',text:'防守三秒，罚球并保留球权'});
    w.follow={i:w.handler,count:0,restart:restartContext(w,'defensiveTechnical')};
    foulShots(s,w,bestFT(w,cards,w.team),1,'防守三秒');
   }
   return true;
  }
  return false;
 }
 function control(s,w,cards){
  const p=w.players[w.handler];hold(w,w.handler);
  const urgency=Math.min(s.clock,w.shotClock);
  if(urgency<=.4)return release(s,w,cards);
  if(paintViolation(s,w,cards))return;
  if(contact(s,w,cards))return;
  if(w.phase==='set'&&!K.halfCourt){
   const exchange=setupExchange(w,cards,K.size);
   if(exchange){
    w.relayed=true;
    return pass(s,w,cards,exchange.i,exchange.path,'setup');
   }
  }
  if(w.pattern==='shaq'&&w.phase==='read'&&w.forcedPartner>=0&&w.handler!==w.forcedPartner&&w.passes===0&&onBlock(w,w.players[w.forcedPartner])){
   const path=passingWindow(w,cards,w.forcedPartner,K.size);
   if(path.length>=1.4&&path.clearance>=.7&&path.risk<=.20)return pass(s,w,cards,w.forcedPartner,path);
  }
  if(w.phase==='read'&&!w.brainUsed&&w.phaseAge>=.2&&w.phaseAge<w.wait&&w.passes===0&&playerAvailable(s,cards[w.handler],'early-feed')){
   const mate=w.players[w.partner];
   if(mate&&w.partner!==w.handler){
    const path=passingWindow(w,cards,w.partner,K.size);
    if(path.length>=1.5&&path.length<10&&path.risk<=.10&&path.clearance>=1.1&&measure(w,w.partner,cards,K.size).gap>=1.8){
     const skill=usePlayerSkill(s,cards[w.handler],'early-feed');
     w.brainUsed=true;emit(w,'playerSkill',{p:cards[w.handler].n,skill:skill.id,text:skill.name});return pass(s,w,cards,w.partner,{...path,risk:Math.max(.01,path.risk*.75)},'early-feed');
    }
   }
  }
  if(w.phase==='drive'){
   const kick=driveOutlet(w,cards,K.size);
   if(kick){
    w.kickRead=true;
    if(rand(s)<kick.chance)return pass(s,w,cards,kick.i,kick.path,'kick');
   }
  }
  if(w.phase==='advance'){
   if(progress(p,w.dir)>=LENGTH/2)w.crossed=true;
   if(!w.crossed&&w.age>=8)return turnover(s,w,'八秒违例',-1,true);
   if(w.outlet&&w.age>=w.outletAt&&!w.crossed&&urgency>4){
    if(tryOutlet(s,w,cards))return;
   }
   if(progress(p,w.dir)>=17.7||w.age>=7&&w.crossed){
    setPhase(w,w.transition?'read':'set');w.wait=.4;
    emit(w,'set',{p:p.id,text:w.transition?'转换推进':'进入前场'});
   }
  }else if(w.phase==='set'&&(w.continuousEntry?
    ((w.phaseAge>=.9&&w.motion?.entryStage===3&&w.players.filter(a=>a.team===w.team).every(a=>distance(a,{x:a.tx,y:a.ty})<.28))||
    w.phaseAge>=w.setupSeconds*w.patience&&(w.phaseAge>=5.8*w.patience||w.players.filter(a=>a.team===w.team&&distance(a,{x:a.tx,y:a.ty})<1.1).length>=4)):
    w.phaseAge>=w.setupSeconds*w.patience&&(w.phaseAge>=(w.setupSeconds+1.3)*w.patience||w.players.filter(a=>a.team===w.team&&distance(a,{x:a.tx,y:a.ty})<2).length>=4))){
   setPhase(w,'initiate');
   emit(w,'initiate',{p:p.id,action:w.action,text:'启动'+calls[w.action]});
  }else if(w.phase==='initiate'&&(w.screened||w.phaseAge>=3*w.patience)){
   const screen=['roll','pop','handoff','offball'].includes(w.action);
   setPhase(w,screen?'screen':'read');w.wait=(w.action==='post'?2.1:1.8)*w.patience;
  }else if(w.phase==='screen'&&(w.screened&&w.motion.contactAge>=.5||w.phaseAge>=2.4)){
   if(!w.screened)emit(w,'brokenScreen',{p:p.id,text:'掩护未形成，重新观察'});
   setPhase(w,'read');w.wait=w.action==='handoff'?.3:w.screened?.65:1.35*w.patience;
   // Let a rolling screener turn the corner before evaluating the pocket.
   if(w.action==='roll'&&w.screened)w.wait=1.15;
  }else if(w.phase==='gather'&&w.phaseAge>=.4){
   const pressure=matchup(w,cards,w.handler,K.size);
   if(pressure.coverage==='double')read(s,w,cards);
   else release(s,w,cards);
  }else if(w.phase==='postUp'&&w.phaseAge>=.8||w.phase==='read'&&(w.phaseAge>=w.wait||screenOpening(w,cards)||pocketOpen(w))||w.phase==='drive'&&
    (distance(p,rim(w.dir))<1.75||w.phaseAge>=1.7)||urgency<1.3)read(s,w,cards);
 }
 function step(s,plans,capture=true,keep=true,stream=true){
  if(!s.spatial.world&&s.clock<=0)return null;
  const w=begin(s,plans,capture),start=w.events.length,cards=cardsFor(w);
  const stopped=w.phase==='dead'||w.phase==='freeThrow'||w.shot?.foul;
  const activeClock=!stopped&&s.clock>0;
  w.tick=++s.spatial.tick;w.phaseAge=tenth(w.phaseAge+DT);
  if(activeClock){
   K.tick(s,DT,w.act);w.age=tenth(w.age+DT);w.clock=s.clock;
   if(!w.shot&&(w.phase!=='rebound'||w.miss?.blocked))w.shotClock=Math.max(0,tenth(w.shotClock-DT));
  }
  const moved=movePlayers(w,cards,K.size);
  if(w.touch?.i===w.ball.owner){
   const touch=w.touch,p=w.players[touch.i];
   const pair=w.players.filter(a=>a.team!==p.team&&distance(a,p)<1.65)
     .sort((a,b)=>distance(a,p)-distance(b,p)).slice(0,2).map(a=>a.id).sort();
   touch.together=pair.length<2?0:touch.pair?.length===2&&touch.pair.every((id,j)=>id===pair[j])?touch.together+1:1;
   touch.pair=pair;
  }
  const helping=w.motion?.help;
  if(w.phase==='drive'&&helping&&!helping.trap&&!helping.reported&&helping.pace===undefined&&helping.target===w.handler){
   const i=helping.leftOpen,p=w.players[i],driver=w.players[w.handler];
   const weakSide=(p.y-MID)*(driver.y-MID)<=0&&measure(w,i,cards,K.size).k===2;
   const protect=link(w,cards,'lockdown-rim',1-w.team,helping.defender,helping.helper);
   const occupy=weakSide?link(w,cards,'slasher-space',w.team,w.handler,i):0;
   helping.pace=1+protect-occupy;
  }
  if(activeClock&&s.tacticalSkills){
   // A role action is a prerequisite, not a button. At most one movement
   // burst per side per possession, for at most 1.2 actual game seconds.
   w.roleSkillUsed??=[];w.playerBoost??={};
   for(const [i,p] of w.players.entries()){
    if(w.roleSkillUsed.includes(p.team)||distance(p,{x:p.tx,y:p.ty})<1.1||p.energy<30)continue;
    const id=['close','rotate'].includes(p.action)&&p.team!==w.team?'closeout':
      ['crash','pursue','boxOut'].includes(p.action)&&w.phase==='rebound'?'glass':
      ['cut','roll','sprint'].includes(p.action)&&p.team===w.team?'cut-run':null;
    if(!id||!playerAvailable(s,cards[i],id))continue;
    const skill=usePlayerSkill(s,cards[i],id);
    if(skill){w.roleSkillUsed.push(p.team);w.playerBoost[p.id]=w.tick+12;emit(w,'playerSkill',{team:p.team,p:p.id,skill:id,text:skill.name});}
   }
  }
  const charge=liveEffort(rosters,s.energy,w.paid,w.plans,s.defenseWork,s.pacing);
  for(const [i,p] of w.players.entries()){
   const team=p.team,id=idx(w,i);
   if(activeClock&&matchLoad[p.action])charge(team,id,matchLoad[p.action],w.rallied?.includes(team)||w.playerBoost?.[p.id]>=w.tick?1.12:1);
   if(activeClock&&p.action==='advance'&&i===w.handler)charge(team,id,'advance',w.rallied?.includes(team)||w.playerBoost?.[p.id]>=w.tick?1.12:1);
   p.energy=s.energy[team][id];
  }
  for(const e of moved){
   const id=i=>w.players[i]?.id??null;
   // A broken screen never reserves the team's pairing. Only a planted
   // pick can improve the following roll, not the initial approach.
   if(e.event==='screen'&&w.action==='roll'&&e.runner===w.handler&&e.screener===w.partner)
    w.rollTiming=link(w,cards,'brain-roll',w.team,e.runner,e.screener);
   emit(w,e.event,{p:id(e.runner??e.target),screener:id(e.screener),def:id(e.defender),helper:id(e.helper),
     ...(e.event==='front'?{target:id(e.target)}:{}),leftOpen:id(e.leftOpen),text:motions[e.event]??e.event});
  }
  if(w.phase==='shoot')shotStep(s,w,cards);
  else if(w.phase==='freeThrow')freeThrowStep(s,w,cards);
  else if(w.phase==='dead'){
   const p=w.players[w.handler];
   // During free-throw administration the receiver may have moved to the
   // lane. Return them to the designated throw-in spot before resuming.
   const positioned=!w.restart?.catch||distance(p,w.restart.catch)<.45;
   if(positioned)w.flight.to={x:p.x,y:p.y,z:1.18};
   if(positioned&&fly(w.ball,w.flight)>=1){
    hold(w,w.handler);
    if(w.restart){
     w.crossed=w.restart?.frontcourt??(progress(w.ball,w.dir)>LENGTH/2);
     w.restart=false;w.motion=null;w.screened=false;w.switched=false;delete w.rollTiming;
     setPhase(w,w.crossed?'initiate':'advance');
     w.age=0;
    }else setPhase(w,'advance');
    emit(w,'advance',{p:cards[w.handler].n,text:'发球推进'});
   }
  }else if(s.clock===0){
   emit(w,'buzzer',{text:'本节结束'});end(s,w,'dead');
  }else if(w.shotClock===0)turnover(s,w,'24秒/14秒进攻时限违例',-1,true);
  else if(w.phase==='pass')passStep(s,w,cards);
  else if(w.phase==='rebound')boardStep(s,w,cards);
  else control(s,w,cards);
  const events=w.events.slice(w.tick===w.startTick+1?0:start);
  if(w.done&&s.pacing){
   endLightPlay(s,rosters,w.events);
   for(const [i,p] of w.players.entries())p.energy=s.energy[p.team][idx(w,i)];
  }
  const save=w.capture&&(events.length||w.tick%2===0||w.done);
  const row=save||stream?frame(s,w):null;
  if(save)w.frames.push(row);
  let record=null;
  if(w.done){
   const entries=s.spatial.recentPaint[w.team];
   entries.push(w.initialAction==='transition'?null:paintEntry(w.events,w.dir));
   if(entries.length>4)entries.shift();
   const reads=(s.spatial.pressureReads??=[[],[]])[w.team];
   reads.push(pressureRead(w.events));
   if(reads.length>4)reads.shift();
   const shot=w.events.find(e=>e.event==='shot'&&e.type==='三分'&&!e.trans&&(e.made||e.contest==='空位'));
   const recent=(s.spatial.recentOutside??=[[],[]])[w.team];
   recent.push(shot?.p??null);
   if(recent.length>5)recent.shift();
   record={q:s.q,start:w.start,clock:s.clock,team:w.team,before:w.before,score:[...s.score],lineup:w.lineup,
    events:w.events,momentum:[...s.momentum],qf:[...s.qf]};
   if(w.capture)record.spatial={v:1,ids:w.lineup.flat(),dir:w.dir,action:w.initialAction,
     defense:w.defense,focus:w.plans[w.team].playFocus??'auto',frames:w.frames};
   if(w.links.length)record.synergies=w.links;
   if(w.synergyOpportunities?.length)record.synergyOpportunities=w.synergyOpportunities;
   s.spatial.previous={players:w.players,act:w.act,ball:w.ball,ownerId:w.ownerId,phase:w.phase,shotClock:w.shotClock,
     team:w.team,dir:w.dir,action:w.action,defense:w.defense};
   s.spatial.world=null;
   if(keep)s.history.push(record);
  }
  const context=stream?{q:s.q,team:w.team,dir:w.dir,action:w.action,defense:w.defense,
    focus:w.plans[w.team].playFocus??'auto',ids:ids(w)}:null;
  return {frame:row,events,record,context};
 }
 function play(s,plans,keep=true,onFrame,capture=keep){
  if(!s.spatial.world&&s.clock<=0)return null;
  for(let n=0;n<3000;n++){
   const x=step(s,plans,capture,keep,!!onFrame);
   if(onFrame)onFrame(x.frame.length===101?x.frame.slice():structuredClone(x.frame),structuredClone(x.events),x.context);
   if(x.record)return x.record;
  }
  throw Error('Spatial possession did not terminate');
 }
 function advance(s){
  if(s.spatial.world)throw Error('Cannot change period during a live sequence');
  const next=K.advance(s);
  if(next)s.spatial.previous=null;
  return next;
 }
 return {rules,make,start:K.challenge?.start?s=>s:K.start,play,advance,validate,lineup:K.lineup,matchups:K.matchups,
  bonus:K.bonus,defenseFoul:K.defenseFoul,subNames:K.subNames,subTypes:K.subTypes,
  timeout:(s,t,reason)=>s.spatial.world?false:K.timeout(s,t,reason),step,begin,snapshot,restore,
  current:positionSnapshot,dt:DT};
}
