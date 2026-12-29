// Estimated team-level effects, not tracking data. No RNG here: the engine
// draws for a rebound first, then for a break only if possession changes.
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));

// Misses per team-game. Interpolate missing seasons only inside the
// pre-line era. See docs/PEAK_REFERENCE.md for sources and limitations.
const misses=[[1951,53.8],[1957,58.7],[1962,61.8],[1967,57.6],[1972,52.1],[1979,47.2]];
export function reboundOpportunity(card){
  const end=card.yearEnd;
  if(card.custom||card.eraFixed||!Number.isInteger(end)||end<1947||end>=1980)return 1;
  const j=misses.findIndex(([year])=>year>=end);
  if(j===0)return 46.7/misses[0][1];
  const [x,a]=misses[j-1],[y,b]=misses[j];
  return 46.7/(a+(b-a)*(end-x)/(y-x));
}

export function reboundChance({own,other,crash,lastFT=false,three=false,zone=false}){
  const gap=(own-other)*.0055;
  const commitment=crash==='crash' ? 1 : crash==='retreat' ? -1 : 0;
  // Lane positions after a free throw limit extra crashers. Neither the
  // original shot distance nor a previous zone applies to a missed last FT.
  if(lastFT)return clamp(.12+.5*gap+.01*commitment,.05,.24);
  // A longer carom is less sensitive to the battle for position inside.
  const chance=three ? .255+.8*gap+.025*commitment : .24+gap+.035*commitment;
  return clamp(chance+(zone ? .03 : 0),.08,.48);
}

// Disorder in the recovering defense, conditional on a break off a defensive
// rebound. This is a positioning factor, not a shooting percentage.
export function transitionEdge({crash,lastFT=false,three=false}){
  const edge=crash==='crash' ? .85 : crash==='retreat' ? .05 : .30;
  return lastFT ? edge*.25 : edge+(three ? .12 : 0);
}

export function transitionChance({source,pace=0,press=false,crash,lastFT=false,three=false}){
  // Only the losing team's actual rebounding commitment travels with a miss.
  // A steal or an inbound against a press has no missed-shot context.
  const tempo=.055*clamp(pace,-1,1);
  const pressBreak=press ? .09 : 0;
  if(source==='steal')return .41+tempo+pressBreak;
  if(source!=='drb')return press&&(source==='made'||source==='dead') ? pressBreak+tempo : 0;
  const edge=transitionEdge({crash,lastFT,three});
  return .07+.30*edge+(lastFT ? .5*tempo : tempo)+pressBreak;
}
