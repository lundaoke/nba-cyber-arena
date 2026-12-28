import test from 'node:test';
import assert from 'node:assert/strict';
import {createAuction,getAuctionView,auctionAction,npcAuctionAction} from '../src/auction.mjs';
import {resolveTrade} from '../src/trade.mjs';
import {database} from '../src/data.mjs';

const card=(i,more={})=>({n:'P'+i,canonicalId:'p'+i,valueScore:.5+(i%19)*.5,pos:[i%5],r:[75+i%20,85,85,75],d:[80,82,83,80],pass:83,handle:85,reb:80,stam:92,...more});
const pool=Array.from({length:80},(_,i)=>card(i));
function action(s,type,fields={}){
 return auctionAction(s,{type,revision:getAuctionView(s).auction.revision,...fields});
}
function rejectsWithoutMutation(s,fn){
 const before=JSON.stringify(s);assert.throws(fn);assert.equal(JSON.stringify(s),before);
}
test('auction nomination, bid, pass, cyclic turn, settlement and paid price',()=>{
 const s=createAuction({pool,teamCount:3,rosterSize:5,budget:10});
 let v=getAuctionView(s);
 assert.equal(v.currentTeam,0);assert.equal(v.auction.stage,'nominate');assert.equal(v.auction.minBid,.5);
 v=action(s,'nominate',{playerId:'P8',team:0});
 assert.equal(v.currentTeam,1);assert.equal(v.auction.leader,0);assert.equal(v.auction.bid,.5);
 assert.deepEqual(v.available.map(p=>p.n),['P8']);
 v=action(s,'bid',{amount:1.5,playerId:'P8',team:1});
 assert.equal(v.auction.leader,1);assert.equal(v.currentTeam,2);
 v=action(s,'pass',{team:2});assert.equal(v.currentTeam,0);assert.deepEqual(v.auction.passed,[2]);
 v=action(s,'bid',{amount:2});assert.equal(v.currentTeam,1);
 v=action(s,'pass');
 assert.deepEqual(v.teams,[['P8'],[],[]]);
 assert.equal(v.currentTeam,1);assert.equal(v.auction.stage,'nominate');
 assert.equal(v.auctionPrices.P8,2);assert.deepEqual(v.remainingBudgets,[8,10,10]);
 assert.ok(!v.remainingPool.some(p=>p.n==='P8'));
 assert.equal(v.cursor,1);
});
test('auction rejects stale actors, wrong lot, invalid bid, pass re-entry, duplicate and overspending atomically',()=>{
 const s=createAuction({pool,teamCount:3,rosterSize:5,budget:4});
 rejectsWithoutMutation(s,()=>auctionAction(s,{type:'nominate',playerId:'P0'}));
 rejectsWithoutMutation(s,()=>action(s,'pass'));
 rejectsWithoutMutation(s,()=>action(s,'nominate',{playerId:'missing'}));
 rejectsWithoutMutation(s,()=>action(s,'nominate',{playerId:'P0',team:2}));
 rejectsWithoutMutation(s,()=>action(s,'nominate',{playerId:'P0',amount:1}));
 action(s,'nominate',{playerId:'P0'});
 const v=getAuctionView(s);assert.equal(v.auction.maxBid,2);
 for(const amount of [.5,.75,0,-.5,2.5,NaN,Infinity])rejectsWithoutMutation(s,()=>action(s,'bid',{amount}));
 rejectsWithoutMutation(s,()=>action(s,'bid',{amount:1,playerId:'P1'}));
 rejectsWithoutMutation(s,()=>auctionAction(s,{type:'pass',revision:0}));
 rejectsWithoutMutation(s,()=>action(s,'pass',{amount:1}));
 action(s,'pass',{team:1});assert.equal(getAuctionView(s).currentTeam,2);
 rejectsWithoutMutation(s,()=>action(s,'bid',{team:1,amount:1}));
 // Highest legal bid automatically eliminates every remaining potential raiser.
 const settled=action(s,'bid',{amount:2,team:2});
 assert.deepEqual(settled.teams,[[],[],['P0']]);assert.equal(settled.remainingBudgets[2],2);
 rejectsWithoutMutation(s,()=>action(s,'nominate',{playerId:'P0'}));
});
test('auction minimum budgets automatically fill all slots and skip full clubs',()=>{
 const s=createAuction({pool,teamCount:4,rosterSize:5,budget:2.5});
 let count=0;
 while(!getAuctionView(s).complete){
  const v=getAuctionView(s);assert.equal(v.auction.stage,'nominate');assert.equal(v.auction.maxBid,.5);
  action(s,'nominate',{playerId:v.available[0].n});count++;
 }
 const end=getAuctionView(s);assert.equal(count,20);assert.deepEqual(end.remainingBudgets,[0,0,0,0]);
 assert.equal(end.currentTeam,null);assert.deepEqual(end.available,[]);
 assert.ok(end.teams.every(t=>t.length===5));
 rejectsWithoutMutation(s,()=>action(s,'nominate',{playerId:'P79'}));
 assert.throws(()=>createAuction({pool,rosterSize:5,budget:2}));
 assert.throws(()=>createAuction({pool,rosterSize:5,budget:2.75}));
 assert.throws(()=>createAuction({pool,teamCount:5,rosterSize:5,budget:10}));
 assert.throws(()=>createAuction({pool,teamCount:2,rosterSize:4,budget:10}));
});
test('auction reserves minimum budget and canonical identities across sold season variants',()=>{
 const aliases=[...pool.slice(0,10),card(100,{canonicalId:'P0'})];
 const s=createAuction({pool:aliases,rosterSize:5,budget:2.5});
 const first=action(s,'nominate',{playerId:'P100'});
 assert.ok(!first.remainingPool.some(p=>p.n==='P0'||p.n==='P100'));
 rejectsWithoutMutation(s,()=>action(s,'nominate',{playerId:'P0'}));
 assert.throws(()=>createAuction({pool:[...pool.slice(0,9),card(100,{canonicalId:'p0'})],rosterSize:5,budget:4}));
 assert.throws(()=>createAuction({pool:[...pool,card(0)],rosterSize:5,budget:4}));
});
test('auction NPC deterministic complete drafts all team counts and difficulty levels on real database',()=>{
 for(let teamCount=2;teamCount<=4;teamCount++){
  const s=createAuction({pool:database.players,teamCount,rosterSize:12,budget:[40,30,35,42].slice(0,teamCount)});
  const records=[];let i=0;
  while(!getAuctionView(s).complete){
   const v=getAuctionView(s),difficulties=['easy','normal','hard'],styles=['space','post','balanced'];
   const a=npcAuctionAction(s,difficulties[v.currentTeam%3],styles[v.currentTeam%3]);
   assert.deepEqual(a,npcAuctionAction(s,difficulties[v.currentTeam%3],styles[v.currentTeam%3]));
   const n=auctionAction(s,a);records.push(a);i++;
   assert.ok(i<4000);
   for(let t=0;t<teamCount;t++)assert.ok(n.remainingBudgets[t]+1e-9>=.5*(12-n.teams[t].length));
  }
  const v=getAuctionView(s);assert.equal(v.teams.flat().length,teamCount*12);
  assert.equal(new Set(v.teams.flat().map(id=>database.players[id].canonicalId)).size,teamCount*12);
  assert.equal(Object.keys(v.auctionPrices).length,teamCount*12);
  for(let t=0;t<teamCount;t++)assert.equal(v.teams[t].reduce((n,id)=>n+v.auctionPrices[id],0)+v.remainingBudgets[t],s.budgets[t]);
  const resumed=JSON.parse(JSON.stringify(s));assert.deepEqual(getAuctionView(resumed),v);
  assert.equal(npcAuctionAction(s),null);
 }
});
const tradePool=Array.from({length:12},(_,i)=>card(i,{valueScore:i===0?2:i===5?5:1,basketballCountry:i===5?'FRA':'USA'}));
const teams=[['P0','P1','P2','P3','P4'],['P5','P6','P7','P8','P9']];
const trade={teams,from:0,to:1,offerId:'P0',requestId:'P5',pool:tradePool};
test('agreed one-for-one trade preserves order, ownership, budgets and original state',()=>{
 const original=JSON.stringify(trade);
 const result=resolveTrade({...trade,budgets:[10,11]});
 assert.deepEqual(result.teams,[['P5','P1','P2','P3','P4'],['P0','P6','P7','P8','P9']]);
 assert.deepEqual(result.remainingBudgets,[1,5]);assert.equal(JSON.stringify(trade),original);
 assert.deepEqual(resolveTrade(trade).remainingBudgets,[null,null]);
 assert.deepEqual(resolveTrade({...trade,budgets:[null,6]}).remainingBudgets,[null,0]);
});
test('trade rejects unacceptable budget, identity, team, ownership and eligibility without mutation',()=>{
 const original=JSON.stringify(trade);
 assert.throws(()=>resolveTrade({...trade,budgets:[8.5,11]}));
 assert.throws(()=>resolveTrade({...trade,budgets:[10.25,11]}));
 assert.throws(()=>resolveTrade({...trade,to:0}));
 assert.throws(()=>resolveTrade({...trade,offerId:'P5'}));
 assert.throws(()=>resolveTrade({...trade,requestId:'P10'}));
 assert.throws(()=>resolveTrade({...trade,eligibility:(team,p)=>team!==0||p.basketballCountry==='USA'}));
 const aliasPool=tradePool.map(p=>p.n==='P5'?{...p,canonicalId:'P0'}:p);
 assert.throws(()=>resolveTrade({...trade,pool:aliasPool}));
 // A callback cannot mutate original cards or candidate roster through arguments.
 const result=resolveTrade({...trade,eligibility:(team,p,ids)=>{p.n='malicious';ids.pop();return true;}});
 assert.equal(result.teams[0].length,5);assert.equal(JSON.stringify(trade),original);
});
