// Repeat with --root <checkout> to run the paired diagnostic on another build.
// Use the same public coaching and engine APIs as validate-core-allocation.mjs.
import assert from 'node:assert/strict';
import {parseArgs} from 'node:util';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const {values}=parseArgs({options:{root:{type:'string'},seeds:{type:'string'},core:{type:'string'}}});
const root=resolve(values.root??fileURLToPath(new URL('..',import.meta.url)));
const load=name=>import(pathToFileURL(resolve(root,'src',name+'.mjs')).href);
const {database:{players}}=await load('data');
const {MODEL_VERSION}=await load('engine');
const {advanceGame}=await load('simulate');
const {resolveTeamCores,applyTeamCorePlan}=await load('team-cores');
const {createExpeditionCoach}=await load('expedition-coaches');
const {npcCoach}=await load('npc');
const {validatePlan}=await load('coach');

const seeds=(values.seeds??'42,107,271,812,3912,7129').split(',').map(Number);
assert.ok(seeds.every(n=>Number.isInteger(n)&&n>0&&n<=0xffffffff)&&new Set(seeds).size===seeds.length,'Invalid --seeds');
const opposing=['West','Harden','Rick Barry','Durant','Robinson'];
const perimeter=['derrick_white','richard_hamilton','michael_porter_jr','robert_horry','marc_gasol'];
const cases=[
  {core:'michael_porter_jr',lineup:perimeter},
  {core:'horace_grant',lineup:['derrick_white','richard_hamilton','shane_battier','horace_grant','rudy_gobert']},
  {core:'derrick_white',lineup:perimeter}
].filter(row=>values.core===undefined||row.core===values.core);
assert.ok(cases.length,'Unknown --core');
const sum=(rows,key)=>rows.reduce((n,row)=>n+row[key],0);
const increment=(map,key,n=1)=>map[key]=(map[key]??0)+n;
const rate=(n,d,scale=100)=>d?Number((n*scale/d).toFixed(2)):null;

async function play({core,lineup},usage,seed){
  const teams=[lineup,opposing].map(ids=>ids.map(n=>structuredClone(players[n])));
  const teamCores=resolveTeamCores(teams[0],{primary:[core],auxiliary:null});
  assert.deepEqual(teamCores.primary,[core]);
  assert.equal(teamCores.auxiliary,null);
  const coaches=[createExpeditionCoach('popovich','trust'),npcCoach('normal')].map((choose,side)=>async raw=>{
    const view=side?raw:{...raw,teamCores};
    const plan=await choose(view);
    const fixed={...plan,lineup:side?opposing:lineup,matchups:{},defense:'stay'};
    delete fixed.doubleTarget;
    if(side)return validatePlan(fixed,view);
    const result=applyTeamCorePlan(fixed,view);
    // Change only the usage instruction after assigning roles and playbooks.
    // Subsequent calls can still respond to the actual game.
    const order=result.playerTactics?.[core];
    if(usage==='normal'&&order)order.usage='normal';
    return validatePlan(result,view);
  });
  let snapshot;
  for(let quarter=1;quarter<=3;quarter++){
    ({snapshot}=await advanceGame({teams,coaches,seed,simulation:'spatial'},snapshot,
      {interactive:true,finishPeriod:true}));
    assert.equal(snapshot.s.q,quarter+1);
  }
  const {s,actions}=snapshot;
  assert.ok(s.seconds.flat().every(t=>t===2160),'Expected 36 minutes per player');
  assert.ok(actions.every(a=>a.plans.every(p=>p.defense==='stay')),'Unexpected coverage change');
  const team=s.stats[0],player=team.find(p=>p.n===core);
  const row={poss:s.poss[0],opposingPoss:s.poss[1],teamPts:s.score[0],opposingPts:s.score[1],
    teamFGA:sum(team,'fga'),teamFTA:sum(team,'fta'),teamTO:sum(team,'to')+s.teamTo[0],
    fga:player.fga,pts:player.pts,to:player.to,ast:player.ast,
    decisions:actions.length,high:actions.filter(a=>a.plans[0].playerTactics?.[core]?.usage==='high').length,
    initiated:0,targeted:0,catches:0,relays:0,catchFGA:0,boardFGA:0,otherFGA:0,
    actions:{},fgaByPlayer:Object.fromEntries(team.map(p=>[p.n,p.fga]))};
  let turnovers=0;
  for(const r of s.history){
    if(r.team!==0||!r.events)continue;
    // A caught outlet may change the call. Stop before the first offensive
    // rebound when counting plays, but retain all shots in the possession.
    const board=r.events.findIndex(e=>e.event==='orb');
    const call=r.events.slice(0,board<0?r.events.length:board).filter(e=>e.event==='call').at(-1);
    assert.ok(call?.action,'Missing play call');
    increment(row.actions,call.action);
    if(call.p===core)row.initiated++;
    if(call.calledPartner===core)row.targeted++;
    let source=null,feed=false;
    for(const e of r.events){
      if(e.event==='orb')source=e.p===core?'board':null;
      if(e.event==='pass'){
        if(e.from===core&&source==='catch')row.relays++;
        feed=e.to===core&&e.passRoute!=='后场接应';
        source=null;
      }else if(e.event==='catch'){
        if(feed&&e.p===core){row.catches++;source='catch'}
        feed=false;
      }else if(e.event==='shot'){
        if(e.p===core&&(e.made||!e.foul))row[(source??'other')+'FGA']++;
        source=null;
      }else if(['to','violation','buzzer','inbound','foul'].includes(e.event)){
        if(e.event==='to'||e.event==='violation')turnovers++;
        source=null;feed=false;
      }
    }
  }
  assert.equal(Object.values(row.actions).reduce((n,v)=>n+v,0),row.poss);
  assert.equal(turnovers,row.teamTO);
  assert.equal(row.catchFGA+row.boardFGA+row.otherFGA,row.fga);
  assert.ok(row.relays<=row.catches);
  return row;
}

function pool(rows){
  const totals={};
  for(const row of rows)for(const [key,value] of Object.entries(row)){
    if(typeof value==='number')increment(totals,key,value);
    else for(const [id,n] of Object.entries(value))increment(totals[key]??={},id,n);
  }
  return totals;
}
function metrics(g,games){
  const shares=(bag,total)=>Object.fromEntries(Object.entries(bag).map(([k,n])=>[k,rate(n,total)]));
  return {coreShare:rate(g.fga,g.teamFGA),fga36:rate(g.fga,games,1),pts36:rate(g.pts,games,1),
    highPlanPct:rate(g.high,g.decisions),initiatedPct:rate(g.initiated,g.poss),targetPct:rate(g.targeted,g.poss),
    catches100:rate(g.catches,g.poss),relayPct:rate(g.relays,g.catches),
    teamTO100:rate(g.teamTO,g.poss),turnoverPct:rate(g.teamTO,g.teamFGA+.44*g.teamFTA+g.teamTO),
    team100:rate(g.teamPts,g.poss),opposing100:rate(g.opposingPts,g.opposingPoss),
    actionPct:shares(g.actions,g.poss),fgaShare:shares(g.fgaByPlayer,g.teamFGA)};
}
const results=[];
for(const cell of cases)for(const usage of ['assigned','normal']){
  const rows=[];
  for(const seed of seeds){
    try{rows.push(await play(cell,usage,seed))}
    catch(e){throw Error(JSON.stringify({core:cell.core,usage,seed})+' '+e.message,{cause:e})}
  }
  const counts=pool(rows);
  results.push({...cell,usage,counts,rates:metrics(counts,seeds.length),
    bySeed:rows.map((r,i)=>({seed:seeds[i],...metrics(r,1)}))});
}
console.log(JSON.stringify({version:MODEL_VERSION,root,seeds,opposing,simulation:'spatial',minutes:36,
  setup:{coach:'popovich',directive:'trust',opponent:'normal',defense:'stay',fixedFive:true},
  definitions:{
    usage:'assigned 使用教练与单核指令。normal 保留核心安排，仅在每次决策后把该球员的 usage 改成 normal。',
    distribution:'coreShare、fgaShare 按正式出手占比。actionPct 按每球权首次前场篮板前的末次战术呼叫统计。接球分类排除后场接应。',
    rates:'按合并分子分母统计。36 为每 36 分钟，100 为每百对应球队球权，Pct 和 Share 为百分比。失误含球队失误。turnoverPct 分母为 FGA + 0.44 × FTA + 失误。'
  },results}));
