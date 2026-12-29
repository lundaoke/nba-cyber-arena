import test from 'node:test';
import assert from 'node:assert/strict';
import {observe,aggregate} from '../scripts/diagnose-creation.mjs';

function sample(){
 const h=(events,starter='a')=>({team:0,lineup:[[starter,'b','c','d','e']],events:events.map(e=>({team:0,...e}))});
 return {
  stats:[[{n:'a',pts:2,fga:1,fgm:1,ast:1,to:0},{n:'b',pts:4,fga:2,fgm:1,ast:0,to:0},
    {n:'c',pts:3,fga:1,fgm:1,ast:0,to:0}]],
  possessions:[3],seconds:[[50,60,60]],score:[9],teamTurnovers:[0],
  history:[
   h([{event:'catch',from:'c',p:'a',tick:1},{event:'pass',p:'a',to:'b',tick:2},
    {event:'catch',from:'a',p:'b',tick:5},{event:'release',p:'b',tick:25},
    {event:'shot',p:'b',points:3,made:true,assist:'a',contest:'空位'}]),
   h([{event:'catch',from:'a',p:'b',tick:40},{event:'drive',p:'b'},
    {event:'release',p:'b',tick:55},{event:'shot',p:'b',points:0,made:false},
    {event:'orb',p:'a'},{event:'release',p:'a',tick:62},
    {event:'shot',p:'a',points:2,made:true}]),
   h([{event:'catch',from:'a',p:'b',tick:80},{event:'release',p:'b',tick:81},
    {event:'shot',p:'b',points:0,foul:true,made:false},
    {event:'sub',from:'a',to:'f'},{event:'ft',p:'b',points:1},{event:'ft',p:'b',points:0},
    {event:'orb',p:'c'},{event:'release',p:'c',tick:95},{event:'shot',p:'c',points:3,made:true}])
  ]
 };
}

test('creation audit follows the last catch, releases, rebounds, substitutions and official FGA',()=>{
 const row=observe(sample(),'a');
 assert.deepEqual([row.on,row.onPoints,row.onFga],[3,5,3]);
 assert.deepEqual([row.catches,row.createdFga,row.catchFga,row.catchMakes],[4,2,2,1]);
 assert.deepEqual([row.quickFga,row.quickMakes,row.quickOpen,row.assists],[1,1,1,1]);
 const bad=sample();bad.history[0].events.at(-1).assist='c';
 assert.throws(()=>observe(bad,'a'),assert.AssertionError);
});

test('opportunity rates are pooled while shot dispersion and top-scoring tails use individual games',()=>{
 const a=observe(sample(),'a');
 const b={...a,playerFga:3,on:6,top:60};
 const group=aggregate([a,b]);
 assert.equal(group.player.fgaSD,1);
 assert.equal(group.player.fga100,400/9);
 assert.ok(Math.abs(group.player.fga100SD-25/3)<1e-9);
 assert.deepEqual([group.top40,group.top50,group.topP90],[2,1,60]);
});
