import {courtBrain} from './playbook.mjs';
import {entryRead,interiorRead} from './spatial-post.mjs';
import {passLoss,passRoute} from './passing.mjs';
import {windowRisk,readProfile} from './execution.mjs';
import {threePointWeight,plannedWeights} from './shot-profile.mjs';
import {measure,lane,distance,rim,clamp,progress} from './spatial-geometry.mjs';

export function passingWindow(w,cards,receiver,size){
 const {handler:i,team:t,players:p}=w;
 const path=lane(w,p[i],p[receiver]),target=measure(w,receiver,cards,size);
 const length=distance(p[i],p[receiver]),tight=path.clearance<.70;
 const window=tight?'tight':path.clearance>1.5&&target.gap>1.4?'clear':'normal';
 const role=w.plans[t].playerTactics?.[p[receiver].id]?.role;
 const closeExchange=w.action==='handoff'&&receiver===w.partner&&length<=1.9;
 const entry=entryRead(w,cards,receiver,size,path);
 const route=closeExchange?'手递手':entry?.rolling?'顺下接球':entry?.seal?'低位喂球':
   passRoute(target.k,w.action==='handoff'?'offball':w.action,receiver===w.partner,role,w.helper>=0);
 const baseline=passLoss(route,cards[i],cards[path.defender<0?target.j:path.defender],{
   contest:target.contest,response:w.defense,space:clamp(target.spacing,0,5),energy:w.form[i],
   forced:w.shotClock<2,escape:w.helper>=0,released:target.gap>2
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
 return {gap,laneGap};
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
 const lanes=lane(w,p[h],rim(w.dir));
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
   +m.mismatch*.031+(favored?.13:0)+(role?.13:0)+(pref?.usage==='high'?.09:pref?.usage==='low'?-.08:0)
   +Math.min(1,weights[k]*(k===2?threePointWeight(weights===a.w?a:{...a,w:weights}):1)/45)*.18
   -Math.max(0,m.range-7.8)*.32-(100-w.form[i])*.002;
 }
 const direct=quality(h,on);
 const catchReady=w.lastPass&&w.lastPass.to===h;
 const double=p.slice(5*(1-t),5*(1-t)+5).filter(d=>distance(d,p[h])<1.65).length>1;
 const finish=on.range<2.05||on.k===3||w.drove||w.passes>=3;
 const calledScorer=self?.usage==='high'&&(w.action==='isolation'||catchReady&&w.partner===h);
 const shooting=direct+(finish?.33:0)+(catchReady?.14:0)+(w.action==='isolation'?.13:0)
   +(calledScorer&&!double?.24*clamp((on.gap-.85)/1.05,0,1):0)
   +(urgency<5?.35:0)-(double?.23:0);
 if(inside){
  const posted=w.postUp===h;
  const rim=on.range<2.35;
  // A short catch is immediately actionable. Backing down costs time
  // and exposes the ball to the next rotation before the second read.
  const shot=posted?inside.backdown+.36:rim?inside.finish+.31:direct;
  options.push({kind:'shoot',value:shot});
  if(!posted&&!w.touch.step&&urgency>1.8&&on.range>1.7&&inside.touch>.12&&inside.coverage!=='open')
   options.push({kind:'post',value:inside.backdown+(rim?-.12:.30)});
 }else if(on.range<10.8||urgency<3)options.push({kind:'shoot',value:shooting});
 if(!w.drove&&!w.touch?.step&&w.postUp!==h&&on.range>1.7&&urgency>1.8){
  const drive=(player.handle+player.r[0]-160)*.009+.25+Math.min(lanes.clearance,1.6)*.22
    +(plan.emphasis==='rim'?.16:0)+(on.k===2&&plannedWeights(player,plan,w.action)[2]<6?.23:0)
    +(w.action==='transition'?.28:0)-(double?.18:0)-(100-w.form[h])*.002;
  options.push({kind:'drive',value:inside?drive+(inside.coverage==='open'?.4:-.15):drive});
 }
 const targets=[];
 if(w.passes<3&&urgency>2.1)for(let i=t*5;i<t*5+5;i++){
  if(i===h||progress(p[i],w.dir)<14.4||distance(p[h],p[i])<.55)continue;
  const m=measure(w,i,cards,K.size);
  const path=passingWindow(w,cards,i,K.size);
  let bonus=i===w.partner&&w.passes===0?
    ({roll:.28,pop:.35,handoff:.48,offball:.39,post:.39,transition:.1}[w.action]??0):0;
  if(w.action==='handoff'&&i===w.partner&&path.length>2.1)bonus=0;
  if(w.lastPass?.from===i)bonus-=.24;
  // The defense has just seen this post-up. Require a fresh advantage
  // before recycling directly into the same crowd.
  if(w.exit?.i===i&&w.tick-w.exit.at<20&&!path.entry?.sizeRead)bonus-=.54;
  const entry=path.entry;
  // A blocked lane remains a bad choice even for an elite passer. Read a
  // seal using the intended finish rather than the receiver's jump shot.
  const iq=clamp((skill-60)/38,0,1);
  const interior=entry?.seal||entry?.rolling||entry?.bigMismatch;
  const receiving=interior?{...m,k:entry.rolling||m.range<2.35?0:3}:m;
  const look=interior?entry.value*(.32+.68*iq):0;
  const outlet=inside?inside.outlet*Math.min(1,m.gap/2):double?.22:0;
  if(inside&&m.gap>1.9&&w.motion?.help?.leftOpen===i)bonus+=.22*inside.vision;
  const projected=projectedWindow(w,i,path);
  const open=clamp((projected.gap-1.5)/1.1,0,1)*clamp((projected.laneGap-.50)/.8,0,1);
  const suitable=clamp((cards[i].r[m.k]-65)/24,0,1)*clamp((8.4-m.range)/.8,0,1);
  const opening=open*suitable*(.14+.23*iq);
  // A called option with a defender already in the lane should lose its
  // head start. A real seal or a high pass over a small guard is distinct.
  if(!interior&&bonus>0)bonus*=clamp(.18+projected.laneGap*.65,.18,1)*clamp(projected.gap/1.9,.25,1);
  if(!interior)bonus+=clamp(projected.gap-m.gap,-1,1)*.15*iq;
  const value=quality(i,receiving)+bonus-path.risk*1.7+outlet-(self?.role==='organize'?0:.055)
    +opening+look+(entry?.sizeRead ? .22*iq : 0)+(p[i].action==='hub'?.12:0)
    +(self?.attackTarget===cards[m.j].n?.1:0);
  targets.push({kind:'pass',i,path,value,visible:Math.min(m.gap,4)+bonus*4-path.risk*4+look*profile.notice*2+opening*3});
 }
 targets.sort((a,b)=>b.visible-a.visible);
 const reads=Math.min(targets.length,1+(brain>=2?1:0)+(roll()<profile.third?1:0)+(brain>=4?1:0));
 options.push(...targets.slice(0,reads));
 if(!inside&&!w.reset&&w.passes<2&&urgency>6&&on.gap<1.25&&!finish)options.push({kind:'reset',value:.42});
 if(!options.length)return {kind:'shoot',reads};
 const best=Math.max(...options.map(x=>x.value));
 const weights=options.map(x=>Math.exp((x.value-best)*(profile.selectivity+brain*.17+1.9)));
 let n=roll()*weights.reduce((sum,x)=>sum+x,0);
 const winner=options.find((_,i)=>(n-=weights[i])<0)??options.at(-1);
 const noticed=targets.slice(0,reads).find(x=>x.path.entry?.sizeRead||x.path.entry?.seal||x.path.entry?.rolling);
 return {...winner,reads:reads+1,inside,noticed:noticed?.path.entry};
}
