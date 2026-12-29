// Run this same observer against two checkouts. It reads completed events
// only. No callbacks into play selection, RNG or scoring.
import assert from 'node:assert/strict';
import {parseArgs} from 'node:util';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const original=[42,107,271,812,3912,7129];
const holdout=[103591,207941,398891];
const extended=[9,53,68,90,104,303,568,1498,7324,9672,14248,23947];
// The verification set also exposed a repeat-entry problem in development.
// Reserve a disjoint sample for the final comparison after the code freeze.
const verification=Array.from({length:18},(_,i)=>Math.imul(5101+i,0x9e3779b9)>>>0);
const independent=Array.from({length:24},(_,i)=>Math.imul(9001+i,0x9e3779b9)>>>0);
const sum=(rows,key)=>rows.reduce((n,r)=>n+r[key],0);
const pct=(n,d)=>d?100*n/d:null;
const mean=a=>a.reduce((n,x)=>n+x,0)/a.length;
const sd=a=>{const avg=mean(a);return Math.sqrt(mean(a.map(x=>(x-avg)**2)))};
const p90=a=>[...a].sort((a,b)=>a-b)[Math.ceil(.9*a.length)-1];

// Count a possession when the watched player starts it on court. For
// scoring shares follow any in-possession substitution, including a
// technical free throw taken during the opponent's possession.
export function observe(game,id){
 const box=game.stats[0],index=box.findIndex(p=>p.n===id);
 assert.ok(index>=0);
 const p=box[index],r={poss:0,points:0,fga:0,fgm:0,assists:0,catches:0,catchFga:0,
  catchMakes:0,quickFga:0,quickMakes:0,quickOpen:0,on:0,onPoints:0,onFga:0,calls:0,drives:0,createdFga:0,
  pocket:0,kick:0,setup:0,earlyCatch:0,earlyAssist:0,continuations:0};
 for(const h of game.history){
  if(!h.events)continue;
  let active=h.lineup[0].includes(id),caught,release,regrouped=false,early;
  if(h.team===0){r.poss++;if(active)r.on++}
  for(const e of h.events){
   if(e.event==='sub'&&e.team===0){
    if(e.from===id)active=false;
    if(e.to===id)active=true;
   }
   if(e.team!==0)continue;
   if(e.event==='ft'||e.event==='shot'){
    r.points+=e.points;
    if(active)r.onPoints+=e.points;
    if(e.p===id)assert.ok(active);
   }
   if(e.event==='call'){
    if(e.p===id)r.calls++;
    // Backcourt outlets and set-up passes end in a new play call and
    // do not create the shot that comes after a fresh organization.
    caught=null;early=null;
   }
   if(e.event==='drive'&&e.p===id)r.drives++;
   if(['pass','orb','inbound','ft'].includes(e.event))caught=null;
   if(e.event==='pass'){
    early=e.earlyRead;
    if(early==='pocket'||early==='kick'||early==='setup')r[early]++;
   }
   if(e.event==='catch'){
    r.catches++;caught=e;regrouped=false;
    if(early)r.earlyCatch++;
    if(e.continuation){assert.equal(e.reception,'ready');r.continuations++}
   }
   if(['drive','postMove','reset'].includes(e.event))regrouped=true;
   if(e.event==='release')release=e;
   if(e.event!=='shot')continue;
   assert.equal(release.p,e.p);
   const official=e.made||!e.foul;
   if(official){r.fga++;if(active)r.onFga++}
   if(e.made)r.fgm++;
   if(e.assist){
    assert.ok(e.made&&e.assist!==e.p);
    assert.equal(e.assist,caught?.from);
    if(early)r.earlyAssist++;
    r.assists++;
   }
   if(caught&&official){
    assert.equal(caught.p,e.p);
    r.catchFga++;if(e.made)r.catchMakes++;
    if(caught.from===id)r.createdFga++;
    // Independent of the model's official assist-credit window.
    if(!regrouped&&release.tick-caught.tick<=20){
     r.quickFga++;if(e.made)r.quickMakes++;
     if(e.contest==='空位')r.quickOpen++;
    }
   }
   caught=null;early=null;
  }
 }
 assert.deepEqual([r.poss,r.points,r.fga,r.fgm,r.assists],
  [game.possessions[0],game.score[0],sum(box,'fga'),sum(box,'fgm'),sum(box,'ast')]);
 assert.ok(r.on&&r.onPoints>=p.pts&&r.onFga>=p.fga&&r.points>0);
 return {...r,seconds:game.seconds[0][index],loss:sum(box,'to')+game.teamTurnovers[0],
  top:pct(Math.max(...box.map(p=>p.pts)),r.points),
  playerPoints:p.pts,playerFga:p.fga,playerAst:p.ast,playerTo:p.to};
}

export function aggregate(rows){
 const total=k=>sum(rows,k),team=k=>pct(total(k),total('poss')),player=k=>pct(total(k),total('on'));
 const attempts=rows.map(r=>r.playerFga),paceAdjusted=rows.map(r=>pct(r.playerFga,r.on));
 const top=rows.map(r=>r.top);
 return {games:rows.length,poss:total('poss'),pts100:team('points'),to100:team('loss'),
  ast100:team('assists'),astPct:pct(total('assists'),total('fgm')),
  catches100:team('catches'),catchFga100:team('catchFga'),catchMakes100:team('catchMakes'),
  quickFga100:team('quickFga'),quickMakes100:team('quickMakes'),quickOpen100:team('quickOpen'),
  pocket:total('pocket'),kick:total('kick'),setup:total('setup'),earlyCatch:total('earlyCatch'),
  earlyAssist:total('earlyAssist'),continuations:total('continuations'),
  topPct:mean(top),topP90:p90(top),topMax:Math.max(...top),
  top40:top.filter(x=>x>=40).length,top50:top.filter(x=>x>=50).length,
  player:{on:total('on'),minutes:total('seconds')/60/rows.length,
   calls100:player('calls'),drives100:player('drives'),createdFga100:player('createdFga'),
   pts100:player('playerPoints'),ast100:player('playerAst'),to100:player('playerTo'),
   fga100:player('playerFga'),fga100SD:sd(paceAdjusted),fga100CV:pct(sd(paceAdjusted),mean(paceAdjusted)),
   fga:mean(attempts),fgaSD:sd(attempts),min:Math.min(...attempts),max:Math.max(...attempts),
   fgaShare:pct(total('playerFga'),total('onFga')),ptsShare:pct(total('playerPoints'),total('onPoints'))}};
}

// Within each fixture compute dispersion over the same seed set first.
// Combining these SDs with equal weights excludes between-fixture variance.
function team(rows){
 const {player,...totals}=aggregate(rows);
 const cases=[...new Set(rows.map(r=>r.name))];
 const metrics=cases.map(name=>aggregate(rows.filter(r=>r.name===name)).player);
 const cv=metrics.map(x=>x.fga100CV).filter(Number.isFinite);
 return {...totals,meanCaseFgaSD:mean(metrics.map(x=>x.fgaSD)),
  meanCaseFga100SD:mean(metrics.map(x=>x.fga100SD)),meanCaseFga100CV:cv.length?mean(cv):null};
}

async function run(){
 const {values}=parseArgs({options:{root:{type:'string'},split:{type:'string',default:'all'}}});
 const samples={original,holdout,extended,verification,independent,all:[...original,...holdout]};
 assert.ok(Object.hasOwn(samples,values.split),'--split original|holdout|extended|verification|independent|all');
 const seeds=samples[values.split];
 const root=resolve(values.root??fileURLToPath(new URL('..',import.meta.url)));
 const load=name=>import(pathToFileURL(resolve(root,'src',name+'.mjs')).href);
 const {database:{players}}=await load('data');
 const {advanceGame,playGame}=await load('simulate');
 const {createExpeditionCoach}=await load('expedition-coaches');
 const {npcCoach}=await load('npc');
 const {resolveTeamCores,applyTeamCorePlan}=await load('team-cores');
 const {historicalDuelRosters}=await load('expedition');
 const {MODEL_VERSION}=await load('engine');
 const {courtBrain}=await load('playbook');
 const cards=ids=>ids.map(id=>structuredClone(players[id]));
 const wide=['derek_fisher','danny_green','shane_battier','robert_horry','brook_lopez'];
 const rival=['Chris Paul','Dwyane Wade','Paul Pierce','Malone','Robinson'];
 const proxy=['rajon_rondo','Allen Iverson','LeBron','PG13','AD','lamarcus_aldridge',
  'Elvin Hayes','chris_bosh','Nate Thurmond','danny_green','shane_battier','draymond_green'];
 const fixed=[['Magic',0],['Magic',0,true],['John Stockton',0],['LeBron',2],
  ['Jokic',4],['Klay',1],['Shaq',4]].map(([id,slot,cross])=>{
   const ids=wide.slice();ids[slot]=id;
   return {id,name:cross?'Magic-cross':id,ids,fixed:true,cross};
  });
 const rotation=['trust','control','star'].map(directive=>({
   name:'journey-'+directive,id:'LeBron',ids:proxy,rival:'celtics-1986',directive,auto:directive!=='star'
 }));
 rotation.push({name:'Curry-rotation',id:'Curry',ids:['Curry',...proxy.slice(1)],
   rival:'bulls-1996',coach:'kerr',difficulty:'hard'});
 const byCase={},all=[];
 for(const x of [...fixed,...rotation]){
  const teams=[cards(x.ids),x.fixed?cards(rival):historicalDuelRosters([x.rival,'top-ten']).teams[0]];
  const before=JSON.stringify(teams),directive=x.directive??'trust';
  const cores=[resolveTeamCores(teams[0],x.auto?null:{primary:[x.id],auxiliary:null}),resolveTeamCores(teams[1])];
  const rows=[],role=[];
  for(const seed of seeds){
   const planners=[createExpeditionCoach(x.coach??'popovich',directive),npcCoach(x.difficulty??'normal','balanced')];
   const coaches=planners.map((choose,t)=>async raw=>{
    const view={...raw,teamCores:cores[t]},plan=await choose(view);
    if(x.fixed){
     Object.assign(plan,{lineup:teams[t].map(p=>p.n),defense:'stay',matchups:{}});
     if(t===1&&x.cross)plan.matchups={Magic:'Paul Pierce',shane_battier:'Chris Paul'};
     delete plan.doubleTarget;
    }
    return applyTeamCorePlan(plan,view,{preferTactics:t===1||directive!=='control'});
   });
   const options={teams,coaches,seed,simulation:'spatial'};
   let g;
   if(x.fixed){
    let snapshot;
    for(let q=0;q<3;q++)({snapshot}=await advanceGame(options,snapshot,{interactive:true,finishPeriod:true}));
    const s=snapshot.s;
    assert.ok(s.seconds.flat().every(t=>Math.abs(t-2160)<.11));
    g={...s,possessions:s.poss,teamTurnovers:s.teamTo};
    if(x.id!=='Klay')role.push(observe(g,'danny_green'));
   }else{
    options.responseLevels=planners.map(p=>p.responseLevel??'normal');
    g=await playGame(options);
   }
   assert.equal(JSON.stringify(teams),before);
   const row=observe(g,x.id);
   rows.push(row);all.push({...row,name:x.name,seed,fixed:x.fixed,creator:courtBrain(players[x.id]).maxPlays>=3});
  }
  const summary=aggregate(rows);
  byCase[x.name]={...summary,fgaBySeed:rows.map(r=>r.playerFga),
    ...(role.length?{role:aggregate(role).player}:{})};
 }
 const splits={};
 for(const [key,part] of Object.entries({original,holdout,extended,verification,independent})){
  const rows=all.filter(r=>part.includes(r.seed));
  if(rows.length)splits[key]={...team(rows),creators:team(rows.filter(r=>r.creator))};
 }
 const result={version:MODEL_VERSION,seeds,holdout:seeds.filter(n=>holdout.includes(n)),
  overall:team(all),creators:team(all.filter(r=>r.creator)),fixed:team(all.filter(r=>r.fixed)),
  rotation:team(all.filter(r=>!r.fixed)),splits,byCase};
 console.log(JSON.stringify(result,(_,v)=>typeof v==='number'?+v.toFixed(2):v));
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await run();
