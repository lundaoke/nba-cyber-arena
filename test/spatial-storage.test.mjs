import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { setTimeout as wait } from 'node:timers/promises';
import { createArenaServer } from '../server.mjs';
import { makeRecord, historySummary } from '../src/history-store.mjs';
import { createExpeditionStore } from '../src/expedition-store.mjs';
import { createExpedition, expeditionView } from '../src/expedition.mjs';
import { playGame } from '../src/simulate.mjs';
import { database } from '../src/data.mjs';
import { mechanismRosters } from '../test-support/mechanism-rosters.mjs';
import { buildCatalog, buildSessions } from '../mobile/build-sessions.mjs';

function temporary(t){
  const dir=mkdtempSync(join(tmpdir(),'arena-spatial-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  return dir;
}
const seats=[{type:'npc',difficulty:'easy'},{type:'npc',difficulty:'easy'}];
async function until(get,phase){
  for(let n=0;n<200;n++){
    const state=await get();
    assert.equal(state.error,null);
    if(state.phase===phase)return state;
    await wait(10);
  }
  assert.fail('session did not reach '+phase);
}
function hasRecording(result){
  assert.equal(result.simulation,'spatial');
  const possessions=result.history.filter(h=>h.event!=='timeout');
  assert.ok(possessions.length>0&&possessions.every(h=>h.spatial?.v===1&&h.spatial.frames.length>0));
  assert.ok(possessions.some(h=>h.events.some(e=>Number.isInteger(e.tick)&&e.text)));
}

test('history keeps only validated frame data, updated lineups and tenths of a second',async()=>{
  const teams=mechanismRosters(),game=await playGame({teams,seed:431});
  const input={sessionId:'11111111-2222-4333-8444-555555555555',playedAt:'2026-01-02T00:00:00Z',matchIndex:0,
    teams:teams.map((players,t)=>({name:'team '+t,players})),result:game};
  const old=makeRecord(input);
  assert.ok(!Object.hasOwn(old.result,'simulation'));
  assert.deepEqual(old.result.history,game.history);
  const ids=teams.flatMap(t=>t.slice(0,5).map(p=>p.n)),subs=[...ids];
  subs[2]=teams[0][7].n;
  const row=[1,719.9,23.9,'advance',0,2,3,1,0,0,'held'];
  for(let i=0;i<10;i++)row.push(2+i,4,1,-1,0,6,8,'run',98);
  const next=[...row,subs];next[0]++;
  const spatial={v:1,ids,action:'roll',dir:1,defense:'stay',focus:'auto',frames:[row,next],private:'discard'};
  const event={event:'pass',tick:1,text:'传球',actor:ids[0],def:ids[6],from:ids[0],to:ids[2],private:'discard'};
  game.history=[{...game.history[0],spatial,events:[event]}];
  game.simulation='spatial';
  input.config={simulation:'spatial'};
  const setTime=value=>{game.secondsByPlayer[ids[0]]=game.seconds[0][0]=value};
  setTime(943.1);
  const stored=makeRecord(input);
  assert.equal(historySummary(stored).simulation,'spatial');
  assert.equal(stored.result.secondsByPlayer[ids[0]],943.1);
  assert.deepEqual(stored.result.history[0].spatial.frames,[row,next]);
  assert.equal(stored.result.history[0].events[0].text,'传球');
  assert.ok(!JSON.stringify(stored).includes('discard'));
  setTime(943.15);assert.throws(()=>makeRecord(input));setTime(943.1);
  for(const [index,value] of [[0,-1],[4,10],[5,Infinity],[12,{}],[18,'invalid text'],[19,101]]){
    const saved=row[index];row[index]=value;
    assert.throws(()=>makeRecord(input));row[index]=saved;
  }
  subs[2]=ids[8];
  assert.throws(()=>makeRecord(input),/spatial/);
});

test('historical duels save the full spatial replay once, omitting it from subsequent polls',async t=>{
  const dir=temporary(t),server=createArenaServer({models:{},historyDirectory:dir});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  async function api(path,data,status=200){
    const r=await fetch('http://127.0.0.1:'+server.address().port+path,data===undefined?{}:
      {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
    const out=await r.json();
    assert.equal(r.status,status,out.error);
    return out;
  }
  const body={ids:['celtics-1986','bulls-1996'],seats};
  await api('/api/historical-sessions',{...body,simulation:'unknown'},400);
  const run=await api('/api/historical-sessions',{...body,simulation:'classic'},201);
  assert.equal(run.config.simulation,'spatial');
  const path='/api/sessions/'+run.id;
  await api(path+'/start',{seed:41},202);
  const {matches:[match]}=await until(()=>api(path),'finished');
  assert.equal(match.result.simulation,'spatial');
  assert.ok(match.historyId);
  assert.ok(match.result.history.every(h=>!h.spatial));
  const saved=await api('/api/history/'+match.historyId);
  assert.equal(saved.config.simulation,'spatial');
  hasRecording(saved.result);
  assert.deepEqual(saved.result.score,match.result.score);
  assert.equal((await api('/api/history')).items[0].simulation,'spatial');
});

test('Android session adapter drops tracking from polls only after a successful save',async()=>{
  globalThis.crypto??=webcrypto;
  const srcPrefix=new URL('../src/',import.meta.url).href,webPrefix=new URL('../web/',import.meta.url).href;
  const module=build=>import('data:text/javascript;charset=utf-8,'+encodeURIComponent(build({srcPrefix,webPrefix})));
  const {createSessions}=await module(buildSessions),{catalogItem}=await module(buildCatalog);
  const api=createSessions({getPool:()=>database.players,catalogItem});
  const options={teamCount:2,rosterSize:5,seats};
  await assert.rejects(api('/api/sessions','POST',{...options,simulation:null}),/simulation/);
  const s=await api('/api/sessions','POST',{...options,simulation:'classic'});
  assert.equal(s.config.simulation,'spatial');
  const path='/api/sessions/'+s.id;
  await until(()=>api(path),'ready');
  await api(path+'/start','POST',{seed:89});
  const finished=await until(()=>api(path),'finished');
  assert.equal(finished.config.simulation,'spatial');
  hasRecording(finished.matches[0].result);
  let saved;
  const persistent=createSessions({getPool:()=>database.players,catalogItem,history:{
    async save(input){saved=makeRecord(input);return {id:saved.id}}
  }});
  const league=await persistent('/api/sessions','POST',{...options,simulation:'spatial'});
  const url='/api/sessions/'+league.id;
  await until(()=>persistent(url),'ready');
  await persistent(url+'/start','POST',{seed:89});
  const {matches:[m]}=await until(()=>persistent(url),'finished');
  assert.equal(m.historyId,saved.id);
  assert.ok(m.result.history.every(h=>!h.spatial));
  hasRecording(saved.result);
});

test('expedition resumes a spatial checkpoint, exposes only the current segment and reopens the final recording',async t=>{
  const directory=temporary(t),open=()=>createExpeditionStore({directory});
  let store=open(),run=store.create({seed:42,simulation:'classic'});
  assert.equal(run.simulation,'spatial');
  const step=async(type,extra={})=>run=await store.action(run.id,{revision:run.revision,type,...extra});
  await step('hireCoach',{id:run.coachOffer.find(c=>c.id!=='grandma').id});
  for(let i=0;i<15;i++)await step('draft',{id:run.offer[0].id});
  assert.equal(run.roster.length,15);
  await step('liveStart');
  assert.equal(run.simulation,'spatial');
  assert.ok(run.live.frames.some(h=>h.spatial?.frames.length>0));
  assert.ok(run.live.frames.find(h=>h.spatial).coachPlans.every(p=>p.lineup.length===5));
  assert.ok(!run.live.snapshot&&!run.live.match&&!run.live.result);
  for(const e of run.live.frames.flatMap(h=>h.events??[]))assert.ok(!Object.hasOwn(e,'roll'));
  store=open();
  const reloaded=store.get(run.id);
  assert.equal(JSON.stringify(reloaded.live.frames),JSON.stringify(run.live.frames));
  for(let n=0;run.phase==='live';n++){
    assert.ok(n<50);
    await step('liveNext',{fast:!run.live.intermission});
  }
  assert.equal(run.matches.length,1);
  const archived=open(),match=archived.match(run.id,0);
  hasRecording(match.result);
  const summary=archived.historyItems().items[0];
  assert.equal(summary.simulation,'spatial');
  assert.equal(summary.dateEstimated,false);
  assert.equal(summary.warmup,true);
  assert.deepEqual(archived.historyRecord(run.id,0).result,match.result);
  assert.deepEqual(match.result.score,run.matches[0].score);
  assert.equal(archived.list().runs[0].simulation,'spatial');
  assert.equal(archived.hall().summary.missingStatsGames,0);
  const compact=JSON.parse(readFileSync(join(directory,run.id+'.json'),'utf8'));
  assert.ok(!compact.state.matches[0].result.history);
  const recordings=readdirSync(directory).filter(name=>name.endsWith('.json.gz'));
  assert.equal(recordings.length,1);
  const path=join(directory,recordings[0]);
  const payload=JSON.parse(gunzipSync(readFileSync(path)));
  payload.history.find(h=>h.spatial).spatial.ids[0]='not-on-this-roster';
  writeFileSync(path,gzipSync(JSON.stringify(payload),{level:1}));
  assert.throws(()=>archived.match(run.id,0),{status:409});
  assert.throws(()=>archived.historyRecord(run.id,0),{status:409});
  writeFileSync(path,'corrupt test recording');
  assert.throws(()=>archived.match(run.id,0),{status:409});
  assert.equal(archived.get(run.id).revision,run.revision);
  assert.equal(archived.hall().summary.main.games,1);
  const legacy=createExpedition({seed:42});
  delete legacy.simulation;
  assert.equal(expeditionView(legacy).simulation,'classic');
});
