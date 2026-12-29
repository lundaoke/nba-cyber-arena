// Interior opportunities are reads of the moving floor, not a new play call.
// All inputs are current cards/assignments and geometry. No outcome rolls here.
import {clamp,distance,MID,nearest,progress,rim} from './spatial-geometry.mjs';
const unit=x=>clamp(x,0,1);
const side=i=>i<5?0:1;
// Two players only close an angle when they actually reach different
// shoulders. Arrival after the gather is much less disruptive.
export function doublePressure(w,cards,i,size){
 const p=w.players[i],t=1-p.team;
 const a=nearest(w,t,p),b=nearest(w,t,p,a.index);
 if(b.distance>=1.65)return {load:0,second:-1};
 const u=w.players[a.index],v=w.players[b.index];
 const dot=((u.x-p.x)*(v.x-p.x)+(u.y-p.y)*(v.y-p.y))/Math.max(.01,a.distance*b.distance);
 const cross=unit((1-dot)/2),closing=unit((1.65-b.distance)/.85);
 const profile=interiorProfile(cards[i]);
 const leverage=unit((size(cards[i])-2.4)/2)*profile.touch*unit((w.form[i]+15)/100);
 const deep=unit((3.4-distance(rim(w.dir),p))/2);
 const set=unit((w.touch?.together??0)/5);
 const load=closing*(.24+.76*cross)*(.23+.77*set)*(1-.70*leverage*deep);
 return {load,second:b.index};
}
// Raw nearest distance is retained for tracking. A trailer can be the
// closest player without being the one who is between the ball and rim.
export function rimContest(w,cards,i,size){
 const p=w.players[i],goal=rim(w.dir),range=distance(p,goal);
 let best=null;
 for(let j=(1-p.team)*5;j<(1-p.team)*5+5;j++){
  const d=w.players[j],gap=distance(d,p),card=cards[j];
  const angle=((d.x-p.x)*(goal.x-p.x)+(d.y-p.y)*(goal.y-p.y))/Math.max(.01,gap*range);
  const skill=w.postUp===i?card.d[1]:card.d[2];
  const reach=clamp((size(cards[i])-size(card))*.16+(86-skill)*.009+(100-w.form[j])*.002,-.25,.7);
  const effective=gap+reach+.52*(1-angle);
  if(!best||best.effective>effective)best={j,gap,effective,angle,contest:effective<.97?2:effective<1.91?1:0};
 }
 const {load,second}=doublePressure(w,cards,i,size);
 best.effective-=.50*load;
 best.contest=best.effective<.97?2:best.effective<1.91?1:0;
 return {...best,load,second};
}
export function interiorProfile(a){
 const touch=unit((a.r[3]-74)/24)*unit(a.w[3]/36);
 const perimeter=unit((a.r[2]-74)/17)*unit(a.w[2]/23);
 const vision=unit((a.pass-76)/22)*unit((a.handle-57)/27);
 return {touch,perimeter,vision,seal:touch*(1-.48*perimeter),hub:touch*vision};
}
export function matchup(w,cards,i,size){
 const p=w.players[i],a=cards[i],t=side(i);
 const {index:j,distance:gap}=nearest(w,1-t,p);
 const {distance:second}=nearest(w,1-t,p,j);
 const d=cards[j],range=distance(p,rim(w.dir));
 const spacing=nearest(w,t,p,i).distance;
 const sizeGap=size(a)-size(d);
 const form=w.form?.[i]??p.energy;
 const defenseForm=w.form?.[j]??w.players[j].energy;
 const strength=interiorProfile(a);
 const defense=d.d[1]*.70+d.d[2]*.30-(100-defenseForm)*.15;
 const attack=a.r[3]*.70+a.r[0]*.30-(100-form)*.17;
 const postEdge=attack-defense+sizeGap*6;
 const coverage=gap>2?'open':second<=1.65?'double':second<=2.45?'help':'single';
 // Verify the defender at the ball, not just the switch on the assignment sheet.
 const bigMismatch=gap<=2&&sizeGap>=1.3&&postEdge>8&&form>=35&&
    (strength.touch>.20||a.r[0]>=90&&range<2.4);
 return {i,j,gap,spacing,second,range,form,postEdge,sizeGap,bigMismatch,coverage,...strength};
}
export const onBlock=(w,p)=>progress(p,w.dir)>=22.86&&Math.abs(p.y-MID)<=3.66&&distance(p,rim(w.dir))<4.8;

// One opportunistic seal at most. Keep the called screen, cut and pop intact.
// Coordinates here are in the motion solver's attacking (+x) frame.
export function chooseSeal(w,m,p,attack,cards,size){
 if(w.boards||w.transition||!size)return null;
 let best=null;
 for(const i of attack){
  const a=cards[i],role=w.plans[w.team].playerTactics?.[a.n];
  const designed=w.action==='post'&&i===m.partner;
  if(!designed&&a.projectedRange&&a.w[2]>=4&&w.plans[w.team].emphasis==='perimeter'&&role?.role!=='post')continue;
  if(i===m.h||i===m.runner||i===m.screener&&!designed||
    i===m.partner&&!designed&&w.action!=='isolation'||w.action==='post'&&!designed)continue;
  const j=5-attack[0]+w.map[i%5],d=cards[j];
  const profile=interiorProfile(a),form=w.form[i];
  const mismatch=size(a)-size(d);
  const edge=(a.r[3]-d.d[1])*.009+mismatch*.09;
  const value=profile.seal+edge+(role?.role==='post'?.19:0)-(100-form)*.004;
  if(!designed&&(profile.touch<.23||value<.42||['spacer','cutter','roller'].includes(role?.role)||
      role?.usage==='low'||w.action==='isolation'&&mismatch<1.3))continue;
  const hub=!designed&&profile.hub>.49&&profile.perimeter>.45&&mismatch<1.3;
  const sign=designed?m.side:p[i].y<MID?-1:1;
  const x=hub?22.2:24.95,y=MID+sign*(hub?1.4:2.58);
  const crowd=attack.filter(k=>k!==i&&k!==m.h&&distance(p[k],{x,y})<1.75).length;
  const score=value-crowd*.36;
  if(!designed&&score<.38)continue;
  if(!best||score>best.score)best={i,x,y,score,hub};
 }
 return best;
}

// The receiver can be closely marked and still show a safe outside hand.
// A front is only effective if a defender really occupies the passing line.
export function entryRead(w,cards,i,size,path){
 const p=w.players[i],a=cards[i],rolling=p.action==='roll';
 if(!onBlock(w,p)&&!(rolling&&distance(p,rim(w.dir))<5.5))return null;
 const m=matchup(w,cards,i,size);
 const seal=['post','seal'].includes(p.action);
 if(!rolling&&!seal&&m.touch<.24&&!m.bigMismatch)return null;
 const fronted=path.clearance<.80&&path.fraction>.52&&path.defender>=0;
 const crowded=unit((1.9-m.spacing)/1.15)+unit((2.4-m.second)/1.35);
 const advantage=clamp(m.postEdge/32,-.7,1);
 const laneOpen=unit((path.clearance-.35)/.9);
 const ability=unit((m.form+25)/100);
 const depth=unit((5.1-m.range)/3.1);
 // A small defender in front can concede the rim side. A second defender
 // behind him closes that window. The ball still has to get there.
 const highWindow=fronted&&path.defender===m.j&&m.sizeGap>=1.3&&m.range<4.4&&
   m.second>2.45&&m.spacing>1.35&&distance(w.players[w.handler],p)>2.2;
 const sizeRead=m.bigMismatch&&m.coverage==='single'&&(!fronted||highWindow)&&m.spacing>1.35;
 const threat=(.21*m.touch+.12*advantage+.09*depth+(rolling?.06:0)
   +.06*unit((a.r[0]-78)/20)+(sizeRead?.80:0))*ability;
 const value=threat*(.3+.7*laneOpen)-.28*crowded-(fronted?.36:0);
 return {...m,rolling,seal,fronted,value,sizeRead,highWindow};
}

// Evaluate a genuine interior reception or putback against the actual coverage.
// These are competing values, never shooting percentages.
export function interiorRead(w,cards,i,size){
 const p=w.players[i];
 if(w.touch?.i!==i||!onBlock(w,p)||w.drove)return null;
 const m=matchup(w,cards,i,size),a=cards[i],d=cards[m.j];
 const pressure=doublePressure(w,cards,i,size);
 const help=m.coverage==='double'?.6+.4*pressure.load:m.coverage==='help'?.32:0;
 const space=unit((1.7-m.spacing)/1.05);
 const rimEdge=a.r[0]-d.d[2]+m.sizeGap*4-(100-m.form)*.16;
 const clean=m.bigMismatch&&help===0&&space<.25;
 const edge=clamp(m.postEdge/35,-.8,1);
 const finish=.33+.23*clamp(rimEdge/30,-1,1)+.23*unit((a.r[0]-76)/21)+
   (m.gap>1.6?.23:0)+(clean?.78:0)-.30*space-.30*help;
 const backdown=.26+.43*m.touch+.26*edge+(clean?.88:0)-.34*space-.38*help-
   .13*Math.max(0,m.range-3.4)-(100-m.form)*.002;
 const outlet=help*(.08+.41*m.vision)+.06*m.hub;
 return {...m,finish,backdown,outlet,clean,pressure:pressure.load};
}
