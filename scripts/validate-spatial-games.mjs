import assert from 'node:assert/strict';
import { loadRosters } from '../src/data.mjs';
import { MODEL_VERSION } from '../src/engine.mjs';
import { ruleCoach } from '../src/coach.mjs';
import { playGame, summarize } from '../src/simulate.mjs';
import { spatialProjection } from '../src/spatial-record.mjs';

const args=process.argv.slice(2),count=args.length?Number(args[1]):3;
if((args.length&&(args.length!==2||args[0]!=='--seeds'))||
   !Number.isInteger(count)||count<1||count>0xffffffff)
  throw Error('Usage: node scripts/validate-spatial-games.mjs [--seeds positive-integer]');

// Real, unmodified cards from the same seeded demo pool. Both legs keep the
// exact same players, coaching plans and opening energy attached to each side.
const pool=loadRosters('example-league'),original=structuredClone(pool);
const setups=[
  {id:'postVsSpace',size:10,sides:[{pool:0,style:'post'},{pool:1,style:'space'}]},
  {id:'pressureVsFatigue',size:10,sides:[{pool:1,style:'space',press:true},{pool:2,style:'balanced',tired:true}]},
  {id:'shortRotation',size:5,sides:[{pool:2,style:'balanced'},{pool:0,style:'post'}]}
];
function coach(profile){
  const choose=ruleCoach(profile.style);
  return async view=>{
    const plan=await choose(view);
    return profile.press?{...plan,pace:1,defense:'press',crash:'crash'}:plan;
  };
}
const keys=['pts','fgm','fga','tpm','tpa','ftm','fta','orb','drb','ast','to','stl','blk','blocked','pf'];
const emptyBox=()=>Object.fromEntries(keys.map(key=>[key,0]));
const totals=()=>({games:0,periods:0,elapsed:0,frames:0,possessions:0,points:0,breaks:0,breakPoints:0,
  shots:0,open:0,heavy:0,rim:0,passes:0,catches:0,lostPasses:0,interruptedPasses:0,
  turnovers:0,fgm:0,fga:0,tpm:0,tpa:0,fta:0,blocks:0,orb:0,drb:0,technical:0,subs:0,
  initialEnergySeconds:0,finalEnergySeconds:0});

function inspect(game,teams,opening){
  assert.equal(game.simulation,'spatial');
  assert.ok(game.quarters.length>=4&&game.score[0]!==game.score[1]);
  assert.equal(game.winner,Number(game.score[1]>game.score[0]));
  assert.deepEqual(game.initialEnergyByPlayer,opening);
  const data=totals(),project=spatialProjection(teams);
  const box=teams.map(team=>new Map(team.map(p=>[p.n,emptyBox()])));
  const possessions=[0,0],score=[0,0],teamTO=[0,0];
  const man=(t,id)=>{
    const row=box[t].get(id);
    assert.ok(row,'Unknown player '+id+' on team '+t);
    return row;
  };
  let lastQuarter=0,clock=0;
  for(const r of game.history){
    if(r.event==='timeout')continue;
    if(r.q!==lastQuarter){
      assert.equal(clock,0);
      assert.equal(r.q,lastQuarter+1);
      lastQuarter=r.q;clock=r.q<=4?720:300;
    }
    assert.ok(r.start===clock&&r.clock>=0&&r.clock<r.start,'Clock failed to advance');
    clock=r.clock;
    const t=r.team,record=project(r.spatial),frames=record.frames;
    assert.deepEqual(record.ids,r.lineup.flat());
    assert.equal(frames[0][1],r.start);
    assert.equal(frames.at(-1)[1],clock);
    assert.deepEqual(frames.at(-1).slice(8,10),r.score);
    assert.deepEqual(score,r.before);
    assert.equal(r.events[0].event,'call');
    possessions[t]++;
    data.frames+=frames.length;
    let pass=null,release=null,tick=frames[0][0];
    for(const e of r.events){
      assert.ok(e.tick>=tick&&e.tick<=frames.at(-1)[0]);
      tick=e.tick;
      assert.ok([e.x,e.y,e.z].every(Number.isFinite)&&e.z>=0);
      if(e.event==='pass'){
        assert.ok(!pass&&!release&&e.from!==e.to);
        man(t,e.from);man(t,e.to);
        pass=e;data.passes++;
      }else if(e.event==='catch'){
        assert.ok(pass&&e.from===pass.from&&e.p===pass.to&&e.tick>pass.tick);
        pass=null;data.catches++;
      }else if(e.event==='release'){
        assert.ok(!release&&!pass&&e.shotClock>0);
        release=e;
      }else if(e.event==='shot'){
        assert.ok(release&&release.p===e.p&&e.tick>release.tick);
        release=null;
        const row=man(t,e.p),three=e.type==='三分';
        assert.equal(e.points,e.made?(three?3:2):0);
        data.shots++;
        data.open+=Number(e.contest==='空位');
        data.heavy+=Number(e.contest==='强扰');
        data.rim+=Number(e.type==='突破/篮下');
        if(e.made||!e.foul){row.fga++;if(three)row.tpa++;}
        if(e.made){row.fgm++;if(three)row.tpm++;}
        if(e.assist){assert.ok(e.made&&e.assist!==e.p);man(t,e.assist).ast++;}
        if(e.block){
          assert.ok(!e.made&&!e.foul);
          man(1-t,e.blocker).blk++;row.blocked++;
        }
        row.pts+=e.points;score[t]+=e.points;
      }else if(e.event==='ft'){
        const row=man(e.team,e.p);
        assert.equal(e.points,e.rolls.filter(x=>x.made).length);
        row.fta+=e.rolls.length;row.ftm+=e.points;row.pts+=e.points;score[e.team]+=e.points;
      }else if(e.event==='orb'||e.event==='drb'){
        assert.equal(e.team,e.event==='orb'?t:1-t);
        man(e.team,e.p)[e.event]++;
      }else if(e.event==='to'||e.event==='violation'){
        if(e.p==='全队')teamTO[t]++;else man(t,e.p).to++;
        if(e.steal)man(1-t,e.def).stl++;
        if(pass){data.lostPasses++;pass=null;}
      }else if(e.event==='buzzer'&&pass){
        data.interruptedPasses++;pass=null;
      }else if(['foul','offfoul','whistle'].includes(e.event)){
        man(e.team,e.p).pf++;
        if(e.event==='offfoul')release=null;
      }else if(e.event==='technical')data.technical++;
      else if(e.event==='sub'){man(e.team,e.from);man(e.team,e.to);data.subs++;}
    }
    assert.ok(!release&&!pass,'Unresolved release or pass');
    assert.deepEqual(score,r.score);
    if(record.action==='transition'){data.breaks++;data.breakPoints+=score[t]-r.before[t];}
    if(clock===0)assert.deepEqual(score,game.quarters[lastQuarter-1].score);
  }
  assert.equal(clock,0);
  assert.equal(lastQuarter,game.quarters.length);
  assert.deepEqual(score,game.score);
  assert.deepEqual(possessions,game.possessions);
  assert.deepEqual(teamTO,game.teamTurnovers);
  assert.equal(data.passes,data.catches+data.lostPasses+data.interruptedPasses);
  data.games=1;data.periods=lastQuarter;data.elapsed=2880+300*(lastQuarter-4);
  const summary=summarize(game);
  for(const [t,stats] of game.stats.entries()){
    assert.equal(stats.length,teams[t].length);
    assert.equal(summary[t].pts,score[t]);
    assert.equal(stats.reduce((v,p)=>v+p.pm,0),5*(score[t]-score[1-t]));
    let ticks=0;
    for(const [i,p] of stats.entries()){
      const events=man(t,p.n);
      for(const key of keys)assert.equal(p[key],events[key],p.n+' '+key+' disagrees with events');
      const seconds=game.seconds[t][i],final=game.finalEnergyByPlayer[p.n];
      assert.ok(Number.isInteger(seconds*10)&&seconds>=0&&seconds<=data.elapsed);
      assert.equal(seconds,game.secondsByPlayer[p.n]);
      assert.ok(Number.isFinite(final)&&final>=0&&final<=100);
      data.initialEnergySeconds+=opening[p.n]*seconds;
      data.finalEnergySeconds+=final*seconds;
      ticks+=seconds*10;
    }
    assert.equal(ticks,50*data.elapsed);
    for(const key of ['fgm','fga','tpm','tpa','fta','orb','drb'])data[key]+=summary[t][key];
    data.points+=score[t];data.possessions+=possessions[t];
    data.turnovers+=summary[t].to;data.blocks+=summary[t].blk;
  }
  return data;
}

const ratio=(a,b,f=100)=>b?Number((f*a/b).toFixed(2)):null;
function summary(d){
  return {games:d.games,overtimePeriods:d.periods-4*d.games,possessions:d.possessions,frames:d.frames,
    pointsPer100:ratio(d.points,d.possessions),pace48:ratio(d.possessions,d.elapsed,1440),
    breaks:d.breaks,breakPct:ratio(d.breaks,d.possessions),breakPointsPer100:ratio(d.breakPoints,d.breaks),
    turnoversPer100:ratio(d.turnovers,d.possessions),passLossPct:ratio(d.lostPasses,d.passes),
    passes:d.passes,interruptedPasses:d.interruptedPasses,fgPct:ratio(d.fgm,d.fga),efgPct:ratio(d.fgm+.5*d.tpm,d.fga),
    threeSharePct:ratio(d.tpa,d.fga),rimSharePct:ratio(d.rim,d.shots),openPct:ratio(d.open,d.shots),
    heavyPct:ratio(d.heavy,d.shots),orbPct:ratio(d.orb,d.orb+d.drb),blocks:d.blocks,
    fta:d.fta,technical:d.technical,subs:d.subs,
    openingEnergy:ratio(d.initialEnergySeconds,d.elapsed,.1),finalEnergy:ratio(d.finalEnergySeconds,d.elapsed,.1)};
}

const totalsAll=totals(),byScenario={},pairs=[];
const seeds=Array.from({length:count},(_,i)=>Math.imul(i+1,0x9e3779b9)>>>0);
for(const setup of setups){
  const total=totals();
  for(const seed of seeds){
    const legs=[];
    for(const reverse of [false,true]){
      const sides=reverse?[...setup.sides].reverse():setup.sides;
      const teams=sides.map(side=>pool[side.pool].slice(0,setup.size));
      const initial=Object.fromEntries(teams.flatMap((team,t)=>team.map((p,i)=>
        [p.n,sides[t].tired?(i<5?28:65):100])));
      try{
        const game=await playGame({simulation:'spatial',teams,seed,initialEnergyByPlayer:initial,
          coaches:sides.map(coach),keepHistory:true});
        const stats=inspect(game,teams,initial);
        for(const k of Object.keys(stats)){total[k]+=stats[k];totalsAll[k]+=stats[k];}
        legs.push({score:game.score,possessions:game.possessions,periods:stats.periods,breaks:stats.breaks});
      }catch(error){
        throw Error(JSON.stringify({scenario:setup.id,seed,reverse})+' '+error.message,{cause:error});
      }
    }
    pairs.push({scenario:setup.id,seed,first:legs[0],reversed:legs[1]});
  }
  byScenario[setup.id]=summary(total);
}
assert.deepEqual(pool,original,'Diagnostic mutated a player card');
assert.equal(totalsAll.games,setups.length*2*count);
console.log(JSON.stringify({version:MODEL_VERSION,seeds,simulation:'spatial',
  design:'example-league 原卡。每组按同一种子交换席位，阵容与教练一同交换。内外线对抗各 10 人；紧逼对疲劳方各 10 人，疲劳方首发 28%、替补 65%；短轮换各 5 人。其余均满体力。',
  definitions:'快攻按球权初始战术计，包含续攻。三分占比按正式出手，篮下和干扰按投篮事件。体能按上场时间加权。两侧合并统计，仅供机制诊断。',
  overall:summary(totalsAll),byScenario,pairs},null,2));
