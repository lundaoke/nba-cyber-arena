import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/engine.mjs';
import { publicView, ruleCoach, validatePlan } from '../src/coach.mjs';
import { createLLMCoach, validateInterviewQuestion } from '../src/llm.mjs';
import { createArenaServer } from '../server.mjs';
import { mechanismRosters } from '../test-support/mechanism-rosters.mjs';

const teams=mechanismRosters();
const view=publicView(createEngine(teams).make(712),teams,0,'opening');
const base=await ruleCoach()(view);
const target=view.opponentRoster[0].n;

test('only double accepts a target, including a named opponent currently on the bench',()=>{
  const plan={...base,defense:'double',matchups:{[target]:base.lineup[1]}};
  for(const doubleTarget of [target,view.opponentRoster[8].n]){
    const p={...plan,doubleTarget};
    assert.deepEqual(validatePlan(p,view),p);
  }
  assert.throws(()=>validatePlan(plan,view),/doubleTarget/);
  for(const doubleTarget of [null,'','unknown',base.lineup[0],[target],42]){
    assert.throws(()=>validatePlan({...plan,doubleTarget},view),/doubleTarget/);
  }
  for(const defense of ['stay','help','drop','switch','switchAll','hedge','under','zone23','press']){
    const p={...base,defense};
    assert.deepEqual(validatePlan(p,view),p);
    for(const doubleTarget of [target,null,''])assert.throws(()=>validatePlan({...p,doubleTarget},view),/doubleTarget/);
  }
  assert.throws(()=>validatePlan({...base,defense:'other'},view),/Invalid defense/);
});

test('offensive play focus is optional, independent of emphasis, and never commands a fast break',()=>{
  assert.deepEqual(validatePlan(base,view),base);
  for(const playFocus of ['auto','roll','pop','handoff','offball','post','isolation']){
    const plan={...base,emphasis:'rim',defense:'zone23',playFocus};
    assert.deepEqual(validatePlan(plan,view),plan);
  }
  for(const playFocus of ['transition','rim','other','',null,false,['roll']]){
    assert.throws(()=>validatePlan({...base,playFocus},view),/Invalid playFocus/);
  }
});

test('only an active playmaker can receive a book of two to four distinct set plays',()=>{
  const starter=teams[0][0].n,bench=teams[0][5].n;
  assert.ok(view.playmakers.includes(starter)&&view.playmakers.includes(bench));
  assert.equal(base.handler,starter);
  assert.deepEqual(base.playerTactics[starter],{role:'organize',usage:'normal',playbook:['roll','pop','offball']});
  const tactic={role:'balanced',usage:'normal'};
  const build=(id,playbook)=>({...base,playerTactics:{[id]:{...tactic,playbook}}});
  for(const book of [['post','isolation'],['roll','pop','handoff']]){
    const plan=build(starter,book);
    assert.deepEqual(validatePlan(plan,view),plan);
  }
  for(const book of [null,'roll',[],['pop'],['auto','pop'],['pop','pop'],['roll','transition'],['roll','pop','handoff','offball'],['roll','pop','post','offball','handoff']]){
    assert.throws(()=>validatePlan(build(starter,book),view),/playbook/);
  }
  const normal=base.lineup[4];
  assert.throws(()=>validatePlan(build(bench,['roll','pop']),view),/Invalid player tactic/);
  // An advertised ID does not replace the check against the actual player card.
  assert.throws(()=>validatePlan(build(normal,['roll','pop']),{...view,playmakers:[normal]}),/playmaker/);
  const fixed={...base,playFocus:'post',playerTactics:{[starter]:tactic,[normal]:tactic}};
  assert.deepEqual(validatePlan(fixed,view),fixed);
  assert.throws(()=>validatePlan({...fixed,rules:{}},view),/Unsupported coach instruction/);
});

test('rule coach does not grant a playbook to a regular primary handler',async()=>{
  const roster=teams.map(team=>team.map(p=>({...p,pass:70})));
  const v=publicView(createEngine(roster).make(712),roster,0,'opening');
  assert.deepEqual(v.playmakers,[]);
  const plan=await ruleCoach()(v);
  assert.equal(plan.playerTactics?.[plan.handler]?.playbook,undefined);
  assert.deepEqual(validatePlan(plan,v),plan);
});

test('model receives the defense contract and must correct an untargeted double on retry',async()=>{
  const requested={...base,defense:'double',playFocus:'offball'},valid={...requested,doubleTarget:target};
  let calls=0;
  const coach=createLLMCoach({provider:'openai-compatible',baseUrl:'https://example.invalid/v1',model:'mock',retries:1,
    fetch:async(_,options)=>{
      const {messages}=JSON.parse(options.body);
      assert.match(messages[0].content,/switchAll/);
      assert.match(messages[0].content,/doubleTarget/);
      assert.match(messages[0].content,/无球掩护/);
      for(const token of ['playFocus','hedge','under','zone23','press','playmakers','playbook'])assert.ok(messages[0].content.includes(token));
      const input=JSON.parse(messages[1].content).view;
      assert.deepEqual(input.playmakers,view.playmakers);
      assert.deepEqual(input.rules,view.rules);
      const content=JSON.stringify(++calls===1?requested:valid);
      return new Response(JSON.stringify({choices:[{message:{content}}]}));
    }});
  assert.deepEqual(await coach(view),valid);
  assert.equal(calls,2);
  for(const question of ['为什么选无限换防？','为什么包夹他？','为何采用全场紧逼？','为什么打手递手？'])assert.equal(validateInterviewQuestion(question),question);
});

test('manual coaches submit play focus, double and switchAll through HTTP after correcting an invalid target',async t=>{
  const server=createArenaServer({models:{}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const baseURL='http://127.0.0.1:'+server.address().port+'/api/sessions';
  async function request(path,data,status=200){
    const r=await fetch(baseURL+path,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{});
    const body=await r.json();
    assert.equal(r.status,status,body.error);
    return body;
  }
  let s=await request('',{teamCount:2,rosterSize:5,mode:'snake',seats:[{type:'human'},{type:'human'}]},201);
  const path='/'+s.id;
  while(s.phase==='draft')s=await request(path+'/pick',{playerId:s.draft.available[0].n});
  s=await request(path+'/start',{seed:10274,manual:true},202);
  let submitted=0;
  for(let i=0;i<150&&s.phase==='playing';i++){
    const req=s.pending[0];
    if(!req){s=await request(path);continue;}
    const plan={...req.defaultPlan,defense:req.team===0?'double':'switchAll',playFocus:req.team===0?'offball':'post'};
    if(!submitted){
      const invalid=await request(path+'/coach',{requestId:req.id,plan:{...plan,defense:'double',doubleTarget:plan.lineup[0]}},400);
      assert.match(invalid.error,/doubleTarget/);
    }
    if(req.team===0)plan.doubleTarget=req.view.opponentRoster[0].n;
    s=await request(path+'/coach',{requestId:req.id,plan});
    submitted++;
  }
  assert.equal(s.phase,'finished',s.error);
  const {decisions,history}=s.matches[0].result;
  const events=history.flatMap(h=>h.events??[]);
  assert.equal(s.matches[0].result.simulation,'spatial');
  // Spatial records actual trap and screen-switch motion events rather than
  // classic's abstract response markers. Verify the real participants.
  assert.ok(events.some(e=>e.team===1&&e.event==='double'&&e.p===s.draft.teams[1][0]&&e.helper&&e.leftOpen));
  assert.ok(events.some(e=>e.team===0&&e.event==='switch'&&e.p&&e.screener&&e.def));
  assert.equal(submitted,decisions.length*2);
  for(const {plans:[home,away]} of decisions){
    assert.equal(home.playFocus,'offball');
    assert.equal(away.playFocus,'post');
    assert.equal(home.defense,'double');
    assert.equal(home.doubleTarget,s.draft.teams[1][0]);
    assert.equal(away.defense,'switchAll');
    assert.ok(!Object.hasOwn(away,'doubleTarget'));
  }
});
