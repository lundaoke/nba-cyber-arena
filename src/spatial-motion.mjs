import { hasTrait } from './traits.mjs';
import {chooseSeal} from './spatial-post.mjs';
import { DT, LENGTH as L, MID as C, clamp, distance, lane, rim as basket } from './spatial-geometry.mjs';

// Work in metres facing the attacking basket. Reflect only at the API boundary.
const rim=basket(1), R=rim.x, MARGIN=.34, DIAMETER=.64;
const length=(x,y)=>Math.sqrt(x*x+y*y);
const toX=(x,dir)=>dir===1?x:L-x;
const spots=[[19.1,C],[21.15,2.1],[21.15,2*C-2.1],[25.2,1.1],[24.7,10.2]];
const zone=[[21.9,C-2.65],[21.9,C+2.65],[25.3,C-4.2],[25.3,C+4.2],[25.75,C]];
const pickPlays=['roll','pop','handoff','offball'];

function between(a,b,metres){
  const f=Math.min(.95,metres/Math.max(.01,distance(a,b)));
  return {x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f};
}

export function initialPositions(team,dir){
  const attack=spots.map(([x,y])=>({x,y}));
  const defense=attack.map((p,k)=>between(p,rim,k===0?.95:1.25));
  return (team===0?[...attack,...defense]:[...defense,...attack]).map(p=>({x:toX(p.x,dir),y:p.y}));
}

function aim(p,x,y,action,pace=1){
  p.tx=clamp(x,MARGIN,L-MARGIN);
  p.ty=clamp(y,MARGIN,2*C-MARGIN);
  p.action=action;
  p.pace=pace;
}

// Only retain indices and small phase markers. No cards, callbacks or random
// stream live in this state, so replay can resume from a plain JSON snapshot.
function setup(w,players,attack,cards){
  const h=w.handler, partner=w.partner, offball=w.action==='offball';
  const runner=offball||w.action==='handoff'?partner:h;
  let screener=w.screener;
  if(!attack.includes(screener)||screener===runner||(offball&&screener===h)){
    if(offball){
      const others=attack.filter(i=>i!==partner&&i!==h);
      screener=others.reduce((a,b)=>cards[b].reb>cards[a].reb?b:a);
    }else screener=w.action==='handoff'?h:partner;
  }
  const side=players[partner]?.y<C?-1:1;
  const secondary=attack.filter(i=>i!==h&&i!==partner&&(!offball||i!==screener));
  const role=i=>w.plans?.[w.team]?.playerTactics?.[players[i].id]?.role;
  const cutter=secondary.find(i=>role(i)==='cutter')??
    secondary.find(i=>!role(i)&&!hasTrait(cards[i],'spacer')&&hasTrait(cards[i],'slasher'));
  return {team:w.team,dir:w.dir,age:w.age,action:w.action,h,partner,runner,screener,side,
    cutter:cutter??-1,stationary:0,contactAge:0,cut:-1,help:null,rotation:null};
}

function offense(w,m,p,attack,cards,owner,target,events){
  const {h,partner,screener,runner,side}=m;
  const play=w.action,stage=w.phase,screen=pickPlays.includes(play);
  const live=['initiate','screen','read','drive','pass','postUp'].includes(stage);
  const release=['read','drive','pass','postUp'].includes(stage)||(w.screened&&m.contactAge>=.4);
  const set=screen&&live&&!release;
  // Keep the original wings on opposite sides. If a forward initiates the
  // play the point guard fills the slot he vacated.
  const free=attack.filter(i=>i!==h);
  // The called runner has first claim to his lane. If another sprinter
  // prefers the same block, trail on that flank instead of chasing him
  // to an occupied point. Slot stays fixed when the ball changes hands.
  const rimLanes=play==='transition'?new Set():null;
  if(rimLanes&&free.includes(partner))rimLanes.add((p[partner].slot||p[h].slot)%2?-1:1);
  for(const i of free){
    const a=p[i],role=w.plans?.[w.team]?.playerTactics?.[a.id]?.role;
    const slot=a.slot||p[h].slot;
    const wing=slot%2?-1:1;
    const stretch=cards[i].projectedRange&&cards[i].w[2]>=4&&
      (w.plans?.[w.team]?.emphasis==='perimeter'||play==='pop'||play==='isolation');
    const outside=role==='spacer'||stretch||hasTrait(cards[i],'spacer');
    if(play==='transition'){
      const rimRun=i===partner||!rimLanes.has(wing)&&(role==='roller'||hasTrait(cards[i],'runner')&&!outside);
      if(rimRun)rimLanes.add(wing);
      aim(a,rimRun?26.2:slot<3?23.2:20.3,C+wing*(rimRun?1.3:slot<3?5.9:3.3),'sprint',1.12);
    }else if(slot===4&&!outside&&play!=='isolation'&&play!=='post'){
      aim(a,25.55,C+wing*2.7,'space',.8);
    }else{
      const adjust=live?clamp(((p[owner]?.y??w.ball.y)-C)*-.21,-1,1):0;
      const corner=slot>=3&&outside;
      const lateral=corner?wing*6.92:wing*(slot>=3?6.85:5.15)+adjust*.38;
      aim(a,slot>=3?24.6:20.9,C+lateral,'space',.82);
    }
  }
  const bringUp=clamp(.65/(w.patience??1),.50,.92);
  aim(p[h],play==='transition'?25.8:19.1,C,'advance',play==='transition'?1.08:bringUp);
  // Screeners can approach during the final part of advance / landing.
  // Advance directly into the entry lane instead of stopping at the centre.
  if(w.continuousEntry&&stage==='set'&&owner===h&&!w.transition){
    // Flow around the arc into the screening angle: distinct waypoints,
    // each reached physically, never a stationary countdown at the spot.
    m.entryStage??=1;
    const entry=[[18.05,C+side*4.85],[19.6,C+side*4.1],[19.35,C+side*2.45]];
    let at=entry[m.entryStage-1];
    if(m.entryStage<3&&length(p[h].x-at[0],p[h].y-at[1])<.65){m.entryStage++;at=entry[m.entryStage-1];}
    aim(p[h],at[0],at[1],'advance',w.pattern==='rush'?.96:clamp(.48/(w.patience??1),.39,.83));
  }
  if(w.continuousEntry&&(stage==='advance'||stage==='set')&&p[h].x>=15.5&&screen){
    if(play==='offball'){aim(p[runner],22.55,C+side*5.5,'offball');aim(p[screener],22.72,C+side*4.12,'screen')}
    else if(play!=='handoff')aim(p[screener],20.05,C+side*1.58,'screen');
  }
  if(live){
    if(set){
      if(play==='offball'){
        aim(p[runner],22.55,C+side*5.5,'offball');
        aim(p[screener],22.72,C+side*4.12,'screen');
      }else if(play==='handoff'){
        aim(p[h],20.1,C+side*2.6,'screen');
        aim(p[runner],19.4,C+side*3.35,'handoff');
      }else{
        if(w.continuousEntry)aim(p[h],19.35,C+side*2.45,'advance',.7);
        aim(p[screener],20.05,C+side*(w.continuousEntry?1.58:.83),'screen');
      }
    }else if(screen){
      if(play==='offball'){
        aim(p[runner],19.9,C+side*2.8,'offball');
        aim(p[screener],25.5,C+side*1.75,'roll');
      }else if(play==='handoff'){
        aim(p[h],20.55,C+side*2.6,'handoff');
        aim(p[partner],19.65,C+side*2.15,'handoff');
      }else{
        const pullUp=w.defense==='under'&&w.screened&&cards[h].r[2]>=78;
        aim(p[h],pullUp?19.3:22.8,C+side*2.25,pullUp?'isolate':'drive');
        if(play==='roll')aim(p[partner],26.05,C-side*1.05,'roll',1+(w.rollTiming??0));
        else aim(p[partner],19.6,C-side*3.1,'pop');
      }
    }else if(play==='post'){
      aim(p[h],20.8,C+side*4.85,'advance');
      aim(p[partner],24.95,C+side*1.8,'post');
    }else if(play==='isolation'){
      aim(p[h],20.6,C+side*1.4,'isolate');
    }
    if(m.cutter>=0&&stage==='read'&&play!=='transition'&&play!=='isolation'&&
        (w.phaseAge>=.25||m.cut===m.cutter)&&owner!==m.cutter){
      aim(p[m.cutter],25.95,C-side*1.5,'cut');
      if(m.cut<0){m.cut=m.cutter;events.push({event:'cut',runner:m.cut});}
    }
  }
  if(w.pattern==='spread'&&['set','initiate','screen','read'].includes(stage)&&!w.drove){
    for(const i of free.filter(i=>i!==partner)){
      const wing=p[i].slot%2?-1:1;
      aim(p[i],p[i].slot>=3?25.2:20.6,C+wing*(p[i].slot>=3?6.85:5.6),'space',.9);
    }
  }
  if(w.pattern==='insideout'&&['set','initiate','read'].includes(stage)&&owner===h){
    aim(p[partner],24.9,C+side*2.3,'post');
    for(const i of free.filter(i=>i!==partner)){
      const wing=p[i].slot%2?-1:1;
      aim(p[i],p[i].slot>=3?26.1:20.75,C+wing*(p[i].slot>=3?6.8:5.4),'space',.9);
    }
  }
  if(w.pattern==='princeton'&&owner===h&&['set','initiate','screen','read'].includes(stage)){
    const hub=partner;
    aim(p[hub],21.65,C+side*2.0,'handoff');
    aim(p[h],20.25,C+side*2.6,'handoff');
    if(m.cutter>=0&&stage==='read')aim(p[m.cutter],25.55,C-side*1.7,'cut',1.05);
  }
  if(w.pattern==='triangle'&&owner===h&&['set','initiate','read'].includes(stage)){
    const corner=free.filter(i=>i!==partner).sort((a,b)=>cards[b].r[2]-cards[a].r[2])[0];
    aim(p[partner],24.8,C+side*2.2,'post');
    if(corner!=null)aim(p[corner],26.25,C+side*6.65,'space',.92);
    aim(p[h],20.8,C+side*4.65,'advance',.9);
  }
  if(w.pattern==='elevator'&&owner===h&&['set','initiate','screen','read'].includes(stage)){
    const other=free.filter(i=>i!==runner&&i!==screener).sort((a,b)=>cards[b].reb-cards[a].reb)[0];
    if(other!=null){
     m.elevatorOther=other;
     aim(p[screener],22.3,C+side*2.7,'screen');
     aim(p[other],22.3,C+side*4.2,'screen');
     // Keep the gate stationary and sufficiently wide; only run through
     // after both screeners have reached it. Contact is still adjudicated.
     const open=[screener,other].every(i=>distance(p[i],{x:p[i].tx,y:p[i].ty})<.6&&length(p[i].vx,p[i].vy)<1.05);
     aim(p[runner],open||w.screened?19.75:24.0,C+side*3.45,'offball',1.08);
    }
  }
  if(m.seal&&live&&stage!=='drive'){
    const {i,x,y,hub}=m.seal;
    const a=p[i];
    if(i!==owner&&i!==w.ball.target&&!w.touch){
      aim(a,x,y,hub?'hub':'seal');
      if(!hub&&!m.seal.asked&&distance(a,{x,y})<.55&&attack.includes(owner)){
        m.seal.asked=true;
        events.push({event:'postRequest',runner:i,defender:5-attack[0]+w.map[i%5]});
      }
    }
  }
  // A receiver meets the actual pass; off-ball instructions cannot drag
  // a driver away from an assigned driving lane or a shooter off the spot.
  if(stage==='pass'&&attack.includes(w.ball.target)){
    const receiver=p[w.ball.target];
    aim(receiver,target?.x??receiver.x,target?.y??receiver.y,'receive');
  }
  if(stage==='drive'&&attack.includes(owner))aim(p[owner],target?.x??R-.55,target?.y??C,'drive',1.07);
  // When a second body actually commits on the wing, the abandoned big
  // can show in the short roll. A shooter holds the weak side instead.
  // After release the receiving player must meet the actual flight.
  const help=m.help;
  if(stage==='read'&&help?.reported&&help.target===owner&&distance(p[owner],rim)>5&&
      distance(p[help.helper],p[owner])<1.65&&!w.touch){
    const i=help.leftOpen,a=p[i];
    if(cards[i].w[2]<15&&distance(a,rim)>2.35){
      const from=p[owner],range=distance(from,rim);
      const base=between(from,rim,Math.max(1.8,range-3.7));
      let best;
      for(const offset of [-2,2]){
        const point={x:base.x+offset*(rim.y-from.y)/range,y:base.y-offset*(rim.x-from.x)/range};
        if(attack.some(k=>k!==i&&distance(p[k],point)<1.45))continue;
        const {clearance}=lane({players:p,team:w.team},from,point);
        if(clearance<.55)continue;
        const value=Math.min(1.5,clearance)-.19*distance(a,point);
        if(!best||value>best.value)best={...point,value};
      }
      if(best)aim(a,best.x,best.y,'roll');
    }
  }
  if(stage==='read'&&w.lastPass?.to===owner&&!w.touch){
    // A catch ends the original route. An overplayed receiver can hit a
    // relocating teammate instead of dragging the ball back to his old spot.
    const receiver=p[owner],sender=p[w.lastPass.from];
    if(!['roll','cut','sprint'].includes(w.lastPass.role))
      aim(receiver,receiver.x,receiver.y,'protect',0);
    if(sender&&m.spacedAt!==w.lastPass.at&&distance(sender,receiver)<3.6&&distance(receiver,rim)>4.8){
      m.spacedAt=w.lastPass.at;m.away=receiver.y<C?1:-1;
    }
    if(sender&&m.away&&m.spacedAt===w.lastPass.at&&sender.action!=='roll'){
      const away=m.away;
      if(cards[w.lastPass.from].w[2]>=12)
        aim(sender,19.65,C+away*2.6,'space');
      else aim(sender,25.35,C+away*2.65,'cut');
    }
  }
  if(w.touch?.i===owner&&stage==='read')aim(p[owner],p[owner].x,p[owner].y,'protect',0);
  // Keep running through a clean catch on a cut or roll. A bobble or
  // deliberate regroup still gives the defense time to recover.
  if(stage==='read'&&w.lastPass?.continuation&&w.lastPass.to===owner&&!w.lastPass.regrouped){
    const receiver=p[owner];
    aim(receiver,R-1,C+(receiver.y<C?-.85:.85),w.lastPass.role);
  }
  if(w.touch?.i===owner&&stage==='gather')aim(p[owner],target.x,target.y,'power',.7);
  if(w.touch?.i===owner&&['postUp','read','gather'].includes(stage)){
    // Do not keep running the old screen through the new ball handler.
    // Clear the strong side and present two outlets. A non-shooter can
    // still clog the weak block and bring his defender into help range.
    const weak=p[owner].y<C?1:-1;
    const mates=attack.filter(i=>i!==owner).sort((a,b)=>p[a].y-p[b].y);
    for(const [k,i] of mates.entries()){
      const side=k<2?-1:1,corner=k===0||k===3;
      const low=corner&&side===weak&&cards[i].w[2]<13;
      aim(p[i],low?25.2:corner?24.7:20.15,C+side*(low?2.65:corner?6.85:4.1),'space',.88);
    }
  }
  if(stage==='postUp'&&attack.includes(owner))aim(p[owner],target.x,target.y,'backdown',.34);
  if(stage==='shoot'){
    const a=p[attack.includes(owner)?owner:w.handler];
    aim(a,a.x,a.y,'shoot',0);
  }
}

function checkScreen(w,m,p,off,def,events){
  if(w.screened){m.contactAge+=DT;return;}
  if(!pickPlays.includes(w.action)||!['initiate','screen'].includes(w.phase))return;
  const {screener,runner}=m;
  if(!p[screener]||!p[runner]||screener===runner)return;
  if(w.pattern==='elevator'){
    const gate=p[m.elevatorOther];
    if(!gate||distance(gate,{x:gate.tx,y:gate.ty})>=.6||length(gate.vx,gate.vy)>=1.05)return;
  }
  const a=p[screener],r=p[runner],rs=runner-off,ss=screener-off;
  const defender=def+w.map[rs],other=def+w.map[ss],d=p[defender];
  // A screen requires planted feet and the chased defender at the screener's
  // shoulder. Merely calling the play or crossing a timer is insufficient.
  const planted=length(a.vx,a.vy)<1.05&&length(a.tx-a.x,a.ty-a.y)<.52;
  m.stationary=planted?m.stationary+1:0;
  if(m.stationary<2||distance(a,r)>1.95||distance(a,d)>1||distance(r,d)>1.95)return;
  w.screened=true;
  m.contactAge=0;
  const event={screener,runner,defender,other};
  events.push({event:'screen',...event});
  if(!w.switched&&(w.defense==='switchAll'||w.defense==='switch'&&w.action!=='offball')){
    [w.map[rs],w.map[ss]]=[w.map[ss],w.map[rs]];
    w.switched=true;
    events.push({event:'switch',...event});
  }
}

function defendZone(p,defense,ball){
  let closest=-1,best=Infinity;
  for(const i of defense){
    const [x,y]=zone[p[i].slot];
    const gap=length(x-ball.x,y-ball.y);
    if(gap<best){best=gap;closest=i;}
    aim(p[i],x+clamp((ball.x-x)*.16,-1.6,1),y+clamp((ball.y-y)*.24,-1.8,1.8),'zone');
  }
  if(ball.x>17.2){
    const t=between(ball,rim,1.2);
    aim(p[closest],t.x,t.y,'close');
  }
}

function defenseTargets(w,m,p,attack,defense,cards,owner,events){
  const off=attack[0],def=defense[0],scheme=w.defense;
  // A target is private to the offense until enough of the flight can
  // actually be seen. During that delay the defense shades the real ball.
  const flight=owner<0&&w.phase==='pass';
  const reading=flight&&w.phaseAge<.2;
  const focus=attack.includes(owner)?owner:!reading&&attack.includes(w.ball.target)?w.ball.target:-1;
  const actual={x:toX(w.ball.x,w.dir),y:w.ball.y};
  const ball=focus>=0?p[focus]:actual;
  const primary=focus>=0?def+w.map[focus-off]:-1;
  const running=w.phase==='advance'||w.action==='transition';
  const recovering=running&&ball.x<17.7;
  if(scheme==='zone23'&&!recovering){
    defendZone(p,defense,ball);
    return;
  }
  // Track the visible downhill step, never a dribble destination or a
  // future pass. A defender on the ball can retreat along the lane. A
  // defender beaten off a screen needs a teammate to protect the goal.
  const range=distance(ball,rim),ux=(R-ball.x)/Math.max(.01,range),uy=(C-ball.y)/Math.max(.01,range);
  const tracking=focus>=0&&owner===focus&&!recovering&&['screen','read','drive'].includes(w.phase);
  const speed=tracking?ball.vx*ux+ball.vy*uy:0;
  const downhill=speed>1&&range<8;
  const marker=p[primary];
  const front=downhill?(marker.x-ball.x)*ux+(marker.y-ball.y)*uy:0;
  const beatenLane=downhill&&front<.3;
  const contained=downhill&&front>.45&&distance(marker,ball)<1.6&&
    Math.abs((marker.x-ball.x)*uy-(marker.y-ball.y)*ux)<.80;
  // Against a repeated paint entry, a weak-side defender can play
  // closer to the lane. His man is available for a skip pass. Keep the
  // original assignments and never send a second defender to the ball.
  const threat=w.paintThreat;
  const loadingPaint=!running&&['stay','help'].includes(scheme)&&owner>=0&&
    (focus===threat||m.seal?.asked&&m.seal.i===threat);
  if(loadingPaint&&m.lowMan===undefined){
    const weak=attack.filter(i=>i!==focus&&i!==threat&&i!==m.screener&&
      p[i].x>22.86&&Math.abs(p[i].y-C)>3.6);
    const score=i=>{
      const j=def+w.map[i-off];
      return cards[j].d[2]*.08-distance(p[j],rim)-cards[i].r[2]*.04;
    };
    if(weak.length)m.lowMan=def+w.map[weak.sort((a,b)=>score(b)-score(a))[0]-off];
  }
  for(const i of attack){
    const j=def+w.map[i-off],a=p[i],b=p[j];
    // A defender needs time to see the flight and reverse direction. In
    // help coverage the closeout starts deeper than in straight man defense.
    const reacting=flight&&w.phaseAge<.22+(95-cards[j].d[0])*.006;
    const guarding=i===focus&&!reacting,press=scheme==='press';
    const involvement=w.plans?.[1-w.team]?.playerTactics?.[cards[j].n]?.defensePoints??5;
    const gap=1.04+.05*(5-involvement)+(85-cards[j].d[0])*.009+(100-b.energy)*.003-(w.handCheck&&guarding?.12:0);
    const markBias=(w.plans?.[1-w.team]?.playerTactics?.[cards[j].n]?.mark??3)-3;
    const radius=guarding?(press?.71:gap):(hasTrait(cards[i],'spacer')?1.28:1.77)-.21*markBias+.06*(5-involvement);
    const anticipation=clamp(.24+(cards[j].d[0]-cards[i].handle)*.005-(100-b.energy)*.001,.10,.35);
    const lead=guarding&&downhill&&!press
      ?Math.min(speed*anticipation,Math.max(0,range-2.5)):0;
    const loading=loadingPaint&&!guarding&&j===m.lowMan;
    const mark=between(a,rim,radius+lead+(loading?2:0));
    if(w.defensePattern==='ice'&&guarding&&!recovering&&Math.abs(a.y-C)>2.4){
      // Force the sideline rather than a middle drive, paired with drop.
      mark.y=a.y-Math.sign(a.y-C)*.8;
    }
    if(recovering&&!press){
      // Crashers pay for turning back up court after chasing the previous miss.
      const late=w.crash==='crash'&&w.age<1.2&&(b.x<9||b.slot>=2);
      const depth=guarding?3.1:5.3;
      aim(b,Math.min(25.6,Math.max(a.x+depth,ball.x+2)),C+(a.y-C)*.74,'trail',late?.5:1.11);
    }else{
      const warned=w.shadeTarget>=0&&p[w.shadeTarget].x>=22.8;
      const shade=guarding?0:scheme==='help'?.30:press?.02:warned?.19:.09;
      const reference=reacting?actual:ball;
      aim(b,mark.x+(reference.x-mark.x)*shade,mark.y+(reference.y-mark.y)*shade,
        press?'press':guarding?'guard':'trail',press?1.07:1);
    }
  }
  // A front takes the defender away from the rim. Require help behind him.
  const seal=m.seal;
  if(w.shadeTarget>=0&&!m.signalled&&!running&&p[w.shadeTarget].x>=22.8){
    m.signalled=true;
    events.push({event:'floorRead',runner:w.shadeTarget,defender:def+w.map[w.shadeTarget-off]});
  }
  if(seal?.asked&&focus!==seal.i&&owner>=0&&!w.touch&&w.phase!=='drive'){
    const i=seal.i,j=def+w.map[i-off],d=cards[j],a=p[i];
    const cover=defense.some(k=>k!==j&&distance(p[k],rim)<4.1);
    const deny=d.d[1]+(d.d[3]-82)*.45+(scheme==='help'?10:scheme==='press'?6:0)+
      (i===w.shadeTarget?5:0)-(100-p[j].energy)*.14;
    if(cover&&deny>97&&scheme!=='drop'&&scheme!=='double'){
      const mark=between(a,ball,.89);
      aim(p[j],mark.x,mark.y,'deny');
      if(!seal.fronted&&distance(p[j],mark)<.43){
        seal.fronted=true;events.push({event:'front',runner:j,target:i,defender:j});
      }
    }
  }
  const {runner,screener,side}=m;
  // Top-lock a hot shooter on the passing side. Staying high leaves a
  // back cut open. A prescribed trap sends the second defender in flight.
  const denyEntry=w.phase==='set'&&['stay','help'].includes(scheme)&&attack.includes(threat);
  const watched=scheme==='double'?attack.find(i=>w.plans[1-w.team].doubleTarget===p[i].id):
    denyEntry&&w.marked<0?threat:w.marked;
  if(!running&&attack.includes(watched)&&watched!==focus&&distance(p[watched],rim)>5){
    const j=def+w.map[watched-off],close=between(p[watched],ball,.90);
    aim(p[j],close.x,close.y,'deny',1.03);
  }
  if(w.screened&&m.contactAge<2.1&&pickPlays.includes(w.action)){
    const a=def+w.map[runner-off],b=def+w.map[screener-off];
    if(w.switched){
      p[a].action=p[b].action='switch';
    }else if(w.action!=='offball'&&scheme==='drop'){
      aim(p[b],Math.max(23.8,Math.min(26,ball.x+2.8)),C+(ball.y-C)*.34,'drop');
    }else if(w.action!=='offball'&&scheme==='under'){
      aim(p[a],Math.max(p[screener].x+1,ball.x+2.1),ball.y+.3*side,'under');
    }else if(w.action!=='offball'&&scheme==='hedge'&&m.contactAge<1.35){
      aim(p[b],ball.x+.62,ball.y+side*.58,'hedge');
    }else if(m.contactAge<.55){
      aim(p[a],p[screener].x-.48,p[screener].y-side*.72,'guard',.42);
    }
  }
  if(reading)return;
  const trap=scheme==='double'&&focus>=0&&w.plans?.[1-w.team]?.doubleTarget===p[focus].id;
  // A man defender with the post contained does not automatically
  // abandon a perimeter assignment on every catch.
  const deep=distance(ball,rim)<2.25;
  const beaten=primary>=0&&distance(p[primary],ball)>1.55;
  const shadePost=scheme==='help'||scheme==='drop'||beaten||deep;
  const drive=focus>=0&&(w.phase==='drive'||(w.touch?shadePost&&(w.phase==='postUp'||distance(ball,rim)<3.6):distance(ball,rim)<3.2));
  const committing=trap&&w.phase==='pass'&&w.phaseAge>=.2;
  // An intact first line can keep its teammates home. A helper who
  // has started rotating finishes the coverage through a brief recovery.
  const shadeLane=drive&&range<(scheme==='help'?6.2:3.8)&&(!contained||scheme==='help'||m.help);
  const shouldHelp=focus>=0&&(owner===focus||committing)&&!recovering&&(trap||
    (beatenLane||shadeLane)&&(!w.switched||m.contactAge>.6));
  if(m.help&&(!shouldHelp||m.help.target!==focus||m.help.trap!==trap)){
    // Cover the vacated man during the flight. His original defender still
    // has to run back; the player ID alone cannot make him arrive.
    if(m.help.leftOpen===focus){
      const {helper,defender}=m.help;
      const replacement=defense.filter(i=>i!==helper&&i!==defender)
        .reduce((a,b)=>distance(p[a],ball)<distance(p[b],ball)?a:b);
      if(distance(p[replacement],ball)<distance(p[helper],ball))
        m.rotation={target:focus,replacement,helper,until:w.age+1.25};
    }
    m.help=null;
  }
  if(m.rotation){
    const {target,replacement,helper,until}=m.rotation;
    if(focus!==target)m.rotation=null;
    else{
      const cover=between(ball,rim,.91);
      aim(p[replacement],cover.x,cover.y,'rotate');
      const vacated=off+w.map.indexOf(replacement-def);
      aim(p[helper],p[vacated].x,p[vacated].y,'trail');
      w.helpTarget=replacement;
      if(distance(p[replacement],ball)<1.55){
        w.helper=replacement;
        if(!m.rotation.reported){
          events.push({event:'help',helper:replacement,defender:helper,target:focus,leftOpen:vacated});
          m.rotation.reported=true;
        }
      }
      // The original marker cannot magically resume after a fixed delay.
      // Finish the exchange once the two actual assignments are covered.
      if(w.age>=until&&distance(p[replacement],ball)<1.55&&distance(p[helper],p[vacated])<2){
        [w.map[target-off],w.map[vacated-off]]=[replacement-def,helper-def];
        m.rotation=null;
        return;
      }
    }
  }
  if(!shouldHelp||m.rotation)return;
  // The shortest route to the moving ball may send another defender
  // chasing from behind. Value the path and momentum to the rim side.
  const protect=!trap&&downhill;
  const spot=protect?between(ball,rim,Math.max(.75,range-1)):ball;
  if(!m.help){
    let choice=null;
    for(const i of attack){
      if(i===focus)continue;
      const j=def+w.map[i-off],d=cards[j];
      const dx=spot.x-p[j].x,dy=spot.y-p[j].y,gap=distance(p[j],spot);
      const closing=(dx*p[j].vx+dy*p[j].vy)/Math.max(.01,gap);
      const effort=gap+.015*(100-p[j].energy)-(protect?closing*.4:0);
      const corner=p[i].x>23&&Math.abs(p[i].y-C)>5.8;
      const strongSide=(p[i].y-C)*(ball.y-C)>0;
      const priority=hasTrait(cards[i],'spacer')?(corner&&strongSide?3.2:1.6):0;
      // The defender who has already left the corner to protect the
      // lane should finish the rotation if he can reach the rim side.
      // Otherwise the nearest cover still has to step across.
      const ready=protect&&loadingPaint&&j===m.lowMan&&beatenLane&&
        gap<=1.55+Math.max(0,range-1.75)/Math.max(speed,3)*4;
      const duty=w.plans?.[1-w.team]?.playerTactics?.[d.n];
      const involvement=duty?.defensePoints??5,assignment=duty?.mark??3;
      if(!trap&&involvement===0)continue;
      const value=effort-.025*(trap?d.d[3]:d.d[2])+(ready?0:priority)+.48*(assignment-3)+.18*(5-involvement);
      if(!choice||value<choice.value)choice={value,helper:j,leftOpen:i};
    }
    if(!choice)return;
    m.help={...choice,defender:primary,target:focus,trap,reported:false};
  }
  const h=m.help,b=p[h.helper];
  w.helpTarget=h.helper;
  const y=ball.y<C?1:-1;
  if(protect)aim(b,spot.x,spot.y,'rotate',h.pace??1);
  else aim(b,ball.x+(trap?-.35:.76),ball.y+y*(trap?.77:.72),trap?'trap':'rotate',h.pace??1);
  if(owner===focus&&distance(b,ball)<1.55&&(!trap||distance(p[primary],ball)<1.65)){
    w.helper=h.helper;
    if(!h.reported){
      h.reported=true;
      events.push({event:trap?'double':'help',helper:h.helper,defender:primary,target:focus,leftOpen:h.leftOpen});
    }
  }
}

function reboundTargets(w,p,attack,defense,cards,target){
  const board=target??{x:toX(w.ball.x,w.dir),y:w.ball.y};
  const policy=w.plans?.[w.team]?.crash??'balanced';
  const score=i=>cards[i].reb*.065-distance(p[i],board)+p[i].energy*.016;
  // A shooter holding the follow-through cannot occupy a pursuit slot.
  // A safety-first team leaves only a player already near the rim or
  // the visible carom. Nobody runs in from the perimeter on a guess.
  const order=attack.filter(i=>!(w.phase==='shoot'&&i===w.handler)&&
    (policy!=='retreat'||distance(p[i],board)<=2.4))
    .sort((a,b)=>score(b)-score(a));
  const chase=order.slice(0,policy==='crash'?3:policy==='retreat'?1:2);
  for(const i of attack){
    if(chase.includes(i))aim(p[i],board.x,board.y,policy==='crash'?'crash':'pursue',1.12);
    else aim(p[i],Math.min(p[i].x,14.3),C+(p[i].y-C)*.6,'retreat');
  }
  const chaser=defense.reduce((a,b)=>distance(p[a],board)<=distance(p[b],board)?a:b);
  // A second rebounder can cover the weak side if his own assignment
  // has released. He still has to get to the ball and establish position.
  const cover=attack.filter(i=>!chase.includes(i))
    .map(i=>defense[w.map[i-attack[0]]]).filter(j=>j!==chaser)
    .sort((a,b)=>score(b)-score(a))[0];
  for(const i of attack){
    const j=defense[w.map[i-attack[0]]];
    // Meet a crasher between him and the ball. A free defender covers
    // the next rebound from his own side instead of chasing a retreating
    // guard. Only the closest defender runs straight to the ball.
    const gap=distance(p[i],board);
    const front=j===cover?between(board,p[j],.78):chase.includes(i)||gap<2.4
      ?between(board,p[i],clamp(gap-.85,.7,1.05))
      :distance(p[j],board)>2.4?between(board,p[j],2.4):p[j];
    aim(p[j],front.x,front.y,j===cover?'pursue':'boxOut');
  }
  aim(p[chaser],board.x,board.y,'pursue',1.10);
}

function freeThrows(p,attack,defense,shooter){
  aim(p[shooter],22.86,C,'freeThrow');
  const sides=[-1,1,-1,1,1];
  for(const [k,i] of attack.filter(i=>i!==shooter).entries())
    aim(p[i],k<2?25:18,C+sides[k]*(k<2?2.77:3.7),'freeThrow');
  for(const [k,i] of defense.entries())
    aim(p[i],k<2?26.13:k<4?23.85:17,C+sides[k]*(k<4?2.77:0),'freeThrow');
}

// Steer around approaching bodies before contact. The tangential component
// breaks head-on symmetry without a random kick or a change of possession.
// For converging paths the cross product can be a signed rounding error.
// Pick the same shoulder in this tie on V8 and Android WebView. The pair is
// visited in stable slot order; the second player receives the opposite push.
export function avoidanceSide(vx,vy,nx,ny){
  const cross=vx*ny-vy*nx;
  return cross>1e-8?-1:1;
}
function avoid(p,phase){
  const live=phase!=='dead'&&phase!=='freeThrow'&&phase!=='shoot'&&phase!=='rebound';
  for(let i=0;i<9;i++)for(let j=i+1;j<10;j++){
    const a=p[i],b=p[j],dx=b.x-a.x,dy=b.y-a.y;
    if(dx*dx+dy*dy>6.25)continue;
    const gap=length(dx,dy),nx=gap?dx/gap:1,ny=gap?dy/gap:0;
    // Teammates leaving a packed backcourt on parallel runs need room
    // to accelerate. Widen their lanes while both still have a long run
    // ahead. No extra separation for screens, traps or rebound contests.
    if(phase==='advance'&&gap<2*DIAMETER&&(i<5)===(j<5)&&a.tx-a.x>3&&b.tx-b.x>3&&
       a.action!=='press'&&b.action!=='press'&&a.action!=='trap'&&b.action!=='trap'){
      const spread=(2*DIAMETER-gap)*2;
      a.ux-=nx*spread;a.uy-=ny*spread;
      b.ux+=nx*spread;b.uy+=ny*spread;
    }
    const vx=a.ux-b.ux,vy=a.uy-b.uy,closing=vx*nx+vy*ny;
    const pressure=DIAMETER+.10-gap+Math.max(0,closing)*.21;
    if(pressure<=0)continue;
    // Close to both destinations this is a contest for position. A full
    // sideways kick here makes a pair with overlapping targets swap
    // shoulders indefinitely. Ease out that kick and limit relative
    // approach along the contact normal instead.
    const transit=live?clamp((Math.max(a.remaining,b.remaining)-DIAMETER)/DIAMETER,0,1):1;
    const brake=Math.max(0,closing-4*(gap-DIAMETER-.10))/(a.planted||b.planted?1:2);
    const push=pressure*2.4*transit+brake*(1-transit);
    const slip=closing>1e-8?avoidanceSide(vx,vy,nx,ny)*Math.min(1.5,pressure*2.4)*transit:0;
    const sx=nx*push+ny*slip,sy=ny*push-nx*slip;
    if(!a.planted){a.ux-=sx;a.uy-=sy;}
    if(!b.planted){b.ux+=sx;b.uy+=sy;}
  }
}

function integrate(p,phase){
  for(const a of p){
    const dx=a.tx-a.x,dy=a.ty-a.y,d=length(dx,dy);
    a.remaining=d;
    // No speed rating exists in the cards. Approximate footwork with the
    // corresponding offensive/defensive skills and the player's current form.
    const fitness=clamp(a.energy/100,0,1);
    const mobility=clamp((a.card.handle+a.card.d[0])/200,.30,1);
    a.maxSpeed=(4.1+2.1*mobility)*(.61+.39*fitness)*Math.max(1,a.pace);
    a.acceleration=(5.4+4.3*mobility)*(.64+.36*fitness)*(a.burst?1.12:1);
    const speed=Math.min(a.maxSpeed*Math.min(a.pace,1),Math.sqrt(d*a.acceleration*1.45),d*4);
    const f=speed/Math.max(.001,d);
    a.ux=dx*f;a.uy=dy*f;
    a.planted=a.action==='screen'&&d<.40||a.action==='shoot';
  }
  avoid(p,phase);
  for(const a of p){
    const dvx=a.ux-a.vx,dvy=a.uy-a.vy;
    const factor=Math.min(1,a.acceleration*DT/Math.max(.001,length(dvx,dvy)));
    const vx=a.vx+dvx*factor,vy=a.vy+dvy*factor;
    const k=DT*Math.min(1,a.maxSpeed/Math.max(.001,length(vx,vy)));
    a.nx=clamp(a.x+vx*k,MARGIN,L-MARGIN);
    a.ny=clamp(a.y+vy*k,MARGIN,2*C-MARGIN);
  }
  // A second pass resolves bodies pushed together by a third player. Contact
  // can brake a runner, but cannot teleport either body beyond one step.
  for(let iteration=0;iteration<3;iteration++){
    let clear=true;
    for(let i=0;i<9;i++)for(let j=i+1;j<10;j++){
      const a=p[i],b=p[j],dx=b.nx-a.nx,dy=b.ny-a.ny;
      if(dx*dx+dy*dy>2.25)continue;
      const px=b.x-a.x,py=b.y-a.y,old=length(px,py);
      const crossed=old>0&&dx*px+dy*py<0&&Math.abs(dx*py-dy*px)<DIAMETER*old;
      if(!crossed&&dx*dx+dy*dy>=DIAMETER*DIAMETER)continue;
      clear=false;
      // A fast head-on pair must not exchange places between 100 ms samples.
      const d=crossed?(dx*px+dy*py)/old:length(dx,dy);
      const nx=crossed?px/old:d?dx/d:1,ny=crossed?py/old:d?dy/d:0;
      const share=a.planted&&!b.planted?.08:b.planted&&!a.planted?.92:.5;
      nudge(a,nx,ny,(d-DIAMETER)*share);
      nudge(b,nx,ny,(DIAMETER-d)*(1-share));
    }
    if(clear)break;
  }
}

function nudge(a,nx,ny,push){
  const dx=clamp(a.nx+nx*push,MARGIN,L-MARGIN)-a.x;
  const dy=clamp(a.ny+ny*push,MARGIN,2*C-MARGIN)-a.y;
  const k=Math.min(1,DT*a.maxSpeed/Math.max(.001,length(dx,dy)));
  a.nx=a.x+dx*k;a.ny=a.y+dy*k;
}

/** One synchronous 100 ms step. Indices in returned events always refer to
 * world.players; world.map alone uses five local defender slots. */
export function movePlayers(world,cards,size){
  const w=world,events=[],off=w.team*5,def=5-off;
  const reverse=w.phase==='freeThrow'&&w.ft?.team===1-w.team;
  const dir=reverse?-w.dir:w.dir;
  const attack=[off,off+1,off+2,off+3,off+4],defense=[def,def+1,def+2,def+3,def+4];
  const p=w.players.map((a,i)=>({id:a.id,slot:i%5,x:toX(a.x,dir),y:a.y,
    vx:a.vx*dir,vy:a.vy,energy:(a.energy+(w.form?.[i]??a.energy))/2,card:cards[i]}));
  const owner=w.ball.owner;
  const target=w.aim?{x:toX(w.aim.x,dir),y:w.aim.y}:null;
  let m=w.motion;
  if(!m||m.team!==w.team||m.dir!==dir||m.age>w.age||m.action!==w.action||
     w.phase==='initiate'&&(m.h!==w.handler||m.partner!==w.partner)){
    m=w.motion=setup(w,p,attack,cards);
  }
  m.age=w.age;
  w.helper=-1;w.helpTarget=-1;
  if(w.phase==='dead'){
    for(const a of p)aim(a,a.x,a.y,'idle',0);
    if(w.restart?.catch)aim(p[w.handler],toX(w.restart.catch.x,dir),w.restart.catch.y,'advance');
  }else if(w.phase==='freeThrow'){
    freeThrows(p,reverse?defense:attack,reverse?attack:defense,w.handler);
  }else if(w.phase==='shoot'&&owner<0){
    // Players can anticipate a carom at the rim, never its future location.
    reboundTargets(w,p,attack,defense,cards,rim);
    aim(p[w.handler],p[w.handler].x,p[w.handler].y,'shoot',0);
  }else if(w.phase==='rebound'){
    reboundTargets(w,p,attack,defense,cards,target);
  }else{
    if(w.phase==='initiate'&&m.seal===undefined){
      m.seal=chooseSeal(w,m,p,attack,cards,size);
      if(m.seal?.i===m.cutter)m.cutter=-1;
    }
    offense(w,m,p,attack,cards,owner,target,events);
    checkScreen(w,m,p,off,def,events);
    if(size&&w.switched&&w.action==='roll'&&!m.rollCall&&owner===m.h&&p[m.partner].action==='roll'){
      const i=m.partner,j=def+w.map[i-off];
      if(p[i].x>=22.86&&size(cards[i])-size(cards[j])>=1.3&&distance(p[i],p[j])<2){
        events.push({event:'postRequest',runner:i,defender:j});
        m.rollCall=true;
      }
    }
    defenseTargets(w,m,p,attack,defense,cards,owner,events);
    // Players must actually step clear of the lane. Traffic can delay them.
    for(const [i,n] of (w.paint??[]).entries())if(n>=19&&i!==owner){
      const a=p[i],sign=a.y<C?-1:1;
      if(a.x-22.86<2.44-Math.abs(a.y-C))aim(a,22.34,a.y,'clear');
      else aim(a,a.x,C+sign*2.97,'clear');
    }
  }
  for(const a of p)if((w.rallied?.includes(a.team)||w.playerBoost?.[a.id]>=w.tick)&&a.action!=='idle'&&a.action!=='shoot'){a.pace*=1.12;a.burst=true}
  integrate(p,w.phase);
  for(const [i,a] of p.entries()){
    const b=w.players[i];
    b.tx=toX(a.tx,dir);b.ty=a.ty;b.action=a.action;
    b.x=toX(a.nx,dir);b.y=a.ny;
    b.vx=(a.nx-a.x)*dir/DT;b.vy=(a.ny-a.y)/DT;
    const facing=a.action==='backdown'?Math.atan2(b.y-rim.y,b.x-toX(R,dir)):
      a.action==='seal'?Math.atan2(w.ball.y-b.y,w.ball.x-b.x):length(b.vx,b.vy)>.42?Math.atan2(b.vy,b.vx):
      Math.atan2(w.ball.y-b.y,w.ball.x-b.x);
    const delta=facing-(b.angle??0);
    const angle=(b.angle??0)+clamp(Math.atan2(Math.sin(delta),Math.cos(delta)),-.75,.75);
    b.angle=Math.atan2(Math.sin(angle),Math.cos(angle));
  }
  return events;
}
