/** Agreed one-for-one player exchange. No user consent or league state is
 * inferred here; the caller supplies authorization for both clubs.
 */
const idOf=p=>p.n??p.id;
const identity=p=>String(p.canonicalId??idOf(p)).trim().toLowerCase()||String(idOf(p)).trim().toLowerCase();
const units=(v,label)=>{
 if(typeof v!=='number'||!Number.isFinite(v)||v<0||!Number.isSafeInteger(v*2))throw Error('Invalid half-point '+label);
 return v*2;
};
function mapPool(pool){
 const p=Array.isArray(pool)?pool:pool instanceof Map?[...pool.values()]:Object.values(pool??{});
 const map=new Map();
 for(const x of p){
  if(!x||typeof x!=='object'||typeof idOf(x)!=='string'||!idOf(x).trim()||map.has(idOf(x)))throw Error('Invalid or duplicate trade-pool player ID');
  if(x.canonicalId!=null&&(typeof x.canonicalId!=='string'||!x.canonicalId.trim()))throw Error('Invalid trade canonical identity');
  map.set(idOf(x),x);
 }
 return map;
}
function checkBudget(teams,pool,caps){
 return caps.map((cap,i)=>{
  if(cap===null)return null;
  const limit=units(cap,'budget');
  let cost=0;
  for(const id of teams[i]){const value=units(pool.get(id).valueScore,'player value');if(value<1||value>20)throw Error('Trade player value out of range');cost+=value;}
  if(cost>limit)throw Error('Trade exceeds team budget: '+i);
  return (limit-cost)/2;
 });
}
export function resolveTrade({teams,from,to,offerId,requestId,pool,budgets=null,eligibility=null}={}){
 if(!Array.isArray(teams)||teams.length<2||teams.length>4||teams.some(t=>!Array.isArray(t)||t.length<5||t.length>12))throw Error('Invalid trade rosters');
 if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||to<0||from>=teams.length||to>=teams.length||from===to)throw Error('Distinct valid trade teams required');
 if(typeof offerId!=='string'||typeof requestId!=='string'||offerId===requestId||!teams[from].includes(offerId)||!teams[to].includes(requestId))throw Error('Trade player ownership mismatch');
 const cards=mapPool(pool),flat=teams.flat();
 if(flat.some(id=>typeof id!=='string'||!cards.has(id)))throw Error('Unknown roster player');
 if(new Set(flat).size!==flat.length||new Set(flat.map(id=>identity(cards.get(id)))).size!==flat.length)throw Error('Duplicate roster player identity');
 const result=teams.map(t=>[...t]);
 result[from][result[from].indexOf(offerId)]=requestId;result[to][result[to].indexOf(requestId)]=offerId;
 const caps=Array.isArray(budgets)?[...budgets]:Array(teams.length).fill(budgets);
 if(caps.length!==teams.length)throw Error('One trade budget required per team');
 const remainingBudgets=checkBudget(result,cards,caps);
 if(eligibility!==null){
  if(typeof eligibility!=='function')throw Error('Invalid trade eligibility callback');
  for(let i=0;i<result.length;i++)for(const id of result[i]){
   // Defensive copies prevent a callback from changing the submitted data or
   // the candidate roster while deciding eligibility.
   if(eligibility(i,structuredClone(cards.get(id)),[...result[i]])!==true)throw Error('Trade violates team eligibility: '+i+' '+id);
  }
 }
 return {teams:result,from,to,offerId,requestId,remainingBudgets};
}
