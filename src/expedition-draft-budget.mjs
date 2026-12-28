/** Five selected cards only. Exact integer-half-point reachability and a
 * recursive offer-availability guard, with identity groups as DP items. */
const VERSION=1;
const BAND={easy:[20,26],normal:[18,24],hard:[16,22]};
const POS=[0,1,2,3,4];
const person=p=>p.canonicalId||p.n;
const price=p=>{const n=p.valueScore??.5,v=n*2;return Number.isSafeInteger(v)&&v>=1&&v<=20?v:null};
const maskOf=p=>(p.pos??[]).reduce((mask,x)=>Number.isInteger(x)&&x>=0&&x<=4?mask|1<<x:mask,0);
const popcount=x=>{let n=0;while(x){x&=x-1;n++;}return n;};
function bandFor(difficulty,challenge){
 if(challenge==='no-superstar')return {easy:[14,20],normal:[13,19],hard:[12,18]}[difficulty];
 if(challenge==='underdog')return {easy:[18,24],normal:[16,22],hard:[14,20]}[difficulty];
 return BAND[difficulty];
}
function groupPool(cards){
 const byPerson=new Map();
 for(const p of cards){
  const cost=price(p);if(cost===null||!maskOf(p))continue;
  const key=person(p);if(!byPerson.has(key))byPerson.set(key,new Map());
  const variant={cost,mask:maskOf(p)};byPerson.get(key).set(cost+':'+variant.mask,variant);
 }
 const bySignature=new Map(),types=[],idType=new Map();
 for(const [id,variants] of byPerson){
  const entries=[...variants.entries()].sort((a,b)=>a[0].localeCompare(b[0])),signature=entries.map(x=>x[0]).join('|');
  if(!bySignature.has(signature)){bySignature.set(signature,types.length);types.push({variants:entries.map(x=>x[1]),count:0});}
  const type=bySignature.get(signature);types[type].count++;idType.set(id,type);
 }
 return {types,idType,counts:types.map(t=>t.count)};
}
/** One identity may provide alternative season cards, but at most one of them
 * can be assigned. Identical identity option profiles aggregate by count. */
function planner(cards,requireNoStar){
 const {types,idType,counts}=groupPool(cards),finishCache=new Map(),offerCache=new Map();
 const key=(c,slots,lo,hi)=>slots.join('')+':'+lo+':'+hi+':'+c.join(',');
 function canFinish(c,slots,lo,hi){
  if(!slots.length)return lo<=0&&hi>=0;
  lo=Math.max(0,lo);if(hi<lo||hi<slots.length||lo>slots.length*20)return false;
  hi=Math.min(hi,slots.length*20);const k=key(c,slots,lo,hi);
  if(finishCache.has(k))return finishCache.get(k);
  const full=(1<<slots.length)-1,cap=(1n<<BigInt(hi+1))-1n,dp=Array(full+1).fill(0n);
  dp[0]=1n;
  for(let i=0;i<types.length;i++)for(let n=0;n<Math.min(c[i],slots.length);n++){
   // Descending bitmask: one canonical identity contributes at most once.
   for(let m=full-1;m>=0;m--)if(dp[m])for(const v of types[i].variants){
    for(let j=0;j<slots.length;j++)if(!(m&(1<<j))&&(v.mask&(1<<slots[j])))
     dp[m|1<<j]|=(dp[m]<<BigInt(v.cost))&cap;
   }
  }
  const interval=((1n<<BigInt(hi+1))-1n)^((1n<<BigInt(lo))-1n);
  const result=Boolean(dp[full]&interval);finishCache.set(k,result);return result;
 }
 function canPickType(c,i,v,rest,lo,hi){
  const next=[...c];next[i]--;
  return canFinish(next,rest,lo-v.cost,hi-v.cost)&&canOffer(next,rest,lo-v.cost,hi-v.cost);
 }
 function canOffer(c,slots,lo,hi){
  if(!slots.length)return lo<=0&&hi>=0;
  lo=Math.max(0,lo);if(hi<lo||hi<slots.length||lo>slots.length*20)return false;
  hi=Math.min(hi,slots.length*20);const k=key(c,slots,lo,hi);
  if(offerCache.has(k))return offerCache.get(k);
  // Existence of a positional completion is necessary for this conservative
  // planner. The following recursion also proves every next turn has at
  // least two positional identities and a third distinct free identity.
  if(!canFinish(c,slots,lo,hi)){offerCache.set(k,false);return false;}
  const [slot,...rest]=slots,typical=(lo+hi)/(2*slots.length);
  const order=types.map((t,i)=>({i,fit:t.variants.some(v=>v.mask&(1<<slot)),distance:Math.min(...t.variants.map(v=>Math.abs(v.cost-typical)))}))
   .filter(x=>c[x.i]>0).sort((a,b)=>Number(b.fit)-Number(a.fit)||a.distance-b.distance||a.i-b.i);
  let positional=0,total=0,nonStar=0;
  for(const {i} of order){
   let any=false,fit=false,non=false;
   const variants=[...types[i].variants].sort((a,b)=>Number(Boolean(b.mask&(1<<slot)))-Number(Boolean(a.mask&(1<<slot)))||Math.abs(a.cost-typical)-Math.abs(b.cost-typical));
   for(const v of variants){
    if(!canPickType(c,i,v,rest,lo,hi))continue;
    any=true;if(v.mask&(1<<slot))fit=true;if(v.cost<12)non=true;
    if(any&&fit&&(!requireNoStar||non))break;
   }
   if(any)total+=c[i];if(fit)positional+=c[i];if(non)nonStar+=c[i];
   if(total>=3&&positional>=2&&(!requireNoStar||nonStar>=1)){offerCache.set(k,true);return true;}
  }
  offerCache.set(k,false);return false;
 }
 function remove(id){const next=[...counts],i=idType.get(id);if(i!==undefined)next[i]--;return next;}
 return {canFinish,canOffer,remove};
}
export function draftBudgetCandidates({budget,candidates,ordinary,remainingSlotsFor,requireNoStar=false}){
 const p=planner(ordinary,requireNoStar),lo=budget.minUnits-budget.selectedUnits,hi=budget.maxUnits-budget.selectedUnits;
 const memo=new Map();
 return candidates.filter(card=>{
  const cost=price(card),slots=remainingSlotsFor(card);if(cost===null||!Array.isArray(slots)||cost>hi)return false;
  const c=p.remove(person(card)),k=cost+':'+slots.join('')+':'+c.join(',');
  if(!memo.has(k))memo.set(k,p.canFinish(c,slots,lo-cost,hi-cost)&&p.canOffer(c,slots,lo-cost,hi-cost));
  return memo.get(k);
 });
}
function distinct(cards){return new Set(cards.map(person)).size;}
export function createDraftBudget({difficulty,challengeId,cores,ordinary,coreSlot,template=null,excludeGiftId=null}){
 const desired=bandFor(difficulty,challengeId);
 if(!desired)throw Error('未知选秀预算难度');
 // Fix one band at creation. Widen only for a genuinely sparse eligible
 // catalogue, never after a pick and never according to game outcomes.
 for(let widen=0;widen<=8;widen++){
  const budget={version:VERSION,minUnits:Math.max(5,desired[0]*2-widen),maxUnits:Math.min(100,desired[1]*2+widen),selectedUnits:0,selectedIds:[],adjusted:widen>0};
  const viable=draftBudgetCandidates({budget,candidates:template?[template]:cores,ordinary,remainingSlotsFor:p=>POS.filter(slot=>slot!==coreSlot(p)),requireNoStar:challengeId==='no-superstar'});
  if(template?viable.length===1:distinct(viable)>=3&&(!excludeGiftId||distinct(viable.filter(p=>person(p)!==excludeGiftId))>=3))return budget;
 }
 throw Object.assign(Error('此年代池或预选核心无法满足初始五人身价规划，请扩大年代池或更换核心'),{status:409});
}
export function recordDraftBudgetPick(budget,p){
 const cost=price(p);
 if(!budget||budget.version!==VERSION||cost===null||budget.selectedIds.length>=5||budget.selectedIds.includes(p.n))throw Error('无效初始五人身价记录');
 budget.selectedIds.push(p.n);budget.selectedUnits+=cost;
 if(budget.selectedUnits>budget.maxUnits||budget.selectedIds.length===5&&budget.selectedUnits<budget.minUnits)throw Error('初始五人身价规划越界');
}
export function draftBudgetView(b){
 if(!b)return null;
 const count=b.selectedIds.length;
 return {min:b.minUnits/2,max:b.maxUnits/2,selectedValue:b.selectedUnits/2,selectedCount:count,totalSlots:5,
  remainingMin:count===5?0:Math.max(5-count,b.minUnits-b.selectedUnits)/2,remainingMax:count===5?0:Math.min((5-count)*20,Math.max(0,b.maxUnits-b.selectedUnits))/2,
  remainingSlots:5-count,complete:count===5,selectedIds:[...b.selectedIds],adjusted:b.adjusted===true};
}
