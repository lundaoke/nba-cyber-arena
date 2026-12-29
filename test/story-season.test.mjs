import test from 'node:test';
import assert from 'node:assert/strict';
import {database} from '../src/data.mjs';
import {storyDeck} from '../src/story-deck.mjs';
import {newStory,storyAction,storyGame,storyView,stories} from '../src/story-season.mjs';
import {createEngine} from '../src/engine.mjs';
import {leadRisk} from '../src/spatial-scenario.mjs';

const deck=storyDeck(database.players);
const act=(s,type,extra={})=>storyAction(s,{type,revision:s.revision,...extra},deck);
const resume=s=>JSON.parse(JSON.stringify(s));
async function enter(chapter,side,seed=42){
  const s=newStory(chapter,seed,deck);
  if(chapter!=='farewell')await act(s,'choose',{side});
  return s;
}
async function finish(s){
  for(let n=0;s.phase==='live';n++){
    assert.ok(n<20,'Story failed to reach a report');
    await act(s,'advance',{choice:'trust',fast:true});
  }
  assert.equal(s.phase,'report');
  return s.game.result;
}
function team(g,code){return g.teams[g.codes.indexOf(code)];}
function card(g,code,id){return team(g,code).find(p=>p.n===id);}
function base(code,id){return deck[code].cards.find(p=>p.n===id);}

test('five independent chapters start with their own rosters, options and series records',async()=>{
  const chapters=['farewell','2016','2026','2011','2013'];
  assert.deepEqual(new Set(Object.keys(stories)),new Set(chapters));
  const opened=chapters.map(id=>newStory(id,42,deck));
  const archive=structuredClone(opened.slice(1));
  const farewell=opened[0];
  assert.equal(farewell.phase,'live');
  assert.equal(farewell.side,'LAL');
  assert.deepEqual(farewell.game.codes,['LAL','UTA']);
  assert.ok(storyView(farewell).game.options.some(o=>o.id==='star'));
  await act(farewell,'advance',{choice:'star'});
  assert.deepEqual(opened.slice(1),archive);
  for(const s of opened.slice(1)){
    assert.equal(s.phase,'choose');
    assert.equal(storyView(s).game,null);
    for(const side of stories[s.chapter].codes){
      const state=await enter(s.chapter,side);
      const v=storyView(state);
      assert.equal(state.game.codes[0],side);
      assert.equal(v.side,side);
      assert.equal(v.phase,'live');
      assert.deepEqual(v.game.players[0].map(p=>p.id),deck[side].lineups[0]);
      assert.equal(v.game.segment.history.length,0);
      assert.ok(v.game.options.some(o=>o.id==='trust')&&v.game.options.every(o=>o.detail&&o.label));
      if(stories[s.chapter].series){
        assert.deepEqual(Object.values(v.wins),[0,0]);
        assert.deepEqual(v.game.score,[0,0]);
        assert.equal(v.game.q,1);
        assert.equal(v.reports.length,0);
      }
    }
  }
});

test('farewell uses the shared engine and the Easter egg requires both a win and 60 Kobe points',async()=>{
  const s=await enter('farewell');
  const r=await finish(s),report=s.reports[0];
  assert.equal(r.simulation,'spatial');
  assert.equal(report.kobe,r.stats[0].find(p=>p.n==='Kobe').pts);
  assert.equal(report.won,r.winner===0);
  assert.equal(report.mvp.side,r.winner);assert.equal(report.mvpScope,'game');
  assert.equal(report.mvp.points,r.stats[r.winner].find(p=>p.n===report.mvp.id).pts);
  assert.equal(s.easter,report.won&&report.kobe>=60);
  assert.deepEqual(storyView(s).game.score,r.score);
  assert.equal(storyView(s).game.options.length,0);
  assert.ok(r.history.some(h=>h.spatial?.frames.length));
  assert.equal(r.decisions[0].plans[0].playerTactics.Kobe.usage,'high');
});

for(const [chapter,clock,baseline] of [['2011',434,[73,88]],['2013',19.4,[92,95]]]){
  test(chapter+' starts both team perspectives at the same fourth-quarter possession and only credits subsequent play',async()=>{
    for(const [ball,side] of stories[chapter].codes.entries()){
      const s=await enter(chapter,side),g=s.game,opening=g.snapshot.s;
      const start=ball?[...baseline].reverse():[...baseline];
      assert.equal(opening.q,4);
      assert.equal(opening.clock,clock);
      assert.equal(opening.ball,ball);
      assert.deepEqual(opening.score,start);
      assert.ok(opening.stats.flat().every(p=>p.pts===0&&p.pm===0));
      assert.ok(opening.seconds.flat().every(x=>x===0));
      const v=storyView(s).game;
      assert.equal(v.timeoutsLeft,chapter==='2011'?2:ball);
      if(chapter==='2013'){
        assert.deepEqual(opening.qf,ball?[4,6]:[6,4]);
        assert.ok(v.options.some(o=>o.id===(ball?'switch':'three')));
      }
      const result=await finish(s);
      const first=result.history.find(h=>h.events);
      assert.equal(first.team,ball);
      assert.equal(first.start,clock);
      assert.deepEqual(first.before,start);
      assert.equal(result.quarters[0].quarter,4);
      const elapsed=clock+300*(result.quarters.length-1);
      const delta=result.score.map((n,t)=>n-start[t]);
      for(const t of [0,1]){
        const stats=result.stats[t];
        assert.equal(stats.reduce((v,p)=>v+p.pts,0),delta[t]);
        assert.equal(stats.reduce((v,p)=>v+p.pm,0),5*(delta[t]-delta[1-t]));
        assert.equal(result.seconds[t].reduce((v,n)=>v+Math.round(n*10),0),Math.round(50*elapsed));
        assert.equal(result.quarters.reduce((v,q)=>v+q.points[t],0),delta[t]);
        const scored=result.history.flatMap(h=>h.events??[]).filter(e=>e.team===t&&['shot','ft'].includes(e.event));
        assert.equal(scored.reduce((v,e)=>v+e.points,0),delta[t]);
      }
      assert.deepEqual(s.reports[0].score,result.score);
      assert.equal(s.reports[0].mvpScope,'segment');
      assert.ok(s.reports[0].mvp.points<=delta[s.reports[0].mvp.side]);
      assert.deepEqual(result.quarters.at(-1).score,result.score);
      assert.equal(storyView(s).game.clock,0);
      assert.equal(storyView(s,true).game.segment.history.length,result.history.length);
    }
  });
}

// Explicit pregame series records exercise both paths without fixing a winner
// or repeatedly simulating games until a particular series score is reached.
function pregame(chapter,side,wins){
  const s=newStory(chapter,107,deck);
  const completed=Object.values(wins).reduce((a,b)=>a+b,0);
  return {...s,phase:'report',side,wins,reports:Array.from({length:completed},(_,id)=>({id}))};
}

test('only a Warriors 3–1 lead triggers the 2016 G5 changes, and G6 uses original cards again',()=>{
  const original=structuredClone(deck);
  for(const side of ['CLE','GSW']){
    const g5=storyGame(pregame('2016',side,{CLE:1,GSW:3}),deck);
    const g6=storyGame(pregame('2016',side,{CLE:2,GSW:3}),deck);
    assert.equal(card(g5,'GSW','draymond_green'),undefined);
    assert.deepEqual(card(g6,'GSW','draymond_green'),base('GSW','draymond_green'));
    for(const id of ['LeBron','kyrie_irving']){
      const normal=base('CLE',id),boost=card(g5,'CLE',id);
      assert.ok(boost.r.some((x,i)=>x>normal.r[i]));
      assert.ok(boost.r.every((x,i)=>x>=normal.r[i]&&x<=100));
      assert.deepEqual(card(g6,'CLE',id),normal);
    }
    for(const p of team(g5,'CLE').filter(p=>!['LeBron','kyrie_irving'].includes(p.n)))
      assert.deepEqual(p,base('CLE',p.n));
    for(const wins of [{GSW:2,CLE:2},{GSW:1,CLE:3},{GSW:3,CLE:0}]){
      const normal=storyGame(pregame('2016',side,wins),deck);
      assert.deepEqual(card(normal,'GSW','draymond_green'),base('GSW','draymond_green'));
      assert.deepEqual(card(normal,'CLE','LeBron'),base('CLE','LeBron'));
      assert.deepEqual(card(normal,'CLE','kyrie_irving'),base('CLE','kyrie_irving'));
    }
  }
  assert.deepEqual(deck,original);
});

test('a real G7 credits the winning team exactly once and four wins stop the series',async()=>{
  const s=pregame('2016','GSW',{CLE:3,GSW:3});
  await act(s,'continue');
  assert.deepEqual(s.game.codes,['GSW','CLE']);
  const result=await finish(s);
  const winner=s.game.codes[result.winner];
  assert.equal(s.wins[winner],4);
  assert.equal(Object.values(s.wins).reduce((a,b)=>a+b,0),7);
  assert.equal(s.reports.length,7);
  assert.equal(s.reports.at(-1).won,result.winner===0);
  await act(s,'continue');
  assert.equal(s.phase,'champion');
  await assert.rejects(act(s,'continue'));
  assert.equal(s.reports.length,7);
});

test('2026 lead pressure follows San Antonio across sides and can be reduced by tempo or a recent timeout',async()=>{
  for(const side of ['NYK','SAS']){
    const s=await enter('2026',side),g=s.game,sas=g.codes.indexOf('SAS');
    assert.equal(g.scenario.pressureTeam,sas);
    for(const wins of [{NYK:3,SAS:2},{NYK:3,SAS:3}]){
      const extended=storyGame(pregame('2026',side,wins),deck);
      for(const code of ['SAS','NYK'])assert.deepEqual(team(extended,code).map(p=>p.n),deck[code].lineups[4]);
    }
    // Use a legal short clock scenario to probe the actual engine at controlled margins.
    function pressure(team,margin,pace=0,timeout=null){
      const score=[90,90];score[team]+=margin;
      const scenario={...g.scenario,start:{score,clock:95,ball:team}};
      const G=createEngine(g.teams,{}, {simulation:'spatial',scenario});
      const a=G.start(G.make(g.seed));
      if(timeout!=null)assert.ok(G.timeout(a,timeout,'rest'));
      const plans=g.teams.map(r=>({lineup:r.slice(0,5).map(p=>p.n),pace,emphasis:'balanced',defense:'stay',crash:'balanced'}));
      const w=G.begin(a,plans,false);
      G.validate(a);
      if(team===sas)assert.equal(w.pressure??1,leadRisk(a,sas,pace));
      return w.pressure??1;
    }
    assert.equal(pressure(sas,-5),1);
    assert.equal(pressure(sas,0),1);
    assert.equal(pressure(1-sas,8),1);
    const leading=pressure(sas,8);
    assert.ok(leading>1);
    assert.ok(pressure(sas,8,-1)<leading);
    assert.ok(pressure(sas,8,0,sas)<leading);
    assert.equal(pressure(sas,8,0,1-sas),leading);
  }
});

test('manual timeout applies a legal coaching suggestion once, and a serialized checkpoint replays identically',async()=>{
  for(const seed of [42,107,271,812]){
    const s=await enter('2011','DAL11',seed);
    await act(s,'advance',{choice:'trust'});
    const view=storyView(s).game;
    if(!view.canTimeout)continue;
    const restored=resume(s),offset=s.game.snapshot.s.history.length;
    const action={choice:'three',timeout:true,fast:true};
    for(const run of [s,restored]){
      await act(run,'advance',action);
      const segment=storyView(run).game.segment.history;
      assert.equal(segment[0].event,'timeout');
      assert.equal(segment[0].team,0);
      assert.equal(segment[0].clock,view.clock);
      assert.equal(storyView(run,true).game.segment.history.length,offset+segment.length);
      const result=await finish(run);
      const chosen=result.decisions.find(x=>x.clock===view.clock&&x.reason==='team-timeout-0');
      assert.equal(chosen.plans[0].emphasis,'perimeter');
      assert.equal(chosen.plans[0].playFocus,'offball');
    }
    assert.deepEqual(s.game.result.stats,restored.game.result.stats);
    assert.deepEqual(s.game.result.decisions,restored.game.result.decisions);
    assert.equal(JSON.stringify(s.game.result.history),JSON.stringify(restored.game.result.history));
    assert.deepEqual(s.reports,restored.reports);
    return;
  }
  assert.fail('Missing a legal timeout checkpoint');
});

test('invalid selections, stale actions, unavailable timeouts and wrong phases cannot advance a chapter',async()=>{
  assert.throws(()=>newStory('missing',1,deck));
  for(const seed of [0,-1,2.5,0x100000000])assert.throws(()=>newStory('2016',seed,deck));
  const s=newStory('2016',42,deck),before=structuredClone(s);
  await assert.rejects(act(s,'choose',{side:'SAS'}));
  await assert.rejects(act(s,'advance',{choice:'trust'}));
  await assert.rejects(act(s,'continue'));
  await assert.rejects(act(s,'retry'));
  assert.deepEqual(s,before);
  await act(s,'choose',{side:'GSW'});
  const live=structuredClone(s);
  await assert.rejects(act(s,'choose',{side:'CLE'}));
  await assert.rejects(act(s,'advance',{choice:'trust',revision:0}));
  await assert.rejects(act(s,'advance',{choice:'nonexistent'}));
  await assert.rejects(act(s,'advance',{choice:'trust',timeout:true}));
  await assert.rejects(act(s,'unknown'));
  assert.deepEqual(s,live);
});

test('losing a single-game challenge permits a fresh retry and preserves the other chapters',async()=>{
  const other=await enter('2026','SAS'),untouched=structuredClone(other);
  for(const seed of [42,107,271,812,3912,7129]){
    const s=await enter('2013','MIA13',seed);
    const result=await finish(s);
    if(result.winner===0)continue;
    await assert.rejects(act(s,'continue'));
    await assert.rejects(act(s,'advance',{choice:'trust'}));
    const prior=structuredClone(s.reports);
    await act(s,'retry');
    assert.equal(s.phase,'live');
    assert.notEqual(s.game.seed,result.seed);
    assert.deepEqual(s.reports,prior);
    assert.deepEqual(s.game.snapshot.s.score,[92,95]);
    assert.equal(s.game.snapshot.s.clock,19.4);
    assert.equal(s.game.snapshot.s.history.length,0);
    assert.ok(s.game.snapshot.s.stats.flat().every(p=>!p.pts&&!p.fga));
    assert.deepEqual(other,untouched);
    return;
  }
  assert.fail('Expected a loss among the sampled short-clock challenges');
});

test('story goals and the actual two coaching plans stay distinct from the GM suggestion',async()=>{
 const s=await enter('2016','CLE',42);
 const before=storyView(s).game;
 assert.equal(before.objective.title,'争夺总冠军');
 assert.equal(before.objective.progress,'系列赛 0 : 0');
 assert.deepEqual(before.coachPlans,[]);
 await act(s,'advance',{choice:'trap'});
 const v=storyView(s).game;
 assert.equal(v.choice,'trap');
 assert.equal(v.coachPlans.length,2);
 assert.equal(v.decisions[0].plans[0].defense,'double');
 assert.equal(v.decisions[0].plans[0].playFocus,'roll','defensive advice must not erase coach offensive style');
 assert.match(v.decisions[0].plans[0].reason,/总经理建议/);
 const short=await enter('2013','SAS13',42);
 assert.equal(storyView(short).game.objective.title,'守住领先');
 await finish(short);
 assert.equal(storyView(short).game.objective.success,short.game.result.winner===0);
 const farewell=await enter('farewell',null,42);
 assert.equal(storyView(farewell).game.objective.progress,'科比 0/60 分');
});
