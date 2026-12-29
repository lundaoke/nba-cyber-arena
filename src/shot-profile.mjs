// Game estimates for relative shot selection only. The card's w[2] already
// includes the player's habits and, on older cards, conservative projections.
const specialists=new Set(['shooter','range','stretch']);
const unit=x=>Math.min(1,Math.max(0,x));

// With no line or very little evidence of a big shooting threes, infer
// transferable touch. This is a conservative estimate, not a box score.
export function projectedShooter(p){
 const end=p?.yearEnd;
 if(!Number.isInteger(end)||end<1947||p.custom||p.eraFixed||p.projectedRange||!p.r||!p.w||
    !Number.isFinite(p.ft)||!Number.isFinite(p.r[1]))return p;
 // Hybrid wings (including PF/SF in either order) keep their existing
 // projection. Never infer role just from the first listed position.
 const frontcourt=p.pos?.includes(3)||p.pos?.includes(4);
 const interior=frontcourt&&p.pos.every(slot=>slot===3||slot===4);
 if(frontcourt&&!interior)return p;
 const missing=end<1980;
 const oldBig=end<2010&&interior;
 const scarce=oldBig&&p.w[2]<12;
 if(!missing&&!scarce)return p;
 const touch=.62*p.ft*100+.38*p.r[1];
 const estimate=Math.min(89,Math.max(20,64+(touch-74)*1.47));
 const weight=missing?1:1-p.w[2]/12;
 const three=Math.round(p.r[2]+weight*Math.max(0,estimate-p.r[2]));
 const confidence=unit((p.ft-.70)/.15)*unit((three-65)/16);
 const shift=oldBig?Math.min(Math.floor(p.w[1]*.35),Math.max(0,Math.round(10*confidence)-p.w[2])):0;
 if(p.r[2]>=three&&!shift)return p;
 return {...p,r:[p.r[0],p.r[1],three,p.r[3]],
   w:[p.w[0],p.w[1]-shift,p.w[2]+shift,p.w[3]],projectedRange:true,
   ratingNotice:[p.ratingNotice,'远投按赛季、罚球和中投估计'].filter(Boolean).join(' · ')};
}

// An explicit perimeter assignment can move more of the remaining
// midrange usage beyond the line, without increasing total shot weight.
export function plannedWeights(a,plan,action){
 const weights=a.w;
 if(!a.projectedRange||a.r[2]<72||!(action==='pop'||plan?.playerTactics?.[a.n]?.role==='spacer'||
     plan?.emphasis==='perimeter'))return weights;
 const shifted=Math.min(weights[1]*.32,10*unit((a.r[2]-70)/16));
 return [weights[0],weights[1]-shifted,weights[2]+shifted,weights[3]];
}

/** Multiply w[2] once, then renormalize all four weights for that player. */
export function threePointWeight(player){
  const {w,r,yearEnd,yearStart,custom,profile}=player;
  if(!w[2])return 0;
  const end=Number.isInteger(yearEnd)?yearEnd:
    Number.isInteger(yearStart)&&yearStart>0?yearStart+1:null;
  // A custom card's season is user supplied. Its preferences already shape w.
  if(custom||!end||!Number.isFinite(r?.[2]))return 1;

  // Interpolate by representative season, with 2010 neutral. No hard cutoff
  // at the introduction of the three-point line or at a decade boundary.
  // The modern upper bound approximates the change in league 3PA odds from
  // 2010-11 to 2024-25. Only high-volume specialists approach that bound.
  const logOdds=end<2010?-.82*unit((2010-end)/23):.92*unit((end-2010)/15);
  const share=w[2]/(w[0]+w[1]+w[2]+w[3]);
  // Fade the adjustment for occasional shooters. Above a common wing share
  // the existing tendency, not an ever-larger bonus, distinguishes volume.
  const usage=unit(share/.24);
  const shooting=.70*unit((r[2]-60)/35)+.30*Number(specialists.has(profile?.role));
  // Specialists retain more of their historical volume and take more of the
  // modern opportunities. This multiplier never changes conversion or skill.
  return Math.exp(logOdds*usage*(logOdds<0?1-.30*shooting:.30+.70*shooting));
}
