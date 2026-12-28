import { loadRosters,seeds } from '../src/data.mjs';
import { createExternalCoach } from '../src/agent-coach.mjs';
import { playGame,summarize } from '../src/simulate.mjs';
import { fileURLToPath } from 'node:url';
const bridge=fileURLToPath(new URL('./coach-bridge-demo.mjs',import.meta.url));
const coaches=['team-1','team-2'].map(profile=>createExternalCoach({command:process.execPath,args:[bridge],profile}));
const game=await playGame({teams:loadRosters(),seed:seeds.exampleMatch,coaches});
console.log('Separate coach processes:',game.score.join('–'));console.table(summarize(game));
