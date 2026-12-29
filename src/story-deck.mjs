import {storyRosters,storyLineups} from './story-rosters.mjs';
import {storyRosters2026,storyLineups2026} from './story-rosters-2026.mjs';
import {storyRostersClassics,storyLineupsClassics} from './story-rosters-classics.mjs';

export function storyDeck(pool){
 const teams={...storyRosters(pool),...storyRosters2026(pool),...storyRostersClassics(pool)};
 const all={...storyLineups,...storyLineups2026,...storyLineupsClassics};
 return Object.fromEntries(Object.entries(teams).map(([code,cards])=>[code,{cards:cards.map(p=>({...p,eraFixed:true})),lineups:all[code]}]));
}
