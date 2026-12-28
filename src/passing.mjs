// A route describes where the receiver gets the ball, not just where the shot ends.
// The constants are game estimates, not measured NBA tracking data.
const loss = {
  '顺下接球': .053, '空切接球': .047, '内线直传': .064, '低位喂球': .069,
  '手递手': .020, '中距离接应': .032, '分球外线': .041, '外线转移': .028, '外接突破': .028
};
const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
export function passRoute(k,action,isPartner,role,escape=false){
  if(k===3)return '低位喂球';
  if(!escape&&action==='handoff'&&isPartner)return '手递手';
  if(k===0){
    if(!escape&&action==='roll'&&isPartner)return '顺下接球';
    if(role==='cutter'||action==='offball'&&isPartner||action==='transition')return '空切接球';
    if(role==='spacer'||action==='pop'&&isPartner)return '外接突破';
    return '内线直传';
  }
  if(k===1)return '中距离接应';
  return escape||['roll','post','isolation'].includes(action)?'分球外线':'外线转移';
}

export function passLoss(route,passer,defender,{contest,response,space,energy,forced,escape=false,released=false}){
  const inside=['顺下接球','空切接球','内线直传','低位喂球'].includes(route);
  const pressure=(defender.d[3]-83)*.00065;
  const handling=(86-passer.pass)*.0011+(100-energy)*.00025;
  const traffic=inside ? (2-space)*.004+(response==='help'?.016:response==='drop'?.010:response==='zone23'?.024:0)
                       : response==='help'&&route==='分球外线'?-.005:0;
  const trap=escape?Math.max(0,.028+(85-passer.handle)*.001+(85-passer.pass)*.001-(released?.012:0)):0;
  return clamp(loss[route]+handling+pressure+traffic+trap+[-.011,0,.019][contest]+(forced?.012:0),.005,.22);
}

// One committed helper leaves one specific matchup. Use the current defensive map.
export function doubleTeam(attack,defense,offenseFive,defenseFive,map,target){
  let best=null;
  for(let slot=0;slot<5;slot++){
    const i=offenseFive[slot],j=defenseFive[map[slot]];
    if(i===target)continue;
    const a=attack[i],b=defense[j];
    const value=.55*b.d[3]+.25*b.d[0]+.20*b.d[2]-.40*a.r[2]-.10*a.w[2];
    if(!best||value>best.value)best={value,helper:j,leftOpen:i,target};
  }
  return best;
}

// Direct scoring only. A miss with an offensive rebound starts another decision.
export function directReturn(points,prob,blockP,foulProb,ft,risk,offensive,contactProb){
  const clean=points*prob*(1-blockP);
  const foul=contactProb*(points+ft)+(1-contactProb)*points*ft;
  return (1-risk)*((1-foulProb-offensive)*clean+foulProb*foul);
}
