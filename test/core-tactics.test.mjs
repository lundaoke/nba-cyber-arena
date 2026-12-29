import test from 'node:test';
import assert from 'node:assert/strict';
import {createEngine} from '../src/engine.mjs';
import {publicView,validatePlan} from '../src/coach.mjs';
import {applyTeamCorePlan} from '../src/team-cores.mjs';
import {validPlaybook} from '../src/playbook.mjs';
import {createExpeditionCoach} from '../src/expedition-coaches.mjs';
import {createJourneyReview} from '../src/expedition-coach-review.mjs';
import {mechanismRosters} from '../test-support/mechanism-rosters.mjs';

function fixture({side=0,primary=[4],auxiliary=null}={}){
  const teams=mechanismRosters(),g=createEngine(teams),s=g.make(49);
  const view=publicView(s,teams,side,'coach-review'),line=teams.map(t=>t.slice(0,5).map(p=>p.n));
  const [guard,wing,,,big]=line[side];
  view.lineups=line;
  view.teamCores={primary:primary.map(i=>line[side][i]),auxiliary:line[side][auxiliary]??null};
  const base={lineup:line[side],pace:0,crash:'retreat',defense:'help',handler:guard,secondary:wing,
    emphasis:'balanced',playFocus:'roll',reason:'测试教练',matchups:{},playerTactics:{
      [guard]:{role:'organize',usage:'normal',playbook:['roll','pop','handoff']}
    }};
  const seq=(...events)=>({team:side,lineup:line,events});
  const choose=(recent=[],extra={})=>{
    const v={...view,recent},out=applyTeamCorePlan({...base,...extra},v);
    return validatePlan(out,v);
  };
  return {base,view,guard,wing,big,seq,choose};
}

test('a post scorer needs space and a separate feeder; defensive specialists keep their own roles',()=>{
  const {view,base,choose,big,guard}=fixture();
  const original=structuredClone({view,base});
  const plan=choose();
  assert.deepEqual({view,base},original);
  assert.deepEqual(plan.lineup,base.lineup);
  assert.equal(plan.playFocus,'post');
  assert.equal(plan.emphasis,'post');
  assert.equal(plan.playerTactics[big].role,'post');
  assert.equal(plan.playerTactics[big].usage,'high');
  assert.equal(plan.playerTactics[guard].playbook[0],'post');
  assert.ok(validPlaybook(view.ownRoster[0],plan.playerTactics[guard].playbook));
  assert.ok(Object.values(plan.playerTactics).some(p=>p.role==='spacer'));
  assert.notEqual(choose([],{handler:big}).handler,big);
  for(const p of view.ownRoster.slice(0,4))p.w[2]=3;
  assert.equal(choose().playFocus,'roll','two strong opposing bigs and a crowded lane');
  for(const p of view.opponentRoster.slice(0,5))p.d[1]=64;
  assert.equal(choose().playFocus,'post','weaker current post defense changes the plan');
  view.ownRoster[4].r[3]=57;
  view.ownRoster[4].w[3]=2;
  assert.notEqual(choose().playerTactics[big].role,'post');
});

test('defenders following a sole shooter can free the roll; an uncontested miss alone does not change the plan',()=>{
 const {view,wing,choose,big,seq}=fixture({primary:[1]});
 const a=view.ownRoster[1];
 a.r[2]=94;a.r[1]=90;a.w=[19,18,60,3];a.pass=70;
 const shot=contest=>seq({event:'shot',p:wing,type:'三分',contest,made:false});
 const first=choose([shot('空位'),shot('空位')]);
 const next=choose([shot('轻扰'),seq({event:'double',p:wing})]);
 assert.doesNotMatch(first.reason,/核心连续被紧盯/);
 assert.match(next.reason,/核心连续被紧盯/);
 assert.equal(next.playerTactics[wing].usage,'high');
 assert.equal(next.playerTactics[big].role,'roller');
});

test('a substituted rim runner can counter a denied shooter without being assigned a post game',()=>{
 const {view,wing,choose,big,seq}=fixture({primary:[1]});
 for(const p of view.ownRoster.slice(3,5)){p.r[3]=65;p.w[3]=3;}
 const play=structuredClone(seq({event:'call',calledPartner:wing,action:'offball'},{event:'double',p:wing}));
 play.lineup[0][4]=view.ownRoster[9].n;
 const before=choose([play]),next=choose([play,play]);
 assert.doesNotMatch(before.reason,/核心连续被紧盯/);
 assert.equal(next.playFocus,'roll');
 assert.equal(next.playerTactics[big].role,'roller');
 assert.match(next.reason,/核心连续被紧盯/);
});

test('two primary scorers share usage, with team style settling a close choice',()=>{
  const {view,big,guard,wing,choose}=fixture({primary:[0,4],auxiliary:1});
  const wide=choose([],{emphasis:'perimeter',playFocus:'offball'});
  const low=choose([],{emphasis:'post',playFocus:'post'});
  assert.equal(wide.playFocus,'offball');
  assert.equal(low.playFocus,'post');
  for(const plan of [wide,low]){
    assert.equal(plan.playerTactics[big].usage,'high');
    assert.equal(plan.playerTactics[guard].usage,'high');
    assert.equal(plan.playerTactics[wing].usage,'normal');
    assert.equal(plan.playerTactics[guard].playbook[0],plan.playFocus);
  }
  view.teamCores.primary.reverse();
  assert.deepEqual(choose([],{emphasis:'post',playFocus:'post'}),low);
  view.ownEnergy[4]=10;
  assert.notEqual(choose().playerTactics[big]?.usage,'high');
  view.ownEnergy[0]=12;
  assert.equal(choose().playerTactics[wing].usage,'high');
});

test('recent evidence is per possession, side-aware, and excludes old lineups and timeouts',()=>{
  for(const side of [0,1]){
    const {choose,big,guard,seq,view}=fixture({side});
    const front=seq({event:'postRequest',p:big},{event:'front',target:big},
      {event:'sealRead',receiver:big,fronted:true},{event:'front',target:big});
    const denied=seq({event:'pass',p:guard,receiver:big,passRoute:'低位喂球'},{event:'to',p:guard});
    const old=structuredClone(denied);
    old.lineup[1-side]=view.opponentRoster.slice(5).map(p=>p.n);
    assert.equal(choose([front,{...front,team:1-side},{...front,event:'timeout'},old]).playFocus,'post');
    assert.equal(choose([denied,...Array(7).fill(seq()),front]).playFocus,'post');
    const change=choose([front,denied]);
    assert.equal(change.playFocus,'roll');
    assert.equal(change.playerTactics[big].role,'roller');
    assert.equal(change.playerTactics[guard].playbook[0],'roll');
    assert.match(change.reason,/受阻/);
    const request=seq({event:'postRequest',p:big});
    assert.equal(choose([request,request]).playFocus,'post');
  }
});

test('an actual completed outlet beats apparent pressure; an attempted outlet alone does not',()=>{
  const {seq,choose,big,guard,wing}=fixture({primary:[0,4]});
  const base={emphasis:'perimeter',playFocus:'offball'};
  const touch=[{event:'front',target:big},{event:'pass',p:guard,receiver:big,fronted:true},
    {event:'catch',p:big,from:guard},{event:'postMove',p:big},{event:'insideRead',p:big,coverage:'double'}];
  const outlet=[...touch,{event:'postOutlet',p:big,receiver:wing},{event:'pass',p:big,receiver:wing}];
  const good=seq(...outlet,{event:'catch',p:wing,from:big},{event:'shot',p:wing,contest:'空位',type:'三分',made:false,response:'double'});
  const bad=seq(...outlet,{event:'to',p:big});
  assert.equal(choose([good],base).playFocus,'offball');
  assert.equal(choose([good,good],base).playFocus,'post');
  assert.match(choose([good,good],base).reason,/策应/);
  assert.equal(choose([bad,bad],base).playFocus,'offball');
  const contested=seq(...touch,{event:'shot',p:big,type:'低位',contest:'强扰',made:true});
  assert.equal(choose([contested,contested]).playFocus,'offball');
  const open=seq({event:'shot',p:wing,type:'三分',contest:'空位',made:false,response:'zone23'});
  assert.equal(choose([open,open]).playFocus,'offball');
});

test('the classic pass record distinguishes a lost entry and a completed kick-out',()=>{
  const {choose,seq,guard,big,wing}=fixture();
  const deny=seq({event:'to',p:guard,receiver:big,passRoute:'低位喂球'});
  assert.equal(choose([deny,deny]).playFocus,'roll');
  const assist=seq({event:'shot',p:wing,entryHandler:guard,entryRoute:'低位喂球',doubleTarget:big,
    handler:big,receiver:wing,passRoute:'分球外线',type:'三分',contest:'空位'});
  assert.match(choose([assist,assist]).reason,/策应/);
});

test('manager trial, review, bond-specific calls and late perimeter orders retain precedence',async()=>{
  const {view,base,guard}=fixture();
  const policy=createJourneyReview('popovich','three');
  const trial=policy.resolve(view,[0,0],null);
  const order=await createExpeditionCoach('popovich',trial.effective)(view);
  const kept=applyTeamCorePlan(order,view,{preferTactics:false});
  assert.equal(kept.playFocus,order.playFocus);
  assert.equal(kept.emphasis,'perimeter');
  assert.deepEqual(kept.lineup,order.lineup);
  assert.deepEqual(kept.playerTactics[order.handler]?.playbook,order.playerTactics?.[order.handler]?.playbook);
  const next=policy.resolve({...view,score:[2,12]},[trial.target,trial.target],trial);
  assert.notEqual(next.effective,trial.effective);
  const bond={...base,reason:'教练 · 专属羁绊：测试组合',playFocus:'handoff'};
  const selected=applyTeamCorePlan(bond,view);
  assert.equal(selected.playFocus,'handoff');
  assert.deepEqual(selected.playerTactics[guard],base.playerTactics[guard]);
  assert.ok(selected.reason.endsWith(' · 专属羁绊：测试组合'));
  const chase=applyTeamCorePlan({...base,emphasis:'perimeter',playFocus:'pop'},
    {...view,quarter:4,clock:44,score:[91,101]});
  assert.equal(chase.playFocus,'pop');
  assert.equal(applyTeamCorePlan(base,{...view,teamCores:null}),base);
});
