// Pre-game recruitment only. Compare the usable rotation before and after
// each legal transaction. Neither the cards nor the lineup are modified.
import {positionFit,primaryPosition} from './positions.mjs';
const positions=['控卫','分卫','小前锋','大前锋','中锋'];
const shooting=p=>Math.min(p.r[2],55+p.w[2]*1.6);
const post=p=>Math.min(p.r[3],62+p.w[3]*1.6);
const skills=[
  ['组织传球',2,p=>.65*p.pass+.35*p.handle],
  ['外线投射',3,shooting],
  ['篮下终结',2,p=>p.r[0]],
  ['低位进攻',2,post],
  ['外线防守',3,p=>.65*p.d[0]+.35*p.d[3]],
  ['护筐',2,p=>p.d[2]],
  ['篮板',3,p=>p.reb]
];
const person=p=>p.canonicalId||p.n;
const top=values=>values.sort((a,b)=>b-a);
// A reserve can strengthen a specific rotation even if another position
// already has the best specialist on the team.
const slotSkill=[
  p=>(p.pass+p.handle+p.d[0])/3,
  p=>(Math.max(p.r[1],shooting(p))+p.handle+p.d[0])/3,
  p=>(Math.max(p.r[0],shooting(p))+p.d[0]+p.reb)/3,
  p=>(Math.max(shooting(p),post(p))+p.d[1]+p.reb)/3,
  p=>(p.r[0]+p.d[2]+p.reb)/3
];
// A weak rotation gets more benefit from reaching a dependable level than
// an already deep one gets from adding a fourth specialist.
const utility=v=>v<88?v:88+(v-88)*.45;
function profile(team){
  return {
    depth:positions.map((_,k)=>top(team.filter(p=>p.pos.includes(k))
      .map(p=>slotSkill[k](p)-20*(1-positionFit(p,k)))).slice(0,2)),
    skills:skills.map(([,count,measure])=>top(team.map(measure)).slice(0,count))
  };
}

function improvement(before,after){
  let score=0,best=0,reason='',focus='';
  function add(delta,key,why){
    score+=delta;
    if(delta>best){best=delta;focus=key;reason=why;}
  }
  for(const [i,name] of positions.entries()){
    const old=before.depth[i],now=after.depth[i];
    const value=list=>(list.length===0?0:list.length===1?36:48)+
      list.reduce((sum,x)=>sum+(x-80)*.24,0);
    const reason=old.length===0?'目前无人能打'+name+'，可填补这一位置。':
      now.length>old.length?'目前仅一人能打'+name+'，可增加轮换。':'可提高'+name+'位置的轮换实力。';
    add(value(now)-value(old),name,reason);
  }
  for(const [i,[name,count]] of skills.entries()){
    const old=before.skills[i],now=after.skills[i];
    const delta=now.reduce((sum,x,k)=>sum+utility(x)-utility(old[k]??0),0)/count;
    const label=now[0]>old[0]?'可提高全队的'+name+'上限。':'可补强轮换阵容的'+name+'。';
    add(delta,name,label);
  }
  return {score,reason,focus};
}

/** coverage counts distinct players who can fill the five positions together. */
export function recruitEvaluator({roster,limit,protectedIds=[],temporaryIds=[],coverage}){
  const before=profile(roster),filled=coverage(roster);
  const removable=roster.filter(p=>!protectedIds.includes(p.n)).sort((a,b)=>
    Number(temporaryIds.includes(b.n))-Number(temporaryIds.includes(a.n))||
    (a.valueScore??0)-(b.valueScore??0));
  const releases=roster.length<limit?[null]:removable;
  const options=releases.map(out=>({out,kept:roster.filter(p=>p!==out)}));
  return candidate=>{
    let best=null;
    for(const {out,kept} of options){
      const next=[...kept,candidate];
      const delta=improvement(before,profile(next));
      const slots=coverage(next)-filled;
      const score=delta.score+slots*60;
      // Ties retain the first option: temporary, then lower-value players.
      if(best&&score<=best.score)continue;
      const reason=slots<0||score<=0?'可作为'+positions[primaryPosition(candidate)]+'轮换备选，需权衡换人损失。':
        delta.reason||'可让更多位置由不同球员同时担任。';
      best={score,slots,focus:delta.focus||positions[primaryPosition(candidate)],reason,replaceId:out?.n??null};
    }
    return best;
  };
}

// Use the campaign's existing seeded weighted draw inside a shortlist.
// Already displayed cards matter when refreshing one slot.
export function recommendRecruits({pool,count,retained=[],evaluate,weight,draw,avoidStars=false}){
  const taken=new Set(retained.map(person));
  const star=p=>p.valueScore>=6;
  let hasStar=retained.some(star);
  const focuses=new Set(retained.map(p=>evaluate(p)?.focus));
  const ranked=pool.map(card=>({card,fit:evaluate(card)})).filter(x=>x.fit);
  const offers=[];
  while(offers.length<count){
    let choices=ranked.filter(x=>!taken.has(person(x.card)));
    if(!choices.length)throw Object.assign(Error('合法补强候选不足，未消耗卡片'),{status:409});
    const nonStars=choices.filter(x=>!star(x.card));
    if((hasStar||avoidStars)&&nonStars.length)choices=nonStars;
    const upgrades=choices.filter(x=>x.fit.slots>=0&&x.fit.score>0);
    const safe=choices.filter(x=>x.fit.slots>=0);
    choices=upgrades.length?upgrades:safe.length?safe:choices;
    const scored=choices.map(x=>({...x,rank:Math.max(.1,1+x.fit.score)*
      (focuses.has(x.fit.focus)?.72:1)*Math.sqrt(weight(x.card))})).sort((a,b)=>b.rank-a.rank);
    const shortlist=scored.slice(0,8).filter(x=>x.rank>=scored[0].rank*.75);
    const {card,fit}=draw(shortlist,x=>x.rank);
    offers.push(card.n);
    taken.add(person(card));
    focuses.add(fit.focus);
    hasStar||=star(card);
  }
  return offers;
}
