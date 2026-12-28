import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createArenaServer} from '../server.mjs';
import {loadCustomPlayers} from '../src/custom-player.mjs';
const input={name:'Fictional Superstar',cn:'测试传奇',basketballCountry:'CHN',nationalities:['CHN'],season:'2025–26',positions:[0,1],preferences:{three:'focus',post:'weak'},appearance:{hairStyle:'bald',skinColor:'#A08060'}};
const noRaw=p=>{for(const k of ['r','d','pass','handle','reb','stam','ft','draw','w','seed','abilityBudget'])assert.equal(Object.hasOwn(p,k),false,k);assert.ok(p.abilityLevels)};
async function run(file,callback){
 const server=createArenaServer({models:{},customPlayerFile:file});await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 const request=async(path,body)=>{const r=await fetch(base+path,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:r.status,data:await r.json()}};
 try{return await callback(request)}finally{await new Promise(r=>server.close(r))}
}
test('custom roll, hidden ratings, persistent creation and legal draft, safe deletion',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'arena-custom-web-')),file=join(dir,'custom.json');let createdId;
 try{
  await run(file,async api=>{
   const before=(await api('/api/catalog')).data.players;assert.ok(before.length>=215);noRaw(before[0]);
   const sign=(await api('/api/custom-players/roll',{}));assert.equal(sign.status,201);const {rollId,talentTier,valueScore}=sign.data;assert.ok(rollId&&talentTier);assert.equal(Object.hasOwn(sign.data,'seed'),false);
   assert.equal((await api('/api/custom-players',{rollId:'invalid',player:input})).status,409);
   assert.equal((await api('/api/custom-players',{rollId,player:{...input,positions:[88]}})).status,400);
   const saved=await api('/api/custom-players',{rollId,player:input});assert.equal(saved.status,201,saved.data.error);const p=saved.data.player;createdId=p.id;
   noRaw(p);assert.equal(p.valueScore,valueScore);assert.equal(p.talentTier,talentTier);assert.equal(p.cn,input.cn);
   assert.equal((await api('/api/custom-players',{rollId,player:input})).status,409);
   const catalog=(await api('/api/catalog')).data.players;assert.equal(catalog.length,before.length+1);noRaw(catalog.find(x=>x.id===createdId));
   assert.ok(loadCustomPlayers(file)[createdId].r.length===4);
   const cfg={teamCount:2,rosterSize:5,seats:[{type:'human',countryPool:'international'},{type:'npc',countryPool:'usa'}]};
   let s=(await api('/api/sessions',cfg)).data;assert.ok(s.draft.available.some(x=>x.id===createdId));noRaw(s.draft.available[0]);noRaw(s.draft.remainingPool[0]);
   assert.equal((await api('/api/custom-players/remove',{id:createdId})).status,409);
   const chosen=await api('/api/sessions/'+s.id+'/pick',{playerId:createdId});assert.equal(chosen.status,200);assert.ok(chosen.data.draft.teams[0].includes(createdId));
   await api('/api/sessions/'+s.id+'/cancel',{});
  });
  await run(file,async api=>{
   const rows=(await api('/api/custom-players')).data.players;assert.equal(rows.length,1);assert.equal(rows[0].id,createdId);noRaw(rows[0]);
   assert.equal((await api('/api/custom-players/remove',{id:'Jordan'})).status,404);
   assert.equal((await api('/api/custom-players/remove',{id:createdId})).status,200);
   assert.equal((await api('/api/custom-players')).data.players.length,0);
  });
 }finally{rmSync(dir,{recursive:true,force:true})}
});

test('real local league saves every completed match, after restart history available and no raw ratings',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'arena-history-api-'));let id,expected;
 async function serve(fn){const s=createArenaServer({models:{},historyDirectory:directory});await new Promise(r=>s.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+s.address().port;
 const api=async(path,data)=>{const r=await fetch(base+path,data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});return {status:r.status,data:await r.json()}};
 try{await fn(api)}finally{await new Promise(r=>s.close(r));}}
 const until=async(api,sid,pred)=>{for(let i=0;i<160;i++){const x=(await api('/api/sessions/'+sid)).data;if(pred(x))return x;await new Promise(r=>setTimeout(r,25))}throw Error('timed out')};
 try{
  await serve(async api=>{
   const cfg={teamCount:3,rosterSize:5,seats:Array.from({length:3},()=>({type:'npc'}))};
   const c=(await api('/api/sessions',cfg)).data;let s=await until(api,c.id,x=>x.phase==='ready'||x.error);
   assert.equal(s.phase,'ready',s.error);
   assert.equal((await api('/api/sessions/'+s.id+'/start',{seed:612,manual:false})).status,202);
   s=await until(api,s.id,x=>x.phase==='finished'||x.error);assert.equal(s.phase,'finished',s.error);assert.equal(s.matches.length,3);
   id=s.matches[0].historyId;assert.ok(id);expected=s.matches[0].result.score;
   const list=await api('/api/history?offset=0&limit=2');assert.equal(list.status,200);assert.equal(list.data.total,3);assert.equal(list.data.items.length,2);
   assert.equal((await api('/api/history?offset=-1')).status,400);
  });
  await serve(async api=>{
   const r=await api('/api/history/'+id);assert.equal(r.status,200);assert.deepEqual(r.data.result.score,expected);
   assert.ok(r.data.result.history.length>50);assert.equal(r.data.teams[0].players.length,5);
   assert.equal(Object.hasOwn(r.data.teams[0].players[0],'r'),false);
   assert.equal((await api('/api/history/invalid')).status,400);
   assert.equal((await api('/api/history')).data.total,3);
  });
 }finally{rmSync(directory,{recursive:true,force:true})}
});
