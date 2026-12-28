import test from 'node:test';
import assert from 'node:assert/strict';
import {createEngine} from '../src/engine.mjs';
import {passRoute,passLoss,doubleTeam} from '../src/passing.mjs';
import {canCallPlays} from '../src/playbook.mjs';
import {database} from '../src/data.mjs';
import {npcCoach} from '../src/npc.mjs';
import {publicView,validatePlan} from '../src/coach.mjs';
import {mechanismRosters} from '../test-support/mechanism-rosters.mjs';

const seed=i=>(Math.imul(i+1,0x9e3779b9)+42133791)>>>0||1;
function setup(teams=mechanismRosters(),defense='stay'){
  const G=createEngine(teams),s=G.make(seed(0));
  const plans=teams.map((roster,t)=>({lineup:roster.slice(0,5).map(x=>x.n),pace:0,
    emphasis:'balanced',crash:'balanced',defense:t?defense:'stay'}));
  if(defense==='double')plans[1].doubleTarget=teams[0][0].n;
  const active=G.lineup(s,plans),map=G.matchups(active,0,plans);
  function read(i,handler=0,forced=false){
    s.seed=seed(i);
    return G.decide(s,active,0,handler,map,plans,forced,false,false);
  }
  return {teams,G,s,plans,active,map,read};
}

test('a drive is not necessarily an entry pass, and a congested lane has a real price',()=>{
  assert.equal(passRoute(0,'pop',true),'外接突破');
  assert.equal(passRoute(0,'roll',true),'顺下接球');
  assert.equal(passRoute(3,'post',true),'低位喂球');
  assert.equal(passRoute(2,'isolation',false),'分球外线');
  const [a,b]=mechanismRosters();
  const risk=(route,options={})=>passLoss(route,a[0],b[0],{contest:1,response:'stay',space:2,energy:95,...options});
  assert.ok(risk('低位喂球')>risk('外线转移'));
  assert.ok(risk('顺下接球',{space:0})>risk('顺下接球',{space:4}));
  assert.ok(risk('内线直传',{response:'help'})>risk('内线直传'));
  assert.ok(risk('分球外线',{response:'help'})<risk('分球外线'));
});

test('the helper vacates his actual assignment, including cross-matches, and a benched target has no effect',()=>{
  const {teams,G,s,plans,active,read}=setup(mechanismRosters(),'double');
  const map=[2,4,1,0,3],target=0;
  const trap=doubleTeam(...teams,...active,map,target);
  assert.notEqual(trap.helper,active[1][map[target]]);
  assert.equal(map[trap.leftOpen],trap.helper);
  const rows=help=>G.opportunities(active,0,0,map,plans,{vision:90,space:2,mo:0,trap:help},'roll',4,0,help?'double':'stay',s.energy);
  const before=rows(null),after=rows(trap);
  for(const [i,sign] of [[target,-1],[trap.leftOpen,1]]){
    const clean=before.find(x=>x.i===i),changed=after.find(x=>x.i===i);
    assert.ok((changed.open-clean.open)*sign>0);
    assert.ok((clean.heavy-changed.heavy)*sign>0);
  }
  plans[1].doubleTarget=teams[0][7].n;
  const idle=read(421);
  plans[1].defense='stay';delete plans[1].doubleTarget;
  assert.deepEqual(idle,read(421));
});

test('same handler, court and seeds: a better passer sees more outlets and loses fewer passes',()=>{
  function assess(pass){
    const teams=mechanismRosters();teams[0][0].pass=pass;
    const {read}=setup(teams,'double');
    let sent=0,risk=0,forced=0,other=0,open=0;
    for(let i=0;i<1000;i++){
      const q=read(i);
      assert.equal(q.response,'double');
      if(q.pass){
        sent++;risk+=q.pass.passRisk;
        if(q.pass.receiver===q.details.leftOpen)open++;
        else other++;
      }else if(q.contest===2)forced++;
    }
    return {sent,risk:risk/sent,forced,open,other};
  }
  const a=assess(65),b=assess(99);
  assert.ok(b.sent>a.sent&&b.forced<a.forced&&b.risk<a.risk);
  assert.ok(b.open>b.other&&b.other>0);
});

test('a double on the catch can trigger a second pass or a contested shot, with one turnover at most',()=>{
  const {G,teams,plans}=setup(mechanismRosters(),'double');
  const big=teams[0][4];plans[1].doubleTarget=big.n;plans[0].playFocus='post';
  const seen=new Set();
  for(let i=0;i<4000&&seen.size<4;i++){
    const s=G.make(seed(i)),r=G.play(s,plans);
    G.validate(s);
    for(const e of r.events){
      if(e.event==='to'&&e.receiver===big.n){
        assert.equal(e.response,'stay');seen.add('entry rejected');
      }
      if(e.response!=='double')continue;
      assert.equal(e.doubleTarget,big.n);
      if(e.entryHandler){
        assert.notEqual(e.entryHandler,big.n);
        assert.ok(e.entryRisk>0&&e.entryRoute&&e.passRisk>0);
        assert.notEqual(e.receiver,big.n);
        if(e.event==='to'){
          assert.equal(e.p,big.n);assert.equal(s.stats[0][4].to,1);
          assert.equal(s.stats[0].reduce((n,x)=>n+x.to,0),1);
          assert.equal(r.events.at(-1),e);seen.add('second lost');
        }else{
          assert.equal(e.handler,big.n);assert.equal(e.receiver,e.p);
          if(e.assist)assert.equal(e.assist,big.n);
          seen.add('second completed');
        }
      }else if(e.receiver===big.n&&e.event==='shot'){
        assert.equal(e.p,big.n);seen.add('shot after catch');
      }
    }
  }
  assert.equal(seen.size,4);
});

test('only authorized organizers call from their own menu and react to the coverage',()=>{
  const {teams,plans,read}=setup();
  const id=teams[0][0].n;
  Object.assign(teams[0][0],{pass:99,handle:99});
  Object.assign(teams[0][1],{pass:70,handle:70});
  const book=['roll','pop','post','offball'];
  plans[0].playFocus='isolation';plans[0].playerTactics={[id]:{playbook:book}};
  assert.ok(canCallPlays(database.players['John Stockton']));
  assert.equal(canCallPlays({...teams[0][1],n:'John Stockton'}),false);
  const used=new Set();
  for(const scheme of ['drop','under','hedge','zone23','switch']){
    plans[1].defense=scheme;
    const q=read(13);
    assert.equal(q.details.playCaller,id);
    assert.ok(q.details.playReason&&book.includes(q.action));
    used.add(q.action);
    const normal=read(13,1);
    assert.equal(normal.action,'isolation');
    assert.equal(normal.details.playCaller,undefined);
  }
  assert.ok(used.size>=3);
  delete plans[0].playerTactics;
  assert.equal(read(13).action,'isolation');
});

test('hard NPC can respond to a concentrated scoring threat without a name-based rule',async()=>{
  const {s,teams}=setup();
  s.stats[1][3].pts=15;s.score[1]=24;
  const view=publicView(s,teams,0,'rotation-checkpoint');
  for(const level of ['easy','normal','hard']){
    assert.equal((await npcCoach(level,'space')(view)).emphasis,'perimeter');
    assert.equal((await npcCoach(level,'post')(view)).emphasis,'post');
  }
  const plan=validatePlan(await npcCoach('hard')(view),view);
  assert.equal(plan.defense,'double');
  assert.equal(plan.doubleTarget,teams[1][3].n);
});
