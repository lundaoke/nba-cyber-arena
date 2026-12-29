// Career-only values. Dates are season END years. Contract amounts are
// hypothetical nominal USD millions; coach budgets are separate game points.

const rookie={rim:89,mid:68,three:64,post:56,pass:87,handle:84,perimeter:77,rimDefense:68,reb:75,stam:92,recovery:90};
const names={rim:'篮下',mid:'中投',three:'三分',post:'背身',pass:'传球',handle:'控球',perimeter:'外防',
  rimDefense:'护筐',reb:'篮板',stam:'耐力',recovery:'恢复'};
const clamp=(x,min=0,max=100)=>Math.min(max,Math.max(min,x));
const money=x=>Math.round(x*100)/100;
const requireState=(ok,message)=>{if(!ok)throw Object.assign(Error(message),{status:409});};
const season=y=>requireState(Number.isInteger(y)&&y>=2004&&y<=2026,'赛季结束年须在 2004–2026 之间');
const ageAt=y=>y-1985; // December 1984 birthday, age during the second half of the season.

// Historical base salary scale by season. Never infer actual offers from a
// simulation, or grant an unchosen deal based on the player's later success.
const reference=[4.02,4.32,4.62,5.83,13.04,14.41,15.78,14.50,16.02,17.55,19.07,20.64,
  22.97,30.96,33.29,35.65,37.44,39.22,41.18,44.47,47.61,48.73,52.63];
const markets={
  CLE:'骑士可围绕本土核心建设阵容',
  MIA:'热火需要兼顾持球搭档和内线空间',
  LAL:'湖人需要在即战力与年轻轮换间取舍'
};

export function newGrowth(){
  return {skills:{...rookie},energy:100,budget:0,fame:20,cash:0,
    contract:null,seasonEnd:2003,age:18,annualActions:{}};
}

export function growthOffers(g,yearEnd,eligibleTeams){
  season(yearEnd);
  const offers=[];
  const clubs=new Set(eligibleTeams.map(t=>typeof t==='string'?t:t?.code??t?.id??t?.club));
  // Even after a one-year bridge deal, no extension can skip a career fork.
  const nextWindow=[2010,2014,2018,2026].find(end=>end>=yearEnd);
  const term=Math.min(4,nextWindow-yearEnd+1);
  const ability=(g.skills.rim+g.skills.pass+g.skills.handle+g.skills.perimeter)/4;
  const market=reference[yearEnd-2004]*clamp(.88+(ability-80)*.003+g.fame*.001,.75,1.04);
  for(const club of clubs){
    requireState(typeof club==='string'&&club.trim().length,'签约球队无效');
    const retained=club===g.contract?.club;
    const context=(Object.hasOwn(markets,club)?markets[club]:'根据球队计划选择合同')+'。'+
      (retained?'续约沿用训练团队，每季多 4 点预算。':'');
    function offer(kind,label,years,factor,points,publicity,description){
      const annual=money(market*factor);
      // Normalize nominal pay to this season's market so inflation cannot
      // buy unlimited skill gains. A stronger offer improves the same tier.
      const premium=Math.round((annual/(reference[yearEnd-2004]*factor)-.90)*40);
      const annualBudget=points+premium+(retained?4:0);
      offers.push({id:[club,yearEnd,kind].join('-'),club,kind,label,annual,years,annualBudget,
        load:0,publicity,detail:context+description+' 每季训练预算 '+annualBudget+' 点。'});
    }
    offer('stable',term>1?'长期保障':'稳健签约',term,.94,68,0,
      term>1?'锁定 '+term+' 季收入，合同期内不能重新议价。':'签至本季结束，保留常规训练安排。');
    offer('short','高薪短约',1,1.06,82,0,
      '签一年，获得更多训练预算。'+(yearEnd<2026?'明年须重新争取报价。':''));
    offer('contend','争冠让薪',Math.min(2,term),.79,54,3,
      '为球队让出薪资空间，个人训练预算降低，每季名声增加 3 点。');
  }
  return offers;
}

export function signOffer(g,yearEnd,offer){
  season(yearEnd);
  requireState(yearEnd>g.seasonEnd&&!(g.contract?.until>=yearEnd),'当前赛季已开始或仍在合同期内');
  requireState(offer&&typeof offer.club==='string','无效合同');
  // The caller owns club eligibility. Recompute all economic terms rather
  // than accepting prices, duration or bonuses submitted by the client.
  const quoted=growthOffers(g,yearEnd,[offer.club]).find(x=>x.id===offer.id);
  requireState(quoted&&['annual','years','annualBudget'].every(k=>quoted[k]===offer[k]),'合同报价已失效');
  g.contract={...quoted,from:yearEnd,until:yearEnd+quoted.years-1};
}

// Early development and age-related decline are independent of outcomes.
// Training can compensate for aging and continue past 100.
function development(age){
  if(age<=19)return {};
  if(age<=22)return {rim:3,mid:2,three:2,post:3,pass:2,handle:2,perimeter:3,rimDefense:3,reb:2,stam:2,recovery:2};
  if(age<=25)return {rim:1,mid:2,three:1,post:3,pass:1,handle:1,perimeter:2,rimDefense:2,reb:1};
  if(age<=28)return {mid:1,three:2,post:4,pass:1,perimeter:1,rimDefense:1,reb:1};
  if(age<=31)return {post:1};
  if(age<=34)return {rim:-1,three:1,perimeter:-1,rimDefense:-1,stam:-1,recovery:-1};
  if(age<=37)return {rim:-1,perimeter:-2,rimDefense:-1,stam:-2,recovery:-2};
  return {rim:-2,mid:-1,post:-1,pass:-1,handle:-1,perimeter:-2,rimDefense:-1,reb:-1,stam:-2,recovery:-2};
}

export function beginSeason(g,yearEnd){
  season(yearEnd);
  requireState(yearEnd>g.seasonEnd,'本赛季已经结算过成长，不能重复开启');
  const skills={...g.skills};
  // Later entry points accrue age changes only, never backdated pay or actions.
  for(let year=g.seasonEnd+1;year<=yearEnd;year++){
    for(const [key,change] of Object.entries(development(ageAt(year)))){
      skills[key]=Math.max(0,skills[key]+change);
    }
  }
  const deal=g.contract?.until>=yearEnd&&(g.contract.from??yearEnd)<=yearEnd?g.contract:null;
  const age=ageAt(yearEnd);
  // Ignore legacy contract.load. Only the match engine manages live fatigue.
  delete g.potential;
  Object.assign(g,{skills,age,seasonEnd:yearEnd,annualActions:{},
    budget:deal?.annualBudget??40,energy:100,
    fame:clamp(g.fame+(deal?.publicity??0)),cash:money(g.cash+(deal?.annual??0))});
}

function activities(g,yearEnd){
  season(yearEnd);
  requireState(g.seasonEnd===yearEnd,'请先开启对应赛季');
  const fee=money(reference[yearEnd-2004]*(.025+g.fame*.001));
  const restSkill=g.skills.recovery<=g.skills.stam?'recovery':'stam';
  const rows=[
    ['coach','聘请持球教练',15,{pass:1,handle:1}],
    ['rim','突破与终结',10,{rim:2}],
    ['mid','急停中投',8,{mid:2}],
    ['three','外线投射',10,{three:2}],
    ['post','低位脚步',11,{post:2}],
    ['defense','防守轮转',12,{perimeter:1,rimDefense:1}],
    ['conditioning','力量与体能',11,{stam:1,reb:1}],
    ['recover','恢复专项训练',9,{recovery:1,stam:1}],
    ['commercial','参加商演',0,{},4,fee,10],
    ['rest','休整养护',0,{[restSkill]:1}]
  ];
  return rows.map(([id,label,baseCost,gains,fame=0,cash=0,bonus=0])=>{
    const used=g.annualActions?.[id]??0;
    // One slot per preparation window. Repeating a paid drill in the same
    // season costs one more point each time. Free actions never stack.
    const cost=baseCost?baseCost+used:0;
    const deltas={};
    for(const [key,base] of Object.entries(gains)){
      const amount=Math.max(1,base-Number(g.skills[key]>=90)-Number(g.age>=35));
      if(amount>0)deltas[key]=amount;
    }
    const fameDelta=clamp(g.fame+fame)-g.fame;
    const reason=!cost&&used?'本季已使用':g.budget<cost?'预算不足':'';
    const parts=Object.entries(deltas).map(([key,amount])=>names[key]+' +'+amount);
    const signed=n=>n<0?String(n):'+'+n;
    if(fameDelta)parts.push('名声 '+signed(money(fameDelta)));
    if(cash)parts.push('收入 +'+cash+' 百万美元');
    if(bonus)parts.push('预算 +'+bonus);
    parts.push(cost?'本季再练加收 1 点':'每季一次');
    if(reason)parts.push(reason);
    return {id,label,cost,detail:parts.join(' · '),disabled:!!reason,reason,deltas,fameDelta,cash,bonus};
  });
}

export function growthOptions(g,yearEnd){
  return activities(g,yearEnd).map(({id,label,cost,detail,disabled})=>({id,label,cost,detail,disabled}));
}

export function applyGrowth(g,yearEnd,id){
  const action=activities(g,yearEnd).find(row=>row.id===id);
  requireState(action,'未知成长行动');
  requireState(!action.disabled,action.reason);
  const skills={...g.skills};
  for(const [key,delta] of Object.entries(action.deltas))skills[key]+=delta;
  Object.assign(g,{skills,budget:g.budget-action.cost+action.bonus,
    fame:clamp(g.fame+action.fameDelta),
    cash:money(g.cash+action.cash),annualActions:{...g.annualActions,[id]:(g.annualActions?.[id]??0)+1}});
}

// Training keeps the full result. Only a copy used for the current game
// is projected. Fitness ratings must remain valid for the shared 0–100 API.
export function effectiveSkills(skills){
  return Object.fromEntries(Object.keys(rookie).map(key=>{
    const fitness=key==='stam'||key==='recovery';
    const base=fitness?95:100,span=fitness?5:10;
    const raw=skills[key],over=Math.max(0,raw-base);
    return [key,over?base+span*over/(span+over):raw];
  }));
}
export function careerCard(g,yearEnd){
  season(yearEnd);
  const s=effectiveSkills(g.skills),age=ageAt(yearEnd),yearStart=yearEnd-1;
  const three=clamp(Math.round(15+(s.three-64)*.36+Math.max(0,age-32)*.5),10,31);
  const post=clamp(Math.round(4+(s.post-56)*.30),4,17);
  const mid=clamp(Math.round(24-(age-19)*.48+(s.mid-78)*.16),11,26);
  const valueScore=clamp(Math.round(((s.rim+s.pass+s.handle+s.perimeter+s.reb)/5-60)*.55)/2,.5,10);
  const club=g.contract?.club;
  return {n:'LeBron',canonicalId:'lebron_james',fullName:'LeBron James',cn:'勒布朗·詹姆斯',
    basketballCountry:'USA',nationalities:['USA'],nickname:{zh:'詹皇',en:'King James',kind:'common_alias'},
    yearStart,yearEnd,age,season:yearStart+'–'+String(yearEnd%100).padStart(2,'0'),
    decade:Math.floor(yearEnd/10)*10,era:Math.floor(yearEnd/10)*10+'s',
    r:[s.rim,s.mid,s.three,s.post],w:[100-mid-three-post,mid,three,post],
    d:[s.perimeter,Math.round(.5*s.perimeter+.4*s.rimDefense+.1*s.reb),s.rimDefense,
      Math.round(.65*s.perimeter+.35*s.pass)],
    pos:age<=21?[2,1,0]:[2,3,0],pass:s.pass,handle:s.handle,reb:s.reb,stam:s.stam,recovery:s.recovery,
    ft:clamp(money(.72+(s.mid-70)*.002),.60,.90),draw:clamp(Math.round(s.rim*.8+s.handle*.2)),
    valueScore,profile:{context:club??'生涯模式',role:'pointwing',strengths:'推进、攻筐、组织',
      weaknesses:'比赛负荷较高时需安排休息'},categories:[],awardHonors:[],nba75:false,
    ratingBasis:'生涯模式成长估计',valueBasis:'当前赛季综合估计',ratingNotice:'能力来自年龄与培养选择，非官方赛季评级'};
}
