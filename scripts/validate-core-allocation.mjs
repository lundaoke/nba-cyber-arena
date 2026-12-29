// Paired, fixed-five 36-minute spatial games. Compare the first call, actual
// delivery and final attempt separately; a named partner need not get the ball.
import assert from 'node:assert/strict';
import {parseArgs} from 'node:util';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const {values}=parseArgs({options:{root:{type:'string'},seeds:{type:'string'},
  core:{type:'string'},coach:{type:'string'},guard:{type:'string'},defense:{type:'string'}}});
const root=resolve(values.root??fileURLToPath(new URL('..',import.meta.url)));
const load=name=>import(pathToFileURL(resolve(root,'src',name+'.mjs')).href);
const {database:{players}}=await load('data');
const {MODEL_VERSION}=await load('engine');
const {advanceGame}=await load('simulate');
const {resolveTeamCores,applyTeamCorePlan}=await load('team-cores');
const {createExpeditionCoach}=await load('expedition-coaches');
const {npcCoach}=await load('npc');
const {validatePlan}=await load('coach');
const {courtBrain}=await load('playbook');

const seeds=(values.seeds??'42,107,271,812,3912,7129').split(',').map(Number);
assert.ok(seeds.every(n=>Number.isInteger(n)&&n>0&&n<=0xffffffff)&&new Set(seeds).size===seeds.length,'Invalid --seeds');
function filter(key,items){
  const selected=items.filter(id=>values[key]===undefined||values[key]===id);
  assert.ok(selected.length,'Unknown --'+key);
  return selected;
}
const cores=filter('core',['Wilt','Shaq','Klay']);
const guards=filter('guard',['Chris Paul','derrick_white']);
const coaches=filter('coach',['popovich','jackson','kerr','sloan']);
const defenses=filter('defense',['stay','double']);
const wings=['Klay','rick_fox','robert_horry'];
const opposing=['West','Harden','Rick Barry','Durant','Robinson'];
const five=(guard,core)=>[guard,...wings,core==='Klay'?'Wilt':core];

const add=(bag,key,n=1)=>bag[key]=(bag[key]??0)+n;
const sum=(rows,key)=>rows.reduce((total,row)=>total+row[key],0);
// Independent release audit, using only the public frame at the shot.
// Geometrically plausible alternatives are not guaranteed open catches.
function alternative(r,e){
  const row=r.spatial.frames.find(f=>f[0]===e.tick);
  assert.ok(row);
  if(Math.min(e.shotClock,row[1])<=2.1)return false;
  const pts=r.lineup.flat().map((id,i)=>({x:row[11+i*9],y:row[12+i*9],id}));
  const defenders=pts.slice(5),rim=r.spatial.dir>0?27.075:1.575;
  for(const a of pts.slice(0,5)){
    if(a.id===e.p)continue;
    const c=players[a.id],range=Math.hypot(rim-a.x,7.62-a.y);
    const inside=range<2.35&&c.r[0]>=85;
    const three=(range>=7.24||Math.abs(a.y-7.62)>=6.71&&Math.abs(a.x-rim)<2.82)
      &&range<=8.35&&c.r[2]>=82&&c.w[2]>=15;
    if(!inside&&!three)continue;
    const dx=a.x-e.x,dy=a.y-e.y,len=Math.hypot(dx,dy);
    if(len<1||len>10)continue;
    if(defenders.some(d=>{
      if(Math.hypot(d.x-a.x,d.y-a.y)<1.91)return true;
      const u=((d.x-e.x)*dx+(d.y-e.y)*dy)/(len*len);
      return u>.04&&u<.98&&Math.hypot(d.x-e.x-u*dx,d.y-e.y-u*dy)<.95;
    }))continue;
    return true;
  }
  return false;
}
const rate=(n,d,f=100)=>d?Number((f*n/d).toFixed(2)):null;
const boxUse=p=>p.fga+.44*p.fta+p.to;
const low=(e,dir)=>{
  const dx=Math.abs(e.x-(dir===1?27.075:1.575)),dy=Math.abs(e.y-7.62);
  return dx<=4.215&&dy<=3.66&&Math.hypot(dx,dy)<4.8;
};

function observations(){
  return {games:0,poss:0,teamPts:0,teamUses:0,teamFGA:0,teamTO:0,
    pts:0,fga:0,fgm:0,fta:0,ast:0,to:0,uses:0,
    decisions:0,high:0,planFocus:{},planRoles:{},planHandlers:{},books:{},
    actions:{},initiators:{},partners:{},corePartner:0,observedPartners:0,playCalls:0,
    calledThenFed:0,calledThenCaught:0,calledThenFGA:0,trapPoss:0,
    feeds:0,catches:0,feedLost:0,feedExpired:0,pgFeeds:0,pgCatches:0,
    lowCatches:0,rollCatches:0,entryFeeds:0,entryCatches:0,
    relays:0,relayCaught:0,relayLost:0,relayExpired:0,catchLost:0,postOutlets:0,
    catchFGA:0,boardFGA:0,otherFGA:0,shotTypes:{},fgaByPlayer:{},
    open:0,heavy:0,broken:0,brokenTarget:0,brokenFeed:0,third:0,late:0,toType:{},
    escapes:0,escapeLoss:0,escapeCaught:0,escapeExpiry:0,teammateLooks:0,openLooks:0,teammateMakes:0,
    coveredAlt:0,heavyAlt:0,teamOpen:0,teamHeavy:0,openThree:0,extraPass:0};
}

function observe(s,actions,core,guard){
  const g=observations(),team=s.stats[0],player=team.find(p=>p.n===core);
  assert.ok(s.seconds.flat().every(t=>t===2160),'Expected the same 36 minutes for all ten players');
  Object.assign(g,{games:1,poss:s.poss[0],teamPts:s.score[0],teamFGA:sum(team,'fga'),
    teamTO:sum(team,'to')+s.teamTo[0],teamUses:team.reduce((n,p)=>n+boxUse(p),s.teamTo[0]),
    pts:player.pts,fga:player.fga,fgm:player.fgm,fta:player.fta,ast:player.ast,to:player.to,uses:boxUse(player)});
  for(const p of team)g.fgaByPlayer[p.n]=p.fga;
  for(const {plans:[p]} of actions){
    const role=p.playerTactics?.[core],book=p.playerTactics?.[p.handler]?.playbook;
    g.decisions++;
    if(role?.usage==='high')g.high++;
    add(g.planRoles,role?.role??'unspecified');
    add(g.planFocus,p.playFocus??'auto');
    add(g.planHandlers,p.handler??'auto');
    add(g.books,book?.join('/')??'none');
  }
  let records=0,turnovers=0;
  for(const r of s.history){
    if(r.team!==0||!r.events)continue;
    records++;
    // A defensive rebound outlet can change who actually initiates the set.
    // Stop before the first offensive rebound to avoid counting the re-call.
    const board=r.events.findIndex(e=>e.event==='orb');
    const initial=r.events.slice(0,board<0?r.events.length:board);
    const call=initial.filter(e=>e.event==='call').at(-1);
    assert.ok(call,'Missing play call');
    add(g.actions,call.action);
    add(g.initiators,call.p);
    if(call.playCaller)g.playCalls++;
    if(Object.hasOwn(call,'calledPartner')){
      g.observedPartners++;
      add(g.partners,call.calledPartner??'none');
    }
    const called=call.calledPartner===core;
    const broken=initial.find(e=>e.event==='brokenScreen');
    if(broken)g.broken++;
    if(broken&&called)g.brokenTarget++;
    if(broken&&called&&initial.some(e=>e.tick>=broken.tick&&e.event==='pass'&&e.to===core&&e.passRoute!=='后场接应'))g.brokenFeed++;
    if(called)g.corePartner++;
    if(r.events.some(e=>e.event==='double'&&e.p===core))g.trapPoss++;
    let pending=null,source=null,first=true,fed=false,caught=false,attempt=false;
    let passes=0,release,trapped=false,advantage=false;
    for(const e of r.events){
      if(['orb','call','inbound','foul','shot'].includes(e.event))trapped=false;
      if(e.event==='double'&&e.p===core)trapped=true;
      if(e.event==='orb'||e.event==='call')passes=0;
      // Follow the escape through further passes up to the first shot.
      if(advantage&&e.event==='shot'&&e.p!==core){
        g.teammateLooks++;
        if(e.contest==='空位')g.openLooks++;
        if(e.made)g.teammateMakes++;
      }
      if(['orb','call','inbound','foul','shot'].includes(e.event)||e.event==='catch'&&e.p===core)advantage=false;
      if(e.event==='catch'&&++passes>3)g.extraPass++;
      if(e.event==='release')release=e;
      if(e.event==='orb'){first=false;source=e.p===core?'board':null;}
      if(e.event==='pass'){
        assert.equal(pending,null,'Overlapping passes');
        const feed=e.to===core&&e.passRoute!=='后场接应';
        const relay=e.from===core&&source==='catch';
        const entry=feed&&['顺下接球','低位喂球','内线直传','空切接球'].includes(e.passRoute);
        const escape=trapped&&e.from===core;
        if(escape)g.escapes++;
        trapped=false;
        pending={feed,relay,entry,escape,from:e.from,to:e.to};
        if(feed){
          g.feeds++;
          if(e.from===guard)g.pgFeeds++;
          if(entry)g.entryFeeds++;
          if(first)fed=true;
        }
        if(relay)g.relays++;
        source=null;
      }else if(e.event==='catch'){
        assert.ok(pending&&pending.from===e.from&&pending.to===e.p,'Catch without matching delivery');
        if(pending.feed){
          g.catches++;
          if(pending.from===guard)g.pgCatches++;
          if(pending.entry)g.entryCatches++;
          if(first)caught=true;
          if(low(e,r.spatial.dir))g.lowCatches++;
          if(e.rollCatch??(e.receivedAs==='roll'))g.rollCatches++;
          source='catch';
        }
        if(pending.relay)g.relayCaught++;
        if(pending.escape){g.escapeCaught++;advantage=true;}
        pending=null;
      }else if(['to','violation','buzzer'].includes(e.event)){
        const expired=e.event==='buzzer';
        if(pending?.escape)expired?g.escapeExpiry++:g.escapeLoss++;
        if(pending?.feed)expired?g.feedExpired++:g.feedLost++;
        if(pending?.relay)expired?g.relayExpired++:g.relayLost++;
        if(!expired){
          turnovers++;
          add(g.toType,e.reason??e.event);
          if(e.p===core&&source==='catch')g.catchLost++;
        }
        pending=null;source=null;
      }else if(e.event==='postOutlet'&&e.p===core)g.postOutlets++;
      else if(e.event==='inbound'||e.event==='foul')source=null;
      else if(e.event==='shot'){
        if(e.made||!e.foul){
          if(e.contest==='空位')g.teamOpen++;
          if(e.contest==='强扰')g.teamHeavy++;
        }
        if(e.p===core&&(e.made||!e.foul)){
          assert.equal(release.p,e.p);
          if(e.contest==='空位')g.open++;
          if(e.contest==='空位'&&e.type==='三分')g.openThree++;
          if(e.contest==='强扰')g.heavy++;
          if(passes>=3)g.third++;
          if(Math.min(release.shotClock,r.spatial.frames.find(f=>f[0]===release.tick)[1])<=2.1)g.late++;
          if(e.contest!=='空位'&&alternative(r,release)){
            g.coveredAlt++;
            if(e.contest==='强扰')g.heavyAlt++;
          }
          add(g.shotTypes,e.type);
          if(source==='catch')g.catchFGA++;
          else if(source==='board')g.boardFGA++;
          else g.otherFGA++;
          if(first&&caught)attempt=true;
        }
        source=null;
      }
    }
    assert.equal(pending,null,'Unresolved pass');
    if(called&&fed)g.calledThenFed++;
    if(called&&caught)g.calledThenCaught++;
    if(called&&attempt)g.calledThenFGA++;
  }
  assert.equal(records,g.poss);
  assert.equal(turnovers,g.teamTO);
  assert.equal(g.feeds,g.catches+g.feedLost+g.feedExpired);
  assert.equal(g.relays,g.relayCaught+g.relayLost+g.relayExpired);
  assert.equal(g.escapes,g.escapeCaught+g.escapeLoss+g.escapeExpiry);
  assert.ok(g.teammateLooks<=g.escapeCaught&&g.openLooks<=g.teammateLooks);
  assert.equal(g.catchFGA+g.boardFGA+g.otherFGA,g.fga);
  assert.equal(g.calledThenFGA<=g.calledThenCaught&&g.calledThenCaught<=g.calledThenFed,true);
  return g;
}

async function run({core,guard,coach,defense},seed){
  const lineup=five(guard,core),teams=[lineup,opposing].map(ids=>ids.map(id=>structuredClone(players[id])));
  const original=JSON.stringify(teams);
  const teamCores=resolveTeamCores(teams[0],{primary:[core],auxiliary:null});
  assert.deepEqual(teamCores.primary,[core]);
  assert.equal(teamCores.auxiliary,null);
  const coaches=[createExpeditionCoach(coach,'trust'),npcCoach('normal')].map((choose,t)=>async raw=>{
    const view=t?raw:{...raw,teamCores};
    const plan=await choose(view);
    delete plan.doubleTarget;
    // Slot-to-slot man assignments on both sides. Retain the offensive coach's
    // pace, crash, player roles and legal playbook; never force a ball handler.
    const fixed={...plan,lineup:t?opposing:lineup,matchups:{},defense:t?defense:'stay'};
    if(t&&defense==='double')fixed.doubleTarget=core;
    return t?validatePlan(fixed,view):applyTeamCorePlan(fixed,view);
  });
  let snapshot;
  for(let q=1;q<=3;q++){
    ({snapshot}=await advanceGame({teams,coaches,seed,simulation:'spatial'},snapshot,
      {interactive:true,finishPeriod:true}));
    assert.equal(snapshot.s.q,q+1);
  }
  assert.equal(JSON.stringify(teams),original);
  return observe(snapshot.s,snapshot.actions,core,guard);
}

function pool(rows){
  const total=observations();
  for(const row of rows)for(const key of Object.keys(total)){
    if(typeof total[key]==='number')total[key]+=row[key];
    else for(const [k,v] of Object.entries(row[key]))add(total[key],k,v);
  }
  return total;
}
function metrics(g){
  return {games:g.games,poss:g.poss,coreShare:rate(g.fga,g.teamFGA),fga36:rate(g.fga,g.games,1),
    usage:rate(g.uses,g.teamUses),pts36:rate(g.pts,g.games,1),fg:rate(g.fgm,g.fga),ts:rate(g.pts,2*(g.fga+.44*g.fta)),
    pts100:rate(g.pts,g.poss),team100:rate(g.teamPts,g.poss),teamTO100:rate(g.teamTO,g.poss),
    to36:rate(g.to,g.games,1),ast36:rate(g.ast,g.games,1),fta36:rate(g.fta,g.games,1),
    coreOpenPct:rate(g.open,g.fga),coreHeavyPct:rate(g.heavy,g.fga),teamOpenPct:rate(g.teamOpen,g.teamFGA),
    teamHeavyPct:rate(g.teamHeavy,g.teamFGA),coveredAlt36:rate(g.coveredAlt,g.games,1),heavyAlt36:rate(g.heavyAlt,g.games,1),
    brokenFeedPct:rate(g.brokenFeed,g.brokenTarget),thirdPct:rate(g.third,g.fga),latePct:rate(g.late,g.fga),
    catchFgaPct:rate(g.catchFGA,g.catches),extraPass100:rate(g.extraPass,g.poss),
    escapeCatchPct:rate(g.escapeCaught,g.escapes),openAfterEscapePct:rate(g.openLooks,g.teammateLooks),
    highPlanPct:rate(g.high,g.decisions),targetPct:rate(g.corePartner,g.observedPartners),
    targetCaughtPct:rate(g.calledThenCaught,g.corePartner),targetFGAPct:rate(g.calledThenFGA,g.corePartner),
    feeds100:rate(g.feeds,g.poss),catches100:rate(g.catches,g.poss),pgFeeds100:rate(g.pgFeeds,g.poss),
    catchPct:rate(g.catches,g.feeds),relayPct:rate(g.relays,g.catches),trapPct:rate(g.trapPoss,g.poss)};
}
const results=[];
for(const core of cores)for(const guard of guards)for(const coach of coaches)for(const defense of defenses){
  const cell={core,guard,coach,defense},rows=[];
  for(const seed of seeds){
    try{rows.push(await run(cell,seed));}
    catch(error){throw Error(JSON.stringify({...cell,seed})+' '+error.message,{cause:error});}
  }
  const counts=pool(rows);
  const fgaShare=Object.fromEntries(Object.entries(counts.fgaByPlayer).map(([id,n])=>[id,rate(n,counts.teamFGA)]));
  results.push({...cell,fgaShare,rates:metrics(counts),counts});
}
const margin=(rows,key,labels)=>Object.fromEntries(labels.map(v=>[v,metrics(pool(rows.filter(x=>x[key]===v).map(x=>x.counts)))]));
const byCore=Object.fromEntries(cores.map(core=>{
  const rows=results.filter(r=>r.core===core);
  return [core,{overall:metrics(pool(rows.map(x=>x.counts))),guard:margin(rows,'guard',guards),
    coach:margin(rows,'coach',coaches),defense:margin(rows,'defense',defenses)}];
}));
console.log(JSON.stringify({version:MODEL_VERSION,seeds,simulation:'spatial',games:sum(results.map(r=>r.counts),'games'),
  rosters:Object.fromEntries(cores.map(core=>[core,five('PG',core)])),opposing,
  guards:guards.map(id=>({id,pass:players[id].pass,handle:players[id].handle,brain:courtBrain(players[id]).id})),
  design:'双方固定五人打前三节，按位置盯防或对指定核心包夹。相同种子、对手、阵容顺序。Klay 核心组和 Wilt 核心组除核心身份外名单相同。保留各教练的合法进攻偏好，未强制控卫持球。',
  definitions:{
    escape:'核心被两人实际夹住后首次传球，接稳计 escapeCaught。之后允许多传，直至第一投、回传核心、前板重打、犯规或重新发球。teammateLooks 是期间队友出手事件，含投篮犯规，openLooks 为其中空位。toType 按原比赛的失误原因逐次统计。',
    geometry:'coveredAlt36 为每 36 分钟核心非空位出手、双时钟均大于 2.1 秒且存在其他可达空位的次数。替代机会为篮下能力至少 85 的近筐队友，或远投至少 82 且倾向至少 15、距筐至多 8.35 米的三分线外队友。以出手帧计，对方距离至少 1.91 米，传距 1–10 米，传球线净空至少 0.95 米。不保证实际传到。brokenFeedPct 统计掩护失败后首波内仍传给原配合人占比。thirdPct 为至少三次传接后的出手占比。每个正式出手只算一次。',
    plans:'planFocus、planHandlers、planRoles、books、high 均按决策节点计，不能当作实际球权。',
    calls:'actions、initiators、partners 取每球权首次前板前的最后一次 call，后场转交会更新发起人。none 是单打无搭档。目标是点名核心为配合对象。calledThenFed、calledThenCaught、calledThenFGA 只看目标球权首波，按球权去重。',
    passes:'feeds 排除后场接应。entryFeeds 为顺下、喂低位、内线直传或空切的传球尝试。catches 按真实接稳事件计，lowCatches 按接球点判断。relays 为核心接稳后再次传出，relayLost 算核心失误，feedLost 归原持球人。前场篮板续攻仍在同一球权。',
    shooting:'核心正式出手按接稳后、前板后、其他来源拆分。fgaShare 为全队各人 FGA 百分占比。coreShare 是核心占比，usage 以 FGA+0.44×FTA+失误计算，全队含球队失误，ts 为真实命中率。其余百分比按汇总分子分母计算，分母为零记 null。',
    units:'36 为每 36 分钟，100 为每百本方球权。trapPct 为真实包夹核心事件出现的球权比例。仅作机制诊断。'
  },byCore,results}));
