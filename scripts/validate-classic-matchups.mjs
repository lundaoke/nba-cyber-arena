/** Fixed-seed paired historical matchup smoke/balance diagnostic. No ratings are changed. */
import {historicalDuelRosters,historicalMatchups} from '../src/expedition.mjs';
import {createExpeditionCoach} from '../src/expedition-coaches.mjs';
import {modeNpcCoach} from '../src/mode-coaches.mjs';
import {playGame} from '../src/simulate.mjs';
const seeds=[104,203,397,704,909,1205];
for(const m of historicalMatchups()){
 const {teams}=historicalDuelRosters(m.ids);let wins=[0,0],scores=[];
 for(const seed of seeds){
  const game=await playGame({teams,seed,coaches:m.coaches.map(id=>id?createExpeditionCoach(id):modeNpcCoach('hard','balanced'))});
  wins[game.winner]++;scores.push(game.score);
 }
 console.log(m.id,wins,JSON.stringify(scores));
}
