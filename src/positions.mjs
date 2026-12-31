// Position preferences are coaching estimates, independent of ratings and
// the set of compatible slots. Some older cards list slots in numeric order.
// Key these corrections by person and source season so aliases, older saves
// and historical copies work without rewriting the underlying cards.
const orders = new Map([
  ['lebron_james:2012–13', [2,3,0]],
  ['lebron_james:2017–18', [2,3,0]],
  ['paul_george:2018–19', [2,1,3]],
  ['scottie_pippen:1993–94', [2,1,3]],
  ['kawhi_leonard:2016–17', [2,3,1]],
  ['jimmy_butler:2022–23', [2,3,1]],
  ['dwyane_wade:2008–09', [1,0,2]],
  ['james_harden:2017–18', [1,0]]
]);

/** Main slot first, then secondary, then emergency options. Custom and
 * separately authored season rosters already carry an explicit order. */
export function positionOrder(p){
  const slots=p.pos??[];
  if(slots.length<2||p.custom||p.team)return slots;
  const order=orders.get((p.canonicalId??p.n)+':'+(p.sourceSeason??p.season));
  if(!order)return slots;
  return [...order.filter(k=>slots.includes(k)),...slots.filter(k=>!order.includes(k))];
}
export const primaryPosition=p=>positionOrder(p)[0];
export function positionFit(p,slot){
  const rank=positionOrder(p).indexOf(slot);
  return rank<0?0:rank===0?1:rank===1?.85:.45;
}
export const comparePlayerId=(a,b)=>a.n<b.n?-1:a.n>b.n?1:0;

// One planning slot per player. Interchange the guard preferences only
// when the card provides enough evidence to distinguish their duties.
function planningOrder(p){
  const order=[...(p.positions??positionOrder(p))];
  if(!order.includes(0)||!order.includes(1))return order;
  const {pass,rim,mid,three}=p.skills??{};
  const creation=(p.pass??pass)+p.handle;
  const shots=(p.r?.slice(0,3)??[rim,mid,three]).filter(Number.isFinite).sort((a,b)=>b-a);
  const scoring=shots[0]+shots[1];
  if(!Number.isFinite(creation+scoring)||creation===scoring)return order;
  const a=order.indexOf(0),b=order.indexOf(1);
  if((creation>scoring)!==(a<b))[order[a],order[b]]=[1,0];
  return order;
}

// Dynamic programming over five headcounts. Keep the best preference
// cost for each distribution, then minimize pairs sharing a slot. This
// allows chains of moves and never depends on recruitment order.
export function rosterPositions(roster){
  const players=roster.map((p,i)=>({n:p.n??p.id,i,order:planningOrder(p)})).sort(comparePlayerId);
  let states=[{counts:[0,0,0,0,0],cost:0,slots:[]}];
  for(const {order} of players){
    const next=new Map();
    for(const row of states)for(const [rank,slot] of (order.length?order:[null]).entries()){
      const counts=row.counts.slice(),cost=row.cost+rank;
      if(slot!==null)counts[slot]++;
      const key=counts.join(',');
      if(!next.has(key)||cost<next.get(key).cost)next.set(key,{counts,cost,slots:[...row.slots,slot]});
    }
    states=next.values();
  }
  const pairs=row=>row.counts.reduce((s,n)=>s+n*(n-1)/2,0);
  const best=[...states].sort((a,b)=>pairs(a)-pairs(b)||a.cost-b.cost)[0];
  const slots=[];
  players.forEach(({i},index)=>{slots[i]=best.slots[index]});
  return {counts:best.counts,slots};
}

// Recruitment can value a secondary option without counting it as a
// second full-time starter. Eligibility and budget checks still use pos.
export function positionDepth(team){
  const totals=[0,0,0,0,0];
  for(const p of team)for(const slot of p.pos??[]){
    if(Number.isInteger(slot)&&slot>=0&&slot<5)totals[slot]+=Math.round(100*positionFit(p,slot));
  }
  return totals.map(n=>n/100);
}
export const depthValue=(depth,first,second)=>
  first*Math.min(1,depth)+second*Math.min(1,Math.max(0,depth-1));
export function depthGain(depth,p,k,first,second){
  return depthValue(depth[k]+positionFit(p,k),first,second)-depthValue(depth[k],first,second);
}

/** Score one assignment for each distinct set of five. Resolve ties using
 * stable card IDs, never source roster order. The optional team bonus must
 * depend on membership only. Do not reorder manually submitted lineups. */
export function assignFive(eligible,score,{required=null,bonus=null}={}){
  if(eligible.length<5)throw Error('No eligible fifth player');
  const players=[...eligible].sort(comparePlayerId);
  let sets=new Map([[0,{value:0,line:[]}]]);
  for(let slot=0;slot<5;slot++){
    const next=new Map(),values=players.map(p=>score(p,slot));
    for(const [mask,row] of sets)for(let i=0;i<players.length;i++){
      const bit=1<<i;
      if(mask&bit)continue;
      const key=mask|bit,value=row.value+values[i];
      const prev=next.get(key);
      if(!prev||value>prev.value)next.set(key,{value,line:[...row.line,players[i]]});
    }
    sets=next;
  }
  let best=null,highest=-Infinity;
  for(const {line,value} of sets.values()){
    if(required&&!line.some(p=>p.n===required))continue;
    const total=value+(bonus?bonus(line):0);
    if(total>highest){best=line;highest=total}
  }
  if(!best)throw Error('Cannot assign required starting five');
  return best;
}
