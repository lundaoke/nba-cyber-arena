import assert from 'node:assert/strict';
import {database} from '../src/data.mjs';
import {advanceGame,playGame} from '../src/simulate.mjs';
import {createExpeditionCoach} from '../src/expedition-coaches.mjs';
import {npcCoach} from '../src/npc.mjs';
import {resolveTeamCores,applyTeamCorePlan} from '../src/team-cores.mjs';
import {validatePlan} from '../src/coach.mjs';
import {pairEligible,synergyCatalog} from '../src/traits.mjs';
const {players}=database,seeds=[127,2027,3029];
const groups=[['Magic','Curry','John Stockton'],['Jordan','Kobe','Klay'],['LeBron','Bird','Pippen'],['Duncan','Garnett','Dirk'],['Wilt','Shaq','Jokic']];
const support=['derek_fisher','danny_green','shane_battier','robert_horry','brook_lopez'];
const opp=['Chris Paul','Dwyane Wade','Paul Pierce','Malone','Robinson'];
const sum=(a,k)=>a.reduce((n,x)=>n+(x[k]??0),0);
const rnd=n=>+n.toFixed(2);
const count=(map,k,n=1)=>map[k]=(map[k]??0)+n;
const card=id=>{assert.ok(players[id],id);return structuredClone(players[id])};
const results=[];
function makeCoaches(teams,core){
 const c=createExpeditionCoach('popovich','trust'),r=npcCoach('normal','balanced');
 const core0=resolveTeamCores(teams[0],{primary:[core],auxiliary:null}),core1=resolveTeamCores(teams[1]);
 return [c,r].map((choose,t)=>async raw=>{
  const view={...raw,teamCores:t?core1:core0};
  const plan=await choose(view);
  const fixed={...plan,lineup:teams[t].map(x=>x.n),defense:'stay',matchups:{}};
  delete fixed.doubleTarget;
  return applyTeamCorePlan(validatePlan(fixed,view),view,{preferTactics:true})
 });
}
for(let slot=0;slot<5;slot++)for(const player of groups[slot]){
 assert.ok(players[player].pos.includes(slot),player);
 const ids=[...support];ids[slot]=player;
 const teams=[ids,opp].map(t=>t.map(card));
 const before=JSON.stringify(teams);
 for(const mode of ['classic','spatial']){
  const rows=[],links={},roles={},shotTypes={};
  for(const seed of seeds){
   let snapshot;
   for(let q=1;q<=3;q++){
    ({snapshot}=await advanceGame({teams,seed,coaches:makeCoaches(teams,player),simulation:mode},snapshot,{interactive:true,finishPeriod:true}));
    assert.equal(snapshot.s.q,q+1);
   }
   const s=snapshot.s;assert.ok(s.seconds.flat().every(t=>Math.abs(t-2160)<.11),'fixed 36 min not attained');
   assert.equal(JSON.stringify(teams),before);
   const p=s.stats[0][slot];assert.equal(p.n,player);
   let callCount=0,catchCount=0,partner=0,linksOwn=0,linksBoth=0;
   for(const r of s.history){
    const used=new Set();
    for(const l of r.synergies??[]){
     assert.ok(!used.has(l.team));used.add(l.team);
     assert.notEqual(l.actor,l.partner);assert.equal(l.onCourt.length,5);
     assert.ok(l.onCourt.includes(l.actor)&&l.onCourt.includes(l.partner));
     assert.ok(pairEligible(l.id,teams[l.team].find(p=>p.n===l.actor),teams[l.team].find(p=>p.n===l.partner)));
     count(links,l.id);linksBoth++;if(l.team===0)linksOwn++;
    }
    if(r.team!==0||!r.events)continue;
    for(const e of r.events){
     if(e.event==='call'&&e.p===player)callCount++;
     if(e.event==='catch'&&e.p===player)catchCount++;
     if(e.event==='call'&&e.calledPartner===player)partner++;
     if(e.event==='shot'&&e.p===player&&(e.made||!e.foul))count(shotTypes,e.subtype??e.type??'unknown');
    }
   }
   for(const d of snapshot.actions){const plan=d.plans[0];count(roles,(plan.playerTactics?.[player]?.role??'none')+'/'+(plan.handler===player?'handler':'other'));}
   rows.push({seed,poss:s.poss[0],oppPoss:s.poss[1],pts:p.pts,fga:p.fga,fgm:p.fgm,tpa:p.tpa,tpm:p.tpm,fta:p.fta,ftm:p.ftm,reb:p.orb+p.drb,orb:p.orb,drb:p.drb,ast:p.ast,stl:p.stl,blk:p.blk,to:p.to,pf:p.pf,teamPts:s.score[0],oppPts:s.score[1],teamFga:sum(s.stats[0],'fga'),callCount,catchCount,partner,linksOwn,linksBoth});
  }
  const poss=sum(rows,'poss'),n=rows.length;
  const rate=Object.fromEntries(['pts','fga','fta','tpa','reb','orb','drb','ast','stl','blk','to','pf','teamPts','teamFga','callCount','catchCount','partner','linksOwn'].map(k=>[k,rnd(sum(rows,k)*100/poss)]));
  const avg=Object.fromEntries(['pts','fga','fgm','fta','tpa','reb','ast','stl','blk','to','teamPts','oppPts','poss','linksOwn','linksBoth'].map(k=>[k,rnd(sum(rows,k)/n)]));
  const rec={slot,player,mode,avg,rate,fgPct:sum(rows,'fga')?rnd(sum(rows,'fgm')*100/sum(rows,'fga')):null,threePct:sum(rows,'tpa')?rnd(sum(rows,'tpm')*100/sum(rows,'tpa')):null,links,roles,shotTypes,rows};
  results.push(rec);console.log(JSON.stringify(rec));
 }
}
