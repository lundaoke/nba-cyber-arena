import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveConquest,resolveExpansion} from '../src/conquest.mjs';
import {database,loadRosters} from '../src/data.mjs';
const pool=database.players,teams=loadRosters().map(t=>t.map(p=>p.n)),all=Object.keys(pool).filter(x=>!teams.flat().includes(x));
test('winner steals, loser refills, no duplicates or original mutation',()=>{
 const before=structuredClone(teams);
 const out=resolveConquest({teams,winner:0,loser:1,stealId:teams[1][0],releaseId:teams[0][0],refillId:all[0],pool});
 assert.equal(out.teams[0][0],teams[1][0]);assert.ok(out.teams[1].includes(all[0]));assert.equal(new Set(out.teams.flat()).size,20);assert.deepEqual(teams,before);
 assert.throws(()=>resolveConquest({teams,winner:0,loser:1,stealId:teams[1][0],releaseId:teams[0][0],refillId:teams[0][1],pool}));
});
test('third team expansion: protect, free nine, steal each, victims refill first',()=>{
 const protectedByTeam=teams.map(t=>t.slice(0,3)),freePicks=all.slice(0,9),steals=[{from:0,playerId:teams[0][3]},{from:1,playerId:teams[1][3]}],refills=[{team:0,playerId:all[9]},{team:1,playerId:all[10]}];
 assert.throws(()=>resolveExpansion({teams,pool,protectedByTeam,freePicks,steals,refills,rosterSize:10})); // 11 would exceed the configured roster cap.
 const good=resolveExpansion({teams,pool,protectedByTeam,freePicks:all.slice(0,7),steals,refills:[{team:0,playerId:all[7]},{team:1,playerId:all[8]},{team:2,playerId:all[9]}],rosterSize:10});
 assert.deepEqual(good.refillOrder,[0,1,2]);assert.ok(good.teams.every(t=>t.length===10));assert.equal(new Set(good.teams.flat()).size,30);
 assert.throws(()=>resolveExpansion({teams,pool,protectedByTeam,freePicks:all.slice(0,7),steals:[{from:0,playerId:teams[0][0]}],refills:[],rosterSize:10}));
});
