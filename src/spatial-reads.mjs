import {courtBrain} from './playbook.mjs';
import {entryRead,interiorRead,rimContest} from './spatial-post.mjs';
import {passLoss,passRoute} from './passing.mjs';
import {windowRisk,readProfile} from './execution.mjs';
import {threePointWeight,plannedWeights} from './shot-profile.mjs';
import {measure,lane,distance,rim,clamp,progress,nearest,surrounded} from './spatial-geometry.mjs';

export function passingWindow(w,cards,receiver,size){
 const {handler:i,team:t,players:p}=w;
 const path=lane(w,p[i],p[receiver]),target=measure(w,receiver,cards,size);
 const length=distance(p[i],p[receiver]),tight=path.clearance<.70;
 const window=tight?'tight':path.clearance>1.5&&target.gap>1.4?'clear':'normal';
 const role=w.plans[t].playerTactics?.[p[receiver].id]?.role;
 const closeExchange=w.action==='handoff'&&receiver===w.partner&&length<=1.9;
 const escape=w.helper>=0&&surrounded(w,i);
 const entry=entryRead(w,cards,receiver,size,path);
 const route=closeExchange?'手递手':entry?.rolling?'顺下接球':entry?.seal?'低位喂球':
   passRoute(target.k,w.action==='handoff'?'offball':w.action,receiver===w.partner,role,escape);
 const baseline=passLoss(route,cards[i],cards[path.defender<0?target.j:path.defender],{
   contest:target.contest,response:w.defense,space:clamp(target.spacing,0,5),energy:w.form[i],
   forced:w.shotClock<2,escape,released:target.gap>2
 });
 const risk=clamp(windowRisk(baseline,window)+Math.max(0,length-5)*.006+
   Math.max(0,1.05-path.clearance)*.19,.003,.55);
 if(entry?.highWindow&&w.shotClock>1.5&&w.clock>1.5){
  const skill=.7*cards[i].pass+.3*cards[i].handle-(100-w.form[i])*.10;
  const timing=clamp((skill-60)/38,0,1);
  const pressure=clamp(1.45-measure(w,i,cards,size).gap,0,1);
  return {...path,window:'normal',route,risk:clamp(baseline+.16-.12*timing+pressure*.08,.04,.42),
   length,entry:{...entry,value:entry.value+timing*.62-pressure*.18},lob:true};
 }
 return {...path,window,route,risk,length,entry};
}

// Extrapolate only visible velocities over the short flight, never future
// intent, RNG, actual reception, or shot result. A closeout can erase a gap.
export function projectedWindow(w,i,path){
 const p=w.players[i],flight=Math.min(.50,path.length/13);
 const target={x:p.x+p.vx*flight*.62,y:p.y+p.vy*flight*.62};
 let gap=Infinity,laneGap=path.clearance;
 const from=w.players[w.handler],x=target.x-from.x,y=target.y-from.y;
 for(let j=(1-w.team)*5;j<(1-w.team)*5+5;j++){
  const d=w.players[j];
  gap=Math.min(gap,Math.hypot(d.x+d.vx*flight*.6-target.x,d.y+d.vy*flight*.6-target.y));
  const fraction=((d.x-from.x)*x+(d.y-from.y)*y)/Math.max(.01,x*x+y*y);
  if(fraction>.05&&fraction<.96)laneGap=Math.min(laneGap,
   Math.hypot(d.x-from.x+(d.vx*flight*.6-x)*fraction,d.y-from.y+(d.vy*flight*.6-y)*fraction));
 }
 return {gap,laneGap,range:distance(target,rim(w.dir))};
}

// A narrow passing lane can still deliver a clean look.
export function catchWindow(card,look,role,ready){
 if(!ready)return {wait:1.15,continuation:false};
 const moving=['roll','cut','sprint'].includes(role);
 const continuation=moving&&look.range<4.8&&look.gap>.85;
 const inRange=look.k===2?look.range<=8.4&&card.w[2]>=12:look.k!==3;
 const readyShot=inRange&&look.gap>=1.55&&card.r[look.k]>=78;
 return {wait:(continuation||readyShot) ? .2 : .35,continuation};
}

export const receptionLoss=risk=>risk*.23;
export function disruptionChance(gap,risk,skill=85,pressure=1){
 if(gap>.95)return 0;
 return clamp(((1-gap)*.15+(skill-85)*.0012)*pressure+risk*.15,.005,pressure>1?.48:.24);
}

// A pass risk rating is an input to two checks, not their sum. Use the
// nearest visible contest along the flight and the separate reception
// risk. The actual flight still tests defenders as they move.
export function deliveryLoss(path,projected){
 const disrupt=disruptionChance(projected.laneGap,path.risk);
 return disrupt+(1-disrupt)*receptionLoss(path.risk);
}

// Read the pocket while the screener is accelerating. After the turn,
// the trailing defender can already be between him and the passer.
export function pocketOpen(w){
 if(w.action!=='roll'||!w.screened||w.passes||w.drove||w.reset||
    w.phaseAge<.4||w.phaseAge>.8||w.motion?.h!==w.handler)return false;
 const p=w.players[w.partner],h=w.players[w.handler];
 if(p.action!=='roll'||p.vx*w.dir<1.5||distance(h,p)<1.2)return false;
 return lane(w,h,p).clearance>.7;
}

// Read a player cutting through the lane from his current momentum.
// The remaining distance and the second defender matter even when the
// nominal matchup is behind him.
export function movingFinish(w,i,projected){
 const a=w.players[i],goal=rim(w.dir);
 if(!['roll','cut','sprint'].includes(a.action))return 0;
 const speed=((goal.x-a.x)*a.vx+(goal.y-a.y)*a.vy)/Math.max(.1,distance(a,goal));
 const remaining=projected.range-clamp(speed*.45,0,2.35);
 const finish=clamp((4-remaining)/1.65,0,1);
 const room=clamp((projected.gap-.45)/1.05,0,1);
 const line=clamp((projected.laneGap-.35)/.8,0,1);
 return finish*room*line;
}

// A live help rotation can open a passing lane *during* the drive. Do
// not wait for the trap at the rim or assume the vacated man is open.
export function driveOutlet(w,cards,size){
 const help=w.motion?.help,h=w.handler;
 if(w.phase!=='drive'||w.kickRead||!help||help.target!==h||w.phaseAge<.2)return null;
 const p=w.players,i=help.leftOpen,goal=rim(w.dir);
 const range=distance(p[h],goal),a=cards[i],caller=cards[h];
 if(range<2.35||range>5.8||distance(p[help.helper],p[i])<2.1)return null;
 const m=measure(w,i,cards,size);
 if(m.range>8.3||m.gap<1.91||m.spacing<1.4||a.r[m.k]<78||a.w[m.k]<12)return null;
 const path=passingWindow(w,cards,i,size),projected=projectedWindow(w,i,path);
 if(projected.gap<1.8||projected.laneGap<.65||Math.min(w.clock,w.shotClock)<path.length/13+.9)return null;
 const vision=clamp((caller.pass*.7+caller.handle*.3-(100-w.form[h])*.1-60)/38,0,1);
 const opened=clamp((projected.gap-1.6)/1.2,0,1);
 const advantage=(a.r[m.k]-caller.r[0])*.009+(m.k===2?.10:0);
 const chance=clamp((.25+.55*vision)*opened+advantage-deliveryLoss(path,projected),.05,.92);
 return {i,path,chance};
}

// Bringing up a rebound and initiating the half-court set are different
// jobs. If the designated creator has shown safely for the ball, let the
// carrier deliver it before the screen starts. Preserve the designated
// receiver's route and leave fast breaks and second chances alone.
export function setupExchange(w,cards,size){
 const plan=w.plans[w.team],name=plan.handler,order=plan.playerTactics?.[name];
 if(w.phase!=='set'||w.phaseAge<1||w.relayed||w.transition||w.boards||w.passes||
   Math.min(w.clock,w.shotClock)<10||order?.role!=='organize'||order.usage!=='high')return null;
 const p=w.players,h=w.handler,i=p.findIndex(a=>a.team===w.team&&a.id===name);
 if(i<0||i===h||i===w.partner||w.form[i]<55||progress(p[i],w.dir)<17.7||
    distance(p[i],rim(w.dir))<5||distance(p[h],rim(w.dir))<5)return null;
 const path=passingWindow(w,cards,i,size);
 if(path.length<1.5||path.length>9||path.risk>.12||path.window==='tight')return null;
 const projected=projectedWindow(w,i,path);
 if(projected.laneGap<.8||projected.gap<1.25)return null;
 return {i,path:{...path,outlet:true,route:'外线转移'}};
}
// Compare the first step with the defender who is actually in front,
// then check for a second body between the ball and the rim. A trailing
// defender and a planted rim protector are different reads.
export function driveRead(w,cards,size,on){
 const {handler:h,players:p}=w,a=cards[h],goal=rim(w.dir);
 const path=lane(w,p[h],goal),j=on.j;
 const unit=x=>clamp(x,0,1);
 const step=a.handle-cards[j].d[0]+(w.form[h]-w.form[j])*.16;
 const scoring=unit((a.r[0]-78)/20)*unit((a.handle-72)/18)*unit(a.w[0]/40);
 const space=unit(path.clearance/1.6);
 const help=nearest(w,1-w.team,goal,j);
 const cover=unit((3.5-help.distance)/2)*unit((cards[help.index].d[2]-55)/40);
 const laneDef=path.defender;
 const edge=laneDef<0?1:unit(.5+(a.r[0]-cards[laneDef].d[2]+
   (size(a)-size(cards[laneDef]))*4)/40);
 const usable=(1-cover)*unit(.5+step/30+space*.5);
 const attack=scoring*usable*(.5+.5*edge)*unit(w.form[h]/85);
 return {space,attack,cover};
}
// A screen can briefly expose a pull-up before a roll reaches the rim.
// Let a credible ball-handler read that opening instead of running the
// full route first. This changes decision timing, never the shot result.
export function screenOpening(w,cards){
 if(!w.screened||w.passes||w.reset||w.drove||w.phaseAge<.2||
    !['roll','pop'].includes(w.action)||w.motion?.h!==w.handler)return false;
 const a=cards[w.handler],p=w.players[w.handler];
 if(a.r[2]<85||a.w[2]<20||a.handle<80)return false;
 const range=distance(p,rim(w.dir));
 return range>=7.24&&range<=8.4&&nearest(w,1-w.team,p).distance>=1.65;
}
// Read what is visible now. The same handler can keep the ball, drive,
// reverse it or finish. No candidate contains a future shot roll.
export function readCourt(w,cards,K,roll){
 const {handler:h,players:p,team:t}=w,player=cards[h],plan=w.plans[t];
 const skill=player.pass*.7+player.handle*.3-(100-w.form[h])*.1;
 const profile=readProfile(skill,w.shotClock<3),brain=courtBrain(player).maxPlays;
 const on=measure(w,h,cards,K.size);
 const urgency=Math.min(w.shotClock,w.clock);
 const self=plan.playerTactics?.[player.n];
 const forced=urgency<=1.3;
 if(forced)return {kind:'shoot',reads:1};
 const options=[],inside=interiorRead(w,cards,h,K.size);
 function quality(i,m){
  const a=cards[i],k=m.k;
  const weights=plannedWeights(a,plan,w.action);
  const pref=plan.playerTactics?.[a.n];
  const favored=(plan.emphasis==='rim'&&k===0)||(plan.emphasis==='perimeter'&&k===2)||
    (plan.emphasis==='post'&&k===3);
  const role=(pref?.role==='spacer'&&k===2)||(pref?.role==='post'&&k===3)||
    (['roller','cutter'].includes(pref?.role)&&k===0);
  return (a.r[k]-80)*.011+Math.min(m.gap,3)*.145+.025*Math.min(m.spacing,4)
   +m.mismatch*.031+(favored||role ? .09 : 0)
   +Math.min(1,weights[k]*(k===2?threePointWeight(weights===a.w?a:{...a,w:weights}):1)/45)*.18
   -Math.max(0,m.range-7.8)*.32-(100-w.form[i])*.002;
 }
 const basket=on.k===0&&!inside?rimContest(w,cards,h,K.size):null;
 const direct=quality(h,basket?{...on,gap:basket.effective,mismatch:K.size(player)-K.size(cards[basket.j])}:on);
 const catchReady=w.lastPass&&!w.lastPass.regrouped&&w.lastPass.to===h;
 const double=surrounded(w,h);
 // The coach can designate the first look. On receipt judge the actual
 // closeout and whether the catch is ready, regardless of who was named.
 const finish=on.k===0||on.k===3;
 const cleanCatch=catchReady&&!w.drove&&!double&&(w.lastPass.ready??w.lastPass.window!=='tight');
 const catchSpace=clamp((on.gap-.80)/1.10,0,1);
 // High usage expresses willingness to take a sound first option. It
 // cannot turn a stopped drive into a layup or override a double-team.
 const priority=w.passes||w.boards||catchReady?0:self?.usage==='high'?1:self?.usage==='low'?-1:0;
 const pullUp=on.k===2&&on.range<=8.4&&!double&&!catchReady?
   clamp((on.gap-1)/1.1,0,1)*clamp((player.r[2]-78)/20,0,1)*clamp(player.w[2]/35,0,1):0;
 const finishEdge=basket?clamp((player.r[0]-80)/18,0,1)*clamp((basket.effective-.7)/.9,0,1):0;
 const quick=cleanCatch&&on.range<=8.4&&player.w[on.k]>=12?
   catchSpace*clamp((player.r[on.k]-70)/20,0,1):0;
 const shooting=direct+(finish?.33:0)+(cleanCatch?.21*catchSpace:0)+quick*.24
   +(!double?finishEdge*.16:0)+pullUp*(.12+.09*priority)
   +(w.action==='isolation'&&!w.passes ? .13 : 0)
   +(urgency<5?.35:0)-(double?.23:0);
 if(inside){
  const posted=w.postUp===h;
  const rim=on.range<2.35;
  // A short catch is immediately actionable. Backing down costs time
  // and exposes the ball to the next rotation before the second read.
  const onMove=cleanCatch&&w.lastPass.continuation&&!posted;
  const shot=posted?inside.backdown+.36:rim?inside.finish+.31+(onMove?.23:0):direct;
  options.push({kind:'shoot',value:shot});
  if(!posted&&!w.touch.step&&urgency>1.8&&on.range>1.7&&inside.touch>.12&&inside.coverage!=='open')
   options.push({kind:'post',value:inside.backdown+(rim?-.12:.30)});
 }else if(on.range<10.8||urgency<3)options.push({kind:'shoot',value:shooting});
 if(!w.drove&&!w.touch?.step&&w.postUp!==h&&on.range>1.7&&urgency>1.8){
  const route=driveRead(w,cards,K.size,on);
  const drive=(player.handle+player.r[0]-160)*.009+.25+route.space*1.6*.22
    +(double?0:route.attack*(.22+.13*priority))-route.cover*.12
    +(plan.emphasis==='rim'?.16:0)+(on.k===2&&plannedWeights(player,plan,w.action)[2]<6?.23:0)
    +(w.action==='transition'?.28:0)-(double?.18:0)-(100-w.form[h])*.002;
  options.push({kind:'drive',value:inside?drive+(inside.coverage==='open'?.4:-.15):drive});
 }
 const targets=[];
 if(urgency>2.1)for(let i=t*5;i<t*5+5;i++){
  if(i===h||progress(p[i],w.dir)<14.4||distance(p[h],p[i])<.55)continue;
  const m=measure(w,i,cards,K.size);
  const path=passingWindow(w,cards,i,K.size);
  const travel=path.lob ? .33+path.length/14 : Math.max(.2,path.length/13);
  if(urgency<travel+.6)continue;
  const named=i===w.partner&&w.passes===0;
  const order=plan.playerTactics?.[cards[i].n];
  const priority=order?.usage==='high'?.55:order?.usage==='low'?-.45:0;
  const exchange=path.route==='手递手';
  const executed=exchange||w.screened||w.action==='post'&&path.entry?.seal;
  // The call directs attention, not a second reward in the shot ranking.
  const attention=(named?(executed?1.10:.40):0)+priority+.24*((order?.finish??3)-3)+.16*((order?.attackPoints??5)-5);
  let bonus=exchange?.28:0;
  const entry=path.entry;
  // A blocked lane remains a bad choice even for an elite passer. Read a
  // seal using the intended finish rather than the receiver's jump shot.
  const iq=clamp((skill-60)/38,0,1);
  const interior=entry?.seal||entry?.rolling||entry?.bigMismatch;
  const projected=projectedWindow(w,i,path);
  const moving=movingFinish(w,i,projected);
  const nearRim=moving>0||entry?.rolling||m.range<2.35;
  const receiving=interior||moving?{...m,k:nearRim?0:3}:m;
  const look=interior?entry.value*(.32+.68*iq):0;
  const outlet=inside?inside.outlet*Math.min(1,m.gap/2):double?.22:0;
  const open=clamp((projected.gap-1.5)/1.1,0,1)*clamp((projected.laneGap-.50)/.8,0,1);
  const suitable=clamp((cards[i].r[receiving.k]-65)/24,0,1)*clamp((8.4-projected.range)/.8,0,1);
  const opening=open*suitable*(.14+.23*iq);
  bonus+=moving*suitable*.33;
  const help=w.motion?.help;
  if(help?.reported&&help.target===h&&help.leftOpen===i&&distance(p[help.helper],p[h])<1.65){
   // The displaced defender may already be recovering or someone else
   // may have tagged his man. Price the outlet at the expected catch.
   bonus+=open*(.11+.27*(inside?inside.vision:iq));
  }
  if(named&&executed&&!exchange)bonus+=interior?.12:.12*open;
  // A give-and-go is valuable if coverage moved. Reversing back into
  // the same closed lane costs time even when it is the first pass.
  if(w.lastPass?.from===i&&!entry?.sizeRead)bonus-=.24*(1-open);
  if(w.exit?.i===i&&w.tick-w.exit.at<20&&!entry?.sizeRead)bonus-=.54*(1-open);
  if(!interior){
   const helper=nearest(w,1-t,p[i],m.j);
   const pressure=clamp((1.65-helper.distance)/.85,0,1);
   bonus-=pressure*(.2+.2*iq);
   // Keep a clean catch when the extra pass merely trades it for a worse
   // angle. A moving defender crossing the line is visible before release.
   if(cleanCatch&&!inside)bonus-=.15*catchSpace*clamp(on.gap+.35-projected.gap,0,1);
   bonus-=iq*.24*clamp((path.clearance-projected.laneGap)/.9,0,1)*clamp(1.1-projected.laneGap,0,1);
  }
  if(!interior)bonus+=clamp(projected.gap-m.gap,-1,1)*.15*iq;
  const loss=deliveryLoss(path,projected);
  if(path.window==='tight'&&!path.lob)bonus-=clamp((.7-projected.laneGap)/.7,0,1)*.20;
  // Consider an available finisher more often. A denied lane or a
  // trapped passer still calls for the safest available outlet.
  const finishRead=double||path.window==='tight'?0:(.065*((order?.finish??3)-3)+.035*((order?.attackPoints??5)-5))*suitable;
  const value=quality(i,receiving)+bonus-loss*1.7+outlet-.055+finishRead
    +opening+look+(entry?.sizeRead ? .22*iq : 0)+(p[i].action==='hub'?.12:0)
    +(self?.attackTarget===cards[m.j].n?.1:0);
  targets.push({kind:'pass',i,path,value,visible:Math.min(m.gap,4)+attention+bonus*3+look*profile.notice*2+opening*3});
 }
 targets.sort((a,b)=>b.visible-a.visible);
 const reads=Math.min(targets.length,1+(brain>=2?1:0)+(roll()<profile.third?1:0)+(brain>=4?1:0));
 options.push(...targets.slice(0,reads));
 if(!inside&&!w.drove&&!w.reset&&w.passes<2&&urgency>6&&on.gap<1.25&&!finish)options.push({kind:'reset',value:.42});
 if(!options.length)return {kind:'shoot',reads};
 if(self?.finish&&!double&&urgency>2.1){
  const will=(self.finish-3)*.085;
  for(const option of options){
   if(option.kind==='shoot'&&on.range<=8.4)option.value+=will*clamp((on.gap-.5)/1.1,0,1);
   if(option.kind==='drive')option.value+=will*.6;
  }
 }
 const best=Math.max(...options.map(x=>x.value));
 const weights=options.map(x=>Math.exp((x.value-best)*(profile.selectivity+brain*.17+1.9)));
 let n=roll()*weights.reduce((sum,x)=>sum+x,0);
 const winner=options.find((_,i)=>(n-=weights[i])<0)??options.at(-1);
 const noticed=targets.slice(0,reads).find(x=>x.path.entry?.sizeRead||x.path.entry?.seal||x.path.entry?.rolling);
 return {...winner,reads:reads+1,inside,noticed:noticed?.path.entry};
}
