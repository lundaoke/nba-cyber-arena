/** Roster transfers are independent from referee and RNG. */
const idOf=p=>p.n??p.id;
function table(pool){return Array.isArray(pool)?Object.fromEntries(pool.map(p=>[idOf(p),p])):pool}
function validate(teams,pool,budgets){
 if(!Array.isArray(teams)||teams.length<2||teams.length>4||teams.some(t=>!Array.isArray(t)||!t.length))throw Error('Invalid teams');
 const ids=teams.flat();if(new Set(ids).size!==ids.length||ids.some(id=>!Object.hasOwn(pool,id)))throw Error('Unknown or duplicate player');
 if(budgets!==null&&(!Array.isArray(budgets)||budgets.length!==teams.length))throw Error('Invalid budgets');
 if(budgets)teams.forEach((t,i)=>{const cap=budgets[i];if(cap==null)return;if(!Number.isFinite(cap)||cap*2!==Math.round(cap*2)||cap<0)throw Error('Invalid budget');if(t.reduce((s,id)=>s+(pool[id].valueScore??Infinity)*2,0)>cap*2)throw Error('Budget exceeded')});
}
export function resolveConquest({teams,winner,loser,stealId,releaseId,refillId,pool,budgets=null}){
 pool=table(pool);validate(teams,pool,budgets);
 if(!Number.isInteger(winner)||!Number.isInteger(loser)||winner===loser||!teams[winner]||!teams[loser])throw Error('Invalid seats');
 if(!teams[loser].includes(stealId)||!teams[winner].includes(releaseId))throw Error('Illegal transfer');
 const out=teams.map(t=>[...t]);out[winner][out[winner].indexOf(releaseId)]=stealId;
 out[loser]=out[loser].filter(id=>id!==stealId);
 if(!Object.hasOwn(pool,refillId)||out.flat().includes(refillId))throw Error('Refill already selected or unknown');
 out[loser].push(refillId);
 validate(out,pool,budgets);
 return {teams:out,released:releaseId,stolen:stealId,refill:refillId};
}
/** Expansion: existing seats protect players, new team drafts free players then steals, refill sequentially. */
export function resolveExpansion({teams,pool,protectedByTeam,freePicks,steals,refills,rosterSize,protectLimit=3,stealsPerTeam=1}){
 pool=table(pool);validate(teams,pool,null);
 if(teams.length>=4||!Number.isInteger(rosterSize)||rosterSize<5||rosterSize>12||teams.some(t=>t.length<5||t.length>rosterSize))throw Error('Invalid expansion size');
 if(!Array.isArray(protectedByTeam)||protectedByTeam.length!==teams.length)throw Error('Missing protected selections');
 for(let i=0;i<teams.length;i++){const p=protectedByTeam[i];if(!Array.isArray(p)||p.length>protectLimit||new Set(p).size!==p.length||p.some(id=>!teams[i].includes(id)))throw Error('Invalid protection')}
 if(!Array.isArray(freePicks)||new Set(freePicks).size!==freePicks.length||freePicks.some(id=>!Object.hasOwn(pool,id)||teams.flat().includes(id)))throw Error('Invalid free pick');
 const out=teams.map(t=>[...t]);out.push([...freePicks]);const newcomer=out.length-1,counts=Array(teams.length).fill(0),affected=[];
 for(const {from,playerId} of steals){if(!Number.isInteger(from)||from<0||from>=newcomer||counts[from]>=stealsPerTeam||!out[from].includes(playerId)||protectedByTeam[from].includes(playerId))throw Error('Protection or steal violation');out[from]=out[from].filter(x=>x!==playerId);out[newcomer].push(playerId);counts[from]++;if(!affected.includes(from))affected.push(from);}
 if(out[newcomer].length>rosterSize)throw Error('New team over roster limit');
 const order=[...affected,newcomer];let cursor=0;
 for(const {team,playerId} of refills){let scans=0;while(out[order[cursor%order.length]].length>=rosterSize&&scans++<order.length)cursor++;
 if(scans>=order.length||team!==order[cursor%order.length]||!Object.hasOwn(pool,playerId)||out.flat().includes(playerId))throw Error('Refill order or identity violation');out[team].push(playerId);cursor++;}
 if(out.some(t=>t.length!==rosterSize))throw Error('Incomplete expansion rosters');validate(out,pool,null);return {teams:out,refillOrder:order,affected};
}
