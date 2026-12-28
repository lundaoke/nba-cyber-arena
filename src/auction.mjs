/** Deterministic auction draft, independent of the match RNG. Prices are
 * integer half-point units internally, not static player value scores.
 */
const idOf=p=>p.n??p.id;
const identity=p=>String(p.canonicalId??idOf(p)).trim().toLowerCase()||String(idOf(p)).trim().toLowerCase();
const units=(v,label='bid')=>{
 if(typeof v!=='number'||!Number.isFinite(v)||v<0||!Number.isSafeInteger(v*2))throw Error('Invalid half-point '+label);
 return v*2;
};
const roundTeam=(t,step,n)=>(t+step)%n;
const complete=s=>s.teams.every(t=>t.length===s.rosterSize);
const cap=(s,t)=>s.teams[t].length>=s.rosterSize?0:s.cash[t]-(s.rosterSize-s.teams[t].length-1);
const card=(s,id)=>s.pool.find(x=>idOf(x)===id);
function remaining(s){
 const byId=new Map(s.pool.map(p=>[idOf(p),p]));
 const used=new Set(s.teams.flat().map(id=>identity(byId.get(id))));
 return s.pool.filter(p=>!used.has(identity(p)));
}
function nextNonFull(s,from){
 for(let k=1;k<=s.teamCount;k++){
  const t=roundTeam(from,k,s.teamCount);if(s.teams[t].length<s.rosterSize)return t;
 }
 return null;
}
function settle(s){
 const a=s.auction,winner=a.leader;
 s.teams[winner].push(a.playerId);
 s.cash[winner]-=a.bidUnits;
 // Own-property data descriptors accommodate odd but otherwise legitimate IDs.
 Object.defineProperty(s.prices,a.playerId,{value:a.bidUnits/2,enumerable:true,configurable:true,writable:true});
 const next=nextNonFull(s,a.nominationTeam);
 s.auction={stage:'nominate',playerId:null,leader:null,bidUnits:0,passed:[],nominationTeam:next,currentTeam:next};
}
function advanceBid(s,after){
 const a=s.auction,passed=new Set(a.passed);
 // A full roster or inability to beat the current bid is a permanent pass
 // for this lot. No contender is allowed to re-enter later.
 for(let t=0;t<s.teamCount;t++)if(t!==a.leader&&cap(s,t)<a.bidUnits+1)passed.add(t);
 a.passed=[...passed].sort((a,b)=>a-b);
 for(let k=1;k<=s.teamCount;k++){
  const t=roundTeam(after,k,s.teamCount);
  if(t!==a.leader&&!passed.has(t)){a.currentTeam=t;return;}
 }
 settle(s);
}
export function createAuction({pool,teamCount=2,rosterSize=10,budget}={}){
 if(!Number.isInteger(teamCount)||teamCount<2||teamCount>4)throw Error('Team count must be 2–4');
 if(!Number.isInteger(rosterSize)||rosterSize<5||rosterSize>12)throw Error('Roster size must be 5–12');
 const raw=Array.isArray(pool)?pool:Object.values(pool??{});
 const cards=raw.map(p=>{
  if(!p||typeof p!=='object'||typeof idOf(p)!=='string'||!idOf(p).trim())throw Error('Invalid player ID');
  if(p.canonicalId!=null&&(typeof p.canonicalId!=='string'||!p.canonicalId.trim()))throw Error('Invalid canonical player identity');
  return structuredClone(p);
 });
 if(new Set(cards.map(idOf)).size!==cards.length)throw Error('Duplicate player ID in auction pool');
 if(new Set(cards.map(identity)).size<teamCount*rosterSize)throw Error('Auction pool cannot fill all distinct player identities');
 const budgets=Array.isArray(budget)?[...budget]:Array(teamCount).fill(budget);
 if(budgets.length!==teamCount)throw Error('One auction budget required per team');
 const cash=budgets.map(v=>units(v,'budget'));
 if(cash.some(v=>v<rosterSize))throw Error('Auction budget cannot reserve 0.5 per roster slot');
 // Bound unreasonable budgets to protect interactive bidding from million-step
 // auctions. The server additionally enforces the configured game budget cap.
 if(cash.some(v=>v>20000))throw Error('Auction budget too large');
 return {version:1,mode:'auction',teamCount,rosterSize,pool:cards,budgets,cash,
  teams:Array.from({length:teamCount},()=>[]),prices:{},revision:0,
  auction:{stage:'nominate',playerId:null,leader:null,bidUnits:0,passed:[],nominationTeam:0,currentTeam:0}};
}
export function getAuctionView(s){
 const a=s.auction,currentTeam=a.currentTeam,done=complete(s),left=remaining(s);
 const currentMax=currentTeam===null?null:cap(s,currentTeam)/2;
 const available=done?[]:a.stage==='bid'?left.filter(p=>idOf(p)===a.playerId):left;
 return structuredClone({mode:'auction',teamCount:s.teamCount,rosterSize:s.rosterSize,teams:s.teams,
  cursor:s.teams.reduce((n,t)=>n+t.length,0),turnOrder:[],complete:done,currentTeam,
  remainingBudgets:s.cash.map(v=>v/2),available,remainingPool:left,
  decades:Array(s.teamCount).fill(null),countryPools:Array(s.teamCount).fill('all'),
  auctionPrices:s.prices,
  auction:{stage:a.stage,playerId:a.playerId,leader:a.leader,bid:a.bidUnits/2,
   minBid:done?null:a.stage==='bid'?(a.bidUnits+1)/2:.5,maxBid:currentMax,
   passed:a.passed,nominationTeam:a.nominationTeam,revision:s.revision}
 });
}
export function auctionAction(s,action){
 if(!action||typeof action!=='object'||!Number.isSafeInteger(action.revision)||action.revision!==s.revision)throw Error('Auction revision is stale or missing');
 const a=s.auction,t=a.currentTeam;
 if(t===null||complete(s))throw Error('Auction complete');
 if(action.team!=null&&action.team!==t)throw Error('Wrong auction actor');
 if(a.stage==='nominate'){
  if(action.type!=='nominate')throw Error('Current auction turn requires nomination');
  if(action.amount!=null&&units(action.amount)!==1)throw Error('Nomination opens at 0.5');
  if(!remaining(s).some(p=>idOf(p)===action.playerId))throw Error('Player already awarded or not available');
  if(cap(s,t)<1)throw Error('Insufficient reserved budget for nomination');
  s.auction={stage:'bid',playerId:action.playerId,leader:t,bidUnits:1,passed:[],nominationTeam:t,currentTeam:t};
  s.revision++;
  advanceBid(s,t);
 }else if(a.stage==='bid'){
  if(action.playerId!=null&&action.playerId!==a.playerId)throw Error('Wrong auction lot');
  if(t===a.leader||a.passed.includes(t))throw Error('Current bidder is not eligible');
  if(action.type==='bid'){
   const amount=units(action.amount);
   if(amount<a.bidUnits+1)throw Error('Bid must increase by at least 0.5');
   if(amount>cap(s,t))throw Error('Bid exceeds budget reserved for remaining roster');
   a.leader=t;a.bidUnits=amount;s.revision++;
   advanceBid(s,t);
  }else if(action.type==='pass'){
   if(action.amount!=null)throw Error('Pass cannot contain a bid amount');
   a.passed=[...a.passed,t];s.revision++;
   advanceBid(s,t);
  }else throw Error('Current auction turn requires bid or pass');
 }else throw Error('Invalid auction stage');
 return getAuctionView(s);
}
const get=(p,k,i)=>Number.isFinite(i==null?p[k]:p[k]?.[i])?(i==null?p[k]:p[k][i]):70;
const rating=p=>get(p,'r',0)*.17+get(p,'r',1)*.12+get(p,'r',2)*.14+get(p,'r',3)*.07+
 get(p,'d',0)*.12+get(p,'d',1)*.05+get(p,'d',2)*.10+get(p,'pass')*.08+get(p,'handle')*.06+get(p,'reb')*.05+get(p,'stam')*.04;
const positions=p=>Array.isArray(p.pos)?p.pos:[];
const sumVec=a=>Array.isArray(a)?a.reduce((x,y)=>x+y,0):300;
function desire(p,roster,difficulty,style,supply){
 const counts=Array(5).fill(0);
 for(const q of roster)for(const pos of positions(q))if(Number.isInteger(pos)&&pos>=0&&pos<=4)counts[pos]++;
 const positionBonus=Math.max(0,...positions(p).map(i=>counts[i]===0?8:counts[i]===1?3:0));
 const value=Number.isFinite(p.valueScore)?p.valueScore:2;
 const styleBonus=style==='space'?(get(p,'r',2)-75)*.14:style==='post'?((get(p,'r',3)+get(p,'reb'))/2-75)*.14:style==='defense'?(sumVec(p.d)/4-75)*.24:style==='twin-towers'?(positions(p).some(x=>x>=3)?7:0):style==='creator'?((get(p,'pass')+get(p,'handle'))/2-75)*.30:style==='star'?value*1.1:0;
 let need=positionBonus*(difficulty==='easy'?.55:1)+styleBonus;
 if(difficulty==='hard'){
  const scarcity=positions(p).reduce((n,k)=>n+(counts[k]===0?6/Math.max(1,supply[k]??0):0),0);
  need+=scarcity;
 }
 return {quality:rating(p)+need,need,value};
}
export function npcAuctionAction(s,difficulty='normal',style='balanced'){
 if(!['easy','normal','hard'].includes(difficulty))throw Error('Invalid NPC difficulty');
 if(complete(s))return null;
 const a=s.auction,t=a.currentTeam,left=remaining(s),funds=s.cash[t]/2;
 const roster=s.teams[t].map(id=>card(s,id)),spots=s.rosterSize-roster.length,avg=funds/spots;
 const supply=Array(5).fill(0);
 if(difficulty==='hard')for(const p of left)for(const k of new Set(positions(p)))if(Number.isInteger(k)&&k>=0&&k<=4)supply[k]++;
 const score=p=>desire(p,roster,difficulty,style,supply);
 if(a.stage==='nominate'){
  const ranked=left.map(p=>{const x=score(p);return {p,v:x.quality+(difficulty==='easy'?x.value:Math.min(x.value,avg*1.55))*.6};})
    .sort((a,b)=>b.v-a.v||String(idOf(a.p)).localeCompare(String(idOf(b.p))));
  if(!ranked.length)throw Error('Auction has no eligible nomination');
  return {type:'nominate',playerId:idOf(ranked[0].p),revision:s.revision};
 }
 const p=card(s,a.playerId),x=score(p);
 // Nominal quality is not a price restriction. Strong fit may justify a
 // premium, but reserve-aware spending limits the willingness to overpay.
 const factor=difficulty==='easy'?1.0:difficulty==='normal'?1.10:1.18;
 const desired=Math.max(.5,(.35+x.value*factor+(x.quality-75)*.065+x.need*.05));
 const budgetPace=spots===1?funds:avg*(difficulty==='hard'?1.65:1.48);
 const threshold=Math.floor(Math.min(desired,budgetPace,cap(s,t)/2)*2)/2;
 const minBid=(a.bidUnits+1)/2;
 return minBid<=threshold?{type:'bid',playerId:a.playerId,amount:minBid,revision:s.revision}:
  {type:'pass',playerId:a.playerId,revision:s.revision};
}
