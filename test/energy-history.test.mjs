import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHistoryStore } from '../src/history-store.mjs';
import { playGame } from '../src/simulate.mjs';
import { mechanismRosters } from '../test-support/mechanism-rosters.mjs';

const players=mechanismRosters();
Object.assign(players[0][0],{n:'__proto__',cn:'同名球员'});
Object.assign(players[1][0],{n:'constructor',cn:'同名球员'});
players[1][9].n='toString';
const fields=['initialEnergyByPlayer','finalEnergyByPlayer','secondsByPlayer'];
const game=await playGame({teams:players,seed:711083,initialEnergyByPlayer:{['__proto__']:0,constructor:100,toString:17.125}});
const input=(result,matchIndex=0)=>({
  sessionId:'11111111-2222-4333-8444-555555555555',matchIndex,playedAt:'2026-01-02T10:00:00.000Z',
  teams:players.map((players,t)=>({name:'测试队 '+t,players})),result
});
function history(t){
  const directory=mkdtempSync(join(tmpdir(),'arena-energy-history-'));
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  return {directory,store:createHistoryStore({directory})};
}

test('player maps round-trip by match ID, including same display names and unusual keys',t=>{
  const {directory,store}=history(t);
  const {id}=store.save(input(game));
  const saved=createHistoryStore({directory}).get(id).result;
  for(const field of fields){
    assert.equal(Object.keys(saved[field]).length,players.flat().length);
    for(const {n} of players.flat()){
      assert.ok(Object.hasOwn(saved[field],n));
      assert.equal(saved[field][n],game[field][n]);
    }
  }
  assert.deepEqual(saved.seconds,game.seconds);
  assert.deepEqual(saved.stats,game.stats);
  assert.equal(saved.initialEnergyByPlayer.__proto__,0);
  assert.equal(saved.initialEnergyByPlayer.constructor,100);
  assert.equal(saved.initialEnergyByPlayer.toString,17.125);
  for(const [t,team] of players.entries())for(const [i,{n}] of team.entries()){
    assert.equal(saved.secondsByPlayer[n],saved.seconds[t][i]);
  }
  const snapshot=structuredClone(game);
  snapshot.finalEnergyByPlayer.__proto__=0;
  snapshot.finalEnergyByPlayer.toString=34.99;
  snapshot.finalEnergyByPlayer.constructor=100;
  snapshot.privateEnergyData='hidden';
  const copy=store.save(input(snapshot,1));
  snapshot.initialEnergyByPlayer.__proto__=80;
  assert.equal(copy.record.result.initialEnergyByPlayer.__proto__,0);
  const loaded=store.get(copy.id).result;
  assert.equal(loaded.initialEnergyByPlayer.__proto__,0);
  assert.equal(loaded.initialEnergyByPlayer.constructor,100);
  assert.equal(loaded.finalEnergyByPlayer.__proto__,0);
  assert.equal(loaded.finalEnergyByPlayer.toString,34.99);
  assert.equal(loaded.finalEnergyByPlayer.constructor,100);
  assert.ok(!readFileSync(join(directory,copy.id+'.json'),'utf8').includes('hidden'));
});

test('reject partial maps, extra or inherited IDs, invalid energy and forged playing time',t=>{
  const {directory,store}=history(t);
  const reject=result=>assert.throws(()=>store.save(input(result)),error=>!error.code);
  for(const field of fields){
    const result={...game};
    delete result[field];
    reject(result);
    reject(Object.assign(Object.create({[field]:game[field]}),result));
    let accessed=false;
    reject(Object.defineProperty(result,field,{enumerable:true,get(){accessed=true;return game[field]}}));
    assert.equal(accessed,false);
    const bad=value=>reject({...game,[field]:value});
    for(const value of [null,[],undefined,'invalid'])bad(value);
    const copy={...game[field]};
    bad({...copy,outsider:50});
    delete copy.__proto__;
    bad(copy);
    bad({...copy,['同名球员']:50});
    bad(Object.assign(Object.create({['__proto__']:game[field].__proto__}),copy));
    bad(Object.defineProperty({...copy},'__proto__',{enumerable:true,get(){accessed=true;return game[field].__proto__}}));
    assert.equal(accessed,false);
    bad(Object.defineProperty({...copy},'__proto__',{value:game[field].__proto__}));
    bad({...game[field],[Symbol('unexpected')]:50});
    const invalid=field==='secondsByPlayer'?[game.seconds[0][0]+1,-1,1.5]:[-0.01,100.01];
    for(const value of [...invalid,NaN,Infinity,null,true,'50',{private:50}]){
      bad({...copy,['__proto__']:value});
    }
  }
  assert.deepEqual(readdirSync(directory),[]);
});

test('legacy records keep their original shape and damaged player maps are isolated on read',t=>{
  const {directory,store}=history(t),legacy={...game};
  for(const key of fields)delete legacy[key];
  const old=store.save(input(legacy)),current=store.save(input(game,1));
  const path=join(directory,current.id+'.json');
  const damaged=JSON.parse(readFileSync(path,'utf8'));
  damaged.result.secondsByPlayer.constructor++;
  writeFileSync(path,JSON.stringify(damaged));
  const restarted=createHistoryStore({directory}),read=restarted.get(old.id);
  assert.equal(read.schemaVersion,1);
  for(const key of fields)assert.ok(!Object.hasOwn(read.result,key));
  assert.deepEqual(read.result.seconds,game.seconds);
  assert.equal(restarted.get(current.id),null);
  const list=restarted.list();
  assert.equal(list.skipped,1);
  assert.deepEqual(list.items.map(item=>item.id),[old.id]);
});
