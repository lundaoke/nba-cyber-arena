/** Shared projection for saved recordings and the public segment of a live game. */
const plays=new Set(['roll','pop','handoff','offball','post','isolation','transition']);
const defenses=new Set(['stay','help','drop','switch','double','switchAll','hedge','under','zone23','press']);
const token=v=>typeof v==='string'&&/^[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(v);
const between=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
const whole=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
export const validPlayingTime=(v,simulation)=>typeof v==='number'&&v>=0&&
  Number.isSafeInteger(simulation==='spatial'?v*10:v);

// Only public observations. The archive's projectEvent separately retains passRisk.
const eventFields=['tick','text','distance','defenderDistance','clearance','spacing','mismatch','shotClock',
  'skill','from','to','actor','receiver','action','phase','shooter','helper','x','y','z','def','blocked','earlyRead','continuation',
  'assist','blocker','screener','foul','target','sizeGap','postEdge','bigMismatch','coverage','arcCatch',
  'insideChoice','postAction','fronted','receivedAs','rollCatch','reception','passWindow','leftOpen','passRoute','doubleLoad','calledPartner'];
export function spatialEvent(event){
  const out={};
  for(const k of eventFields){
    if(!Object.hasOwn(event,k))continue;
    const v=event[k];
    if(k==='tick'&&!whole(v,0,Number.MAX_SAFE_INTEGER))throw Error('Invalid spatial event tick');
    if(v===null||Number.isFinite(v)||typeof v==='boolean'||typeof v==='string'&&v.length<=256)out[k]=v;
  }
  return out;
}

// The wire format uses 11 game values followed by ten nine-value player rows.
// A substitution can append an updated ID order. Copy only these plain values.
export function spatialProjection(teams){
  const roster=teams.map(team=>new Set(team.map(p=>p.n??p.id)));
  function order(ids){
    if(!Array.isArray(ids)||ids.length!==10||new Set(ids).size!==10)throw Error('Invalid spatial lineup');
    for(let i=0;i<10;i++)if(!roster[i<5?0:1].has(ids[i]))throw Error('Invalid spatial player ID');
    return [...ids];
  }
  let tick=-1;
  function frame(row){
    if(!Array.isArray(row)||(row.length!==101&&row.length!==102)||
       !whole(row[0],tick<0?0:tick,Number.MAX_SAFE_INTEGER)||!between(row[1],0,720)||
       !between(row[2],0,24)||!token(row[3])||!whole(row[4],-1,9)||
       !between(row[5],-3,32)||!between(row[6],-3,19)||!between(row[7],0,30)||
       !whole(row[8],0,10000)||!whole(row[9],0,10000)||!token(row[10]))throw Error('Invalid spatial frame');
    tick=row[0];
    for(let j=11;j<101;j+=9){
      if(!between(row[j],-3,32)||!between(row[j+1],-3,19)||!between(row[j+2],-40,40)||
         !between(row[j+3],-40,40)||!between(row[j+4],-360,360)||
         !between(row[j+5],-3,32)||!between(row[j+6],-3,19)||
         !token(row[j+7])||!between(row[j+8],0,100))throw Error('Invalid spatial player frame');
    }
    const copy=row.slice(0,101);
    if(row.length===102)copy.push(order(row[101]));
    return copy;
  }
  return value=>{
    const {v,ids,dir,action,defense,focus,frames}=value??{};
    if(v!==1||![-1,1].includes(dir)||!plays.has(action)||!defenses.has(defense)||
       focus!=='auto'&&!plays.has(focus)||!Array.isArray(frames)||!frames.length)throw Error('Invalid spatial possession');
    return {v,ids:order(ids),dir,action,defense,focus,frames:Array.from(frames,frame)};
  };
}
