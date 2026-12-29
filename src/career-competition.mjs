import {playGame} from './simulate.mjs';
export const roundNames=['首轮','分区半决赛','分区决赛','总决赛'];
const current=s=>s.bracket.rounds.at(-1).find(p=>p.teams.includes(s.club));
const check=ok=>{if(!ok)throw Error('赛程与比赛记录不一致')};
function draw(s){
 let x=s.leagueRandom;x^=x<<13;x^=x>>>17;x^=x<<5;
 s.leagueRandom=x>>>0;return s.leagueRandom;
}
// Ten distinct opponents per club, including 29-team seasons.
export function schedule(s,league,rivals){
 s.leagueRandom=(s.seed^Math.imul(s.yearEnd,0x9e3779b9))>>>0||1;
 const clubs=[...league.east,...league.west].filter(c=>c!==s.club);
 for(let i=clubs.length-1;i>0;i--){
  const j=draw(s)%(i+1);[clubs[i],clubs[j]]=[clubs[j],clubs[i]];
 }
 let slot=0;
 for(const rival of rivals){
  const i=clubs.indexOf(rival);
  if(i<0||draw(s)/4294967296>=.8)continue;
  [clubs[slot],clubs[i]]=[clubs[i],clubs[slot]];slot++;
 }
 clubs.unshift(s.club);
 const fixtures=Array.from({length:10},()=>[]),games=[];
 for(let offset=1;offset<=5;offset++)for(let i=0;i<clubs.length;i++){
  const pair=[clubs[i],clubs[(i+offset)%clubs.length]];
  if(pair.includes(s.club))games.push(pair.find(x=>x!==s.club));
  else fixtures[(offset-1)*2+(i%2)].push(pair);
 }
 check(games.length===10&&new Set(games).size===10);
 s.regular={played:0,wins:0,losses:0,games,fixtures,
  table:Object.fromEntries(clubs.map(k=>[k,{wins:0,losses:0,diff:0,draw:draw(s)}])),
  playedGames:[],scores:[],rank:null};
 s.opponent=games[0];s.bracket=null;s.series=null;
}
function credit(r,teams,score){
 const [a,b]=teams.map(c=>r.table[c]);
 const x=score[0]-score[1];check(x!==0);
 a.diff+=x;b.diff-=x;
 if(x>0){a.wins++;b.losses++}else{a.losses++;b.wins++}
 r.scores.push({teams,score});
}
export function standings(s,codes){
 const table=s.regular.table;
 return [...codes].sort((a,b)=>table[b].wins-table[a].wins||
  table[b].diff-table[a].diff||table[a].draw-table[b].draw||a.localeCompare(b));
}
async function background(s,league,teams){
 check(!teams.includes(s.club));
 const result=await playGame({teams:teams.map(code=>league.teams[code]),seed:draw(s),
   simulation:'classic',keepHistory:false});
 return result.score;
}
function series(a,b){return {teams:[a,b],wins:[0,0],games:[],winner:null}}
function game(pair,score){
 check(!pair.winner&&score[0]!==score[1]);
 const side=score[0]>score[1]?0:1;
 pair.games.push(score);
 if(++pair.wins[side]===4)pair.winner=pair.teams[side];
}
function startPlayoffs(s,league){
 const qualified=[];
 for(const conf of [league.east,league.west]){
  const rank=standings(s,conf);
  if(rank.includes(s.club))s.regular.rank=rank.indexOf(s.club)+1;
  for(const [a,b] of [[0,7],[3,4],[1,6],[2,5]])qualified.push(series(rank[a],rank[b]));
 }
 s.bracket={round:0,rounds:[qualified],champion:null,eliminated:null};
}
async function progress(s,league){
 const b=s.bracket;
 while(!b.champion){
  const pairs=b.rounds.at(-1),own=current(s);
  const limit=own&&!own.winner?own.games.length:7;
  for(const pair of pairs)if(pair!==own){
   while(!pair.winner&&pair.games.length<limit)game(pair,await background(s,league,pair.teams));
  }
  if(own&&!own.winner){
   s.series=own.teams[0]===s.club?[...own.wins]:[...own.wins].reverse();
   s.opponent=own.teams.find(t=>t!==s.club);
   return false;
  }
  if(own&&own.winner!==s.club)b.eliminated=b.round;
  check(pairs.every(p=>p.winner));
  if(pairs.length===1){b.champion=pairs[0].winner;return true}
  const next=[];
  for(let i=0;i<pairs.length;i+=2)next.push(series(pairs[i].winner,pairs[i+1].winner));
  b.round++;b.rounds.push(next);
 }
 return true;
}
export async function processResult(s,league,match){
 const r=s.regular;
 if(!s.bracket){
  check(r.games[r.played]===s.opponent);
  credit(r,[s.club,s.opponent],match.score);
  for(const teams of r.fixtures[r.played])credit(r,teams,await background(s,league,teams));
  r.playedGames.push(match);r.played++;r.wins+=Number(match.won);r.losses=r.played-r.wins;
  if(r.played<10){s.opponent=r.games[r.played];return false}
  check(Object.values(r.table).every(t=>t.wins+t.losses===10));
  startPlayoffs(s,league);
 }else{
  const pair=current(s);check(pair&&!pair.winner&&pair.teams.includes(s.opponent));
  game(pair,pair.teams[0]===s.club?[...match.score]:[...match.score].reverse());
  s.series=pair.teams[0]===s.club?[...pair.wins]:[...pair.wins].reverse();
 }
 return progress(s,league);
}
