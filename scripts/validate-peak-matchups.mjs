// Paired 36-minute diagnostics, independent of any league or saved game.
// Each center plays on both sides of the same two supporting units for every seed.
import assert from 'node:assert/strict';
import {parseArgs} from 'node:util';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const {values}=parseArgs({options:{root:{type:'string'},seeds:{type:'string'},pair:{type:'string'}}});
const root=resolve(values.root??fileURLToPath(new URL('..',import.meta.url)));
const load=name=>import(pathToFileURL(resolve(root,'src',name+'.mjs')).href);
const {database:{players}}=await load('data');
const {advanceGame}=await load('simulate');
const {createExpeditionCoach}=await load('expedition-coaches');
const {resolveTeamCores,applyTeamCorePlan}=await load('team-cores');
const {MODEL_VERSION}=await load('engine');
const seeds=(values.seeds??'42,107,271,812,3912,7129').split(',').map(Number);
assert.ok(seeds.length&&seeds.every(n=>Number.isInteger(n)&&n>0&&n<=0xffffffff)&&
  new Set(seeds).size===seeds.length,'Expected distinct nonzero uint32 values for --seeds');

const support=[
  ['sam_cassell','jr_smith','rick_fox','toni_kukoc'],
  ['avery_johnson','danny_green','tayshaun_prince','detlef_schrempf']
];
const stars=['Wilt','Shaq','Kareem','Jokic'];
// Group by this game's defensive profile, independently of scoring results.
// Zubac is a useful contrast: modest price, high interior defensive estimates.
const groups={
  regular:['nikola_vucevic'],
  roleWithHighDefense:['ivica_zubac'],
  scoring:['Jokic','Dirk'],
  twoWay:['Wilt','Shaq','Kareem'],
  specialist:['ben_wallace']
};
const bigs=Object.values(groups).flat();
const kind=id=>Object.keys(groups).find(k=>groups[k].includes(id));
const pairs=[];
for(const id of stars)for(const other of bigs){
  if(id===other||stars.includes(other)&&stars.indexOf(other)<stars.indexOf(id))continue;
  if(values.pair!==undefined&&![id+','+other,other+','+id].includes(values.pair))continue;
  pairs.push([id,other]);
}
assert.ok(pairs.length,'Use --pair Wilt,Shaq or another pair in the matrix');
const sum=(rows,k)=>rows.reduce((n,r)=>n+r[k],0);
const rate=(n,d,k=1)=>d?Number((k*n/d).toFixed(2)):null;
const pct=(n,d)=>rate(n,d,100);
const uses=p=>p.fga+.44*p.fta+p.to;

function supportCheck(){
  const skills=p=>[...p.r,...p.d,...p.w,p.pass,p.handle,p.reb,p.ft,p.stam,p.draw,p.recovery??75];
  return support[0].map((id,i)=>{
    const a=players[id],b=players[support[1][i]];
    assert.ok(a.pos.includes(i)&&b.pos.includes(i));
    const right=skills(b);
    return {slot:i+1,value:[a.valueScore,b.valueScore],season:[a.season,b.season],
      maxSkillGap:Math.max(...skills(a).map((v,k)=>Math.abs(v-right[k])))};
  });
}
function centerCoach(roster){
  const choose=createExpeditionCoach('popovich','trust');
  const teamCores=resolveTeamCores(roster,{primary:[roster[4].n],auxiliary:null});
  return async input=>{
    const view={...input,teamCores};
    const plan=await choose(view);
    // Neutralize defensive scheme, tempo and cross-matching. Let the same
    // offensive coach derive tactics and core usage from each real lineup.
    delete plan.doubleTarget;
    return applyTeamCorePlan({...plan,lineup:roster.map(p=>p.n),pace:0,
      defense:'stay',matchups:{},crash:'balanced'},view);
  };
}

async function run(centers,seed){
  const teams=support.map((ids,t)=>[...ids,centers[t]].map(id=>structuredClone(players[id])));
  const original=JSON.stringify(teams);
  assert.ok(teams.every(t=>t[4].pos.includes(4)));
  const coaches=teams.map(centerCoach);
  let snapshot;
  for(let q=1;q<=3;q++){
    ({snapshot}=await advanceGame({teams,seed,coaches,simulation:'spatial'},snapshot,
      {interactive:true,finishPeriod:true}));
    assert.equal(snapshot.s.q,q+1);
  }
  assert.equal(JSON.stringify(teams),original,'Card mutation');
  const {s}=snapshot;
  return teams.map((team,t)=>{
    const box=s.stats[t],p=box[4],opposing=centers[1-t];
    assert.equal(p.n,centers[t]);
    assert.ok(s.seconds[t].every(sec=>sec===2160));
    assert.equal(sum(box,'pts'),s.score[t]);
    assert.equal(p.pts,2*p.fgm+p.tpm+p.ftm);
    const shots=s.history.filter(h=>h.team===t&&h.events)
      .flatMap(h=>h.events.filter(e=>e.event==='shot'&&e.p===p.n));
    assert.equal(shots.filter(e=>e.made||!e.foul).length,p.fga);
    const high=snapshot.actions.filter(a=>a.plans[t].playerTactics?.[p.n]?.usage==='high').length;
    return {id:p.n,pts:p.pts,fga:p.fga,fta:p.fta,reb:p.orb+p.drb,ast:p.ast,to:p.to,
      used:uses(p),teamUses:box.reduce((total,row)=>total+uses(row),s.teamTo[t]),
      shots:shots.length,marked:shots.filter(e=>e.def===opposing).length,
      teamPts:s.score[t],poss:s.poss[t],high,nodes:snapshot.actions.length};
  });
}

function profile(rows){
  const total=k=>sum(rows,k),mean=k=>rate(total(k),rows.length);
  return {id:rows[0].id,pts36:mean('pts'),fga36:mean('fga'),fta36:mean('fta'),
    reb36:mean('reb'),ast36:mean('ast'),to36:mean('to'),usagePct:pct(total('used'),total('teamUses')),
    tsPct:pct(total('pts'),2*(total('fga')+.44*total('fta'))),
    ptsPer100:pct(total('pts'),total('poss')),teamPer100:pct(total('teamPts'),total('poss')),
    pts20Pct:pct(rows.filter(r=>r.pts>=20).length,rows.length),
    pts25Pct:pct(rows.filter(r=>r.pts>=25).length,rows.length),
    markedByOtherCenterPct:pct(total('marked'),total('shots')),highUsagePlanPct:pct(total('high'),total('nodes'))};
}
function joint(games){
  const both=n=>games.filter(([a,b])=>a.pts>=n&&b.pts>=n).length;
  const both20=both(20),both25=both(25);
  return {games:games.length,both20,both20Pct:pct(both20,games.length),both25,both25Pct:pct(both25,games.length)};
}

const supportProfiles=supportCheck(),results=[],starDuels=[];
for(const ids of pairs){
  const games=[];
  for(const seed of seeds)for(const reverse of [false,true]){
    const line=reverse?[...ids].reverse():ids;
    try{
      const game=await run(line,seed);
      games.push(reverse?game.reverse():game);
    }catch(error){
      throw Error(JSON.stringify({centers:line,seed})+' '+error.message,{cause:error});
    }
  }
  const duels=ids.every(id=>stars.includes(id));
  if(duels)starDuels.push(...games);
  results.push({groups:ids.map(kind),...joint(games),centers:ids.map((id,i)=>{
    const rows=games.map(pair=>pair[i]);
    assert.ok(rows.every(row=>row.id===id));
    return profile(rows);
  })});
}
const cards=Object.fromEntries([...new Set(pairs.flat())].map(id=>{
  const p=players[id];
  return [id,{name:p.cn,season:p.season,group:kind(id),role:p.profile.role,pos:p.pos,
    value:p.valueScore,rim:p.r[0],post:p.r[3],three:p.r[2],d1:p.d[1],d2:p.d[2]}];
}));
console.log(JSON.stringify({version:MODEL_VERSION,seeds,simulation:'spatial',support,supportProfiles,cards,
  design:'两队均由波波维奇自主执教，各以五号位为唯一核心，使用 applyTeamCorePlan；阵容固定五人，常规盯防、均衡篮板与节奏。每个种子交换中锋席位，四名支援球员随席位固定。仅跑前三节 36 分钟。每个组合只计一次。',
  defense:'d1、d2 为原卡低位防守和护筐估值。普通组武切维奇，祖巴茨另列高防角色组。约基奇与可打中锋的诺维茨基是进攻型对照，三位高防巨星归攻防组，本·华莱士为防守专家。markedByOtherCenterPct 为对方中锋实际被记为出手防守人的比例，不能将所有投篮归于名义对位。',
  units:'每场均打满 36 分钟。usagePct 按 (FGA+0.44×FTA+失误) 占全队同口径次数，含全队失误。tsPct 为得分除以 2×(FGA+0.44×FTA)。每百球权按实际本方球权合并计算。highUsagePlanPct 为高使用率安排的决策节点占比。both20、both25 按同场双方均达标计数。仅作模拟诊断。',
  games:sum(results,'games'),starDuels:joint(starDuels),results}));
