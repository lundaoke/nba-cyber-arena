// Reproduce lundaoke/nba-cyber-arena#5 on this checkout or a separate read-only reference.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

let root=fileURLToPath(new URL('../',import.meta.url)),simulation='spatial';
const args=process.argv.slice(2);
for(let i=0;i<args.length;i++){
  if(args[i]==='--classic')simulation='classic';
  else if(args[i]==='--root'&&args[i+1]&&!args[i+1].startsWith('--'))root=resolve(args[++i]);
  else throw Error('Usage: node scripts/reproduce-issue5.mjs [--root checkout] [--classic]');
}
const load=name=>import(pathToFileURL(resolve(root,'src',name+'.mjs')).href);
const {database,loadRosters}=await load('data');
const {playGame}=await load('simulate');
const {createExpeditionCoach}=await load('expedition-coaches');
const {npcCoach}=await load('npc');
const {MODEL_VERSION}=await load('engine');

const seeds=[42,107,271,812,3912,7129];
const cases=[
  ['Wilt','trust',[20.8,8.83,10.67,5.83],[0,0,0]],
  ['Shaq','trust',[19.9,4.33,8.33,3],[0,0,0]],
  ['Jokic','trust',[25.3,10,11.83,8.5],null],
  ['Wilt','paint',[26.8,14,12.67,12.67],[44,11,4]]
];
const forms=['低位强攻','勾手','低位翻身'];
const rnd=(v,d=2)=>Number(v.toFixed(d));
const pct=(v,n)=>n?rnd(100*v/n):null;
const inc=(bag,key,n=1)=>{bag[key]=(bag[key]??0)+n};
const base=loadRosters('example-duel');
assert.equal(base[0][4].n,'Duncan','example-duel no longer matches the reported lineup');

function inspect(g,id){
  const stat=g.stats[0].find(p=>p.n===id);
  const seconds=g.secondsByPlayer[id];
  const plans={nodes:g.decisions.length,onCourt:0,focus:{},emphasis:{},primary:{},roles:{},usage:{},books:{}};
  for(const {plans:[p]} of g.decisions){
    if(!p.lineup.includes(id))continue;
    plans.onCourt++;
    const own=p.playerTactics?.[id],book=p.playerTactics?.[p.handler]?.playbook;
    inc(plans.focus,p.playFocus??'auto');
    inc(plans.emphasis,p.emphasis);
    inc(plans.primary,p.handler??'auto');
    inc(plans.roles,own?.role??'unspecified');
    inc(plans.usage,own?.usage??'unspecified');
    inc(plans.books,book?.join('/')??'none');
  }
  const counts={seconds,points:stat.pts,rebounds:stat.orb+stat.drb,orb:stat.orb,assists:stat.ast,
    fga:stat.fga,fgm:stat.fgm,fta:stat.fta,ftm:stat.ftm,turnovers:stat.to,plusMinus:stat.pm,
    margin:g.score[0]-g.score[1],teamPoss:g.possessions[0],onFloorPoss:0,onFloorFGA:0,shots:0,
    shotPoints:0,conditionalFGPoints:0,targets:0,catches:0,passes:0,completed:0,passLosses:0,
    postCatches:0,rollCatches:0,postShots:0};
  const shotForms=Object.fromEntries(forms.map(k=>[k,0]));
  const routes={},actions={},shotActions={},defenses={};
  let official=0,teamPoss=0;
  function delivery(from,to,route,outcome){
    if(to===id){
      counts.targets++;
      const r=routes[route]??={targets:0,catches:0};
      r.targets++;
      if(outcome==='caught'){
        r.catches++;counts.catches++;
        if(route==='低位喂球')counts.postCatches++;
        if(route==='顺下接球')counts.rollCatches++;
      }
    }
    if(from===id){
      counts.passes++;
      if(outcome==='caught')counts.completed++;
      if(outcome==='lost')counts.passLosses++;
    }
  }
  for(const r of g.history){
    if(r.event==='timeout'||r.team!==0)continue;
    teamPoss++;
    let active=r.lineup[0].includes(id),pending=null,called=false;
    if(active)counts.onFloorPoss++;
    for(const e of r.events){
      if(e.event==='sub'&&e.team===0){
        if(e.from===id)active=false;
        if(e.to===id)active=true;
      }
      if(e.onCourt)active=e.onCourt[0].includes(id);
      if(!called&&(e.event==='call'||e.tactic)){
        called=true;
        if(active)inc(actions,e.action??e.tactic);
      }
      if(simulation==='spatial'){
        if(e.event==='pass'){
          assert.equal(pending,null);
          pending=e;
        }else if(e.event==='catch'){
          assert.ok(pending&&pending.from===e.from&&pending.to===e.p,'Catch without matching pass');
          delivery(pending.from,pending.to,pending.passRoute,'caught');
          pending=null;
        }else if(pending&&['violation','to','buzzer'].includes(e.event)){
          delivery(pending.from,pending.to,pending.passRoute,e.event==='buzzer'?'expired':'lost');
          pending=null;
        }
      }else if(e.passRoute){
        // A completed entry pass can lead to a second pass out of a trap.
        const lost=e.event==='to',from=lost?e.p:e.handler;
        if(e.entryHandler)delivery(e.entryHandler,from,e.entryRoute,'caught');
        delivery(from,e.receiver,e.passRoute,lost?'lost':'caught');
      }
      // A release and its shot are one play. A fouled miss is a shot event but not a box-score FGA.
      if(e.event!=='shot')continue;
      const attempt=Number(e.made||!e.foul);
      if(active)counts.onFloorFGA+=attempt;
      if(e.p!==id)continue;
      official+=attempt;
      counts.shots++;
      counts.shotPoints+=e.points;
      counts.conditionalFGPoints+=(e.block?0:e.prob)*(e.type==='三分'?3:2);
      if(forms.includes(e.subtype))counts.postShots++;
      inc(shotForms,e.subtype);
      inc(shotActions,e.tactic);
      inc(defenses,e.response);
    }
    assert.equal(pending,null,'Unresolved pass');
  }
  assert.equal(official,stat.fga);
  assert.equal(teamPoss,counts.teamPoss);
  assert.equal(counts.shotPoints+stat.ftm,stat.pts);
  return {seed:g.seed,score:g.score,started:g.decisions[0].plans[0].lineup.includes(id),
    minutes:rnd(seconds/60,3),counts,shotForms,routes,actions,shotActions,defenses,plans};
}

function merge(rows){
  const out={};
  for(const row of rows)for(const [key,v] of Object.entries(row)){
    if(typeof v==='number')inc(out,key,v);
    else out[key]=merge([out[key]??{},v]);
  }
  return out;
}

const results=[];
for(const [id,directive,reference,referenceForms] of cases){
  const teams=loadRosters('example-duel');
  teams[0][4]=structuredClone(database.players[id]);
  const games=[];
  for(const seed of seeds){
    const g=await playGame({teams,seed,simulation,keepHistory:true,
      coaches:[createExpeditionCoach('popovich',directive),npcCoach('normal')]});
    games.push(inspect(g,id));
  }
  const merged=Object.fromEntries(['counts','shotForms','routes','actions','shotActions','defenses','plans']
    .map(k=>[k,merge(games.map(g=>g[k]))]));
  const c=merged.counts,n=games.length;
  const averages={minutes:rnd(c.seconds/60/n,1),points:rnd(c.points/n),rebounds:rnd(c.rebounds/n),
    fga:rnd(c.fga/n),margin:rnd(c.margin/n),turnovers:rnd(c.turnovers/n),assists:rnd(c.assists/n)};
  const per100=Object.fromEntries(['points','fga','targets','catches','postCatches','rollCatches','postShots','passes','turnovers']
    .map(k=>[k,pct(c[k],c.onFloorPoss)]));
  const observed=[averages.minutes,averages.points,averages.rebounds,averages.fga];
  const post= forms.map(k=>merged.shotForms[k]);
  const matchesReference=observed.every((v,k)=>v===reference[k])&&
    (!referenceForms||post.every((v,k)=>v===referenceForms[k]));
  results.push({id,directive,averages,per100OnFloor:per100,onFloorFgaSharePct:pct(c.fga,c.onFloorFGA),
    matchesReference,...merged,games});
}
const marginDelta=rnd((results[3].counts.margin-results[0].counts.margin)/seeds.length);
console.log(JSON.stringify({issue:5,reference:'cb9e664',version:MODEL_VERSION,simulation,seeds,
  setup:{rosters:base.map(r=>r.map(a=>a.n)),replace:'Duncan',coach:'popovich',opponent:'npc-normal'},
  definitions:{
    shots:'按 shot 事件计形态，含投篮犯规不中，不重复计 release。FGA 取正式统计。',
    plans:'仅统计中锋在阵的教练决策节点，非实际球权次数。actions 为在阵时我队每回合首次可见战术，shotActions 为该中锋的出手战术。',
    onFloor:'每百球权按该中锋在场开始的本方球权归一化。FGA 占比按在场时实际投篮次数。margin 为全队净分，plusMinus 为个人在场净分。',
    passing:'空间模式匹配 pass 和 catch，经典模式依照事件中的首传及末传字段重建。低位与顺下接球按传球路线标签计，不能等同于实际落位。',
    conditionalFGPoints:'已知盖帽和犯规分支后按命中概率累计的运动战期望得分，不含罚球或后续篮板。'
  },
  wiltPaintMinusTrustMargin:marginDelta,
  matchesSpatialIssue:results.every(r=>r.matchesReference)&&marginDelta===11,results},null,2));
