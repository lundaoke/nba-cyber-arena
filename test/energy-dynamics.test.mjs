import test from 'node:test';
import assert from 'node:assert/strict';
import {createEngine} from '../src/engine.mjs';
import {publicView} from '../src/coach.mjs';
import {npcCoach} from '../src/npc.mjs';
import {playGame,summarize} from '../src/simulate.mjs';
import {recover as afterRest,ENERGY_RATES} from '../src/energy.mjs';
import {mechanismRosters} from '../test-support/mechanism-rosters.mjs';

const teams=mechanismRosters(),G=createEngine(teams);
const point=teams[0][0].n;
const lineup=(team,start=0)=>team.slice(start,start+5).map(p=>p.n);
const plans=()=>teams.map(team=>({lineup:lineup(team),pace:0,emphasis:'balanced',defense:'stay',crash:'balanced'}));
const levels=fn=>Object.fromEntries(teams.flatMap((team,t)=>team.map((p,i)=>[p.n,fn(t,i)])));

test('opening fatigue changes who brings up the ball and the chance of making a matched shot',()=>{
  const p=plans();
  const fresh=levels(()=>100),tired={...fresh,[point]:35};
  let changed=0,matched=0;
  // First actions only: identical draws before the handler choice, no carry-over momentum.
  for(let i=1;i<=128;i++){
    const seed=Math.imul(i,0x9e3779b9)>>>0;
    const [a,b]=[fresh,tired].map(initial=>G.play(G.make(seed,initial),p,false).events[0]);
    if(a.event!=='shot'||b.event!=='shot')continue;
    // Slot zero occupies the first interval of the weighted draw.
    if(b.handler===point)assert.equal(a.handler,point);
    if(a.handler===point&&b.handler!==point)changed++;
    if(a.p!==point||b.p!==point||a.foul||b.foul||a.subtype!==b.subtype||a.contest!==b.contest)continue;
    assert.ok(b.prob<a.prob);
    matched++;
  }
  assert.ok(changed>0&&matched>0,'Must observe a changed handler and comparable shot attempts');
});

test('a playmaker reads the actual energy of the available teammates',()=>{
  const p=plans();
  p[0].playerTactics={[point]:{role:'organize',usage:'normal',playbook:['post','pop']}};
  const read=rested=>{
    const s=G.make(501,levels((t,i)=>t===0&&i>0&&i!==rested?35:100));
    const active=G.lineup(s,p),map=G.matchups(active,0,p);
    const choice=G.decide(s,active,0,0,map,p,false,false,false);
    assert.equal(choice.details.playCaller,point);
    assert.equal(choice.partner,teams[0][rested].n);
    return choice.action;
  };
  assert.equal(read(4),'post');
  assert.equal(read(1),'pop');
});

test('an off-ball screen depends on the screener’s energy, not the cutter’s',()=>{
  const p=plans();
  p[0].playFocus='offball';
  const active=G.lineup(G.make(42),p),map=G.matchups(active,0,p);
  let lostScreens=0;
  for(let i=1;i<=64;i++){
    const seed=Math.imul(i,0x9e3779b9)>>>0;
    const read=levels=>G.decide(G.make(seed,levels),active,0,0,map,p,false,false,false);
    const fresh=read(),{screener,screenWon}=fresh.details;
    assert.ok(p[0].lineup.includes(screener)&&screener!==point&&screener!==fresh.partner);
    const tiredScreen=read({[screener]:35}),tiredCutter=read({[fresh.partner]:35});
    for(const q of [tiredScreen,tiredCutter]){
      assert.equal(q.details.screener,screener);
      assert.equal(q.partner,fresh.partner);
    }
    assert.equal(tiredCutter.details.screenWon,screenWon);
    if(tiredScreen.details.screenWon)assert.ok(screenWon);
    else if(screenWon)lostScreens++;
  }
  assert.ok(lostScreens>0,'Expected some screens to lose their advantage when the screener is tired');
});

test('live recovery to a vacated teammate reflects the defensive helper’s opening energy',()=>{
  const p=plans(),helper=teams[1][4].n;
  p[0].playFocus='roll';
  Object.assign(p[1],{defense:'double',doubleTarget:point});
  let missedReturns=0;
  for(let i=1;i<=1200;i++){
    const seed=(Math.imul(i,0x9e3779b9)+42133791)>>>0;
    const [fresh,tired]=[100,35].map(level=>G.play(G.make(seed,{[helper]:level}),p,false).events[0]);
    if(!fresh.recovery||!tired.recovery||fresh.helper!==helper||tired.helper!==helper)continue;
    if(fresh.passWindow!==tired.passWindow||fresh.reception!==tired.reception||
       fresh.passRoute!==tired.passRoute||fresh.p!==tired.p)continue;
    if(fresh.recovery==='return'&&tired.recovery!=='return')missedReturns++;
  }
  assert.ok(missedReturns>0,'a fatigued helper cannot always get back to the shooter in time');
});

test('normal and hard NPCs start the rested five and rotate after bench recovery',async()=>{
  for(const difficulty of ['normal','hard']){
    const coach=npcCoach(difficulty),p=plans();
    const s=G.make(504,levels((t,i)=>t===0&&i<5?85:100));
    const opening=publicView(s,teams,0,'opening');
    p[0]=await coach(opening);
    assert.deepEqual(p[0].lineup,lineup(teams[0],5));
    // Check the full-unit swap once every resting counterpart is fresher.
    // The first dead ball after 6:00 can still have a fresher active guard.
    while(s.clock>0&&(s.clock>360||!s.dead||s.energy[0].slice(5).some((x,i)=>x>=s.energy[0][i])))G.play(s,p,false);
    assert.ok(s.clock>0,'Expected a live rotation checkpoint before the break');
    const next=publicView(s,teams,0,'rotation-checkpoint');
    for(let i=0;i<10;i++){
      assert.equal(next.ownSeconds[i],i<5?0:720-s.clock);
      assert.ok(i<5?next.ownEnergy[i]>opening.ownEnergy[i]:next.ownEnergy[i]<opening.ownEnergy[i]);
    }
    p[0]=await coach(next);
    assert.deepEqual(p[0].lineup,lineup(teams[0]));
    G.play(s,p,false);
    assert.ok(s.energy[0][0]<next.ownEnergy[0]&&s.energy[0][5]>next.ownEnergy[5]);
    G.validate(s);
  }
});

test('timeout and overtime recovery apply to current energy, not a fresh game',()=>{
  // A tied final second expires without a new shot, independent of shot outcomes.
  const s=G.make(901,levels((t,i)=>i===9?99:50+t+i)),p=plans();
  s.q=4;s.clock=1;
  const before=structuredClone(s.energy);
  G.play(s,p,false);
  assert.equal(s.clock,0);
  assert.ok(s.energy[0][0]<before[0][0]&&s.energy[0][5]>before[0][5]);
  const endFourth=structuredClone(s.energy);
  assert.equal(G.advance(s),true);
  assert.equal(s.q,5);
  assert.equal(s.clock,300);
  const recover=(rows,seconds)=>rows.map(row=>row.map(value=>afterRest(value,seconds,75)));
  assert.deepEqual(s.energy,recover(endFourth,ENERGY_RATES.period));
  for(let i=0;i<2;i++){
    const current=structuredClone(s.energy);
    assert.ok(G.timeout(s,0,'rest'));
    assert.deepEqual(s.energy,recover(current,ENERGY_RATES.timeout));
  }
  const rested=structuredClone(s.energy);
  assert.equal(G.timeout(s,0,'over limit'),false);
  assert.deepEqual(s.energy,rested);
  G.play(s,p,false);
  assert.ok(s.energy[0][0]<rested[0][0]&&s.energy[0][5]>rested[0][5]);
  assert.equal(s.seconds[0][0],1+300-s.clock);
  assert.equal(s.seconds[0][5],0);
});

test('seeded game and independent replay agree on energy, player seconds and box scores',async()=>{
  const initialEnergyByPlayer=levels((t,i)=>42+t*22+i*3);
  const options={teams,seed:17701,initialEnergyByPlayer,coaches:[npcCoach('normal'),npcCoach('hard')]};
  const game=await playGame(options);
  assert.deepEqual(await playGame(options),game);
  const replay=G.start(G.make(game.seed,initialEnergyByPlayer));
  let current,decision=0;
  for(const record of game.history){
    if(record.event==='timeout'){
      assert.ok(G.timeout(replay,record.team,record.reason));
      continue;
    }
    // A defensive review may immediately precede a timeout or rotation
    // at the same game clock. The final plan governs the next possession.
    while(game.decisions[decision]?.quarter===replay.q&&game.decisions[decision].clock===replay.clock){
      current=game.decisions[decision++].plans;
    }
    assert.deepEqual(G.play(replay,current,false),record);
    if(replay.clock===0){
      G.validate(replay);
      if(replay.q<game.quarters.length)assert.ok(G.advance(replay));
    }
  }
  assert.equal(decision,game.decisions.length);
  assert.deepEqual(game.stats,replay.stats);
  assert.deepEqual(game.seconds,replay.seconds);
  assert.deepEqual(summarize(game).map(team=>team.pts),game.score);
  assert.deepEqual({...game.initialEnergyByPlayer},initialEnergyByPlayer);
  assert.deepEqual({...game.finalEnergyByPlayer},levels((t,i)=>replay.energy[t][i]));
  assert.deepEqual({...game.secondsByPlayer},levels((t,i)=>replay.seconds[t][i]));
  const elapsed=4*720+(game.quarters.length-4)*300;
  for(const team of teams){
    assert.equal(team.reduce((sum,p)=>sum+game.secondsByPlayer[p.n],0),5*elapsed);
    for(const p of team)assert.ok(game.finalEnergyByPlayer[p.n]>=0&&game.finalEnergyByPlayer[p.n]<=100);
  }
});

test('a low-energy double-overtime game carries actual minutes and bounded energy through the final horn',async()=>{
  const initialEnergyByPlayer=levels((t,i)=>((10*t+i)*7)%50);
  // With handler and position evaluated independently the old fixture no
  // longer reaches 2OT. First 2OT in Math.imul(i,0x9e3779b9)>>>0, i>=1.
  const options={teams,seed:Math.imul(1441,0x9e3779b9)>>>0,initialEnergyByPlayer,keepHistory:false};
  const game=await playGame(options);
  assert.ok(game.quarters.length>=6);
  for(const {score} of game.quarters.slice(3,5))assert.equal(score[0],score[1]);
  const elapsed=2880+300*(game.quarters.length-4);
  for(const team of teams){
    assert.equal(team.reduce((sum,p)=>sum+game.secondsByPlayer[p.n],0),elapsed*5);
    for(const p of team)assert.ok(game.finalEnergyByPlayer[p.n]>=0&&game.finalEnergyByPlayer[p.n]<=100);
  }
  assert.deepEqual(await playGame(options),game);
  assert.deepEqual(summarize(game).map(b=>b.pts),game.score);
});
