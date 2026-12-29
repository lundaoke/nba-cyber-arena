import {careerRoster,careerRivals,careerClubNames} from './career-rosters.mjs';

// Only the season versions reachable in this career. No account or user
// data crosses the worker boundary.
export function careerDeck(pool){
 const deck={names:careerClubNames,teams:{},rivals:{}};
 for(let year=2004;year<=2026;year++){
  const clubs=['CLE',...(year>=2011?['MIA']:[]),...(year>=2019?['LAL']:[])];
  const rivals=deck.rivals[year]={},teams=deck.teams[year]={};
  for(const club of clubs){
   const candidates=careerRivals(year,club).filter(code=>code!==club);
   rivals[club]=[...new Set(candidates)];
   if(rivals[club].length<2)throw Error('Missing season opponent '+club+' '+year);
  }
  for(const code of new Set([...clubs,...Object.values(rivals).flat(),...(year===2007?['SAS']:[])])){
   const players=careerRoster(pool,code,year);
   teams[code]=players.map(p=>Object.fromEntries(['n','cn','canonicalId','signatureId','r','w','d','pos',
    'draw','pass','handle','reb','stam','recovery','ft','number','fictional','valueScore','yearEnd','yearStart',
    'profile','eraFixed','season'].filter(k=>p[k]!=null).map(k=>[k,p[k]])));
  }
 }
 return deck;
}
