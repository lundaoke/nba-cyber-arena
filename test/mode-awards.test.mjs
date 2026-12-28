import test from 'node:test';import assert from 'node:assert/strict';
import {gameMvp,campaignMvp,openingEnergy} from '../src/mode-awards.mjs';
const stat=(n,pts,other={})=>({n,pts,fgm:Math.floor(pts/2),fga:Math.floor(pts/2)+4,orb:1,drb:4,ast:3,stl:1,blk:0,to:2,pf:2,...other});
const team=[{id:'A',name:'甲',canonicalId:'a'},{id:'B',name:'乙',canonicalId:'b'}],opp=[{id:'C',name:'丙',canonicalId:'c'}];
function match(minutes=40,points=30){return {teams:[team,opp],result:{winner:0,stats:[[stat('A',points),stat('B',16)],[stat('C',20)]],seconds:[[minutes*60,12*60],[35*60]]}}}
test('MVP selects best eligible winning player even against a higher-scoring loser',()=>{
 assert.equal(gameMvp(match()).id,'A');const m=match();m.result.stats[1][0]=stat('C',50,{ast:12,drb:14});assert.equal(gameMvp(m).id,'A');m.result.winner=1;assert.equal(gameMvp(m).id,'C');assert.equal(gameMvp(m).assists,12);assert.equal(gameMvp(m).rebounds,15);assert.equal(gameMvp(m).fga,29);assert.equal(campaignMvp([match(),match()]).id,'A');
});
test('three-game recent playing time and rest determine energy; rotation and clones use same person identity',()=>{
 const p={id:'clone-of-a',canonicalId:'a'};
 assert.equal(openingEnergy([],p),100);assert.equal(openingEnergy([match(),match(),match()],p),70);
 assert.ok(openingEnergy([match(),match(),match(0)],p)>openingEnergy([match(),match(),match()],p));
 assert.equal(openingEnergy([match(),match(),match()],p,0,15),85);assert.equal(openingEnergy([match(),match(),match()],{id:'new'}),100);
});
