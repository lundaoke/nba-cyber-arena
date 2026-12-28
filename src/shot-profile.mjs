// Game estimates for relative shot selection only. The card's w[2] already
// includes the player's habits and, on older cards, conservative projections.
const specialists=new Set(['shooter','range','stretch']);
const unit=x=>Math.min(1,Math.max(0,x));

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
