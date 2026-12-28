// All probabilities are estimates. Each roll comes from the game's seeded stream.
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));

// Authority to change the call is separate from perception and decision quality.
export function readProfile(skill,forced=false){
  const clarity=1/(1+Math.exp(-(skill-83)/9));
  return {
    outlet:.30+.68*clarity-(forced?.16:0),
    third:.38+.60*clarity-(forced?.22:0),
    rescue:.04+.60*clarity,
    selectivity:1.15+1.30*clarity,
    notice:.85+1.55*clarity
  };
}

// Visible cues help even an ordinary handler. No future contest or shot roll is inspected.
export function lookWeight(weight,open,heavy,profile){
  return weight*Math.exp(profile.notice*(open-.45*heavy));
}

export function deliveryWindow(roll,{pass,handle},contest,screen,forced,trap,pairTiming=0){
  const timing=clamp(pairTiming,0,.035)+(pass-82)*.006+(handle-82)*.002+(screen?.055:0)-(forced?.12:0)-(trap?.06:0);
  const tight=clamp(.16+(contest-1)*.09-timing,.035,.55);
  const clear=clamp(.29-(contest-1)*.13+timing,.07,.65);
  return roll<tight?'tight':roll>1-clear?'clear':'normal';
}

export function windowRisk(risk,window){
  return clamp(risk*(window==='tight'?1.65:window==='clear'?.65:1),.003,.35);
}

// A late gather gives the defense more time. The passer cannot guarantee the catch.
export function gatherChance(receiver,k,energy,window){
  const control=.45*receiver.handle+.35*receiver.r[k]+.20*receiver.pass;
  const delay=window==='tight'?.17:window==='clear'?-.05:0;
  return clamp(.105+(85-control)*.005+(100-energy)*.0015+delay,.025,.48);
}

// First-line contests and secondary help are separate attempts with one credited block.
export function primaryBlock(shooter,defender,k,sub,contest,sizeGap,energy=100){
  const inside=k===0||k===3;
  const skill=inside?defender.d[2]:defender.d[0];
  const level=skill-(100-energy)*.17;
  const base=inside?.079+(level-80)*.0021:.019+(level-80)*.00045;
  const reach=clamp(1+sizeGap*.09-(shooter.r[k]-85)*.004,.62,1.38);
  const release=sub===0||sub===11?.59:sub===2?.84:k===3?.77:k===2?.46:1;
  const exposure=contest===0?(inside?.10:.08):contest===2?1.70:1;
  return clamp(base*reach*release*exposure,.001,inside?.25:.085);
}

export function rotationChance({response,inside,level,space,gather,edge,screen}){
  // A guard helping the roll cannot simultaneously close out to the corner.
  const shape=inside?
    {help:.18,drop:.14,zone23:.19,hedge:-.12,press:-.10,double:-.11}:
    {help:-.08,drop:-.06,zone23:-.08,under:-.08,press:-.07};
  return clamp((inside?.37:.18)+(shape[response]??0)+(level-82)*.004
    -(space-2)*.033+(gather?.25:0)-(screen?.045:0)-edge*.30,.015,.87);
}

export function blockOutcomes(primary,secondary){
  // Non-overlapping intervals: the defender at the ball gets the first chance.
  return {primary,total:primary+(1-primary)*secondary};
}

// The helper releases as the ball leaves. If late, another defender may
// cover the vacated spot. A slow gather gives both defenders more time.
export function recoverOutlet({route,gather,forced,window,edge,space,helperSkill,rotationSkill}){
  const flight={'空切接球':-.10,'顺下接球':-.08,'内线直传':-.06,'低位喂球':.04,
    '分球外线':.06,'外线转移':.04,'外接突破':.09,'手递手':-.10,'中距离接应':.01}[route]??0;
  const time=flight+(gather?.23:0)+(window==='tight'?.05:window==='clear'?-.04:0)
    -(forced?.08:0)-edge*.18;
  return {
    returnP:clamp(.18+time+(helperSkill-80)*.005,.01,.85),
    rotateP:clamp(.34+time+(rotationSkill-80)*.006-(space-2)*.045,.02,.91)
  };
}

// The original assignment no longer sets the final contest on a kick-out.
// Use the defender who actually closed out and the receiver's release time.
export function closeoutContest({rating,energy,sizeGap,gather,screen,edge},roll){
  const strong=clamp(.20+(rating-80)*.008-(100-energy)*.002+sizeGap*.028
    +(gather?.21:0)-(screen?.055:0)-edge*.12,.035,.76);
  return roll<strong?2:1;
}
