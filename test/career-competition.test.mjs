import {test} from 'node:test';
import assert from 'node:assert/strict';
import {database} from '../src/data.mjs';
import {careerDeck} from '../src/career-deck.mjs';
import {seasonLeague} from '../src/career-league.mjs';
import {schedule,processResult,standings,roundNames} from '../src/career-competition.mjs';
import {newCareer,careerAction,careerView,careerFilm} from '../src/career-season.mjs';

const deck=careerDeck(database.players);
const saved=value=>JSON.parse(JSON.stringify(value));
const choose=(s,id,film)=>careerAction(s,{id,revision:s.revision},deck,film);

function checkOpponents(league,pairs){
 const opponents=new Map([...league.east,...league.west].map(code=>[code,new Set()]));
 assert.equal(pairs.length,opponents.size*5);
 for(const [a,b] of pairs){
  assert.notEqual(a,b);
  assert.ok(opponents.has(a)&&opponents.has(b));
  assert.ok(!opponents.get(a).has(b),'duplicate '+a+' / '+b);
  opponents.get(a).add(b);opponents.get(b).add(a);
 }
 for(const [code,list] of opponents)assert.equal(list.size,10,code);
}

test('each reachable club has ten distinct games and so does every background team',()=>{
 for(const [year,rivals] of Object.entries(deck.rivals)){
  const yearEnd=Number(year),seed=72;
  const league=seasonLeague(deck,yearEnd,seed);
  assert.equal(league.east.length+league.west.length,yearEnd===2004?29:30);
  for(const [club,preferred] of Object.entries(rivals)){
   const s={club,yearEnd,seed};
   schedule(s,league,preferred);
   const {games,fixtures}=s.regular;
   assert.equal(games.length,10);
   assert.equal(s.opponent,games[0]);
   checkOpponents(league,[...games.map(c=>[club,c]),...fixtures.flat()]);
   const copy={club,yearEnd,seed};
   schedule(copy,league,preferred);
   assert.deepEqual(copy,s);
  }
 }
});

function checkSeason(s,league){
 const {regular:r,bracket:b}=s;
 assert.equal(r.played,10);
 assert.equal(r.playedGames.length,10);
 assert.equal(r.wins,r.playedGames.filter(g=>g.won).length);
 assert.equal(r.losses,10-r.wins);
 checkOpponents(league,r.scores.map(g=>g.teams));
 const table=Object.fromEntries([...league.east,...league.west].map(c=>[c,{wins:0,losses:0,diff:0}]));
 for(const {teams:[a,b],score:[x,y]} of r.scores){
  assert.notEqual(x,y);
  table[x>y?a:b].wins++;table[x>y?b:a].losses++;
  table[a].diff+=x-y;table[b].diff+=y-x;
 }
 for(const [code,expected] of Object.entries(table)){
  const {wins,losses,diff}=r.table[code];
  assert.deepEqual({wins,losses,diff},expected,code);
 }
 assert.equal(table[s.club].wins,r.wins);
 const first=[];
 for(const codes of [league.east,league.west]){
  const rank=standings(s,codes);
  if(codes.includes(s.club))assert.equal(r.rank,rank.indexOf(s.club)+1);
  for(const [a,b] of [[0,7],[3,4],[1,6],[2,5]])first.push([rank[a],rank[b]]);
 }
 assert.deepEqual(b.rounds.map(round=>round.length),[8,4,2,1]);
 assert.deepEqual(b.rounds[0].map(p=>p.teams),first);
 for(const [i,round] of b.rounds.entries()){
  if(i)assert.deepEqual(round.flatMap(p=>p.teams),b.rounds[i-1].map(p=>p.winner));
  for(const pair of round){
   const wins=[0,0];
   assert.ok(pair.games.length>=4&&pair.games.length<=7);
   for(const [x,y] of pair.games){
    assert.ok(!wins.includes(4),'series continued after a fourth win');
    assert.notEqual(x,y);
    wins[x>y?0:1]++;
   }
   assert.deepEqual(pair.wins,wins);
   assert.ok(wins.includes(4));
   assert.equal(pair.winner,pair.teams[wins.indexOf(4)]);
  }
 }
 assert.equal(b.champion,b.rounds[3][0].winner);
}

// Only the foreground scores in these two branches are diagnostic. All
// other clubs use their season rosters and play through the shared engine.
for(const qualify of [true,false]){
 test(qualify?'second-round elimination still resolves every series':'missing the playoffs still resolves all four rounds',async()=>{
  const s={club:'LAL',yearEnd:2020,seed:156};
  const league=seasonLeague(deck,s.yearEnd,s.seed);
  schedule(s,league,deck.rivals[s.yearEnd][s.club]);
  const play=won=>processResult(s,league,{won,score:won?[101,96]:[97,100]});
  for(let i=0;i<10;i++){
   assert.equal(s.opponent,s.regular.games[i]);
   assert.equal(await play(qualify),!qualify&&i===9);
  }
  if(qualify){
   assert.ok(s.regular.rank<=8);
   assert.deepEqual(s.series,[0,0]);
   for(const won of [false,true,false,true,false,true,true])assert.equal(await play(won),false);
   assert.equal(s.bracket.round,1);
   assert.deepEqual(s.series,[0,0]);
   for(let i=1;i<=4;i++){
    assert.equal(await play(false),i===4);
    assert.deepEqual(s.series,[0,i]);
   }
   assert.equal(s.bracket.eliminated,1);
   assert.ok(!s.bracket.rounds[2].some(pair=>pair.teams.includes(s.club)));
  }else{
   assert.ok(s.regular.rank>8);
   assert.equal(s.series,null);
   assert.ok(!s.bracket.rounds[0].some(pair=>pair.teams.includes(s.club)));
  }
  checkSeason(s,league);
 });
}

test('a real rookie season preserves training, films, standings and a single recap across saves',async()=>{
 let s=await choose(newCareer(347),'CLE-2004-short');
 s=await choose(s,'team');
 const league=seasonLeague(deck,s.yearEnd,s.seed);
 const {budget,contract,skills:{mid}}=s.growth;
 let film;
 while(s.phase!=='recap'){
  assert.equal(s.phase,'training');
  assert.equal(s.actionsLeft,1);
  const index=s.games.length;
  assert.ok(index<10+4*7);
  s=await choose(s,index===4?'mid':'ready');
  assert.equal(s.phase,'match');
  assert.equal(s.actionsLeft,0);
  if(index===4){
   assert.ok(s.growth.skills.mid>mid&&s.growth.budget<budget);
   const checkpoint=saved(s);
   s=await choose(s,'create',input=>{film=saved(input)});
   assert.equal(film.teams[0].find(p=>p.n==='LeBron').r[1],s.growth.skills.mid);
   assert.deepEqual(await choose(checkpoint,'create'),s);
  }else s=await choose(s,'score');
  assert.equal(s.games.length,index+1);
  assert.equal(s.last.startEnergy,100);
  assert.equal(s.last.won,s.last.score[0]>s.last.score[1]);
  assert.equal(s.regular.played,Math.min(index+1,10));
 }
 checkSeason(s,league);
 const view=careerView(saved(s),deck);
 assert.deepEqual(view.regular.standings.map(rows=>rows.length),[15,14]);
 assert.deepEqual(view.regular.playedGames,s.games.slice(0,10));
 assert.deepEqual(view.games.slice(0,10).map(g=>g.teams[1]),view.fixtures.map(code=>league.names[code]));
 const playoffGames=s.bracket.rounds.flatMap(round=>round.filter(p=>p.teams.includes(s.club))
  .flatMap(p=>p.games.map(score=>p.teams[0]===s.club?score:[...score].reverse())));
 assert.deepEqual(s.games.slice(10).map(g=>g.score),playoffGames);
 assert.equal(view.history.length,1);
 const [entry]=view.history;
 assert.deepEqual(entry.games,s.games);
 assert.deepEqual(entry.bracket,s.bracket);
 assert.equal(entry.championName,league.names[s.bracket.champion]);
 assert.equal(entry.champion,s.bracket.champion===s.club);
 assert.equal(view.titles,Number(entry.champion));
 assert.equal(entry.ending,entry.champion?'总冠军':entry.rank>8?'无缘季后赛':roundNames[s.bracket.eliminated]+'止步');
 for(const key of ['wins','losses','rank'])assert.equal(entry[key],s.regular[key]);
 for(const key of ['pts','reb','ast'])assert.equal(entry[key],s.games.slice(0,10).reduce((n,g)=>n+g[key],0)/10);
 assert.deepEqual(entry.skills,s.growth.skills);
 assert.equal(entry.salary,contract.annual);
 assert.equal(s.growth.cash,contract.annual);
 const next=await choose(saved(s),'next');
 assert.equal(next.yearEnd,2005);
 assert.equal(next.phase,'contract');
 assert.equal(next.growth.cash,s.growth.cash);
 assert.deepEqual(next.history,[entry]);
 assert.deepEqual(next.games,[]);
 assert.equal(next.bracket,null);
 assert.equal(next.regular,null);
 await assert.rejects(choose(next,'next'));
 const replay=await careerFilm(film);
 assert.equal(replay.seed,entry.games[4].seed);
 assert.deepEqual(film.score,entry.games[4].score);
 assert.ok(replay.history.length>0);
});
