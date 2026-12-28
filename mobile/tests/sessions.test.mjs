import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import {database} from '../../src/data.mjs';
import {ruleCoach} from '../../src/coach.mjs';
import {makeRecord} from '../../src/history-store.mjs';
import {buildCatalog,buildSessions} from '../build-sessions.mjs';

// Exercise the generated modules without creating a second copy on disk.
globalThis.crypto??=webcrypto;
const srcPrefix=new URL('../../src/',import.meta.url).href;
const webPrefix=new URL('../../web/',import.meta.url).href;
const generated=build=>import('data:text/javascript;charset=utf-8,'+encodeURIComponent(build({srcPrefix,webPrefix})));
const {catalogItem}=await generated(buildCatalog);
const {createSessions}=await generated(buildSessions);
const human={type:'human'},npc={type:'npc',difficulty:'easy'};

function worker(save=async input=>makeRecord(input),models={}){
  const router=createSessions({catalogItem,getPool:()=>database.players,history:{save},models});
  const call=async(path,data)=>structuredClone(await router(path,data?'POST':'GET',data));
  const post=(id,action,data={})=>call('/api/sessions/'+id+'/'+action,data);
  async function until(id,ready){
    for(let i=0;i<200;i++){
      const state=await call('/api/sessions/'+id);
      assert.equal(state.error,null);
      if(ready(state))return state;
      await wait(5);
    }
    throw Error('Session did not reach the expected phase');
  }
  return {call,post,until,active:router.isActive};
}

test('offline manual draft, confirmed trade and coaching share the desktop plan checks',async()=>{
  const {call,post,until,active}=worker();
  let s=await call('/api/sessions',{teamCount:2,rosterSize:5,seats:[human,human]});
  assert.ok(active());
  while(!s.draft.complete){
    const card=s.draft.available[0];
    assert.ok(card.abilityLevels&&!Object.hasOwn(card,'r'));
    s=await post(s.id,'pick',{playerId:card.id});
  }
  const trade={from:0,to:1,offerId:s.draft.teams[0][0],requestId:s.draft.teams[1][0]};
  await assert.rejects(post(s.id,'trade',trade),{status:409});
  s=await post(s.id,'trade',{...trade,confirm:true});
  assert.ok(s.draft.teams[0].includes(trade.requestId));
  await post(s.id,'start',{manual:true,seed:114});
  s=await until(s.id,v=>v.pending.length===2);
  const req=s.pending[0];
  assert.ok(!Object.hasOwn(req.view.ownRoster[0],'r'));
  await assert.rejects(post(s.id,'coach',{requestId:req.id,plan:{...req.defaultPlan,lineup:[]}}));
  await post(s.id,'coach',{requestId:req.id,plan:req.defaultPlan});
  await post(s.id,'cancel');
  assert.equal(active(),false);
  await assert.rejects(call('/api/sessions/'+s.id),{status:404});
});

test('offline historical series waits for the asynchronous record before allowing the next game',async()=>{
  let release,started=false;
  const writing=new Promise(resolve=>{release=resolve});
  const {call,post,until,active}=worker(async input=>{
    started=true;
    await writing;
    return makeRecord(input);
  });
  const s=await call('/api/historical-sessions',{
    ids:['celtics-1986','bulls-1996'],seats:[npc,npc],seriesBestOf:3,pauseBetween:true
  });
  assert.ok(s.rosterCards.every(p=>!Object.hasOwn(p,'r')));
  await post(s.id,'start',{seed:7});
  const busy=await until(s.id,()=>started);
  assert.equal(busy.phase,'playing');
  assert.equal(busy.matches.length,0);
  release();
  const first=await until(s.id,v=>v.phase==='between');
  assert.equal(first.matches[0].historyId,s.id+'-0');
  await post(s.id,'next');
  const second=await until(s.id,v=>v.matches.length===2);
  assert.equal(second.matches[1].historyId,s.id+'-1');
  await post(s.id,'cancel');
  assert.equal(active(),false);
});

test('offline NPC auction plays and saves every pairing',async()=>{
  const {call,post,until}=worker();
  const s=await call('/api/sessions',{teamCount:3,rosterSize:5,mode:'auction',budget:15,seats:[npc,npc,npc]});
  const ready=await until(s.id,v=>v.phase==='ready');
  assert.equal(new Set(ready.draft.teams.flat()).size,15);
  assert.ok(ready.draft.remainingBudgets.every(x=>x>=0));
  await post(s.id,'start',{seed:13});
  const game=await until(s.id,v=>v.phase==='finished');
  assert.deepEqual(game.matches.map(m=>m.pair),[[0,1],[0,2],[1,2]]);
  assert.deepEqual(game.matches.map(m=>m.historyId),[0,1,2].map(i=>s.id+'-'+i));
});

test('optional mobile model uses the injected transport for draft and coaching without exposing credentials',async()=>{
  const models={},tasks=new Set();
  const {call,post,until}=worker(undefined,models);
  const input={teamCount:2,rosterSize:5,seats:[{type:'llm',model:'mobile'},npc]};
  await assert.rejects(call('/api/sessions',input),/模型未在本机配置/);
  const mockKey='unit-test-only';
  models.mobile={provider:'openai-compatible',baseUrl:'https://mock.invalid/v1',model:'test-model',
    apiKeyEnv:'MOBILE_KEY',env:{MOBILE_KEY:mockKey},jsonMode:false,retries:0,
    fetch:async(url,{body,headers,signal})=>{
      assert.equal(url,'https://mock.invalid/v1/chat/completions');
      assert.equal(headers.Authorization,'Bearer '+mockKey);
      assert.ok(signal&&!body.includes(mockKey));
      const request=JSON.parse(body);
      assert.equal(request.model,'test-model');
      assert.equal(request.response_format,undefined);
      const {task,view}=JSON.parse(request.messages[1].content);
      tasks.add(task);
      const response=task==='draft'?{playerId:view.available[0].n}:await ruleCoach()(view);
      const content=JSON.stringify(response);
      return {ok:true,status:200,text:async()=>JSON.stringify({choices:[{message:{content}}]})};
    }};
  const s=await call('/api/sessions',input);
  await until(s.id,v=>v.phase==='ready');
  await post(s.id,'start',{seed:721});
  const game=await until(s.id,v=>v.phase==='finished');
  assert.deepEqual([...tasks],['draft','coach']);
  assert.ok(!JSON.stringify(game).includes(mockKey));
});
