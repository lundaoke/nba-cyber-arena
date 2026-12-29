import {database} from '../src/data.mjs';
import {historicalDuelRosters} from '../src/expedition.mjs';
import {playGame} from '../src/simulate.mjs';
import {createExpeditionCoach} from '../src/expedition-coaches.mjs';
import {npcCoach} from '../src/npc.mjs';
const teams=[['rajon_rondo','Allen Iverson','LeBron','PG13','AD','lamarcus_aldridge','Elvin Hayes','chris_bosh','Nate Thurmond','danny_green','shane_battier','draymond_green'].map(id=>database.players[id]),historicalDuelRosters(['celtics-1986','top-ten']).teams[0]];
const d=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const active=new Set(['advance','initiate','screen','read','pass','drive','postUp']);
for(const seed of [42,107,271]){
 const g=await playGame({teams,seed,simulation:'spatial',coaches:[createExpeditionCoach('popovich','trust'),npcCoach('normal')]});
 let crowded=[],turns=[],duplicates=[],rows=0;
 for(const [ri,r] of g.history.entries()){
  const sp=r.spatial;if(!sp)continue;rows++;
  let ids=sp.ids,groups=new Map(),defHistory=new Map();
  for(const f of sp.frames){
   if(f[101])ids=f[101];
   const P=Array.from({length:10},(_,i)=>{let o=11+i*9;return {id:ids[i],p:f.slice(o,o+2),v:f.slice(o+2,o+4),t:f.slice(o+5,o+7),a:f[o+7]}});
   const inplay=active.has(f[3]);
   for(const t of [0,1]){
    let keys=new Set;
    for(let i=t*5;i<t*5+5;i++)for(let j=i+1;j<t*5+5;j++)for(let k=j+1;k<t*5+5;k++){
     const pp=[P[i],P[j],P[k]],ds=[d(pp[0].p,pp[1].p),d(pp[0].p,pp[2].p),d(pp[1].p,pp[2].p)];
     const key=pp.map(p=>p.id).join('|')+':'+f[3];if(inplay&&Math.max(...ds)<1.25){keys.add(key);const prev=groups.get(key);if(!prev)groups.set(key,{start:f[0],clock:f[1],p:pp.map(p=>[p.id,p.p,p.t,p.a]),ri,team:t,phase:f[3],action:sp.action,off:r.team});else if(f[0]-prev.start>=8&&!prev.done){crowded.push({...prev,end:f[0]});prev.done=true}}
    }
    for(const key of groups.keys())if(!keys.has(key)&&groups.get(key).team===t)groups.delete(key);
   }
   if(inplay&&sp.action==='transition'){
    const off=r.team*5;for(let i=off;i<off+5;i++)for(let j=i+1;j<off+5;j++)if(d(P[i].t,P[j].t)<.02&&P[i].a==='sprint'&&P[j].a==='sprint'&&duplicates.length<10)duplicates.push({ri,tick:f[0],clock:f[1],players:[P[i],P[j]]});
   }
   for(let i=(1-r.team)*5;i<(1-r.team)*5+5;i++){
    const p=P[i],key=p.id;let h=defHistory.get(key);
    if(!inplay||!h||h.phase!==f[3]||h.owner!==f[4]||h.a!==p.a||d(h.t,p.t)>.45){h={phase:f[3],owner:f[4],a:p.a,t:p.t,frames:[],reversals:[],last:p.v};defHistory.set(key,h)}
    const v=p.v,l=Math.hypot(...v),prev=Math.hypot(...h.last);
    if(l>.45&&prev>.45&&(v[0]*h.last[0]+v[1]*h.last[1])/(l*prev)<-.45)h.reversals.push({tick:f[0],p:p.p,prev:h.last,v,t:p.t});
    if(l>.45)h.last=v;
    h.frames.push(f[0]);if(h.frames.length>30){const limit=f[0]-60;h.reversals=h.reversals.filter(r=>r.tick>=limit)}
    if(h.reversals.length>=2&&!h.done){turns.push({ri,phase:f[3],clock:f[1],action:sp.action,defense:sp.defense,player:key,state:p.a,reversals:h.reversals.slice(),owner:ids[f[4]]});h.done=true}
   }
  }
 }
 console.log(JSON.stringify({seed,score:g.score,rows,crowds:crowded.length,crowdExamples:crowded.slice(0,3),duplicates:duplicates.slice(0,3),turns:turns.length,turnExamples:turns.slice(0,3)}));
}
