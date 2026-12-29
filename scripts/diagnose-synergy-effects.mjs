// Isolated mechanism probes. Only compare the first matching opportunity,
// before a previous activation can change either game state or random stream.
import assert from 'node:assert/strict';
import {createEngine} from '../src/engine.mjs';
import {mechanismRosters} from '../test-support/mechanism-rosters.mjs';
import {pairOutcome} from './synergy-audit.mjs';

const samples=Number(process.argv[2]??256);
assert.ok(Number.isSafeInteger(samples)&&samples>0);
const cases=[
 ['brain-shooter','handoff',{r:[82,87,98,60],w:[25,25,46,4]}],
 ['brain-roll','roll',{r:[96,80,77,75],w:[35,35,20,10]}],
 ['lockdown-rim','isolation',{r:[96,80,77,75],w:[35,35,20,10],d:[96,70,98,96]}],
 ['slasher-space','pop',{r:[96,89,88,50],w:[40,15,35,10]}],
 ['rebound-runner','isolation',{r:[96,79,73,50],w:[48,31,18,3],pass:70,handle:80,reb:95}]
];
for(const simulation of ['classic','spatial'])for(const [id,playFocus,profile] of cases){
 const teams=mechanismRosters(),spatial=simulation==='spatial';
 for(const p of teams.flat())Object.assign(p,{pass:99,handle:98,reb:88,d:[80,80,80,80]},structuredClone(profile));
 const engines=[false,true].map(synergies=>createEngine(teams,{},{
  simulation,synergies,halfCourt:id!=='rebound-runner'}));
 const out={simulation,id,samples,matched:0,off:0,on:0,gained:0,lost:0};
 const trackMotion=spatial&&['brain-roll','lockdown-rim','slasher-space'].includes(id);
 if(trackMotion)out.changedTrajectories=0;
 if(!spatial&&id==='brain-shooter')out.improvedWindows=0;
 for(let j=0;j<samples;j++){
  const seed=(Math.imul(j+1,0x9e3779b9)+23109)>>>0||1;
  // Include early and late help, switches, and going under the screen.
  const defense=['stay','help','switch','under'][j%4];
  const plans=teams.map(team=>({lineup:team.slice(0,5).map(p=>p.n),handler:team[0].n,
   pace:0,emphasis:'balanced',defense,crash:'balanced',playFocus}));
  const states=engines.map(g=>g.make(seed));
  // A transition requires a real prior miss and defensive rebound.
  for(let step=0;step<(id==='rebound-runner'?5:1);step++){
   const frames=engines.map((g,i)=>g.play(states[i],plans,false,undefined,trackMotion));
   for(const [i,s] of states.entries())engines[i].validate(s);
   const trial=frames[1].synergyOpportunities?.find(x=>x.activated);
   if(!trial){
    assert.deepEqual(frames[0],frames[1]);
    assert.equal(states[0].seed,states[1].seed);
    continue;
   }
   assert.equal(trial.id,id);
   assert.equal(frames[1].synergies.length,1);
   assert.deepEqual(frames[0].synergyOpportunities.find(x=>x.eligible),{...trial,activated:false});
   if(trackMotion){
    // Compare observed positions at matching ticks. The absence of a
    // binary outcome swing does not imply that a defender never moved.
    const [a,b]=frames.map(f=>f.spatial.frames);
    const byTick=new Map(a.map(r=>[r[0],r]));
    if(b.some(r=>{
     const other=byTick.get(r[0]);
     if(!other)return false;
     for(let k=11;k<101;k+=9)if(r[k]!==other[k]||r[k+1]!==other[k+1])return true;
     return false;
    }))out.changedTrajectories++;
   }
   if(!spatial&&id==='brain-shooter'){
    const [a,b]=frames.map(f=>f.events.slice(trial.at).find(e=>e.passWindow)?.passWindow);
    const rank={tight:0,normal:1,clear:2};
    assert.ok(rank[b]>=rank[a]);
    if(a!==b)out.improvedWindows++;
   }
   const [off,on]=frames.map(f=>Boolean(pairOutcome(f.events,trial,spatial)));
   out.matched++;out.off+=Number(off);out.on+=Number(on);
   out.gained+=Number(on&&!off);out.lost+=Number(off&&!on);
   break;
  }
 }
 console.log(JSON.stringify(out));
}
