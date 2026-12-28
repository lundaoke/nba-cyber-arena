/** Local deterministic draft: all rules are independent of the game RNG. */
const MODES = ['alternate','snake','grouped','budget'];
const idOf = p => p.n ?? p.id;
const units = n => {
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || !Number.isInteger(n * 2))
    throw Error('Value and budget must be nonnegative multiples of 0.5');
  return n * 2;
};
function eraValue(x) {
  if (typeof x === 'string' && /^\d{4}s?$/.test(x)) x = Number(x.replace(/s$/,''));
  if (!Number.isInteger(x) || x < 1940 || x > 2090 || x%10) throw Error('Invalid decade: '+x);
  return x;
}
function eraList(x) {
  if(x == null) return null;
  const list = Array.isArray(x) ? x : [x];
  if (!list.length) throw Error('Empty decade filter');
  return [...new Set(list.map(eraValue))];
}
function teamEras(decades,n) {
  if (decades == null) return Array(n).fill(null);
  if (typeof decades === 'object' && !Array.isArray(decades)) {
    if ('all' in decades) return Array.from({length:n},()=>eraList(decades.all));
    if (Object.keys(decades).some(k=>!/^[0-3]$/.test(k)||Number(k)>=n)) throw Error('Invalid team decade filter');
    return Array.from({length:n},(_,i)=>eraList(decades[i]));
  }
  if(Array.isArray(decades) && decades.length===n) return decades.map(eraList);
  if(Array.isArray(decades) && decades.some(Array.isArray)) throw Error('Expected one decade filter per team');
  return Array.from({length:n},()=>eraList(decades));
}
function playerEra(p) {
  for(const value of [p.yearEnd,p.decade,p.season]) {
    if (typeof value === 'number' && Number.isInteger(value) && value>=1940) return Math.floor(value/10)*10;
    if (typeof value !== 'string') continue;
    const a=value.match(/\d{4}/g);
    if(a?.length){
      let year=Number(a.at(-1));
      if(a.length===1){
        const tail=value.match(/[-–—/]\s*(\d\d)$/);
        if(tail) year=Math.floor(year/100)*100+Number(tail[1])+(Number(tail[1])<year%100?100:0);
      }
      if(year>=1940) return Math.floor(year/10)*10;
    }
  }
  return null;
}
const COUNTRY_POOLS=['all','usa','international'];
// Known nationalities are the source for pool eligibility, not the one
// national-team affiliation or birthplace. Dual citizens may qualify for both
// pools, but the shared draft stock removes the same stable ID after selection.
export function countryEligibility(p){
 const valid=x=>typeof x==='string'&&/^[A-Z]{3}$/.test(x);
 const known=Array.isArray(p?.nationalities)?p.nationalities.filter(valid):[];
 const countries=known.length?known:valid(p?.basketballCountry)?[p.basketballCountry]:[];
 return {usa:countries.includes('USA'),international:countries.some(x=>x!=='USA')};
}
const eligible = (p,era,countryPool='all') =>
 (era == null || era.includes(playerEra(p))) &&
 (countryPool==='all'||countryEligibility(p)[countryPool]===true);
function countryPoolsFor(countryPools,n){
 if(countryPools==null)return Array(n).fill('all');
 if(!Array.isArray(countryPools)||countryPools.length!==n||countryPools.some(x=>!COUNTRY_POOLS.includes(x)))throw Error('Invalid team country pools');
 return [...countryPools];
}

function makeOrder(n,size,mode,order,groups) {
  const counts=Array(n).fill(0), result=[];
  if(mode!=='grouped'){
    for(let r=0;r<size;r++)result.push(...((mode!=='alternate'&&r%2)?[...order].reverse():order));
    return result;
  }
  if(groups!=null && (!Array.isArray(groups) || !groups.length || groups.some(v=>!Number.isInteger(v)||v<1||v>size))) throw Error('Invalid grouped pick counts');
  // 1-2-1-1-2-2-1 per turns forms balanced 5-player groups, reversing
  // the starting team for the next block (e.g. starters then bench).
  if(groups==null && n===2 && size%5===0){
    for(let phase=0;phase<size/5;phase++){
      const seq=phase%2?[...order].reverse():order;
      [1,2,1,1,2,2,1].forEach((k,i)=>{for(let j=0;j<k;j++)result.push(seq[i%2]);});
    }
    return result;
  }
  const pattern=groups??[1,2,1];
  let turn=0;
  while(result.length<n*size){
    const t=order[turn%n], k=Math.min(pattern[turn%pattern.length],size-counts[t]);
    for(let j=0;j<k;j++)result.push(t);
    counts[t]+=k;
    turn++;
  }
  return result;
}
function entriesFor(state,remaining,needs) {
  return remaining.map(p=>{
    let mask=0;
    for(let i=0;i<needs.length;i++) if(needs[i]>0&&eligible(p,state.decades[i],state.countryPools?.[i])) mask|=1<<i;
    return {p,mask,cost:p.valueScore==null?0:units(p.valueScore)};
  }).filter(e=>e.mask);
}
function feasible(state,remaining,needs,caps) {
  if(needs.every(v=>v===0))return true;
  const entries = entriesFor(state,remaining,needs);
  // Group indistinguishable cost/eligibility types; exact Hall lower bound
  // for matching, and necessary subset budget lower bounds.
  const map = new Map();
  for(const {mask,cost} of entries){
    const key=mask+':'+cost;
    if(!map.has(key))map.set(key,{mask,cost,count:0});
    map.get(key).count++;
  }
  const types=[...map.values()].sort((a,b)=>a.cost-b.cost||a.mask-b.mask);
  const n=needs.length, all=(1<<n)-1;
  function bounds(d,c){
    let active=0;
    for(let i=0;i<n;i++){
      if(d[i]<0||c[i]<0)return false;
      if(d[i])active|=1<<i;
    }
    for(let subset=1;subset<=all;subset++){
      if((subset&active)!==subset)continue;
      let need=0,cap=0;
      for(let i=0;i<n;i++)if(subset&(1<<i)){need+=d[i];cap+=c[i];}
      for(const t of types) if(t.mask&subset){
        const k=Math.min(need,t.count);
        cap-=k*t.cost;need-=k;
        if(need===0)break;
      }
      if(need||cap<0)return false;
    }
    return true;
  }
  const d=[...needs],c=caps.map((v,i)=>v===null?Infinity:v);
  if(!bounds(d,c))return false;
  if(c.every(v=>v===Infinity))return true;
  // Search integer half-point cost buckets. Each branch chooses a remaining
  // team's most constrained slot. No partial draft is committed on failure.
  const memo=new Set();
  function visit(){
    if(d.every(v=>!v))return true;
    if(!bounds(d,c))return false;
    let team=-1,priority=Infinity;
    for(let i=0;i<n;i++)if(d[i]){
      let cheapest=0,left=d[i], count=0;
      for(const t of types)if(t.mask&(1<<i)){
        count+=t.count;
        const k=Math.min(left,t.count);cheapest+=k*t.cost;left-=k;
      }
      const rank=c[i]===Infinity?count*1000:((c[i]-cheapest)*1000+count);
      if(rank<priority){team=i;priority=rank;}
    }
    const key=d.join(',')+'|'+c.join(',')+'|'+types.map(t=>t.count).join(',');
    if(memo.has(key))return false;
    for(const t of types){
      if(!t.count||!(t.mask&(1<<team))||t.cost>c[team])continue;
      t.count--;d[team]--;c[team]-=t.cost;
      const found=visit();
      c[team]+=t.cost;d[team]++;t.count++;
      if(found)return true;
    }
    memo.add(key);
    return false;
  }
  return visit();
}
function remainingCaps(state) {
  return state.budgets.map((budget,i)=>budget===null?null:
    units(budget)-state.teams[i].reduce((s,id)=>s+units(state.pool.find(p=>idOf(p)===id).valueScore),0));
}
function status(state) {
  const used=new Set(state.teams.flat());
  const remaining=state.pool.filter(p=>!used.has(idOf(p)));
  const needs=state.teams.map(t=>state.rosterSize-t.length);
  const caps=remainingCaps(state),team=state.turnOrder[state.cursor]??null;
  return {remaining,needs,caps,team};
}
function isLegal(state,player,ctx){
  const {remaining,needs,caps,team}=ctx;
  if(team==null||!player||!eligible(player,state.decades[team],state.countryPools?.[team]))return false;
  const d=[...needs],c=[...caps];d[team]--;
  if(c[team]!==null){c[team]-=units(player.valueScore);if(c[team]<0)return false;}
  return feasible(state,remaining.filter(p=>idOf(p)!==idOf(player)),d,c);
}
export function createDraft({pool,teamCount=2,rosterSize=10,mode='snake',budget=null,decades=null,countryPools=null,order=null,groupCounts=null}={}) {
  if(!Number.isInteger(teamCount)||teamCount<2||teamCount>4)throw Error('Team count must be 2–4');
  if(!Number.isInteger(rosterSize)||rosterSize<1||rosterSize>20)throw Error('Roster size must be 1–20');
  if(!MODES.includes(mode))throw Error('Unknown draft mode');
  if(mode!=='grouped'&&groupCounts!=null)throw Error('groupCounts requires grouped mode');
  const seq=order??Array.from({length:teamCount},(_,i)=>i);
  if(!Array.isArray(seq)||seq.length!==teamCount||new Set(seq).size!==teamCount||seq.some(i=>!Number.isInteger(i)||i<0||i>=teamCount))throw Error('order must be a team-index permutation');
  const pools=countryPoolsFor(countryPools,teamCount);
  const eras=teamEras(decades,teamCount).map((era,i)=>pools[i]==='international'?null:era);
  const input=Array.isArray(pool)?pool:Object.values(pool??{});
  const cards=input.map(p=>{if(!p||typeof p!=='object'||typeof idOf(p)!=='string'||!idOf(p))throw Error('Invalid player ID');return structuredClone(p);});
  if(new Set(cards.map(idOf)).size!==cards.length)throw Error('Duplicate player ID in pool');
  const budgets=Array.isArray(budget)?[...budget]:Array(teamCount).fill(budget);
  if(budgets.length!==teamCount)throw Error('Expected one budget per team');
  if(mode==='budget'&&budgets.some(v=>v===null))throw Error('Budget mode requires every team cap');
  for(const v of budgets)if(v!==null)units(v);
  const filtered=cards.filter(p=>eras.some((era,i)=>eligible(p,era,pools[i])));
  for(const p of filtered){
    if(p.valueScore==null&&budgets.every(v=>v===null))continue;
    if(p.valueScore==null||units(p.valueScore)<1||p.valueScore>10)throw Error('Invalid player valueScore: '+idOf(p));
  }
  const state={version:1,mode,teamCount,rosterSize,pool:filtered,decades:eras,countryPools:pools,budgets,teams:Array.from({length:teamCount},()=>[]),cursor:0,turnOrder:makeOrder(teamCount,rosterSize,mode,seq,groupCounts)};
  const {remaining,needs,caps}=status(state);
  if(!feasible(state,remaining,needs,caps))throw Error('Draft cannot fill all rosters under pool, country, era and budget constraints');
  return state;
}
export function getDraftView(state){
  const {remaining,needs,caps,team}=status(state);
  const available=team===null?[]:remaining.filter(p=>isLegal(state,p,{remaining,needs,caps,team}));
  return structuredClone({mode:state.mode,teamCount:state.teamCount,rosterSize:state.rosterSize,cursor:state.cursor,
    turnOrder:state.turnOrder,teams:state.teams,currentTeam:team,complete:team===null,remainingBudgets:caps.map(v=>v===null?null:v/2),
    available,remainingPool:remaining,decades:state.decades,countryPools:state.countryPools??Array(state.teamCount).fill('all')});
}
export function pickPlayer(state,playerId){
  const ctx=status(state);
  if(ctx.team===null)throw Error('Draft already complete');
  const p=ctx.remaining.find(p=>idOf(p)===playerId);
  if(!p)throw Error('Unknown or already drafted player: '+playerId);
  if(!isLegal(state,p,ctx))throw Error('Pick violates country/era, budget or remaining roster feasibility: '+playerId);
  state.teams[ctx.team].push(playerId);
  state.cursor++;
  return getDraftView(state);
}
