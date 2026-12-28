import assert from 'node:assert/strict';
import { createEngine, MODEL_VERSION } from '../src/engine.mjs';
import { DT, LENGTH, WIDTH, rim } from '../src/spatial-geometry.mjs';
import { spatialProjection } from '../src/spatial-record.mjs';
import { mechanismRosters } from '../test-support/mechanism-rosters.mjs';

const args=process.argv.slice(2);
const samples=args.length?Number(args[1]):20;
if((args.length&&(args.length!==2||args[0]!=='--samples'))||
   !Number.isInteger(samples)||samples<1||samples>0xffffffff)
  throw Error('Usage: node scripts/validate-spatial.mjs [--samples positive-integer]');

const styles=['balanced','shooters','interior'];
const attacks=['roll','pop','handoff','offball','post','isolation'];
const defenses=['stay','help','drop','switch','switchAll','double','hedge','under','zone23','press'];
const seedFor=i=>Math.imul(i+1,0x9e3779b9)>>>0;
const sum=(list,key)=>list.reduce((n,x)=>n+x[key],0);
const round=n=>Number(n.toFixed(3));
const ratio=(x,n,scale=1)=>n?round(x/n*scale):null;

// Alter synthetic tendencies and redistribute a fixed shooting-skill budget.
// The opposing five, handlers' passing ability and all team plans stay fixed.
function starters(style){
  const teams=mechanismRosters().map(team=>team.slice(0,5));
  function transfer(a,from,to,amount,cap){
    const n=Math.min(amount,a[from],cap-a[to]);
    a[from]-=n;a[to]+=n;
  }
  for(const a of teams[0]){
    const inside=a.pos[0]<3?0:3;
    if(style==='shooters'){
      transfer(a.r,inside,2,13,98);
      transfer(a.w,inside,2,16,100);
    }else if(style==='interior'){
      transfer(a.r,2,inside,13,98);
      transfer(a.w,2,inside,16,100);
    }
    assert.equal(a.w.reduce((x,y)=>x+y),100);
  }
  return teams;
}

function counts(){
  return {possessions:0,seconds:0,points:0,frames:0,shots:0,fga:0,fgm:0,threes:0,rim:0,
    open:0,heavy:0,gap:0,spacing:0,range:0,blocks:0,fta:0,orb:0,drb:0,turnovers:0,
    passes:0,catches:0,passLosses:0,drives:0,screens:0,brokenScreens:0,switches:0,
    doubles:0,helps:0,responded:0};
}

const inBounds=(x,y)=>x>=0&&x<=LENGTH&&y>=0&&y<=WIDTH;
function checkFrames(record,teams,g){
  const {ids,frames}=spatialProjection(teams)(record.spatial);
  assert.deepEqual(ids,record.lineup.flat());
  const ticks=new Map(),actions=new Set();
  let tick=-1,clock=record.start;
  for(const row of frames){
    assert.ok(row[0]>tick&&row[1]<=clock&&row[1]>=record.clock,'Non-monotone frame timeline');
    tick=row[0];clock=row[1];ticks.set(tick,row);
    assert.ok(inBounds(row[5],row[6]),'Ball outside court');
    for(let i=0;i<10;i++){
      const j=11+9*i;
      assert.ok(inBounds(row[j],row[j+1])&&inBounds(row[j+5],row[j+6]),'Position or destination outside court');
      if(i>=5)actions.add(row[j+7]);
    }
    const owner=row[4];
    if(owner!==-1){
      assert.ok(owner<5||row===frames.at(-1),'Other team held the ball during the possession');
      const j=11+9*owner;
      assert.ok(row[10]==='held'&&row[j]===row[5]&&row[j+1]===row[6],'Ball separated from its owner');
    }
  }
  assert.equal(clock,record.clock);
  assert.deepEqual(frames.at(-1).slice(8,10),record.score);
  g.frames+=frames.length;
  return {ticks,actions,ids,owner:ids[frames[0][4]]};
}

function checkRelease(e,row,ids,dir){
  const j=11+9*ids.indexOf(e.p),x=row[j],y=row[j+1],hoop=rim(dir);
  let gap=Infinity,spacing=Infinity;
  for(let i=0;i<10;i++){
    const k=11+9*i,d=Math.hypot(row[k]-x,row[k+1]-y);
    if(i>=5)gap=Math.min(gap,d);
    else if(k!==j)spacing=Math.min(spacing,d);
  }
  // Coordinates and release measurements are rounded independently to cm.
  assert.ok(Math.abs(gap-e.defenderDistance)<.03&&Math.abs(spacing-e.spacing)<.03&&
    Math.abs(Math.hypot(x-hoop.x,y-hoop.y)-e.distance)<.03,'Release geometry disagrees with tracking');
}

function observe(record,s,teams,play,defense,g){
  const track=record.spatial;
  assert.equal(track.action,play);
  assert.equal(track.defense,defense);
  assert.deepEqual(s.poss,[1,0]);
  assert.equal(s.ball,1);
  assert.equal(s.spatial.world,null);
  assert.deepEqual(record.score,s.score);
  const {ticks,actions,ids,owner}=checkFrames(record,teams,g);
  assert.equal(record.events[0].event,'call');
  assert.equal(record.events[0].p,owner);
  let lastTick=-1,holding=owner,pass=null,release=null,screen=null;
  let points=0,attempts=0,made=0,losses=0,fta=0,orb=0,drb=0,blocks=0;
  for(const e of record.events){
    assert.ok(e.tick>=lastTick&&ticks.has(e.tick),'Event missing from frame timeline');
    assert.ok(inBounds(e.x,e.y)&&Number.isFinite(e.z)&&e.z>=0,'Invalid event coordinates');
    lastTick=e.tick;
    if(e.event==='pass'){
      assert.ok(!pass&&!release&&e.from===holding&&e.to!==holding&&ids.slice(0,5).includes(e.to));
      pass=e;holding=null;g.passes++;
    }else if(e.event==='catch'){
      assert.ok(pass&&e.tick>pass.tick&&e.from===pass.from&&e.p===pass.to);
      holding=e.p;pass=null;g.catches++;
    }else if(e.event==='release'){
      assert.ok(!pass&&!release&&e.p===holding&&e.shotClock>0);
      checkRelease(e,ticks.get(e.tick),ids,track.dir);
      release=e;holding=null;
    }else if(e.event==='shot'){
      assert.ok(release&&release.p===e.p&&e.tick>release.tick);
      assert.ok(e.prob>=0&&e.prob<=1&&(!e.block||(!e.made&&!e.foul&&ids.slice(5).includes(e.blocker))));
      release=null;
      attempts+=Number(e.made||!e.foul);made+=Number(e.made);blocks+=Number(e.block);
      points+=e.points;
      g.shots++;g.gap+=e.defenderDistance;g.spacing+=e.spacing;g.range+=e.distance;
      g.threes+=Number(e.type==='三分');g.rim+=Number(e.type==='突破/篮下');
      g.open+=Number(e.contest==='空位');g.heavy+=Number(e.contest==='强扰');
    }else if(e.event==='ft'){
      points+=e.points;fta+=e.rolls.length;
    }else if(e.event==='offfoul'){
      release=null;
    }else if(e.event==='to'||e.event==='violation'){
      losses++;
      if(pass){g.passLosses++;pass=null;}
    }else if(e.event==='orb'){
      assert.ok(ids.slice(0,5).includes(e.p));
      orb++;holding=e.p;screen=null;
    }else if(e.event==='drb'){
      assert.ok(ids.slice(5).includes(e.p));
      drb++;
    }else if(e.event==='screen'){
      assert.ok(ids.slice(0,5).includes(e.screener)&&e.p!==e.screener&&ids.slice(5).includes(e.def));
      screen=e;g.screens++;
    }else if(e.event==='switch'){
      assert.ok(screen&&screen.tick<=e.tick&&['switch','switchAll'].includes(defense));
      g.switches++;
    }else if(e.event==='double'||e.event==='help'){
      assert.ok(ids.slice(5).includes(e.helper)&&e.helper!==e.def);
      if(e.event==='double')g.doubles++;
      else g.helps++;
    }else if(e.event==='brokenScreen')g.brokenScreens++;
    else if(e.event==='drive')g.drives++;
  }
  assert.ok(!pass&&!release,'Unresolved pass or release');
  const offense=s.stats[0],opponent=s.stats[1];
  assert.deepEqual([points,0],s.score);
  assert.deepEqual([attempts,made,losses,fta,orb,drb,blocks],
    [sum(offense,'fga'),sum(offense,'fgm'),sum(offense,'to')+s.teamTo[0],sum(offense,'fta'),
     sum(offense,'orb'),sum(opponent,'drb'),sum(opponent,'blk')]);
  const response={help:'help',double:'double',switch:'switch',switchAll:'switch'}[defense];
  const active=response?record.events.some(e=>e.event===response):
    actions.has(({stay:'guard',zone23:'zone'})[defense]??defense);
  g.possessions++;g.responded+=Number(active);g.seconds+=record.start-record.clock;
  g.fga+=attempts;g.fgm+=made;g.points+=points;g.turnovers+=losses;
  g.fta+=fta;g.orb+=orb;g.drb+=drb;g.blocks+=blocks;
}

function aggregate(rows){
  const result=counts();
  for(const {data} of rows)for(const k of Object.keys(result))result[k]+=data[k];
  return result;
}
function summary(g){
  const pct=(x,n)=>ratio(x,n,100);
  return {possessions:g.possessions,pointsPer100:pct(g.points,g.possessions),
    turnoversPct:pct(g.turnovers,g.possessions),shots:g.shots,fgPct:pct(g.fgm,g.fga),
    threeSharePct:pct(g.threes,g.shots),rimSharePct:pct(g.rim,g.shots),openSharePct:pct(g.open,g.shots),
    heavySharePct:pct(g.heavy,g.shots),meanGapM:ratio(g.gap,g.shots),meanSpacingM:ratio(g.spacing,g.shots),
    meanRangeM:ratio(g.range,g.shots),secondsPerPossession:ratio(g.seconds,g.possessions),
    passes:g.passes,passLosses:g.passLosses,passLossPct:pct(g.passLosses,g.passes),drives:g.drives,
    screens:g.screens,brokenScreens:g.brokenScreens,switches:g.switches,helps:g.helps,doubles:g.doubles,
    responsePct:pct(g.responded,g.possessions),blocks:g.blocks,fta:g.fta,orb:g.orb,drb:g.drb};
}

const cells=[];
for(const style of styles){
  const teams=starters(style),G=createEngine(teams,{},{simulation:'spatial',halfCourt:true});
  for(const play of attacks)for(const defense of defenses){
    const plans=teams.map((team,t)=>({lineup:team.map(p=>p.n),handler:team[0].n,pace:0,emphasis:'balanced',
      crash:'balanced',playFocus:play,defense:t?defense:'stay',
      ...(t&&defense==='double'?{doubleTarget:teams[0][0].n}:{})}));
    const data=counts();
    for(let i=0;i<samples;i++){
      const seed=seedFor(i);
      try{
        const s=G.make(seed),record=G.play(s,plans);
        G.validate(s);
        observe(record,s,teams,play,defense,data);
      }catch(error){
        throw Error(JSON.stringify({style,play,defense,seed})+' '+error.message,{cause:error});
      }
    }
    assert.equal(data.passes,data.catches+data.passLosses);
    cells.push({style,play,defense,data});
  }
}
const overall=aggregate(cells);
const margin=(key,labels)=>Object.fromEntries(labels.map(v=>[v,summary(aggregate(cells.filter(c=>c[key]===v)))]));
const byDefense=margin('defense',defenses);
const difference=(a,b)=>a===null||b===null?null:round(a-b);
const versusStay=Object.fromEntries(defenses.slice(1).map(id=>[id,Object.fromEntries(
  ['pointsPer100','turnoversPct','openSharePct','rimSharePct','threeSharePct','meanGapM','passLossPct']
    .map(key=>[key,difference(byDefense[id][key],byDefense.stay[key])]))]));
console.log(JSON.stringify({
  version:MODEL_VERSION,simulation:'spatial',halfCourt:true,samples,
  design:'每格复用相同种子 Math.imul(i+1,0x9e3779b9)>>>0。固定五人半场首回合，进攻方调整合成卡投射与内线能力和倾向，防守方不变，包夹目标为对方一号位。不含快攻。',
  definitions:'每百回合得分包含罚球和前板续攻。出手分布包含投篮犯规未进，命中率按技术统计。防守执行率按球权统计真实动作或到位事件，不能等同防守成功率。对盯防差值中，得分为进攻方每百回合变化，比例为百分点。小样本不作胜负排名。',
  cellsTested:cells.length,framesChecked:overall.frames,overall:summary(overall),
  byStyle:margin('style',styles),byOffense:margin('play',attacks),byDefense,versusStay,
  cells:cells.map(({style,play,defense,data})=>({style,play,defense,...summary(data)}))
},null,2));
