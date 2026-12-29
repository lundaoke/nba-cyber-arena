import assert from 'node:assert/strict';
import {newCareer,careerAction,careerView} from '../src/career-season.mjs';
import {careerDeck} from '../src/career-deck.mjs';
import {database} from '../src/data.mjs';
const deck=careerDeck(database.players),seed=Number(process.argv[2]??42);
let s=newCareer(seed),actions=0,leagueGames=0;
while(s.phase!=='retired'){
 if(++actions>2200)throw Error('Career did not terminate');
 const v=careerView(s,deck),allowed=v.options.filter(x=>!x.disabled).map(x=>x.id);
 let id;
 if(v.phase==='contract'){
  const desired=v.yearEnd>=2019?'LAL':v.yearEnd>=2011&&v.yearEnd<2015?'MIA':'CLE';
  id=allowed.find(x=>x===desired+'-'+v.yearEnd+'-stable')??allowed[0];
 }else if(v.phase==='event')id='team';
 else if(v.phase==='training'){
  const pool=['coach','commercial','rim','three','conditioning','defense','recover','post','mid','rest'];
  const k=s.games.length%pool.length;
  id=[...pool.slice(k),...pool.slice(0,k)].find(x=>allowed.includes(x))??'ready';
 }else if(v.phase==='match')id=['create','score','defend','conserve'][s.games.length%4];
 else{
  assert.equal(s.regular.played,10);
  assert.ok(s.bracket.champion);
  const series=s.bracket.rounds.flat();
  assert.equal(series.length,15);
  assert.ok(series.every(pair=>Math.max(...pair.wins)===4&&pair.games.length>=4&&pair.games.length<=7));
  leagueGames+=s.regular.scores.length+series.reduce((x,p)=>x+p.games.length,0);
  id='next';
 }
 assert.ok(allowed.includes(id),id);
 s=await careerAction(s,{revision:v.revision,id},deck);
 if(s.phase==='recap'){
  console.error(s.yearEnd,s.club,s.regular.wins,s.history.at(-1).ending);
  s=JSON.parse(JSON.stringify(s));
 }
}
assert.equal(s.history.length,23);
assert.equal(s.history.filter(x=>x.champion).length,s.titles);
assert.ok(s.history.flatMap(h=>h.games).every(g=>g.startEnergy===100));
console.log(JSON.stringify({seed,actions,leagueGames,games:s.history.reduce((n,x)=>n+x.games.length,0),
 titles:s.titles,earlyTitle:!!s.flags.earlyTitle,seasons:s.history.map(({yearEnd,team,wins,losses,rank,pts,reb,ast,ending,championName})=>
 ({yearEnd,team,wins,losses,rank,pts,reb,ast,ending,championName}))},null,2));
