// A position-neutral, estimated tactical authority, separate from pass execution.
const LEVELS=Object.freeze([
  Object.freeze({id:'executor',label:'执行者',maxPlays:0,description:'执行教练安排；仍能读取空位和传球。'}),
  Object.freeze({id:'organizer',label:'组织者',maxPlays:2,description:'在两套授权战术中识别明显机会，优先遵循教练意图。'}),
  Object.freeze({id:'master',label:'战术大师',maxPlays:3,description:'在三套授权战术内读取错位、协防和体力，适时调整。'}),
  Object.freeze({id:'commander',label:'球场指挥官',maxPlays:4,description:'在四套授权战术内综合阅读防守、错位及时间压力。'})
]);
const SET_PLAYS=new Set(['roll','pop','handoff','offball','post','isolation']);
export function courtBrain(player){
  const {pass,handle}=player??{};
  if(!Number.isFinite(pass)||!Number.isFinite(handle))return LEVELS[0];
  // Integer-scaled arithmetic avoids floating-point threshold surprises.
  const skill=7*pass+3*handle;
  return LEVELS[pass>=97&&skill>=960?3:pass>=86&&skill>=890?2:pass>=78&&skill>=800?1:0];
}
export function canCallPlays(player){return courtBrain(player).maxPlays>=2}

// Backcourt convention is a fallback. Once an on-court initiator has
// been named, use duties independently of slots and defensive assignments.
export function initiationWeight(a,plan,slot,form,designated,simulation){
 const first=plan.handler===a.n,second=plan.secondary===a.n;
 const order=plan.playerTactics?.[a.n],classic=simulation==='classic';
 const priority=classic&&first&&order?.usage==='high'?1.6:order?.usage==='low'?.6:1;
 const organize=order?.role==='organize'&&(classic||!designated);
 const fallback=slot===0?2.2:slot===1?1.1:.72;
 // Spatial transfers the two bring-up duties once. Classic already
 // gives the initiator additional usage and organizational preferences.
 // A receiver assigned to screen, post or spot up cannot fill that
 // route if he also brings the ball up. Prefer a designated initiator
 // on a restart, while leaving alternatives for pressure and fatigue.
 const receiver=['post','spacer','roller','cutter'].includes(order?.role);
 const duty=designated&&!classic?(first?2.2:second&&!receiver?1.1:receiver?.36:.72):
   (designated?1:fallback)*(first?1.6:second?1.24:1);
 return Math.pow((a.pass*.48+a.handle*.52)/80,6)*duty*
   (organize?1.35:1)*(.5+form/200)*priority*(1+.14*((order?.attackPoints??5)-5));
}
export function validPlaybook(player,book){
  return Array.isArray(book)&&book.length>=2&&book.length<=courtBrain(player).maxPlays&&
    new Set(book).size===book.length&&Array.from(book).every(a=>SET_PLAYS.has(a));
}
export function authorizedBook(player,book){
  return [...new Set(book)].filter(a=>SET_PLAYS.has(a)).slice(0,courtBrain(player).maxPlays);
}

// Rank permitted actions using the live five and current assignments. No rolls,
// exact shot probabilities, future events or scores enter the ranking.
export function callPlay({book,attack,defense,active,opposing,energy,map,hi,scheme,emphasis,focus,playerTactics,forced,pressure=[]}){
  const h=attack[hi],defender=slot=>defense[opposing[map[slot]]];
  if(!validPlaybook(h,book))return undefined;
  const brain=courtBrain(h),tier=brain.maxPlays;
  const onBall=defender(active.indexOf(hi));
  // Lower tiers read coarse, visible matchup differences. Elite callers retain
  // finer distinctions, but no tier sees future contest/shot RNG.
  const coarse=(v,step)=>Math.round(v/step)*step;
  const readDef=v=>tier===4?v:coarse(v,tier===3?5:10);
  const readEnergy=v=>tier===4?v:coarse(v,tier===3?5:10);
  const baseline=book.includes(focus)?focus:book[0];
  const adjustments={
    drop:{pop:10,handoff:4},under:{pop:6,offball:8},help:{offball:8,pop:5},
    hedge:{roll:10,pop:5},press:{handoff:9,roll:4},double:{handoff:8,offball:8},
    zone23:{pop:8,offball:9,post:-7,roll:-6}
  }[scheme]??{};
  const reasons={roll:'找顺下队友攻筐',pop:'外弹拉开防线',handoff:'手递手转移球权',
    offball:'给外线队友做无球掩护',post:'利用低位对位',isolation:'利用持球对位'};
  const cue={drop:'对手沉退',under:'防守绕下',help:'对手收缩协防',hedge:'对手延误持球人',
    press:'对手紧逼',double:'两人包夹',zone23:'对手联防'};
  let best,preferred;
  for(const action of book){
    for(const [slot,i] of active.entries()){
      if((action==='isolation')!==(i===hi))continue;
      const a=attack[i],b=defender(slot);
      const switching=scheme==='switchAll'||scheme==='switch'&&action!=='offball';
      const cover=switching&&['roll','pop','handoff'].includes(action)?onBall:b;
      const strength={
        roll:a.r[0]-.50*readDef(cover.d[2])+a.w[0]*.10,
        pop:a.r[2]-.50*readDef(cover.d[0])+a.w[2]*.10,
        handoff:(a.r[2]+a.handle)*.50-.50*readDef(cover.d[0])+a.w[2]*.10,
        offball:a.r[2]-.50*readDef(b.d[0])+a.w[2]*.10,
        post:a.r[3]-.50*readDef(b.d[1])+a.w[3]*.10,
        isolation:(h.r[0]+h.r[1]+h.handle)/3-.50*readDef(onBall.d[0])
      }[action];
      const priority=emphasis==='rim'&&action==='roll'||emphasis==='post'&&action==='post'||
        emphasis==='perimeter'&&['pop','handoff','offball'].includes(action);
      const cueWeight=tier===4?1:tier===3?.85:.60;
      // Respect the roles the coach actually assigned, even when a
      // playmaker selects a partner instead of the weighted default.
      const order=playerTactics?.[a.n];
      const fits=order&&order.role===({post:'post',roll:'roller',pop:'spacer',offball:'cutter'})[action];
      const preference=(fits?4:0)+(order?.usage==='high'?2:order?.usage==='low'?-3:0);
      // A read applies to the route the defense actually took away. A
      // denied shooter remains a viable screener, roller or open receiver.
      const denied=pressure.filter(r=>r.target===a.n&&r.route===(['pop','offball','handoff'].includes(action)?'wing':action)).length;
      const resistance=denied>=2?cueWeight*(8+4*(denied-2)):0;
      const score=strength+preference+2*((order?.finish??3)-3)+.85*((order?.attackPoints??5)-5)+(adjustments[action]??0)*cueWeight+(priority?4:0)+(focus===action?3:0)-resistance
        -(100-readEnergy(energy[i]))*.20+(forced&&['handoff','isolation'].includes(action)?6*cueWeight:0);
      const candidate={action,score,partner:i===hi?null:i,level:brain.id,resistance,
        reason:(adjustments[action]>0?cue[scheme]+'，':'结合场上对位，')+reasons[action]};
      if(!best||score>best.score)best=candidate;
      if(action===baseline&&(!preferred||score>preferred.score))preferred=candidate;
    }
  }
  // The coach's preferred authorized action wins marginal reads. Fatigue and
  // late-clock pressure make lower tiers less willing to improvise.
  const margin=tier===4?0:(tier===3?2:6)+(100-energy[hi])*.03+(forced?(tier===3?1:3):0);
  if(preferred&&best&&best.action!==baseline&&best.score-preferred.score<=margin)
    best={...preferred,reason:'优势不明显，延续授权主战术：'+reasons[preferred.action]};
  else if(best&&best.action!==baseline&&preferred?.resistance>0)
    best.reason='主路线连续受阻，'+reasons[best.action];
  if(best)delete best.resistance;
  return best;
}
