// The match owns exactly one energy value per roster slot. No career or series state.
export const ENERGY_MIN=0;
export const ENERGY_MAX=100;
// Effort and recovery are measured in points. Store the balance as a percentage
// so every consumer (including coaches and shot math) sees the same scale.
export const ENERGY_CAPACITY=120;
export const energyPercent=value=>Math.max(ENERGY_MIN,Math.min(ENERGY_MAX,value));
// Each band gives a range of form, not a multiplier on player ratings.
// One draw per player per possession is reused for every check in that possession.
const bands=[
  [100,100,100],[70,99,100],[55,88,96],[40,73,85],
  [30,54,70],[15,24,46],[0,0,19]
];
export function readiness(percent,draw=.5){
  const level=energyPercent(percent);
  const [,low,high]=bands.find(([floor])=>level>=floor);
  return low+(high-low)*Math.max(0,Math.min(1,draw));
}
const pointsToPercent=points=>points/ENERGY_CAPACITY*100;
export const DEFAULT_RECOVERY=75;
function validateRating(value,key){
  if(!Number.isFinite(value)||value<0||value>100)throw new RangeError(key+' must be a finite number in [0, 100]');
  return value;
}
export function recoveryOf(player){
  return player.recovery===undefined?DEFAULT_RECOVERY:validateRating(player.recovery,'recovery');
}

// Each minute restores a fraction of the remaining deficit. Splitting the
// same rest into smaller clock ticks cannot generate free recovery.
export function recover(percent,seconds,recovery=DEFAULT_RECOVERY){
  validateRating(percent,'energy');
  validateRating(recovery,'recovery');
  if(!Number.isFinite(seconds)||seconds<0)throw new RangeError('Rest seconds must be finite and non-negative');
  if(percent===ENERGY_MAX||seconds===0)return percent;
  const rate=.012+.00048*recovery;
  return energyPercent(percent+(ENERGY_MAX-percent)*-Math.expm1(-rate*seconds/60));
}
export const exert=(percent,points,stamina)=>energyPercent(percent-
  pointsToPercent(points*Math.max(.90,Math.min(1.35,1+(95-stamina)*.009))));

// Baseline movement excludes the discrete efforts below. A timeout is short;
// a half-time break is longer than a normal quarter or overtime break.
export const ENERGY_RATES=Object.freeze({
  courtPerMinute:1.23,timeout:45,period:120,half:360
});

// Within one live sequence, overlapping descriptions of the same effort pay
// only the largest cost. Separate phases (e.g. a screen then a shot) accumulate.
const activity={
  advance:['advance',.26], sprint:['advance',.26],
  cut:['route',.31], roll:['route',.25], offball:['route',.40], pop:['route',.21],
  screen:['screen',.34],handoff:['screen',.12],
  shot:['finish',.12],inside:['finish',.28],drive:['finish',.58],post:['finish',.36],
  trail:['defense',.18],guard:['defense',.20],close:['defense',.29],
  rotate:['defense',.38],trap:['defense',.49],press:['defense',.38],
  crash:['glass',.38],pursue:['glass',.25],boxOut:['glass',.20],freeThrow:['glass',.10]
};

export function liveEffort(teams,energy,paid=[{},{}],plans=null,defenseWork=null,pacing=null){
  return function charge(team,i,action,scale=1){
    const [phase,units]=activity[action];
    if(pacing?.[team]?.[i]&&scale>0&&action!=='trail')pacing[team][i].active=false;
    // Marking still costs effort at zero discretionary involvement.
    // Apply intensity before phase deduplication; never refund spent energy.
    const defense=phase==='defense';
    const points=defense?plans?.[team]?.playerTactics?.[teams[team][i].n]?.defensePoints:null;
    const involvement=points==null?1:.5+.1*points;
    const key=i+'/'+phase,amount=units*scale*involvement,previous=paid[team][key]??0;
    if(amount<=previous)return;
    paid[team][key]=amount;
    const before=energy[team][i];
    energy[team][i]=exert(before,amount-previous,teams[team][i].stam);
    if(defense&&defenseWork)defenseWork[team][i]+=before-energy[team][i];
  };
}

export function validateEnergyMap(input,ids,{complete=false,field='initialEnergyByPlayer'}={}){
  const roster=new Set(ids);
  if(input===undefined&&!complete)input={};
  if(!input||typeof input!=='object'||Array.isArray(input)||
     ![Object.prototype,null].includes(Object.getPrototypeOf(input))){
    throw new TypeError(field+' must be a plain object keyed by player ID');
  }
  const values=new Map();
  for(const id of Reflect.ownKeys(input)){
    if(typeof id!=='string'||!roster.has(id))throw new RangeError(field+': unknown player ID '+String(id));
    const descriptor=Object.getOwnPropertyDescriptor(input,id);
    if(!descriptor?.enumerable||!Object.hasOwn(descriptor,'value')||!Number.isFinite(descriptor.value)){
      throw new TypeError(field+'['+id+'] must be a finite number');
    }
    if(descriptor.value<ENERGY_MIN||descriptor.value>ENERGY_MAX){
      throw new RangeError(field+'['+id+'] must be in ['+ENERGY_MIN+', '+ENERGY_MAX+']');
    }
    values.set(id,descriptor.value);
  }
  if(complete&&values.size!==roster.size)throw new RangeError(field+' must contain every roster ID');
  // fromEntries preserves even "__proto__" as an own data property.
  return Object.fromEntries(Array.from(roster,id=>[id,values.get(id)??ENERGY_MAX]));
}

export function openingEnergy(teams,input){
  const ids=teams.flat().map(p=>p.n);
  if(ids.some(id=>typeof id!=='string'||!id.trim())||new Set(ids).size!==ids.length){
    throw new Error('Game rosters require unique, non-empty player IDs (player.n)');
  }
  return validateEnergyMap(input,ids);
}

export function valuesByPlayer(stats,values){
  return Object.fromEntries(stats.flatMap((team,t)=>team.map((p,i)=>[p.n,values[t][i]])));
}

// Short, uninterrupted low-load spells on court. The first quiet possession
// costs normal effort. From the second, replace passive floor cost with a
// fraction of bench recovery. Actual work always breaks the spell.
export function beginLightPlay(s,teams,plans,act){
 if(!s.pacing)return;
 for(const [t,rows] of s.pacing.entries())for(const [i,row] of rows.entries()){
  if(!row)continue;
  const p=teams[t][i],order=plans[t].playerTactics?.[p.n];
  row.active=act[t].includes(i)&&order?.saving===true&&s.energy[t][i]<70;
  if(!row.active||row.q!==s.q)row.quiet=false;
  row.q=s.q;row.start=s.energy[t][i];row.seconds=s.seconds[t][i];row.clock=s.clock;
 }
}
export function endLightPlay(s,teams,events){
 if(!s.pacing)return;
 for(const [t,rows] of s.pacing.entries())for(const [i,row] of rows.entries()){
  if(!row)continue;
  const p=teams[t][i],seconds=row.clock-s.clock;
  const quiet=row.active&&seconds>=3&&Math.abs(s.seconds[t][i]-row.seconds-seconds)<.01&&
   !events.some(e=>e.p===p.n||e.screener===p.n||e.helper===p.n||e.steal===p.n||e.block===p.n);
  if(quiet&&row.quiet){
   const after=Math.min(70,recover(row.start,seconds*.25*(s.spatial?.world?.coreRecovery?.includes(t)&&p.pacingCore?3.5:1),recoveryOf(p)));
   row.gained+=after-row.start;row.count++;
   s.energy[t][i]=after;
  }
  row.quiet=quiet;row.active=false;
 }
}
