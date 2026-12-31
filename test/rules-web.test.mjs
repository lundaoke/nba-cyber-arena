import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createArenaServer } from '../server.mjs';
import { createHistoryStore } from '../src/history-store.mjs';
import { playGame } from '../src/simulate.mjs';
import { mechanismRosters } from '../test-support/mechanism-rosters.mjs';
import { describeHistoryEvent, historyRules } from '../web/history-ui.js';

const defaults={handCheck:false,defensiveContact:'standard',strictInitiation:false};
const config={teamCount:2,rosterSize:5,seats:[{type:'npc'},{type:'npc'}]};

async function serve(t,historyDirectory){
 const server=createArenaServer({models:{},historyDirectory});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const base='http://127.0.0.1:'+server.address().port;
 return async(path,data,status=200)=>{
  const r=await fetch(base+path,data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  const value=await r.json();
  assert.equal(r.status,status,value.error);
  return value;
 };
}

test('session rules have explicit defaults and reject invalid options before drafting',async t=>{
 const api=await serve(t),path='/api/sessions',lobby={...config,seats:[{type:'human'},{type:'human'}]};
 for(const rules of [null,[],true,{handCheck:1},{defensiveContact:'hard'},{strictInitiation:'true'},{unknown:true}]){
  const rejected=await api(path,{...lobby,rules},400);
  assert.ok(rejected.error);
 }
 const standard=await api(path,lobby,201);
 assert.deepEqual(standard.config.rules,defaults);
 assert.match(historyRules(standard.config.rules),/禁止 Hand-check.*标准.*按常规判罚/);
 const partial=await api(path,{...lobby,rules:{defensiveContact:'loose'}},201);
 assert.deepEqual(partial.config.rules,{...defaults,defensiveContact:'loose'});
 assert.deepEqual((await api(path+'/'+standard.id)).config.rules,defaults);
});

test('every round uses the pre-draft rules, including in local history',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'arena-rules-test-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const api=await serve(t,dir),rules={handCheck:true,defensiveContact:'strict',strictInitiation:true};
 const session=await api('/api/sessions',{...config,rounds:2,rules},201),path='/api/sessions/'+session.id;
 async function until(phase){
  for(let i=0;i<1200;i++){
   const s=await api(path);
   assert.ok(!s.error,s.error);
   if(s.phase===phase)return s;
   await new Promise(resolve=>setTimeout(resolve,25));
  }
  assert.fail('Session did not reach '+phase);
 }
 await until('ready');
 await api(path+'/start',{seed:612,rules:defaults},202);
 const final=await until('finished');
 assert.deepEqual(final.config.rules,rules);
 assert.equal(final.matches.length,2);
 for(const match of final.matches){
  assert.deepEqual(match.result.rules,rules);
  const saved=await api('/api/history/'+match.historyId);
  assert.deepEqual(saved.config.rules,rules);
  assert.deepEqual(saved.result.rules,rules);
  assert.match(historyRules(saved.result.rules),/允许 Hand-check.*严格.*严判进攻方主动造接触/);
  assert.equal(saved.result.simulation,'spatial');
  assert.ok(saved.result.history.some(row=>row.spatial?.frames.length));
  // Archives sanitize internal simulation fields; compare the complete public
  // chronological identity, scores, lineups and all event identities.
  const publicRows=history=>history.map(({team,q,start,clock,score,before,lineup,events,event})=>({team,q,start,clock,score,before,lineup,event,events:events?.map(({event,team,p,tick,text,reason,points,made})=>({event,team,p,tick,text,reason,points,made}))}));
  assert.deepEqual(publicRows(saved.result.history),publicRows(match.result.history));
 }
});

test('history reads old files without inventing rules and retains only supported calls and settings',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'arena-rules-history-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const teams=mechanismRosters(),result=await playGame({teams,seed:991});
 const input={sessionId:'11111111-2222-4333-8444-555555555555',matchIndex:0,playedAt:'2026-01-02T10:00:00.000Z',
  teams:teams.map((players,i)=>({name:'测试队 '+i,players})),config:{},result};
 const store=createHistoryStore({directory:dir});
 delete result.rules;
 const old=store.save(input);
 const previous=createHistoryStore({directory:dir}).get(old.id);
 assert.ok(!('rules' in previous.config)&&!('rules' in previous.result));
 assert.equal(historyRules(previous.result.rules),'吹罚设置未记录');
 input.config.rules={...defaults,unknown:'PRIVATE_FIELD'};
 result.rules={...defaults,private:{prompt:'PRIVATE_FIELD'}};
 const eventRows=result.history.find(row=>row.events?.length);
 eventRows.events=[{event:'shot',p:'甲',initiation:'noCall',tactic:'roll',playCaller:'甲',playReason:'利用换防'},
  {event:'offfoul',p:'乙',initiation:'offensive'},
  {event:'shot',p:'丙',initiation:'PRIVATE_FIELD'}];
 const plan=result.decisions[0].plans[0];
 const books=[['roll','pop'],['offball','isolation','post','handoff'],['roll','roll'],['roll'],['post','PRIVATE_FIELD']];
 plan.playerTactics=Object.fromEntries(plan.lineup.map((id,i)=>[id,{role:'balanced',usage:'normal',playbook:books[i]}]));
 Object.assign(plan,{playFocus:'offball',defense:'hedge'});
 const {id}=store.save({...input,matchIndex:1});
 assert.ok(!readFileSync(join(dir,id+'.json'),'utf8').includes('PRIVATE_FIELD'));
 const saved=store.get(id),events=saved.result.history.find(row=>row.events?.length).events;
 assert.deepEqual(saved.config.rules,defaults);
 assert.deepEqual(saved.result.rules,defaults);
 const storedPlan=saved.result.decisions[0].plans[0];
 assert.equal(storedPlan.playFocus,'offball');
 assert.equal(storedPlan.defense,'hedge');
 assert.deepEqual(plan.lineup.map(id=>storedPlan.playerTactics[id].playbook),[books[0],books[1],undefined,undefined,undefined]);
 assert.match(describeHistoryEvent(events[0]),/甲 发起挡拆顺下.*利用换防.*主动造接触未获哨/);
 assert.match(describeHistoryEvent(events[1]),/主动造接触被判进攻犯规/);
 assert.ok(!('initiation' in events[2]));
});
