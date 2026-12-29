// Controlled spatial diagnostics. No player edits, outcome overrides or shot quotas.
import assert from 'node:assert/strict';
import {parseArgs} from 'node:util';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const {values}=parseArgs({options:{root:{type:'string'},seeds:{type:'string'},coach:{type:'string'},guard:{type:'string'}}});
const root=resolve(values.root??fileURLToPath(new URL('..',import.meta.url)));
const url=name=>pathToFileURL(resolve(root,'src',name+'.mjs')).href;
const load=name=>import(url(name));
const {database:{players}}=await load('data');
const {MODEL_VERSION}=await load('engine');
const {resolveTeamCores,applyTeamCorePlan}=await load('team-cores');
const {createExpeditionCoach}=await load('expedition-coaches');
const {npcCoach}=await load('npc');
const {validatePlan}=await load('coach');
const {lane,nearest,distance,rim,MID}=await load('spatial-geometry');
const guard=values.guard??'Chris Paul',coach=values.coach??'popovich';
const seeds=(values.seeds??'42,107,271,812,3912,7129').split(',').map(Number);
assert.ok(seeds.every(n=>Number.isInteger(n)&&n>0&&n<=0xffffffff)&&new Set(seeds).size===seeds.length);
assert.ok(['Chris Paul','derrick_white'].includes(guard)&&['popovich','jackson','kerr','sloan'].includes(coach));

// The public plan has no switch for the named-partner scoring terms. Isolate
// just one term at a time in memory, preserving every other module and draw.
// Fail if the expression changes, rather than silently testing the wrong path.
async function ablation(mode){
  const modules={};
  for(const name of ['spatial-reads','spatial','engine','simulate']){
    let source=readFileSync(new URL(url(name)),'utf8');
    if(name==='spatial-reads'){
      const target=mode==='noFeedBias'?'i===w.partner&&w.passes===0':'catchReady&&w.partner===h';
      assert.equal(source.split(target).length,2,'Recheck the '+mode+' hook against '+url(name));
      source=source.replace(target,'(w.team!==0&&'+target+')');
    }
    source=source.replace(/from\s+['"]\.\/([\w-]+)\.mjs['"]/g,(_,dep)=>"from '"+(modules[dep]??url(dep))+"'");
    modules[name]='data:text/javascript;base64,'+Buffer.from(source).toString('base64');
  }
  return import(modules.simulate);
}
const standard=await load('simulate');
const finishBias=readFileSync(new URL(url('spatial-reads')),'utf8').includes('catchReady&&w.partner===h');
const variants={noFeedBias:await ablation('noFeedBias'),...(finishBias?{noFinishBias:await ablation('noFinishBias')}:{})};
const home=[guard,'Klay','rick_fox','robert_horry','Wilt'];
const away=['West','Harden','Rick Barry','Durant','Robinson'];
const bench=[['sam_cassell','danny_green','tayshaun_prince','toni_kukoc','brook_lopez'],
  ['avery_johnson','jr_smith','bryon_russell','anthony_mason','ivica_zubac']];
const cases=[
  ...['base','noFeedBias',...(finishBias?['noFinishBias']:[]),'noRole','normalUsage','noBook','coachOnly','dual','double','auto'].map(x=>['Klay',x]),
  ...['base','noFeedBias','double','auto'].map(x=>['Wilt',x]),
  ...['base','double'].map(x=>['Shaq',x]),
  ['Klay','rotation'],['Klay','rotationCoachOnly']
];
const pct=(x,n,f=100)=>n?Number((x*f/n).toFixed(2)):null;
const total=(rows,key)=>rows.reduce((sum,r)=>sum+r[key],0);
const inc=(o,k,n=1)=>o[k]=(o[k]??0)+n;

// A new possession always resets the slot order. A foul-out inside it appends
// the replacement order only once, on the frame ending that tick.
function tracking(record,rosters,g){
  const frames=new Map(),subs=record.events.filter(e=>e.event==='sub');
  let ids=record.spatial.ids,next=0;
  function check(order){
    assert.ok(Array.isArray(order)&&order.length===10&&new Set(order).size===10);
    assert.ok(order.every((id,i)=>rosters[i<5?0:1].has(id)),'Wrong team in tracking frame');
  }
  check(ids);
  assert.deepEqual(ids,record.lineup.flat());
  for(const row of record.spatial.frames){
    const tick=row[0];
    assert.ok(!frames.has(tick)&&(row.length===101||row.length===102));
    if(row.length===102||subs[next]?.tick===tick){
      const expected=[...ids];
      assert.equal(subs[next]?.tick,tick,'Unexpected frame lineup change');
      while(subs[next]?.tick===tick){
        const e=subs[next++],slot=expected.indexOf(e.from);
        assert.equal(Math.floor(slot/5),e.team);
        expected[slot]=e.to;
      }
      assert.deepEqual(row[101],expected,'Substitution and frame lineup differ');
      ids=row[101];check(ids);
      g.subFrames++;
    }
    frames.set(tick,{row,ids});
  }
  assert.equal(next,subs.length,'Missing substitution frame');
  g.substitutions+=next;
  return frames;
}

// A reproducible proxy for a viable pass from the recorded court, independent
// of each revision's ranking function. It never looks at make/miss outcomes.
function alternatives({row,ids},dir,e,focus){
  if(Math.min(e.shotClock,row[1])<=2.1)return null;
  const p=ids.map((id,i)=>({id,x:row[11+9*i],y:row[12+9*i]}));
  const w={team:0,players:p},from=p.find(x=>x.id===e.p),hoop=rim(dir);
  const open=[],quality=[];
  for(let i=0;i<5;i++){
    const a=p[i],card=players[a.id];
    if(a===from||a.id===focus||nearest(w,1,a).distance<1.91)continue;
    const range=distance(a,hoop);
    if(range>8.2)continue;
    open.push(a.id);
    const three=range>=7.24||Math.abs(a.y-MID)>=6.71&&Math.abs(a.x-hoop.x)<2.82;
    const suited=range<2.35&&card.r[0]>=85||three&&card.r[2]>=85&&card.w[2]>=15;
    if(suited&&nearest(w,0,a,i).distance>=1.35&&lane(w,from,a).clearance>=.8)quality.push(a.id);
  }
  return {open,quality};
}

function counts(){
  return {games:0,poss:0,live:0,minutes:0,plans:0,high:0,focus:{},handlers:{},books:{},
    calls:{},initiators:{},partners:{},schemes:{},bookCalls:0,named:0,traps:0,
    doubleAssigned:0,trapEvents:0,switchScheme:0,switchPoss:0,switchEvents:0,runnerSwitches:0,screenSwitches:0,
    firstPass:0,firstToCore:0,firstCaught:0,firstCatchShot:0,firstCatchFGA:0,firstCatchOut:0,
    namedFirst:0,namedCaught:0,namedFGA:0,feeds:0,catches:0,feedLoss:0,
    relay:0,relayLoss:0,catchFGA:0,afterBoardFGA:0,catchShots:0,
    passWindows:0,passOpen:0,passQuality:0,toQuality:0,toCoreWithQuality:0,
    releaseWindows:0,releaseOpen:0,releaseQuality:0,forcedOverQuality:0,
    nonCoreFGA:0,nonCoreOpen:0,nonCoreGood:0,teamFGA:0,onFGA:0,fga:0,fgm:0,fta:0,points:0,
    turnovers:0,teamTO:0,teamPts:0,types:{},byPlayer:{},lineupChanges:0,substitutions:0,subFrames:0};
}
function observe(g,r,core,defense,frames){
  g.poss++;
  assert.equal(defense.defense,r.spatial.defense,'Defense at possession start differs from recorded plan');
  const live=r.lineup[0].includes(core);
  if(live)g.live++;
  const board=r.events.findIndex(e=>e.event==='orb');
  const initial=r.events.slice(0,board<0?r.events.length:board);
  const call=initial.filter(e=>e.event==='call').at(-1);
  assert.ok(call&&Object.hasOwn(call,'calledPartner'),'Need recorded partner identity');
  const named=live&&call.calledPartner===core;
  if(live){
    inc(g.calls,call.action);inc(g.initiators,call.p);inc(g.partners,call.calledPartner??'none');
    inc(g.schemes,r.spatial.defense);
    if(call.playCaller)g.bookCalls++;
    if(named)g.named++;
    const assigned=defense.defense==='double'&&defense.doubleTarget===core;
    const switching=['switch','switchAll'].includes(defense.defense);
    if(assigned)g.doubleAssigned++;
    if(switching)g.switchScheme++;
    let trapped=false,switched=false;
    for(const e of r.events){
      if(e.event==='double'){
        assert.equal(defense.defense,'double');
        assert.equal(e.p,defense.doubleTarget);
        assert.ok(e.def&&e.helper&&e.def!==e.helper);
        if(e.p===core){g.trapEvents++;trapped=true;}
      }
      if(e.event==='switch'){
        assert.ok(switching&&e.p&&e.screener&&e.p!==e.screener);
        if(e.p!==core&&e.screener!==core)continue;
        if(e.p===core)g.runnerSwitches++;
        else g.screenSwitches++;
        g.switchEvents++;switched=true;
      }
    }
    if(trapped)g.traps++;
    if(switched)g.switchPoss++;
  }
  let first=true,source='',pending=null,firstWave=true,release=null;
  for(const e of r.events){
    if(e.event==='orb'){source=e.p===core?'board':'';firstWave=false;}
    const frame=frames.get(e.tick);
    if(e.event==='pass'||e.event==='release'){
      assert.ok(frame?.ids.slice(0,5).includes(e.p),'Missing offensive player at pass/release');
      if(e.event==='release')release={p:e.p,live:frame.ids.slice(0,5).includes(core)};
    }
    if(e.event==='pass'){
      assert.equal(pending,null);
      assert.ok(frame.ids.slice(0,5).includes(e.to)&&e.p===e.from&&e.to!==e.from);
      const front=e.passRoute!=='后场接应',opening=front&&first&&firstWave&&live;
      const feed=front&&e.to===core,relay=e.from===core&&(source==='first'||source==='catch');
      if(opening){
        g.firstPass++;
        if(feed){g.firstToCore++;if(named)g.namedFirst++;}
        const a=alternatives(frame,r.spatial.dir,e,core);
        if(a){
          g.passWindows++;
          if(a.open.length)g.passOpen++;
          if(a.quality.length){
            g.passQuality++;
            if(a.quality.includes(e.to))g.toQuality++;
            if(feed)g.toCoreWithQuality++;
          }
        }
      }
      if(front)first=false;
      if(feed)g.feeds++;
      if(relay){g.relay++;if(source==='first')g.firstCatchOut++;}
      pending={to:e.to,feed,opening,relay};
      source='';
    }else if(e.event==='catch'){
      assert.equal(e.p,pending?.to);
      if(pending.feed){
        g.catches++;
        source=pending.opening?'first':'catch';
        if(pending.opening){g.firstCaught++;if(named)g.namedCaught++;}
      }
      pending=null;
    }else if(['violation','to','buzzer'].includes(e.event)){
      if(e.event!=='buzzer'){
        if(pending?.feed)g.feedLoss++;
        if(pending?.relay)g.relayLoss++;
      }
      pending=null;source='';
    }else if(e.event==='foul'||e.event==='inbound')source='';
    else if(e.event==='release'&&e.p===core){
      const a=alternatives(frame,r.spatial.dir,e,core);
      if(a){
        g.releaseWindows++;
        if(a.open.length)g.releaseOpen++;
        if(a.quality.length){
          g.releaseQuality++;
          if(e.contest==='强扰')g.forcedOverQuality++;
        }
      }
    }else if(e.event==='shot'){
      assert.equal(e.p,release?.p);
      const fga=e.made||!e.foul;
      if(release.live&&fga)g.onFGA++;
      if(e.p===core){
        if(source==='catch'||source==='first'){
          g.catchShots++;
          if(fga)g.catchFGA++;
          if(source==='first'){
            g.firstCatchShot++;
            if(fga){g.firstCatchFGA++;if(named)g.namedFGA++;}
          }
        }
        if(fga){
          g.fga++;inc(g.types,e.type);
          if(source==='board')g.afterBoardFGA++;
        }
      }else if(release.live&&fga){
        g.nonCoreFGA++;
        if(e.contest==='空位'){
          g.nonCoreOpen++;
          if(e.type==='三分'||e.type==='突破/篮下')g.nonCoreGood++;
        }
      }
      source='';release=null;
    }
  }
  assert.equal(pending,null);
}

async function run(mode,core,seed,g){
  const rotation=mode.startsWith('rotation');
  const auto=rotation||mode==='auto';
  const names=[[...home.slice(0,4),core==='Shaq'?'Shaq':'Wilt'],away];
  const teams=names.map((line,t)=>[...line,...(rotation?bench[t]:[])].map(n=>structuredClone(players[n])));
  const before=JSON.stringify(teams);
  const chosen=['coachOnly','rotationCoachOnly'].includes(mode)?null:
    resolveTeamCores(teams[0],{primary:mode==='dual'?['Klay','Wilt']:[core],auxiliary:null});
  const offense=createExpeditionCoach(coach,'trust'),opponent=npcCoach('normal');
  const attack=async raw=>{
    const view=chosen?{...raw,teamCores:chosen}:raw;
    let plan=await offense(view);
    if(!rotation){delete plan.doubleTarget;Object.assign(plan,{defense:'stay',lineup:names[0],matchups:{}});}
    if(chosen)plan=applyTeamCorePlan(plan,view);
    const order=plan.playerTactics?.[core];
    if(order&&mode==='noRole')order.role='balanced';
    if(order&&mode==='normalUsage')order.usage='normal';
    if(mode==='noBook')for(const z of Object.values(plan.playerTactics??{}))delete z.playbook;
    return validatePlan(plan,view);
  };
  const defend=async view=>{
    const plan=await opponent(view);
    if(rotation)return plan;
    if(auto)return validatePlan({...plan,lineup:names[1],matchups:{}},view);
    delete plan.doubleTarget;
    return validatePlan({...plan,lineup:names[1],matchups:{},defense:mode==='double'?'double':'stay',
      ...(mode==='double'?{doubleTarget:core}:{})},view);
  };
  const sim=variants[mode]??standard;
  const options={teams,coaches:[attack,defend],seed,simulation:'spatial',
    responseLevels:[rotation?offense.responseLevel:null,auto?'normal':null]};
  let stats,seconds,score,possessions,decisions,history,teamTurnovers;
  if(rotation){
    ({stats,seconds,score,possessions,decisions,history,teamTurnovers}=await sim.playGame(options));
  }else{
    let snapshot;
    for(let q=1;q<=3;q++){
      ({snapshot}=await sim.advanceGame(options,snapshot,{interactive:true,finishPeriod:true}));
      assert.equal(snapshot.s.q,q+1);
    }
    ({stats,seconds,score,poss:possessions,history,teamTo:teamTurnovers}=snapshot.s);
    decisions=snapshot.actions;
    assert.ok(seconds.flat().every(x=>x===2160));
  }
  const team=stats[0],i=team.findIndex(p=>p.n===core),star=team[i];
  const delta=counts(),rosters=teams.map(t=>new Set(t.map(p=>p.n)));
  // Defense reviews and timeout plans can share a clock. The latest decision
  // before tip-off of this possession is the one that actually took effect.
  let d=0;
  for(const h of history){
    if(!h.events)continue;
    const frames=tracking(h,rosters,delta);
    if(h.team!==0)continue;
    const active=a=>a.quarter<h.q||a.quarter===h.q&&a.clock>=h.start;
    while(d+1<decisions.length&&active(decisions[d+1]))d++;
    assert.ok(active(decisions[d]));
    observe(delta,h,core,decisions[d].plans[1],frames);
  }
  assert.equal(delta.fga,star.fga);
  assert.equal(delta.poss,possessions[0]);
  assert.equal(delta.nonCoreFGA+delta.fga,delta.onFGA);
  assert.ok(delta.onFGA<=total(team,'fga')&&delta.firstCaught<=delta.firstToCore&&delta.firstToCore<=delta.firstPass);
  assert.ok(delta.traps<=delta.doubleAssigned&&delta.doubleAssigned<=(delta.schemes.double??0)&&delta.traps<=delta.trapEvents);
  assert.ok(delta.switchPoss<=delta.switchScheme&&delta.switchPoss<=delta.switchEvents);
  assert.equal(delta.switchEvents,delta.runnerSwitches+delta.screenSwitches);
  assert.ok(delta.namedFGA<=delta.namedCaught&&delta.namedCaught<=delta.namedFirst&&delta.namedFirst<=delta.named);
  assert.equal(before,JSON.stringify(teams));
  Object.assign(delta,{games:1,teamFGA:total(team,'fga'),points:star.pts,fgm:star.fgm,fta:star.fta,
    minutes:seconds[0][i]/60,teamPts:score[0],turnovers:star.to,teamTO:total(team,'to')+teamTurnovers[0]});
  for(const p of team)inc(delta.byPlayer,p.n,p.fga);
  let last;
  for(const {plans:[p],reason} of decisions){
    if(reason==='defense-review')continue;
    const five=[...p.lineup].sort().join(',');
    if(last&&last!==five)delta.lineupChanges++;
    last=five;
    if(!p.lineup.includes(core))continue;
    delta.plans++;
    if(p.playerTactics?.[core]?.usage==='high')delta.high++;
    inc(delta.focus,p.playFocus??'auto');
    inc(delta.handlers,p.handler??'auto');
    inc(delta.books,p.playerTactics?.[p.handler]?.playbook?.join('/')??'none');
  }
  for(const [k,v] of Object.entries(delta)){
    if(typeof v==='number')g[k]+=v;
    else for(const [name,n] of Object.entries(v))inc(g[k],name,n);
  }
  return pct(star.fga,delta.onFGA);
}

const results=[];
for(const [core,mode] of cases){
  const c=counts(),shares=[];
  for(const seed of seeds){
    try{shares.push(await run(mode,core,seed,c));}
    catch(error){throw Error(JSON.stringify({mode,core,seed})+' '+error.message,{cause:error});}
  }
  c.minutes=Number(c.minutes.toFixed(2));
  results.push({core,mode,shares,rates:{
    fgaShare:pct(c.fga,c.onFGA),teamShare:pct(c.fga,c.teamFGA),fga36:pct(c.fga,c.minutes,36),
    pts36:pct(c.points,c.minutes,36),ts:pct(c.points,2*(c.fga+.44*c.fta)),team100:pct(c.teamPts,c.poss),
    teamTO100:pct(c.teamTO,c.poss),highPct:pct(c.high,c.plans),targetPct:pct(c.named,c.live),
    pgInitPct:pct(c.initiators[guard]??0,c.live),bookCallPct:pct(c.bookCalls,c.live),
    firstToCorePct:pct(c.firstToCore,c.firstPass),namedFeedPct:pct(c.namedFirst,c.named),
    namedCaughtPct:pct(c.namedCaught,c.namedFirst),namedFGAPct:pct(c.namedFGA,c.namedCaught),
    catchFGAPct:pct(c.catchFGA,c.catches),firstCatchFGAPct:pct(c.firstCatchFGA,c.firstCaught),
    relayPct:pct(c.relay,c.catches),trapPct:pct(c.traps,c.live),nonCoreOpenPct:pct(c.nonCoreOpen,c.nonCoreFGA),
    doubleAssignedPct:pct(c.doubleAssigned,c.live),trapConversionPct:pct(c.traps,c.doubleAssigned),
    switchPct:pct(c.switchPoss,c.live),switchInvolvementPct:pct(c.switchPoss,c.switchScheme),
    passToQualityPct:pct(c.toQuality,c.passQuality),coreWithQualityPct:pct(c.toCoreWithQuality,c.passQuality),
    qualityBypassedPct:pct(c.releaseQuality,c.releaseWindows)
  },counts:c});
}
console.log(JSON.stringify({version:MODEL_VERSION,coach,guard,seeds,games:cases.length*seeds.length,home,away,bench,
  design:'同一批空间引擎种子。固定五人打前三节，每人 36 分钟；rotation 系列为双方原生自动教练、十人名单和完整比赛。Klay 与 Wilt 组仅换核心，Shaq 替换 Wilt。coachOnly 不设经理核心，dual 指定 Klay 和 Wilt 双核。',
  interventions:'每项相对同一核心 base 单独改一个因素。noFeedBias 和 noFinishBias 只在诊断进程内分别移除进攻方首传对战术搭档的偏好、搭档接稳后点名终结偏好。noRole 或 normalUsage 仅将核心角色或使用率复原，noBook 移除我方所有授权本。double 指定包夹核心，auto 启用普通 NPC 防守和自动响应。',
  definitions:'决策节点与实际球权分列。以核心在场开始的我方球权为准，首次前板前最后一次 call 代表发起。named → namedFirst → namedCaught → namedFGA 是搭档为核心、首传给核心、接稳和该次接球后直接正式出手。排除后场接应。转传或进攻篮板后不再算该次接后终结。shares 按种子顺序列核心在场时的 FGA 占比，teamShare 分母含休息时队友出手。百分率合并分子分母计算，分母为零记 null。',
  opportunities:'取首传和核心出手录制帧，剩余时间超过 2.1 秒。非核心队友距筐不超过 8.2 米、最近防守人至少 1.91 米记空位。较优接应还需与队友相隔至少 1.35 米、传球线净空至少 0.8 米，且为有倾向的射手或篮下强终结者。只描述当下几何，不保证能传到或命中。nonCoreGood 统计实际空位三分及篮下正式出手。',
  defenseCounting:'只统计开始时核心在场的我方球权，按开球前最近一次生效的对方防守计划计数。schemes.double 包括针对任何人的包夹方案，doubleAssigned 仅限指定该核心，traps 是实际对核心形成 double 的球权数，trapConversionPct 为 traps 占指定核心包夹球权的比例。switchScheme 包含 switch 和 switchAll 两类全队方案，switchPoss 是实际涉及核心的换防球权数，switchInvolvementPct 为 switchPoss 占 switchScheme 的比例。trapPct 和 switchPct 均以 live 为分母。trapEvents 和 switchEvents 按事件累加，后者按核心参与角色拆为跑动人 runnerSwitches 和掩护人 screenSwitches。普通协防、仅有掩护或防守人靠近不计。',
  lineupCounting:'lineupChanges 是我方教练要求的五人名单变化次数，substitutions 与 subFrames 是双方全场球权内临时换人总数和对应更新帧数。每球权用实际开场名单重置槽位，换人帧的新 ID 顺延到球权结束，接应机会按事件帧匹配。onFGA 按出手离手时核心是否在场统计。',
  results}));
