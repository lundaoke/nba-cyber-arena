/** Gameplay awards and cross-game stamina are mode-layer calculations only. */
const num=x=>Number.isFinite(x)?x:0;
const impact=p=>num(p.pts)+.4*num(p.fgm)-.7*num(p.fga)-.4*(num(p.fta)-num(p.ftm))+
 .7*num(p.orb)+.3*num(p.drb)+num(p.stl)+.7*num(p.ast)+.7*num(p.blk)-.4*num(p.pf)-num(p.to);
const canonical=p=>p.canonicalId||p.id||p.n;
const publicImpact=(p,identity,side,seconds)=>({id:identity.id??identity.n,name:identity.name??identity.cn??identity.fullName??identity.n,
 canonicalId:canonical(identity),side,points:num(p.pts),rebounds:num(p.orb)+num(p.drb),assists:num(p.ast),steals:num(p.stl),blocks:num(p.blk),
 fgm:num(p.fgm),fga:num(p.fga),tpm:num(p.tpm),tpa:num(p.tpa),ftm:num(p.ftm),fta:num(p.fta),turnovers:num(p.to),fouls:num(p.pf),seconds:num(seconds)});
function scored(match,side){
 const r=match.result,roster=match.teams[side];
 return r.stats[side].map((p,i)=>{
  const identity=roster.find(c=>(c.id??c.n)===p.n)??roster[i]??{n:p.n};
  const seconds=r.seconds?.[side]?.[i]??0;
  return {card:publicImpact(p,identity,side,seconds),impact:impact(p)+(r.winner===side&&seconds>0?3:0)}
 }).filter(x=>x.card.seconds>0||x.card.points!==0||x.card.rebounds!==0||x.card.assists!==0||x.card.steals!==0||x.card.blocks!==0)
}
const compare=(a,b)=>b.impact-a.impact||b.card.points-a.card.points||b.card.assists-a.card.assists||a.card.id.localeCompare(b.card.id);
export function gameMvp(match){
 const winner=match.result.winner,eligible=winner===0||winner===1?scored(match,winner):[];
 return (eligible.length?eligible:[0,1].flatMap(t=>scored(match,t))).sort(compare)[0]?.card??null;
}
export function campaignMvp(matches,side=0){
 const totals=new Map();
 for(const m of matches)for(const x of scored(m,side)){
  const k=x.card.canonicalId;const old=totals.get(k);
  if(!old){totals.set(k,{card:{...x.card,games:1},impact:x.impact});continue}
  old.impact+=x.impact;old.card.games++;
  for(const f of ['points','rebounds','assists','steals','blocks','fgm','fga','tpm','tpa','ftm','fta','turnovers','fouls','seconds'])old.card[f]+=x.card[f]
 }
 return [...totals.values()].sort(compare)[0]?.card??null
}
/** Recent match minutes, not accumulated engine fatigue twice. Missing/bench games count as zero. */
export function openingEnergy(matches,player,side=0,rest=0,penaltyPerMinute=1.2){
 const weights=[.55,.30,.15],id=canonical(player);
 const load=matches.slice(-3).reverse().reduce((total,m,k)=>{
  const i=m.teams?.[side]?.findIndex(p=>canonical(p)===id)??-1;
  return total+(i>=0?num(m.result.seconds?.[side]?.[i])/60:0)*weights[k]
 },0);
 const recovery=Number.isFinite(player.recovery)?Math.min(100,Math.max(0,player.recovery)):75;
 const recoveryFactor=1-(recovery-75)*.006;
 return Math.round(Math.max(35,Math.min(100,100-Math.max(0,load-15)*penaltyPerMinute*recoveryFactor+rest)));
}
