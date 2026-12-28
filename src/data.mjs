import { readFileSync } from 'node:fs';
const json = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
export const database = json('../data/players.json');
export const configurations = json('../data/rosters.json');
export const seeds = json('../data/seeds.json');
export function loadRosters(key='original10') {
  const names = configurations[key];
  if (!Array.isArray(names)) throw Error('Unknown roster configuration: '+key);
  const flat = names.flat();
  if (new Set(flat).size !== flat.length) throw Error('Duplicate player');
  return names.map(team => team.map(n=>{
    const p=database.players[n]; if(!p)throw Error('Unknown player '+n);
    return structuredClone(p);
  }));
}
