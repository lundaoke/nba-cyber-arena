import test from 'node:test';
import assert from 'node:assert/strict';
import {countReboundShots,reboundCounts} from '../scripts/post-rebounds.mjs';

const event=(event,tick,p='A')=>({event,tick,p});
const board=event('orb',10);
function attempt(tick,{type='突破/篮下',distance=1.4,foul=false,made=false}={}){
 return [{...event('release',tick),type,distance},
   ...(foul?[event('whistle',tick+1,'D')]:[]),
   {...event('shot',tick+6),type,distance,foul,made}];
}
function count(...events){
 const result=reboundCounts();
 countReboundShots(result,events,'A');
 return result;
}

test('即时补篮按前板至离手的时间计，允许一步收球，飞行时间不影响判定',()=>{
 const near=count(board,event('powerStep',15),...attempt(20,{distance:2.35}));
 assert.deepEqual(near,{...reboundCounts(),orbNoPassShots:1,orbNoPassFGA:1,immediatePutbackFGA:1});
 const later=count(board,...attempt(21));
 assert.deepEqual(later,{...near,immediatePutbackFGA:0});
});

test('无转传的背打、突破、重新发球和中距离投篮只计宽口径',()=>{
 const broad={...reboundCounts(),orbNoPassShots:1,orbNoPassFGA:1};
 for(const action of ['postMove','drive','reset','inbound']){
  assert.deepEqual(count(board,event(action,13),...attempt(19)),broad,action);
 }
 assert.deepEqual(count(board,...attempt(15,{type:'中距离',distance:2.35})),broad);
 assert.deepEqual(count(board,...attempt(15,{type:'低位'})),broad);
 assert.deepEqual(count(board,event('postMove',15),...attempt(41,{type:'低位'})),broad);
});

test('投篮犯规只记一次，未中无 FGA，加罚同时计入 FGA 和造犯规',()=>{
 const foul={...reboundCounts(),orbNoPassShots:1,orbNoPassFouls:1,immediatePutbackFouls:1};
 assert.deepEqual(count(board,...attempt(15,{foul:true}),event('ft',40),event('ft',60)),foul);
 assert.deepEqual(count(board,...attempt(15,{foul:true,made:true})),
   {...foul,orbNoPassFGA:1,immediatePutbackFGA:1,immediatePutbackAndOnes:1});
 assert.deepEqual(count(board,...attempt(28,{foul:true})),{...foul,immediatePutbackFouls:0});
 assert.deepEqual(count(board,event('release',15),event('offfoul',16),event('to',16)),reboundCounts());
});

test('转传回收或队友前板不算本人续攻，连续前板独立计时',()=>{
 assert.deepEqual(count(board,event('pass',11),event('catch',13,'B'),event('pass',14,'B'),
   event('catch',16),...attempt(18)),reboundCounts());
 assert.deepEqual(count(event('orb',10,'B'),...attempt(15)),reboundCounts());
 assert.deepEqual(count(board,event('drive',12),...attempt(15),event('orb',24),...attempt(30)),
   {...reboundCounts(),orbNoPassShots:2,orbNoPassFGA:2,immediatePutbackFGA:1});
});

test('缺失离手记录时明确报错，不用落筐时间推测',()=>{
 assert.throws(()=>count(board,event('shot',17)),/release/);
});
