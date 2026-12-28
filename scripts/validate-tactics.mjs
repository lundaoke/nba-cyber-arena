import assert from 'node:assert/strict';
import { createEngine, MODEL_VERSION } from '../src/engine.mjs';
import { publicView, validatePlan } from '../src/coach.mjs';
import { mechanismRosters } from '../test-support/mechanism-rosters.mjs';
import { checkResolution,checkBlocks } from './check-decision.mjs';

const args=process.argv.slice(2);
const gamesPerCell=args.length?Number(args[1]):6;
if((args.length && (args.length!==2||args[0]!=='--games-per-cell'))||
   !Number.isInteger(gamesPerCell)||gamesPerCell<1||gamesPerCell>0xffffffff)
  throw Error('Usage: node scripts/validate-tactics.mjs [--games-per-cell positive-integer]');

const focuses=['auto','roll','pop','handoff','offball','post','isolation'];
const defenses=['stay','help','drop','switch','switchAll','double','hedge','under','zone23','press'];
const actions=[...focuses.slice(1),'transition'];
const seeds=Array.from({length:gamesPerCell},(_,i)=>Math.imul(i+1,0x9e3779b9)>>>0);
const teams=mechanismRosters(),engine=createEngine(teams);
const ids=teams.map(team=>new Set(team.map(p=>p.n)));
const rotations=[0,5].map(start=>teams.map(team=>({lineup:team.slice(start,start+5).map(p=>p.n)})));
const coverage={actions:{},responses:{},offballSwitches:0,passWindows:{},recovery:{},
  lostToLeftOpen:0,blocks:0,blocksByRotator:0};
const inc=(table,key)=>{table[key]=(table[key]??0)+1};
const pct=(count,base)=>base?Number((100*count/base).toFixed(3)):null;
const probability=x=>Number.isFinite(x)&&x>=0&&x<=1;

function counts(){
  return {games:0,possessions:0,points:0,turnovers:0,passes:0,passTurnovers:0,expectedPassTurnovers:0,
    shots:0,fga:0,threes:0,rim:0,open:0,decisions:0,focusUsed:0,defenseUsed:0,
    doubles:0,passOuts:0,passOutTurnovers:0,toLeftOpen:0,secondPasses:0,secondPassTurnovers:0};
}

function delivery(window,catchType,lost=false){
  const row=coverage.passWindows[window]??={attempts:0,turnovers:0,ready:0,gather:0};
  row.attempts++;
  if(lost)row.turnovers++;
  else row[catchType]++;
}

function checkDecision(e,plans,g,blockers){
  const lost=e.event==='to',handler=lost?e.p:e.handler;
  const plan=plans[1-e.team];
  const offense=ids[e.team],defense=ids[1-e.team];
  assert.ok(offense.has(handler),'Unknown handler');
  checkResolution(e,defense,blockers);
  if(e.block){
    coverage.blocks++;
    if(e.blocker===e.rotator)coverage.blocksByRotator++;
  }
  assert.ok(Array.isArray(e.trace)&&e.trace.length===(lost?8:9),'Missing decision stages');
  assert.ok(actions.includes(e.tactic)&&Number.isFinite(e.expectedReturn),'Invalid action or expected return');
  const hasScreen=['roll','pop','handoff'].includes(e.tactic);
  const scheme=plan.defense;
  if(scheme==='double'){
    assert.ok(['double','stay'].includes(e.response));
    if(e.response==='double'){
      assert.equal(e.doubleTarget,plan.doubleTarget);
      assert.ok(defense.has(e.helper)&&offense.has(e.leftOpen)&&e.leftOpen!==e.doubleTarget);
      assert.ok(handler===e.doubleTarget||e.receiver===e.doubleTarget);
      g.doubles++;
      if(handler===e.doubleTarget&&e.receiver!=null){
        g.passOuts++;
        if(e.receiver===e.leftOpen){
          g.toLeftOpen++;
          if(lost)coverage.lostToLeftOpen++;
          else{
            const row=coverage.recovery[e.recovery]??={received:0,shots:0,contests:{},blocks:0,fouls:0};
            row.received++;
            if(e.event==='shot'){
              row.shots++;
              inc(row.contests,e.contest);
              if(e.block)row.blocks++;
              if(e.foul)row.fouls++;
            }
          }
        }
        if(lost)g.passOutTurnovers++;
      }
    }
  }else{
    const conditional=['hedge','under','switch','switchAll'].includes(scheme);
    const engaged=hasScreen||(scheme==='switchAll'&&e.tactic==='offball');
    assert.equal(e.response,conditional&&!engaged?'stay':scheme);
  }
  if(e.response==='switch'||e.response==='switchAll'){
    assert.ok(defense.has(e.switchFrom)&&defense.has(e.switchTo)&&e.switchFrom!==e.switchTo);
    if(e.tactic==='offball')coverage.offballSwitches++;
  }
  if(e.entryHandler!=null||e.entryRoute!=null||e.entryRisk!=null){
    assert.ok(e.response==='double'&&handler===e.doubleTarget&&offense.has(e.entryHandler));
    assert.ok(handler!==e.entryHandler&&e.receiver!=null&&e.entryRoute&&probability(e.entryRisk));
    g.passes++; // First delivery succeeded even if the outlet pass was intercepted.
    delivery(e.entryWindow,e.entryReception);
    g.expectedPassTurnovers+=e.entryRisk;
    g.secondPasses++;
    if(lost)g.secondPassTurnovers++;
  }
  if(lost||handler!==e.p){
    assert.ok(offense.has(e.receiver)&&handler!==e.receiver&&e.passRoute&&probability(e.passRisk));
    g.passes++;
    delivery(e.passWindow,e.reception,lost);
    g.expectedPassTurnovers+=e.passRisk;
    if(lost){
      assert.ok(e.roll>=0&&e.roll<e.passRisk&&e.prob===e.passRisk);
      g.passTurnovers++;
    }else assert.equal(e.receiver,e.p);
  }else assert.ok(e.receiver==null&&e.passRisk==null&&e.passRoute==null&&!e.subtype?.includes('接球'));
  g.decisions++;
  if(e.tactic===plans[e.team].playFocus)g.focusUsed++;
  if(e.response===scheme)g.defenseUsed++;
  inc(coverage.actions,e.tactic);
  inc(coverage.responses,e.response);
}

function play(playFocus,defense,seed){
  const s=engine.start(engine.make(seed)),g=counts(),blockers=new Map();
  let plans,lastFive;
  do{
    while(s.clock>0){
      // Resolve disqualifications before assigning the opposing point guard as the target.
      const five=engine.lineup(s,rotations[s.q<=4&&s.clock<=360?1:0]);
      const key=five.flat().join(',');
      if(key!==lastFive){
        const names=five.map((indices,t)=>indices.map(i=>teams[t][i].n));
        plans=names.map((lineup,t)=>validatePlan({
          lineup,handler:lineup[0],pace:0,emphasis:'balanced',crash:'balanced',playFocus,defense,
          ...(defense==='double'?{doubleTarget:names[1-t][0]}:{})
        },publicView(s,teams,t,'diagnostic')));
        lastFive=key;
      }
      const r=engine.play(s,plans,false);
      g.possessions++;
      for(const e of r.events){
        if(e.event==='to'||e.event==='violation')g.turnovers++;
        if(e.event==='ft'||e.event==='shot')g.points+=e.points;
        if(e.event==='shot'){
          assert.ok(probability(e.prob)&&probability(e.blockP)&&engine.subNames.includes(e.subtype));
          g.shots++;
          if(e.made||!e.foul)g.fga++;
          if(e.type==='三分')g.threes++;
          if(e.type==='突破/篮下')g.rim++;
          if(e.contest==='空位')g.open++;
        }
        if(e.event==='shot'||e.reason==='传球路线被破坏'||(e.event==='offfoul'&&e.initiation==='offensive')){
          if(e.reason==='传球路线被破坏')assert.equal(e.event,'to');
          checkDecision(e,plans,g,blockers);
        }
      }
    }
    engine.validate(s);
  }while(engine.advance(s));
  const players=s.stats.flat();
  checkBlocks(players,blockers);
  assert.equal(g.points,s.score[0]+s.score[1]);
  assert.equal(g.possessions,s.poss[0]+s.poss[1]);
  assert.equal(g.fga,players.reduce((a,p)=>a+p.fga,0));
  assert.equal(g.turnovers,players.reduce((a,p)=>a+p.to,0)+s.teamTo[0]+s.teamTo[1]);
  assert.ok(s.seconds.every(team=>team.every(seconds=>seconds>0)),'Rotation coverage missing');
  g.games=1;
  return g;
}

function summarize(rows,compact=false){
  const g=counts();
  for(const row of rows)for(const key of Object.keys(g))g[key]+=row[key];
  const metrics={pointsPer100:pct(g.points,g.possessions),turnoversPer100:pct(g.turnovers,g.possessions),
    passTurnoversPer100:pct(g.passTurnovers,g.possessions),passLossPct:pct(g.passTurnovers,g.passes),
    threeSharePct:pct(g.threes,g.shots),rimSharePct:pct(g.rim,g.shots),openSharePct:pct(g.open,g.shots)};
  if(compact)return {possessions:g.possessions,...metrics,
    defenseUsedPct:pct(g.defenseUsed,g.decisions),
    ...(g.doubles?{doubles:g.doubles,passOuts:g.passOuts,secondPasses:g.secondPasses}:{})};
  return {...g,expectedPassTurnovers:Number(g.expectedPassTurnovers.toFixed(3)),...metrics,
    passOutPct:pct(g.passOuts,g.doubles),secondPassLossPct:pct(g.secondPassTurnovers,g.secondPasses)};
}

const cells=[];
for(const playFocus of focuses)for(const defense of defenses){
  const rows=seeds.map(seed=>{
    try{return play(playFocus,defense,seed)}
    catch(error){throw Error(JSON.stringify({playFocus,defense,seed})+' '+error.message,{cause:error})}
  });
  cells.push({playFocus,defense,rows});
}
const rows=cells.flatMap(c=>c.rows),overall=summarize(rows);
const marginal=(key,values)=>Object.fromEntries(values.map(v=>[v,summarize(cells.filter(c=>c[key]===v).flatMap(c=>c.rows))]));
const byOffense=marginal('playFocus',focuses),byDefense=marginal('defense',defenses);
assert.equal(overall.games,focuses.length*defenses.length*gamesPerCell);
for(const action of actions)assert.ok(coverage.actions[action]>0,'Missing action '+action);
for(const focus of focuses.slice(1))assert.ok(byOffense[focus].focusUsed>0,'Missing focus '+focus);
for(const scheme of defenses)assert.ok(byDefense[scheme].defenseUsed>0,'Missing response '+scheme);
assert.ok(coverage.offballSwitches>0&&overall.passOuts>0&&overall.secondPasses>0,'Missing switch or double-team branch');
assert.ok(overall.passTurnovers>0&&overall.threes>0&&overall.rim>0&&overall.open>0,'Missing play outcomes');
for(const window of ['tight','normal','clear']){
  const row=coverage.passWindows[window];
  assert.ok(row?.attempts>0,'Missing pass window '+window);
  assert.equal(row.attempts,row.ready+row.gather+row.turnovers);
}
const deliveries=Object.values(coverage.passWindows);
assert.equal(deliveries.reduce((n,r)=>n+r.attempts,0),overall.passes);
assert.equal(deliveries.reduce((n,r)=>n+r.turnovers,0),overall.passTurnovers);
assert.ok(deliveries.some(r=>r.ready)&&deliveries.some(r=>r.gather),'Missing reception branch');
for(const key of ['return','rotate','uncovered'])assert.ok(coverage.recovery[key]?.shots>0,'Missing double recovery '+key);
assert.equal(Object.values(coverage.recovery).reduce((n,r)=>n+r.received,coverage.lostToLeftOpen),overall.toLeftOpen);
console.log(JSON.stringify({
  version:MODEL_VERSION,gamesPerCell,seeds,
  design:'合成双队使用同一攻防组合，每格复用相同种子。每节前后半段轮换两套五人，加时用首发。包夹指定对方当前一号位。双方回合合并，防守侧得分效率表示每百回合失分。',
  definitions:'每百回合指标按总回合加权。出手占比包含投篮犯规未进。传球尝试含首传和二传，传球失误率按尝试计。包夹分球和二传均含失误。回位、补位和无人防守只统计漏人后成功接球的情况，传球失误单列。样本用于机制诊断。',
  overall,coverage,byOffense,byDefense,
  cells:cells.map(({playFocus,defense,rows})=>({playFocus,defense,...summarize(rows,true)}))
},null,2));
