import { readFileSync } from 'node:fs';
const json = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
export const database = json('../data/players.json');
export const configurations = json('../data/rosters.json');
export const seeds = json('../data/seeds.json');
function generator(seed) {
  if(!Number.isInteger(seed)||seed<1||seed>0xffffffff)throw Error('Example draft seed must be nonzero uint32');
  let state=seed>>>0;
  return ()=>{state^=state<<13;state^=state>>>17;state^=state<<5;state>>>=0;return state/4294967296};
}
const compareID=(a,b)=>a.n<b.n?-1:a.n>b.n?1:0;
/** Generic reproducible demo lineups: no persisted team assignments. Pick
 * each position in turn from a seeded band of highly valued candidates.
 * Snake order balances access to the preferred band; reserve picks repeat
 * position order. This routine is for demo and validation, not the user draft.
 */
export function generateExampleRosters({pool=database.players,teamCount=2,rosterSize=10,draftSeed,candidateSpan=12}={}){
  if(!Number.isInteger(teamCount)||teamCount<2||teamCount>4||!Number.isInteger(rosterSize)||rosterSize<5||rosterSize>12)throw Error('Invalid example roster dimensions');
  if(!Number.isInteger(candidateSpan)||candidateSpan<1)throw Error('Invalid example candidate span');
  const rand=generator(draftSeed),left=Object.values(pool).map(p=>structuredClone(p)).sort((a,b)=>(b.valueScore??0)-(a.valueScore??0)||compareID(a,b));
  if(new Set(left.map(p=>p.n)).size!==left.length||left.length<teamCount*rosterSize)throw Error('Invalid or insufficient example pool');
  const teams=Array.from({length:teamCount},()=>[]);
  for(let round=0;round<rosterSize;round++){
    const order=Array.from({length:teamCount},(_,i)=>round%2?teamCount-1-i:i),position=round%5;
    for(const team of order){
      const positional=left.filter(p=>p.pos?.includes(position));
      const candidates=(positional.length?positional:left).slice(0,candidateSpan);
      const p=candidates[Math.floor(rand()*candidates.length)];
      teams[team].push(p);left.splice(left.indexOf(p),1);
    }
  }
  return teams;
}
export function loadRosters(key='example-duel') {
  const config=configurations[key];
  if(!config||typeof config!=='object'||Array.isArray(config))throw Error('Unknown roster configuration: '+key);
  return generateExampleRosters(config);
}
