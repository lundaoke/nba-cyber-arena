import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

// Follow just the observed action. A later pass, another help rotation or
// a putback cannot turn an earlier failed opportunity into a success.
export function pairOutcome(events,x,spatial){
 const next=events.slice(x.at);
 if(x.id==='rebound-runner'){
  const first=next.find(e=>['shot','to','foul','violation','offfoul','technical','buzzer'].includes(e.event));
  return first?.event==='shot'&&!!first.trans;
 }
 if(!spatial){
  const e=next.find(e=>e.tactic);
  if(!e)return false;
  if(x.id==='brain-shooter')return (e.entryReception??e.reception)==='ready';
  if(x.id==='brain-roll')return e.screenWon===true;
  return x.id==='lockdown-rim'?e.rotator===x.partner:!e.rotator;
 }
 if(x.id==='brain-shooter'){
  const e=next.find(e=>['catch','to','violation','buzzer'].includes(e.event));
  return e?.event==='catch'&&e.from===x.actor&&e.p===x.partner&&e.reception==='ready';
 }
 if(x.id==='brain-roll'){
  const e=next.find(e=>['catch','release','to','violation','foul','buzzer'].includes(e.event));
  return e?.event==='catch'&&e.from===x.actor&&e.p===x.partner&&e.rollCatch;
 }
 const first=next.find(e=>['release','pass','help'].includes(e.event)||e.phase!=='drive');
 if(x.id==='lockdown-rim')return first?.event==='help'&&first.phase==='drive'&&first.helper===x.partner;
 return ['release','pass'].includes(first?.event);
}

export function auditSynergies(history,mode,totals={}){
 for(const f of history){
  const activated=new Set();
  for(const x of f.synergyOpportunities??[]){
   const row=totals[x.id]??={actions:0,eligible:0,activated:0,completed:0};
   row.actions++;
   if(x.eligible)row.eligible++;
   if(!x.activated)continue;
   assert.ok(x.eligible&&!activated.has(x.team));
   assert.ok(f.synergies?.some(p=>p.team===x.team&&p.id===x.id&&p.actor===x.actor&&p.partner===x.partner));
   activated.add(x.team);
   row.activated++;
   if(pairOutcome(f.events,x,mode==='spatial'))row.completed++;
  }
  if(f.synergyOpportunities)assert.equal(activated.size,f.synergies?.length??0);
 }
 return totals;
}

// Aggregate over actual opportunities, not an average of per-player ratios.
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const rows=readFileSync(0,'utf8').trim().split(/\r?\n/).map(line=>JSON.parse(line));
 const rate=(n,d)=>d?+(100*n/d).toFixed(2):null;
 for(const mode of ['classic','spatial']){
  const data=rows.filter(x=>x.mode===mode);
  const possessions=data.flatMap(x=>x.rows).reduce((n,g)=>n+g.poss+g.oppPoss,0);
  const totals={};
  for(const row of data)for(const [id,counts] of Object.entries(row.synergyAudit)){
   const t=totals[id]??={};
   for(const [k,v] of Object.entries(counts))t[k]=(t[k]??0)+v;
  }
  for(const t of Object.values(totals)){
   t.per100Actions=rate(t.activated,t.actions);
   t.per100Eligible=rate(t.activated,t.eligible);
   t.per100Possessions=rate(t.activated,possessions);
  }
  console.log(JSON.stringify({mode,possessions,totals}));
 }
}
