// Eligibility is position- and name-independent. Custom players use the same test.
export function canCallPlays(player){
  return player.pass>=94&&player.pass*.7+player.handle*.3>=91;
}

// Rank permitted actions using the live five and current assignments. No rolls,
// exact shot probabilities, future events or scores enter the ranking.
export function callPlay({book,attack,defense,active,opposing,energy,map,hi,scheme,emphasis,focus,forced}){
  const h=attack[hi],defender=slot=>defense[opposing[map[slot]]];
  const onBall=defender(active.indexOf(hi));
  const adjustments={
    drop:{pop:10,handoff:4},under:{pop:6,offball:8},help:{offball:8,pop:5},
    hedge:{roll:10,pop:5},press:{handoff:9,roll:4},double:{handoff:8,offball:8},
    zone23:{pop:8,offball:9,post:-7,roll:-6}
  }[scheme]??{};
  const reasons={roll:'找顺下队友攻筐',pop:'外弹拉开防线',handoff:'手递手转移球权',
    offball:'给外线队友做无球掩护',post:'利用低位对位',isolation:'利用持球对位'};
  const cue={drop:'对手沉退',under:'防守绕下',help:'对手收缩协防',hedge:'对手延误持球人',
    press:'对手紧逼',double:'两人包夹',zone23:'对手联防'};
  let best;
  for(const action of book){
    for(const [slot,i] of active.entries()){
      if((action==='isolation')!==(i===hi))continue;
      const a=attack[i],b=defender(slot);
      const switching=scheme==='switchAll'||scheme==='switch'&&action!=='offball';
      const cover=switching&&['roll','pop','handoff'].includes(action)?onBall:b;
      const strength={
        roll:a.r[0]-.50*cover.d[2]+a.w[0]*.10,
        pop:a.r[2]-.50*cover.d[0]+a.w[2]*.10,
        handoff:(a.r[2]+a.handle)*.50-.50*cover.d[0]+a.w[2]*.10,
        offball:a.r[2]-.50*b.d[0]+a.w[2]*.10,
        post:a.r[3]-.50*b.d[1]+a.w[3]*.10,
        isolation:(h.r[0]+h.r[1]+h.handle)/3-.50*onBall.d[0]
      }[action];
      const priority=emphasis==='rim'&&action==='roll'||emphasis==='post'&&action==='post'||
        emphasis==='perimeter'&&['pop','handoff','offball'].includes(action);
      const score=strength+(adjustments[action]??0)+(priority?4:0)+(focus===action?3:0)
        -(100-energy[i])*.20+(forced&&['handoff','isolation'].includes(action)?6:0);
      if(!best||score>best.score)best={action,score,partner:i===hi?null:i,
        reason:(adjustments[action]>0?cue[scheme]+'，':'结合场上对位，')+reasons[action]};
    }
  }
  return best;
}
