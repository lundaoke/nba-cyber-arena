/** Fixed-step implementation of the existing possession contract.
 * All mutable state, including partly completed flights, is in s.spatial.
 * Never consult the renderer or a wall clock. Coordinates are metres.
 */
import {DT,LENGTH,WIDTH,MID,clamp,distance,rim,progress,nearest,arc,fly,measure} from './spatial-geometry.mjs';
import {movePlayers,initialPositions} from './spatial-motion.mjs';
import {readCourt,passingWindow} from './spatial-reads.mjs';
import {liveEffort} from './energy.mjs';
import {shotContact,finishThroughContact,handPressure,whistleScale} from './officiating.mjs';
import {transitionChance} from './floor-balance.mjs';
import {gatherChance} from './execution.mjs';

const calls={roll:'挡拆顺下',pop:'挡拆外弹',handoff:'手递手',offball:'无球掩护',post:'低位',isolation:'单打',transition:'快攻'};
const motions={screen:'掩护到位',switch:'交换防守人',cut:'空切',double:'包夹落位',help:'协防到位'};
const matchLoad={drive:'drive',sprint:'sprint',cut:'cut',roll:'roll',pop:'pop',offball:'offball',screen:'screen',
 handoff:'handoff',guard:'guard',trail:'trail',close:'close',rotate:'rotate',trap:'trap',press:'press',hedge:'rotate',
 crash:'crash',pursue:'pursue',boxOut:'boxOut'};
const round=x=>Math.round(x*100)/100+0;
const tenth=x=>Math.round(x*10)/10;
const group=i=>i<5?0:1;
const idx=(w,i)=>w.act[group(i)][i%5];
const ids=w=>w.players.map(p=>p.id);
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
 return {tick:s.spatial.tick,q:s.q,clock:s.clock,team:w.team,dir:w.dir,phase:w.phase,
   shotClock:w.shotClock,action:w.action,defense:w.defense,score:[...s.score],
   players:structuredClone(w.players),ball:structuredClone(w.ball)};
}

export function spatialMode(K){
 const {players:rosters,rules,rand,pick}=K;
 const rosterIds=rosters.map(team=>team.map(p=>p.n));
 const make=(seed,energy)=>({...K.make(seed,energy),spatial:{v:1,tick:0,world:null,previous:null}});
 function validate(s){
  K.validate(s);
  const w=s.spatial.world;
  if(!w)return true;
  if(w.team!==s.ball||w.players.length!==10||new Set(ids(w)).size!==10)throw Error('Spatial possession mismatch');
  const b=w.ball;
  if(![b.x,b.y,b.z,w.shotClock].every(Number.isFinite)||b.z<0||w.shotClock<0||w.shotClock>24)
   throw Error('Invalid spatial ball or shot clock');
  if(b.owner>=0&&(group(b.owner)!==w.team||w.flight))throw Error('Invalid spatial owner');
  for(const [i,p] of w.players.entries()){
   if(p.id!==rosters[group(i)][idx(w,i)]?.n||![p.x,p.y,p.vx,p.vy,p.tx,p.ty,p.angle,p.energy].every(Number.isFinite)||
     p.x<0||p.x>LENGTH||p.y<0||p.y>WIDTH)throw Error('Invalid player position');
  }
  return true;
 }
 function snapshot(s){
  validate(s);
  return structuredClone({schema:1,simulation:'spatial',rosterIds,rules,halfCourt:K.halfCourt,state:s});
 }
 function restore(saved){
  if(saved?.schema!==1||saved.simulation!=='spatial'||saved.halfCourt!==K.halfCourt||
     JSON.stringify(saved.rosterIds)!==JSON.stringify(rosterIds)||JSON.stringify(saved.rules)!==JSON.stringify(rules))
    throw Error('Spatial snapshot requires the same rosters, rules and court');
  const s=structuredClone(saved.state);
  validate(s);return s;
 }
 function cardsFor(w){return w.act.flatMap((team,t)=>team.map(i=>rosters[t][i]))}
 function select(s,w,cards,second=false){
  const t=w.team,h=w.handler;
  const d=w.plans[1-t];
  const selected=K.chooseSet(s,w.act,t,idx(w,h),w.map,w.plans,Math.min(s.clock,w.shotClock)<4,
    !second&&w.transition,second,null,w.forms,d.defense==='double'&&d.doubleTarget===cards[h].n);
  w.partner=t*5+selected.ps;w.action=selected.action;w.call=selected.call??null;
  w.screener=w.action==='handoff'?h:w.action==='offball'?-1:w.partner;
  w.motion=null;w.screened=false;w.switched=false;w.helper=-1;
  w.passes=0;w.drove=false;w.reset=false;w.lastPass=null;w.paid=[{},{}];
 }
 function begin(s,plans,capture=true){
  const space=s.spatial;
  if(space.world)return space.world;
  if(s.clock<=0)throw Error('Period over');
  const t=s.ball,prev=space.previous,dir=(t===0?1:-1)*(s.q>=3?-1:1);
  const act=K.lineup(s,plans);
  const cards=act.flatMap((team,k)=>team.map(i=>rosters[k][i]));
  const forms=K.possessionForm(s);
  const energy=act.flatMap((team,k)=>team.map(i=>s.energy[k][i]));
  const spots=initialPositions(t,dir);
  const live=!!prev&&!s.dead&&['steal','drb'].includes(s.prev);
  const last=live?cards.findIndex(c=>c.n===prev.ownerId):-1;
  const h=last>=0&&group(last)===t?last:t*5+K.pickHandler(s,act,t,plans[t],forms);
  const lineup=act.map((a,side)=>a.map(i=>rosters[side][i].n));
  const ps=cards.map((c,i)=>{
   const old=prev?.players.find(p=>p.id===c.n);
   if(old)return {...old,team:group(i),slot:i%5,energy:energy[i]};
   return player(c,i,prev?.players[i]??spots[i],energy[i]);
  });
  const transition=live&&rand(s)<transitionChance({source:s.prev,pace:plans[t].pace,press:plans[1-t].defense==='press',...s.lastMiss});
  const world={tick:space.tick,team:t,dir,clock:s.clock,start:s.clock,before:[...s.score],lineup,act,
    players:ps,plans:structuredClone(plans),map:K.matchups(act,t,plans),handler:h,
    forms,form:act.flatMap((a,k)=>a.map(i=>forms[k][i])),age:0,phaseAge:0,shotClock:24,helper:-1,
    ball:{},defense:plans[1-t].defense,transition,crash:s.lastMiss?.crash??'balanced',
    events:[],frames:[],capture,boards:0};
  const w=space.world=world;
  space.previous=null;s.lastMiss=null;s.lastLineups=lineup;s.poss[t]++;s.dead=false;
  hold(w,h);select(s,w,cards);
  w.initialAction=w.action;
  setPhase(w,K.halfCourt||!prev?'set':'advance');
  if(prev&&!live){
   setPhase(w,'dead');
   const endpoint={x:ps[h].x,y:ps[h].y,z:1.18};
   w.ball={...prev.ball,owner:-1,target:h,kind:'inbound'};
   w.flight=arc(w.ball,endpoint,Math.max(.4,distance(w.ball,endpoint)/12),.8);
  }
  emit(w,'call',{p:cards[h].n,action:w.action,tactic:w.action,text:calls[w.action],
    ...(w.call?{playCaller:cards[h].n,playReason:w.call.reason,playCallerLevel:w.call.level}:{})});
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
  emit(w,stealer>=0?'to':'violation',{p:teamOnly?'全队':w.players[i].id,
   def:w.players[stealer]?.id??null,steal:stealer>=0,reason,text:reason});
  end(s,w,stealer>=0?'steal':'dead',stealer);
 }
 function pass(s,w,cards,i,path){
  const h=w.handler,b=w.ball,p=w.players[i];
  if(b.owner!==h||w.team!==p.team||i===h)throw Error('Illegal spatial pass');
  const duration=Math.max(.2,path.length/13);
  const to={x:clamp(p.x+p.vx*duration*.62,.4,LENGTH-.4),y:clamp(p.y+p.vy*duration*.62,.4,WIDTH-.4),z:1.3};
  const hand=w.action==='handoff'&&i===w.partner&&path.length<=1.9;
  w.flight=arc(b,to,hand?.2:duration,hand?.08:.12+path.length*.04);
  setPhase(w,'pass');w.aim=to;
  w.delivery={from:h,to:i,window:path.window,risk:path.risk,route:hand?'手递手':path.route,tested:[]};
  b.kind='pass';b.owner=-1;b.target=i;
  emit(w,'pass',{p:cards[h].n,from:cards[h].n,to:cards[i].n,receiver:cards[i].n,passRoute:w.delivery.route,
    passRisk:path.risk,clearance:round(path.clearance),distance:round(path.length),text:w.delivery.route});
 }
 function passStep(s,w,cards){
  const d=w.delivery,b=w.ball;
  const u=fly(b,w.flight);
  for(let j=(1-w.team)*5;j<(1-w.team)*5+5;j++){
   const gap=distance(w.players[j],b);
   if(u<.1||gap>.95||b.z>2.35||d.tested.includes(j))continue;
   d.tested.push(j);
   const reach=clamp((1-gap)*.43+(cards[j].d[3]-85)*.003+d.risk*.45,.01,.54);
   if(rand(s)<reach)return turnover(s,w,'传球路线被破坏',j);
  }
  if(u<1)return;
  const target=w.players[d.to],gap=distance(target,b);
  if(gap>1.55||rand(s)<d.risk*.36)return turnover(s,w,'传球未接稳');
  hold(w,d.to);w.passes++;w.lastPass={...d,at:w.tick};w.drove=false;
  const delay=gatherChance(cards[d.to],measure(w,d.to,cards,K.size).k,w.form[d.to],d.window);
  w.wait=rand(s)<delay?.8:.4;
  emit(w,'catch',{p:target.id,from:cards[d.from].n,text:w.wait>.5?'调整接球':'接球'});
  setPhase(w,'read');
 }
 function release(s,w,cards){
  const b=w.ball,i=w.handler,t=w.team;
  if(b.owner!==i||group(i)!==t||w.shot||s.clock<=0||w.shotClock<=0)throw Error('Shot without possession');
  const a=cards[i],m=measure(w,i,cards,K.size),j=m.j;
  const forced=Math.min(s.clock,w.shotClock)<=1.5;
  const caught=!!w.lastPass&&w.tick-w.lastPass.at<12&&!w.drove;
  const weights=K.formWeights(a,m.k,w.action);
  if(!caught)weights[3]=weights[6]=weights[7]=0;
  if(m.k===0&&m.range>1.35)weights[0]=0;
  if(m.k===2){
   if(Math.abs(b.y-MID)<6.71)weights[6]=0;else weights[7]=0;
   if(m.range>8.6){weights.fill(0);weights[9]=1}else weights[9]=0;
  }
  const sub=pick(s,weights);
  const contact=m.gap<1.35?shotContact(rules,a,cards[j],m.k,m.contest,!caught):{foulProb:0,offensive:0,noCall:0};
  const contest=m.contest;
  const base=K.conversion(a,sub,contest,w.form[i],s.momentum[t]-s.momentum[1-t],forced);
  const prob=clamp(base-Math.max(0,m.range-7.6)*.043-Math.max(0,1.25-m.spacing)*.055,.008,.93);
  const fields={p:a.n,def:m.gap<=2.5?cards[j].n:null,handler:cards[w.lastPass?.from??i].n,
    type:K.shotNames[m.k],subtype:K.subNames[sub],contest:['空位','轻扰','强扰'][contest],
    distance:round(m.range),defenderDistance:round(m.gap),spacing:round(m.spacing),mismatch:round(m.mismatch),
    tactic:w.action,response:w.defense,reads:w.reads??1,trans:w.transition,screenWon:w.screened};
  // Store release conditions only. No make, miss or rebound is sampled here.
  w.shot={i,j,k:m.k,sub,fields,prob,contact,forced,
    blockP:m.gap<1.55?K.blockChance(a,cards[j],sub,contest,w.form[j])*clamp((1.65-m.gap)/.8,.10,1.4):0};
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
    K.personal(s,w.team,idx(w,i));
    emit(w,'offfoul',{p:cards[i].n,def:cards[j].n,reason:'主动造接触',text:'进攻犯规'});
    return turnover(s,w,'进攻犯规');
   }
   shot.foul=draw<contact.offensive+contact.foulProb;
   if(shot.foul){
    K.defenseFoul(s,1-w.team,idx(w,j));
    emit(w,'whistle',{team:1-w.team,p:cards[j].n,reason:'投篮犯规',text:'投篮犯规'});
   }
   shot.block=!shot.foul&&rand(s)<shot.blockP;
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
   if(w.lastPass&&w.tick-w.lastPass.at<=34&&!w.drove){
    const passer=w.lastPass.from;
    s.stats[w.team][idx(w,passer)].ast++;event.assist=cards[passer].n;
   }
  }
  emit(w,'shot',event);w.shot=null;
  if(shot.foul)return foulShots(s,w,i,made?1:points,'投篮犯规');
  if(made||s.clock<=0)return end(s,w,made?'made':'dead');
  loose(s,w,k,false,shot.block);
 }
 function loose(s,w,k,lastFT,blocked=false){
  setPhase(w,'rebound');
  const b=w.ball,angle=(rand(s)-.5)*Math.PI*1.45;
  const length=.65+rand(s)*(lastFT?1.7:k===2?3.8:2.65);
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
   const gap=distance(p,b),reach=.62+K.size(cards[i])*.085+cards[i].reb*.003;
   if(gap>reach||b.z>2.15+K.size(cards[i])*.13)return 0;
   const leverage=p.action==='boxOut'?1.4:p.action==='crash'?1.15:1;
   return leverage*(1.6-gap)**2*(cards[i].reb/80)**3*(.6+w.form[i]*.004);
  });
  if(!weights.some(Boolean)){
   if(w.phaseAge>4)return turnover(s,w,'争抢出界',-1,true);
   return;
  }
  const i=pick(s,weights),own=group(i)===w.team,key=own?'orb':'drb';
  s.stats[group(i)][idx(w,i)][key]++;
  emit(w,key,{p:cards[i].n,team:group(i),...w.miss,text:own?'进攻篮板 · 二次进攻':'防守篮板'});
  if(!own){
   s.lastMiss={...w.miss,reboundTeam:group(i),rebounder:cards[i].n};
   return end(s,w,'drb',i);
  }
  hold(w,i);w.boards++;w.transition=false;
  if(!w.miss.blocked)w.shotClock=14;
  if(w.defense!=='switchAll')w.map=K.matchups(w.act,w.team,w.plans);
  select(s,w,cards,true);w.wait=.5;
  setPhase(w,'read');
 }
 function foulShots(s,w,i,count,reason){
  setPhase(w,'freeThrow');w.handler=i;w.ft={i,count,reason};
  w.ball.kind='return';w.ball.owner=-1;w.ball.target=i;
  w.flight=null;
 }
 function freeThrowStep(s,w,cards){
  const {i,reason}=w.ft,b=w.ball;
  const p=w.players[i],card=cards[i];
  if(b.kind==='return'){
   const gap=distance(b,p),fraction=Math.min(1,1.5/Math.max(.01,gap));
   b.x+=(p.x-b.x)*fraction;b.y+=(p.y-b.y)*fraction;b.z+=(1.25-b.z)*fraction;
   if(gap<.45)hold(w,i);
   return;
  }
  if(b.owner===i){
   hold(w,i);
   if(w.phaseAge<1.1||distance(p,{x:w.dir===1?22.86:LENGTH-22.86,y:MID})>.55&&w.phaseAge<6)return;
   b.z=2;b.owner=-1;b.kind='ft';w.flight=arc(b,rim(w.dir),.8,.96);
   return;
  }
  if(fly(b,w.flight)<1)return;
  const stat=s.stats[w.team][idx(w,i)],roll=rand(s),made=roll<card.ft;
  stat.fta++;
  if(made){stat.ftm++;K.ascore(s,w.team,idx(w,i),1,w.act)}
  emit(w,'ft',{p:card.n,rolls:[{roll,made}],points:Number(made),prob:card.ft,reason,text:made?'罚球命中':'罚球未中'});
  if(--w.ft.count>0){w.phaseAge=0;b.kind='return';b.target=i;return}
  w.ft=null;
  if(made||s.clock<=0)return end(s,w,'dead');
  loose(s,w,0,true);
 }
 function read(s,w,cards){
  const choice=readCourt(w,cards,K,()=>rand(s));w.reads=choice.reads;
  if(choice.kind==='drive'){
   setPhase(w,'drive');w.drove=true;
   const hoop=rim(w.dir);
   w.aim={x:hoop.x-w.dir*.85,y:hoop.y+(w.ball.y<MID?-.55:.55)};
   emit(w,'drive',{p:cards[w.handler].n,text:'持球突破'});
  }else if(choice.kind==='pass')pass(s,w,cards,choice.i,choice.path);
  else if(choice.kind==='reset'){
   w.reset=true;w.wait=1;setPhase(w,'read');emit(w,'reset',{p:cards[w.handler].n,text:'收球重组'});
  }else release(s,w,cards);
 }
 function control(s,w,cards){
  const p=w.players[w.handler];hold(w,w.handler);
  const urgency=Math.min(s.clock,w.shotClock);
  if(urgency<=.4)return release(s,w,cards);
  if(w.phase==='advance'){
   if(progress(p,w.dir)>=LENGTH/2)w.crossed=true;
   if(!w.crossed&&w.age>=8)return turnover(s,w,'八秒违例',-1,true);
   if(progress(p,w.dir)>=17.7||w.age>=7&&w.crossed){
    setPhase(w,w.transition?'read':'set');w.wait=.4;
    emit(w,'set',{p:p.id,text:w.transition?'转换推进':'进入前场'});
   }
  }else if(w.phase==='set'&&w.phaseAge>=1.2){
   setPhase(w,'initiate');
   emit(w,'initiate',{p:p.id,action:w.action,text:'启动'+calls[w.action]});
  }else if(w.phase==='initiate'&&w.phaseAge>=1.4){
   const screen=['roll','pop','handoff','offball'].includes(w.action);
   setPhase(w,screen?'screen':'read');w.wait=w.action==='post'?1.5:1.25;
  }else if(w.phase==='screen'&&(w.screened&&w.phaseAge>=.5||w.phaseAge>=2.4)){
   if(!w.screened)emit(w,'brokenScreen',{p:p.id,text:'掩护未形成，重新观察'});
   setPhase(w,'read');w.wait=w.action==='handoff'?.4:1.2;
  }else if(w.phase==='read'&&w.phaseAge>=w.wait||w.phase==='drive'&&
    (distance(p,rim(w.dir))<1.75||w.phaseAge>=1.7)||urgency<1.3)read(s,w,cards);
 }
 function step(s,plans,capture=true){
  if(!s.spatial.world&&s.clock<=0)return null;
  const w=begin(s,plans,capture),start=w.events.length,cards=cardsFor(w);
  const stopped=w.phase==='dead'||w.phase==='freeThrow'||w.shot?.foul;
  const activeClock=!stopped&&s.clock>0;
  w.tick=++s.spatial.tick;w.phaseAge=tenth(w.phaseAge+DT);
  if(activeClock){
   K.tick(s,DT,w.act);w.age=tenth(w.age+DT);w.clock=s.clock;
   if(!w.shot&&w.phase!=='rebound')w.shotClock=Math.max(0,tenth(w.shotClock-DT));
  }
  const moved=movePlayers(w,cards);
  const charge=liveEffort(rosters,s.energy,w.paid);
  for(const [i,p] of w.players.entries()){
   const team=p.team,id=idx(w,i);
   if(activeClock&&matchLoad[p.action])charge(team,id,matchLoad[p.action]);
   if(activeClock&&p.action==='advance'&&i===w.handler)charge(team,id,'advance');
   p.energy=s.energy[team][id];
  }
  for(const e of moved){
   const id=i=>w.players[i]?.id??null;
   emit(w,e.event,{p:id(e.runner??e.target),screener:id(e.screener),def:id(e.defender),helper:id(e.helper),
     leftOpen:id(e.leftOpen),text:motions[e.event]??e.event});
  }
  if(w.phase==='shoot')shotStep(s,w,cards);
  else if(w.phase==='freeThrow')freeThrowStep(s,w,cards);
  else if(w.phase==='dead'){
   if(fly(w.ball,w.flight)>=1){
    hold(w,w.handler);setPhase(w,'advance');emit(w,'advance',{p:cards[w.handler].n,text:'发球推进'});
   }
  }else if(s.clock===0){
   emit(w,'buzzer',{text:'本节结束'});end(s,w,'dead');
  }else if(w.shotClock===0)turnover(s,w,'24秒/14秒进攻时限违例',-1,true);
  else if(w.phase==='pass')passStep(s,w,cards);
  else if(w.phase==='rebound')boardStep(s,w,cards);
  else control(s,w,cards);
  const events=w.events.slice(start);
  const row=frame(s,w);
  if(w.capture&&(events.length||w.tick%2===0||w.done))w.frames.push(row);
  let record=null;
  if(w.done){
   record={q:s.q,start:w.start,clock:s.clock,team:w.team,before:w.before,score:[...s.score],lineup:w.lineup,
    events:w.events,momentum:[...s.momentum],qf:[...s.qf]};
   if(w.capture)record.spatial={v:1,ids:w.lineup.flat(),dir:w.dir,action:w.initialAction,
     defense:w.defense,focus:w.plans[w.team].playFocus??'auto',frames:w.frames};
   s.spatial.previous={players:w.players,ball:w.ball,ownerId:w.ownerId,phase:w.phase,shotClock:w.shotClock,
     team:w.team,dir:w.dir,action:w.action,defense:w.defense};
   s.spatial.world=null;
  }
  return {frame:row,events,record};
 }
 function play(s,plans,keep=true,onFrame,capture=keep){
  if(!s.spatial.world&&s.clock<=0)return null;
  for(let n=0;n<3000;n++){
   const x=step(s,plans,capture);
   if(onFrame)onFrame(x.frame.slice(),structuredClone(x.events));
   if(x.record){if(keep)s.history.push(x.record);return x.record}
  }
  throw Error('Spatial possession did not terminate');
 }
 function advance(s){
  if(s.spatial.world)throw Error('Cannot change period during a live sequence');
  const next=K.advance(s);
  if(next)s.spatial.previous=null;
  return next;
 }
 return {rules,make,start:K.start,play,advance,validate,lineup:K.lineup,matchups:K.matchups,
  bonus:K.bonus,defenseFoul:K.defenseFoul,subNames:K.subNames,subTypes:K.subTypes,
  timeout:(s,t,reason)=>s.spatial.world?false:K.timeout(s,t,reason),step,begin,snapshot,restore,
  current:positionSnapshot,dt:DT};
}
