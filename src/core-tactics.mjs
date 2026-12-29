// Coach decisions use only the last public possessions and the players
// available now. No extra match state, future rolls or player-name rules.
const id=p=>p.n??p.id;
const outside=p=>p.r[2]>=82&&p.w[2]>=15;
export const postOption=p=>p.r[3]>=85&&p.w[3]>=16&&
  (p.pos.some(k=>k>=3)||p.w[3]>=25);

// Count a sequence once, even if several reads, a rebound and another shot
// occur in it. A request is not a touch, and an outlet is not a completion.
function observation(events,n){
  let requested=false,fronted=false,touched=false,stopped=false,help=false,openThree=false;
  let waitingForEntry=false,outlet=null,created=false,clean=false,denied=false;
  for(const e of events){
    const self=e.p===n,recipient=e.receiver??e.to;
    if(e.event==='postRequest'&&self)requested=true;
    if(e.event==='front'&&e.target===n)fronted=true;
    if((e.event==='double'||e.event==='help')&&self)help=true;
    if(e.event==='shot'&&e.type==='三分'&&e.contest==='空位'&&
       ['zone23','double','help'].includes(e.response))openThree=true;
    if(e.event==='sealRead'&&recipient===n){
      requested=true;
      if(e.fronted)fronted=true;
    }
    if(e.event==='pass'&&recipient===n){
      waitingForEntry=requested||fronted||e.passRoute==='低位喂球'||e.fronted;
      if(e.fronted)fronted=true;
    }
    if(e.event==='catch'){
      if(self&&(waitingForEntry||e.receivedAs==='post'||e.receivedAs==='seal'||e.coverage)){
        touched=true;waitingForEntry=false;
      }
      if(outlet&&e.p===outlet&&e.from===n)created=true;
      outlet=null;
    }
    if(self&&['insideRead','postMove','postOutlet'].includes(e.event)){
      touched=true;
      if(e.coverage==='double'||e.coverage==='help')help=true;
      if(e.event==='postOutlet')outlet=recipient;
    }
    // Classic records the completed entry on the eventual shot or turnover.
    if(e.entryHandler&&e.doubleTarget===n&&e.entryRoute==='低位喂球'){
      touched=true;help=true;
      if(e.event==='shot'&&e.handler===n&&e.receiver&&e.receiver!==n)created=true;
    }
    if(e.event==='to'||e.event==='violation'||e.event==='offfoul'){
      if(e.event==='to'&&(waitingForEntry||recipient===n&&e.passRoute==='低位喂球'))denied=true;
      if(self&&touched)stopped=true;
      outlet=null;
    }
    if(self&&e.event==='shot'&&(e.type==='低位'||touched)){
      touched=true;
      if(e.foul||!e.block&&['空位','轻扰'].includes(e.contest))clean=true;
      else if(e.block||e.contest==='强扰')stopped=true;
    }
  }
  if(created)return 'outlet';
  if(clean)return 'clean';
  if(openThree)return 'openThree';
  if(!touched&&(fronted||denied))return 'denied';
  if(stopped||help&&touched)return 'pressure';
}

function recentPaint(view,n,opponents){
  const counts={denied:0,pressure:0,clean:0,outlet:0,openThree:0};
  for(const h of (view.recent??[]).slice(-8)){
    if(h.team!==view.side||h.event==='timeout'||!h.events?.length)continue;
    if(h.lineup&&(!h.lineup[view.side].includes(n)||
       h.lineup[1-view.side].filter(x=>opponents.has(x)).length<3))continue;
    const key=observation(h.events,n);
    if(key)counts[key]++;
  }
  return counts;
}

// Rank credible targets against the likely defender in their current slot.
// A lone center with little scoring touch cannot inherit a back-to-basket game
// just because he is tall or happens to be the team's leading rebounder.
export function interiorPlan(plan,view,line,leaders){
  const opp=view.opponentRoster;
  const five=(view.lineups?.[1-view.side]??opp.slice(0,5).map(id)).map(n=>opp.find(p=>id(p)===n)).filter(Boolean);
  const defenders=new Set(five.map(id));
  const targets=line.filter(postOption).map(p=>{
    const slot=plan.lineup.indexOf(id(p)),def=five[slot];
    const energy=view.ownEnergy[view.ownRoster.indexOf(p)]??100;
    const edge=p.r[3]-(def?.d[1]??85);
    const primary=leaders.includes(p);
    const score=p.r[3]+.2*Math.min(p.w[3],45)+.4*edge+.12*(energy-80)+(primary?10:0);
    return {p,primary,edge,score};
  }).sort((a,b)=>b.score-a.score);
  if(!targets.length)return null;
  const {p,primary,edge}=targets[0],n=id(p);
  const others=line.filter(x=>x!==p);
  const shooters=others.filter(outside).sort((a,b)=>b.r[2]-a.r[2]);
  const feeder=others.filter(x=>x.pass>=76).sort((a,b)=>
    (.7*b.pass+.3*b.handle)-(.7*a.pass+.3*a.handle))[0];
  if(!feeder)return null;
  const space=shooters.length>=2;
  const strongPaint=five.filter(x=>x.d[1]>=85&&x.d[2]>=85).length>=2;
  const style=plan.emphasis==='post'||plan.playFocus==='post'?1:plan.emphasis==='perimeter'?-1:0;
  const inside=p.r[3]>=90&&p.w[3]>=22;
  const wingCore=leaders.some(x=>x!==p&&outside(x));
  const evidence=recentPaint(view,n,defenders);
  const positive=evidence.clean+evidence.outlet,negative=evidence.denied+evidence.pressure;
  // The minimum is two distinct supporting possessions. No single miss,
  // successful pass or denial can turn the coach's prior plan around.
  const working=positive>=2&&positive>negative;
  const blocked=negative>=2&&negative>positive;
  const post={focus:'post',emphasis:'post',role:'post'};
  const screen={focus:'roll',emphasis:'rim',role:'roller'};
  const motion={focus:'offball',emphasis:'perimeter',role:'post'};
  const call=(set,why)=>({...set,target:p,feeder,shooters,why});
  // A high-usage shooter can create a better second option by drawing
  // coverage. Count actual pressure on separate possessions, not misses.
  if(wingCore&&!primary&&inside&&!blocked){
    const wings=new Set(leaders.filter(outside).map(id));
    const coldLane=(view.recent??[]).filter(h=>{
      if(h.team!==view.side||!h.events||h.lineup&&(!h.lineup[view.side].includes(n)||
         h.lineup[1-view.side].filter(x=>defenders.has(x)).length<3))return false;
      return h.events.some(e=>wings.has(e.p)&&(e.event==='double'||
       e.event==='shot'&&e.type==='三分'&&['轻扰','强扰'].includes(e.contest))||
       e.event==='pass'&&wings.has(e.receiver)&&e.passWindow==='tight');
    }).length;
    if(coldLane>=2)return call(style>0&&edge>=0?post:screen,'外线核心连续被紧盯，利用牵制寻找内线接应');
  }
  if(working)return call(post,evidence.outlet?'内线分球找到接应，继续低位策应':'低位连续获得机会，继续攻坚');
  if(space&&evidence.openThree>=2&&evidence.openThree>positive)
    return call(motion,'对手收缩，利用已经出现的外线空位');
  if(blocked){
    if(space&&(evidence.pressure>=2||wingCore))return call(motion,'内线连续受阻，改用无球掩护拉开空间');
    return call(screen,'低位连续受阻，改用挡拆顺下接球');
  }
  if(!primary){
    // A perimeter core keeps the ball. The team's big can still be a
    // screening partner without displacing the selected star as a scorer.
    if(inside&&(edge>=5||style>0)&&!strongPaint)return call(screen,'外线核心带动内线顺下');
    return null;
  }
  if((!space&&(strongPaint||edge<0))||edge< -8)return call(screen,'禁区拥挤，先用挡拆牵动防守');
  if(wingCore&&style<0&&edge<5)return call(motion,'延续外线配合，保留低位接应');
  if(inside||edge>=4||style>0)return call(post,space?'射手拉开，核心低位接球':'核心低位攻坚，队友接应');
  return call(screen,'以核心顺下联系内外线');
}
