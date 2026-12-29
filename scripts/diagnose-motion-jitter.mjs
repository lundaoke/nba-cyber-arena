import {database} from '../src/data.mjs';
import {historicalDuelRosters} from '../src/expedition.mjs';
import {playGame,summarize} from '../src/simulate.mjs';
import {createExpeditionCoach} from '../src/expedition-coaches.mjs';
import {npcCoach} from '../src/npc.mjs';
const teams=[['rajon_rondo','Allen Iverson','LeBron','PG13','AD','lamarcus_aldridge','Elvin Hayes','chris_bosh','Nate Thurmond','danny_green','shane_battier','draymond_green'].map(id=>database.players[id]),historicalDuelRosters(['celtics-1986','top-ten']).teams[0]];
const d=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const active=new Set(['advance','initiate','screen','read','pass','drive','postUp']);
const settling=new Set(['idle','boxOut','crash','pursue','retreat','freeThrow','shoot']);
const round=x=>Math.round(x*1000)/1000;
const mean=xs=>xs.length?round(xs.reduce((s,x)=>s+x,0)/xs.length):null;
for(const seed of process.argv.includes('--extra')?[812,3912,7129]:[42,107,271]){
 const g=await playGame({teams,seed,simulation:'spatial',coaches:[createExpeditionCoach('popovich','trust'),npcCoach('normal')]});
 let crowded=[],turns=[],duplicates=[],rows=0;
 const liveCrowds=[],routes=[],events={};
 // Require a stable defensive assignment and a genuine initial trip.
 // A route that never arrives contributes to total count, path and net
 // displacement but cannot contribute a fictitious zero arrival time.
 function finish(h){
  if(h?.owner>=0&&h.end-h.start>=8&&d(h.origin,h.t)>.6)routes.push(h);
 }
 for(const [ri,r] of g.history.entries()){
  const sp=r.spatial;if(!sp)continue;rows++;
  for(const e of r.events)events[e.event]=(events[e.event]??0)+1;
  let ids=sp.ids,groups=new Map(),liveGroups=new Map(),defHistory=new Map();
  for(const f of sp.frames){
   if(f[101]){
    ids=f[101];
    for(const h of defHistory.values())finish(h);
    groups.clear();liveGroups.clear();defHistory.clear();
   }
   const P=Array.from({length:10},(_,i)=>{let o=11+i*9;return {id:ids[i],p:f.slice(o,o+2),v:f.slice(o+2,o+4),t:f.slice(o+5,o+7),a:f[o+7]}});
   const inplay=active.has(f[3]);
   for(const t of [0,1]){
    const keys=new Set,liveKeys=new Set;
    for(let i=t*5;i<t*5+5;i++)for(let j=i+1;j<t*5+5;j++)for(let k=j+1;k<t*5+5;k++){
     const pp=[P[i],P[j],P[k]],ds=[d(pp[0].p,pp[1].p),d(pp[0].p,pp[2].p),d(pp[1].p,pp[2].p)];
     if(!inplay||Math.max(...ds)>=1.25)continue;
     const key=pp.map(p=>p.id).join('|')+':'+f[3];
     keys.add(key);
     const prev=groups.get(key);
     if(!prev)groups.set(key,{start:f[0],clock:f[1],p:pp.map(p=>[p.id,p.p,p.t,p.a]),ri,team:t,phase:f[3],action:sp.action,off:r.team});
     else if(f[0]-prev.start>=8&&!prev.done){crowded.push({...prev,end:f[0]});prev.done=true}
     // Headline count above retains #10's original definition. Require
     // actual live footwork and uninterrupted possession for this subset.
     if(f[4]<0||pp.some(p=>settling.has(p.a)))continue;
     const liveKey=key+':'+f[4];
     liveKeys.add(liveKey);
     let group=liveGroups.get(liveKey);
     if(!group){
      group={start:f[0],phase:f[3],team:t,off:r.team,ri};
      liveGroups.set(liveKey,group);
     }
     if(f[0]-group.start>=8){
      if(!group.end)liveCrowds.push(group);
      group.end=f[0];
     }
    }
    for(const key of groups.keys())if(!keys.has(key)&&groups.get(key).team===t)groups.delete(key);
    for(const [key,group] of liveGroups)if(group.team===t&&!liveKeys.has(key))liveGroups.delete(key);
   }
   if(inplay&&sp.action==='transition'){
    const off=r.team*5;for(let i=off;i<off+5;i++)for(let j=i+1;j<off+5;j++)if(d(P[i].t,P[j].t)<.02&&P[i].a==='sprint'&&P[j].a==='sprint'&&duplicates.length<10)duplicates.push({ri,tick:f[0],clock:f[1],players:[P[i],P[j]]});
   }
   for(let i=(1-r.team)*5;i<(1-r.team)*5+5;i++){
    const p=P[i],key=p.id;let h=defHistory.get(key);
    if(!inplay||settling.has(p.a)){finish(h);defHistory.delete(key);continue}
    if(!h||h.phase!==f[3]||h.owner!==f[4]||h.a!==p.a||d(h.t,p.t)>.45){
     finish(h);
     h={phase:f[3],owner:f[4],a:p.a,t:p.t,start:f[0],origin:p.p,end:f[0],point:p.p,path:0,reversals:[],last:p.v};
     defHistory.set(key,h);
    }
    h.path+=d(p.p,h.point);h.point=p.p;h.end=f[0];
    if(d(p.p,p.t)<=.45)h.arrival??=(f[0]-h.start)/10;
    const v=p.v,l=Math.hypot(...v),prev=Math.hypot(...h.last);
    if(l>.45&&prev>.45&&(v[0]*h.last[0]+v[1]*h.last[1])/(l*prev)<-.45)h.reversals.push({tick:f[0],p:p.p,prev:h.last,v,t:p.t});
    if(l>.45)h.last=v;
    if(f[0]-h.start>60)h.reversals=h.reversals.filter(r=>r.tick>=f[0]-60);
    if(h.reversals.length>=2&&!h.done){turns.push({ri,phase:f[3],clock:f[1],action:sp.action,defense:sp.defense,player:key,state:p.a,reversals:h.reversals.slice(),owner:ids[f[4]]});h.done=true}
   }
  }
  for(const h of defHistory.values())finish(h);
 }
 const durations=liveCrowds.map(h=>(h.end-h.start)/10),arrived=routes.filter(h=>h.arrival!==undefined);
 console.log(JSON.stringify({seed,score:g.score,rows,crowds:crowded.length,crowdExamples:crowded.slice(0,3),duplicates:duplicates.slice(0,3),
  turns:turns.length,turnExamples:turns.slice(0,3),heldTurns:turns.filter(h=>h.owner!==undefined).length,
  live:{crowds:liveCrowds.length,advance:liveCrowds.filter(h=>h.phase==='advance').length,
   defending:liveCrowds.filter(h=>h.team!==h.off).length,meanSeconds:mean(durations),maxSeconds:durations.length?Math.max(...durations):null},
  routes:{count:routes.length,arrived:arrived.length,meanSeconds:mean(arrived.map(h=>h.arrival)),
   meanPath:mean(routes.map(h=>h.path)),meanNet:mean(routes.map(h=>d(h.origin,h.point)))},
  possessions:g.possessions,box:summarize(g),events}));
}
