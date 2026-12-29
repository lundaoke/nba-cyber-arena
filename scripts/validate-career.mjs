// Controlled 2007 first Finals: hold development and game plan fixed, change only seeds.
import assert from 'node:assert/strict';
import {parseArgs} from 'node:util';
import {careerDeck} from '../src/career-deck.mjs';
import {newCareer,careerAction} from '../src/career-season.mjs';
import {applyGrowth,growthOptions} from '../src/career-growth.mjs';
import {database} from '../src/data.mjs';
const {values}=parseArgs({options:{n:{type:'string'},start:{type:'string'},style:{type:'string'},training:{type:'string'}}});
const training=values.training??'shooting';
assert.ok(['shooting','balanced','rest','season'].includes(training));
const n=Number(values.n??48),start=Number(values.start??1),style=values.style??'create';
assert.ok(Number.isSafeInteger(n)&&n>0&&Number.isSafeInteger(start)&&start>=1);
const deck=careerDeck(database.players),rows=[];
const play=(s,id)=>careerAction(s,{revision:s.revision,id},deck);
for(let k=start;k<start+n;k++){
 let s=newCareer(Math.imul(k,0x9e3779b9)>>>0);
 s=await play(s,'CLE-2004-stable');
 // Controlled Finals fixture, conditional on qualifying. No simulated
 // standings or invented regular-season stats. Same choices for each seed.
 for(let year=2004;year<=2007;year++){
  s=await play(s,'team');
  for(const id of ({shooting:['mid','three','rim'],balanced:['coach','conditioning'],rest:[],
    season:['coach','commercial','rim','three','mid','conditioning','defense','post','recover','rest','mid']})[training])
    if(growthOptions(s.growth,year).some(o=>o.id===id&&!o.disabled))applyGrowth(s.growth,year,id);
  if(year===2007)break;
  s.phase='recap';
  s=await play(s,'next');
 }
 s.opponent='SAS';s.series=[0,0];s.phase='match';
 s.regular={played:10,rank:1,wins:null,losses:null,playedGames:[]};
 s.bracket={round:3,rounds:[[],[],[],[{teams:['CLE','SAS'],wins:[0,0],winner:null,games:[]}]],champion:null};
 while(s.phase!=='recap')s=await play(s,s.phase==='training'?'ready':style);
 assert.equal(s.titles===1,s.flags.earlyTitle===true);
 rows.push({seed:s.seed,won:s.titles>0,series:s.series,pts:s.games.reduce((n,g)=>n+g.pts,0)/s.games.length,
  diff:s.games.reduce((v,g)=>v+g.score[0]-g.score[1],0)});
}
const won=rows.filter(r=>r.won).length,games=rows.reduce((x,r)=>x+r.series[0]+r.series[1],0);
console.log(JSON.stringify({style,training,start,n,won,share:won/n,games,gameShare:rows.reduce((a,x)=>a+x.series[0],0)/games,
 margin:rows.reduce((x,r)=>x+r.diff,0)/games,rows},null,2));
