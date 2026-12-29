// Compare two checkouts by pointing this same diagnostic at either source tree.
// The event and tracking definitions below do not depend on post-up AI labels.
import assert from 'node:assert/strict';
import {parseArgs} from 'node:util';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const {values}=parseArgs({options:{root:{type:'string'},seeds:{type:'string'},
  lineup:{type:'string'},center:{type:'string'}}});
const root=resolve(values.root??fileURLToPath(new URL('..',import.meta.url)));
const load=name=>import(pathToFileURL(resolve(root,'src',name+'.mjs')).href);
const {database:{players}}=await load('data');
const {advanceGame}=await load('simulate');
const {createExpeditionCoach}=await load('expedition-coaches');
const {npcCoach}=await load('npc');
const {MODEL_VERSION}=await load('engine');

// Keep support, court order and coach configuration paired with validate-post.
const support={
  original:['luka_doncic','John Havlicek','Tatum','Elgin Baylor'],
  wide:['Chris Paul','Klay','Tatum','Dirk'],
  tight:['Chris Paul','Dwyane Wade','Pippen','Giannis']
};
const opponents=['West','Harden','Rick Barry','Durant','Robinson'];
const pivots=['Wilt','Shaq','Kareem','Jokic','brook_lopez','ben_wallace'];
const seeds=(values.seeds??'42,107,271,812,3912,7129').split(',').map(Number);
assert.ok(seeds.every(x=>Number.isInteger(x)&&x>0&&x<=0xffffffff)&&new Set(seeds).size===seeds.length,'Invalid --seeds');
const lineups=Object.keys(support).filter(k=>values.lineup===undefined||k===values.lineup);
const centers=pivots.filter(k=>values.center===undefined||k===values.center);
assert.ok(lineups.length&&centers.length,'Unknown --lineup or --center');
const sum=(rows,k)=>rows.reduce((v,r)=>v+r[k],0);
const rate=(n,d,scale=1)=>d?Number((scale*n/d).toFixed(3)):null;
const region=(e,dir)=>{
  const dx=Math.abs((dir===1?27.075:1.575)-e.x),dy=Math.abs(e.y-7.62);
  return dx<=4.215&&dy<=3.66&&Math.hypot(dx,dy)<4.8;
};

function closeDefense(record,release){
  // Use the release frame, not the defender at the end of the shot flight.
  // The five defenders never substitute in these fixed 5-v-5 runs.
  const frame=record.spatial.frames.find(r=>r[0]===release.tick);
  assert.ok(frame,'Missing release frame');
  const gaps=[];
  for(let i=5;i<10;i++){
    const j=11+9*i;
    gaps.push(Math.hypot(frame[j]-release.x,frame[j+1]-release.y));
  }
  gaps.sort((a,b)=>a-b);
  assert.ok(Math.abs(gaps[0]-release.defenderDistance)<.03,'Release distance disagrees with tracking');
  if(release.defenderDistance>2)return 'open';
  return gaps[1]<=2.45?'multi':'single';
}

function shotFreeThrows(events,i){
  let attempts=0,made=0;
  const shot=events[i];
  if(shot.foul){
    // A short-roster technical may precede the shooter's ordinary free throws.
    for(const e of events.slice(i+1)){
      if(e.event==='sub'||e.event==='technical')continue;
      if(e.event!=='ft')break;
      if(e.reason!=='投篮犯规')continue;
      assert.equal(e.p,shot.p);
      attempts+=e.rolls.length;
      made+=e.points;
    }
    assert.equal(attempts,shot.made?1:shot.type==='三分'?3:2);
  }
  return {attempts,made};
}

function audit(s,lineup,id,seed){
  const stats=s.stats[0][4],shots=[];
  assert.equal(stats.n,id);
  assert.equal(s.seconds[0][4],2160);
  const row={lineup,id,seed,poss:s.poss[0],points:stats.pts,fta:stats.fta,ftm:stats.ftm,
    teamPoints:s.score[0],catchPoss:0,teamPointsAfterCatch:0,centerPointsAfterCatch:0,
    catches:0,passOuts:0,catchTurnovers:0,catchFouls:0,shots};
  for(const r of s.history){
    if(r.team!==0||!r.events)continue;
    let release=null,hasCatch=false,direct=false;
    for(const [i,e] of r.events.entries()){
      if(e.event==='catch'&&e.p===id&&region(e,r.spatial.dir)){
        row.catches++;
        if(!hasCatch)row.catchPoss++;
        hasCatch=direct=true;
      }
      if(hasCatch&&e.team===0&&(e.event==='shot'||e.event==='ft')){
        row.teamPointsAfterCatch+=e.points;
        if(e.p===id)row.centerPointsAfterCatch+=e.points;
      }
      if(e.event==='pass'&&direct&&e.from===id){row.passOuts++;direct=false;}
      if(direct&&['violation','to'].includes(e.event)&&e.p===id)row.catchTurnovers++;
      if(direct&&e.event==='foul'&&e.victim===id)row.catchFouls++;
      if(['foul','inbound','orb','drb','violation','to','offfoul'].includes(e.event))direct=false;
      if(e.event==='release'&&e.p===id)release=e;
      if(e.event!=='shot'||e.p!==id)continue;
      assert.ok(release&&release.tick<e.tick&&e.subtype===release.subtype);
      const coverage=closeDefense(r,release);
      const {attempts,made}=shotFreeThrows(r.events,i);
      shots.push({type:e.type,form:e.subtype,range:release.distance,coverage,direct,
        fga:Number(e.made||!e.foul),fgm:Number(e.made),blocks:Number(e.block),fouls:Number(e.foul),
        andOne:Number(e.made&&e.foul),fta:attempts,ftm:made,fgPoints:e.points,points:e.points+made,
        conditionalFG:e.block?0:e.prob*(e.type==='三分'?3:2)});
      direct=false;release=null;
    }
  }
  assert.equal(sum(shots,'fga'),stats.fga);
  assert.equal(sum(shots,'fgm'),stats.fgm);
  assert.equal(sum(shots,'blocks'),stats.blocked);
  assert.equal(sum(shots,'fgPoints')+stats.ftm,stats.pts);
  assert.ok(sum(shots,'fta')<=stats.fta&&sum(shots,'ftm')<=stats.ftm);
  return row;
}

async function run(lineup,id,seed){
  const teams=[[...support[lineup],id],opponents].map(ids=>ids.map(n=>structuredClone(players[n])));
  const before=JSON.stringify(teams);
  const attack=createExpeditionCoach('popovich','trust'),defend=npcCoach('normal');
  const coaches=[async v=>({...await attack(v),lineup:teams[0].map(p=>p.n)}),
    async v=>({...await defend(v),lineup:[...opponents],matchups:{},defense:'stay'})];
  let snapshot;
  for(let quarter=1;quarter<=3;quarter++){
    ({snapshot}=await advanceGame({teams,coaches,seed,simulation:'spatial'},snapshot,
      {interactive:true,finishPeriod:true}));
    assert.equal(snapshot.s.q,quarter+1);
  }
  assert.equal(JSON.stringify(teams),before,'Player cards changed');
  return audit(snapshot.s,lineup,id,seed);
}

function shooting(rows){
  const n=rows.length,fga=sum(rows,'fga'),fgm=sum(rows,'fgm'),blocks=sum(rows,'blocks');
  const fouls=sum(rows,'fouls'),points=sum(rows,'points'),fta=sum(rows,'fta'),ftm=sum(rows,'ftm');
  return {n,fga,fgm,fgPct:rate(fgm,fga,100),blocks,blockedPct:rate(blocks,n,100),
    fouls,foulPct:rate(fouls,n,100),andOne:sum(rows,'andOne'),fta,ftm,points,
    pointsPerShot:rate(points,n),conditionalFgPerShot:rate(sum(rows,'conditionalFG'),n)};
}
function byDefense(rows){
  return Object.fromEntries(['single','multi','open'].map(k=>[k,shooting(rows.filter(s=>s.coverage===k))]));
}
function summarize(rows){
  const shots=rows.flatMap(r=>r.shots),low=shots.filter(s=>s.type==='低位'),rim=shots.filter(s=>s.type==='突破/篮下');
  const near=rim.filter(s=>s.range<=1.35),far=rim.filter(s=>s.range>1.35&&s.range<=2.35);
  const strong=low.filter(s=>s.form==='低位强攻');
  const catches=sum(rows,'catches'),direct=shots.filter(s=>s.direct),catchPoss=sum(rows,'catchPoss');
  const teamAfter=sum(rows,'teamPointsAfterCatch'),centerAfter=sum(rows,'centerPointsAfterCatch');
  const poss=sum(rows,'poss'),points=sum(rows,'points');
  return {games:rows.length,poss,points,pointsPer100:rate(points,poss,100),
    teamPer100:rate(sum(rows,'teamPoints'),poss,100),allFTA:sum(rows,'fta'),allFTM:sum(rows,'ftm'),
    touches:{catches,catchPoss,per100:rate(catches,poss,100),passOuts:sum(rows,'passOuts'),
      lostBeforePass:sum(rows,'catchTurnovers'),nonShootingFouls:sum(rows,'catchFouls'),
      direct:shooting(direct),directPointsPerCatch:rate(sum(direct,'points'),catches),
      teamAfter,centerAfter,teamPerCatchPoss:rate(teamAfter,catchPoss),centerPerCatchPoss:rate(centerAfter,catchPoss)},
    all:shooting(shots),post:shooting(low),rim:shooting(rim),to135:shooting(near),over135:shooting(far),
    byForm:Object.fromEntries(['低位强攻','勾手','低位翻身','篮下扣篮','篮下上篮','抛投']
      .map(form=>[form,shooting(shots.filter(s=>s.form===form))])),
    byDefense:{post:byDefense(low),strongPost:byDefense(strong),to135:byDefense(near),over135:byDefense(far)},
    distanceOnly:{to135:shooting(shots.filter(s=>s.range<=1.35)),
      over135:shooting(shots.filter(s=>s.range>1.35&&s.range<=2.35))}};
}
const rows=[];
for(const lineup of lineups)for(const id of centers)for(const seed of seeds){
  try{rows.push(await run(lineup,id,seed));}
  catch(error){throw Error(JSON.stringify({lineup,id,seed})+' '+error.message,{cause:error});}
}
const byCenter=group=>Object.fromEntries(centers.map(id=>[id,summarize(group.filter(g=>g.id===id))]));
console.log(JSON.stringify({version:MODEL_VERSION,simulation:'spatial',seeds,centers,
  support:Object.fromEntries(lineups.map(k=>[k,support[k]])),opponents,games:rows.length,
  definitions:{
    control:'沿用 validate-post 前三组，每次 5 对 5 固定 36 分钟，波波维奇 trust 对普通 NPC 盯防，不改卡、不指定核心。所有比率合并分子分母后计算。仅为模拟诊断。',
    shooting:'n 为中锋 shot 事件数，含犯规未进，不计进攻犯规或重复的 release。fgPct 分母为正式 FGA，盖帽和犯规率分母为 n。points 含该次投篮及随后的投篮罚球，排除技术和奖励罚球。conditionalFgPerShot 按实际盖帽和犯规分支计算期望运动战分。空样本为 null。',
    location:'post 按执行的低位形式归类，strongPost 单列低位强攻。篮下类按出手时记录的距筐米数划分 to135（≤1.35）和 over135（>1.35 至 ≤2.35）。distanceOnly 只比较距离，含同距离的背身等其他动作。坐标精度为厘米，区域、动作和距离交叉统计不可相加。',
    coverage:'按出手帧实际位置。最近防守人超过 2 米记 open，其余按第二人是否在 2.45 米内分为 multi 或 single。包含协防与包夹，非战术指令。',
    touches:'成功传给中锋且接球点在篮筐纵向 4.215 米、横向 3.66 米、半径 4.8 米内。direct 仅跟踪本人首次出手，传出、死球、篮板即截止。directPointsPerCatch 分母含未出手的接球。teamAfter 和 centerAfter 从本方每回合首次内线接球起累计到球权结束，含续攻、罚球，不重复计算二次接球。'
  },
  overall:summarize(rows),byCenter:byCenter(rows),
  byLineup:Object.fromEntries(lineups.map(k=>[k,byCenter(rows.filter(r=>r.lineup===k))]))
}));
