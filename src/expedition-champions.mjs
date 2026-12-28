/** Championship stages: pure roster selection and identity-safe replacement.
 * Existing historical cards and replacement policy are provided by the caller. */
const CHAMPIONS = new Set(['celtics-1986','bulls-1996','lakers-2001','spurs-2014','warriors-2017','cavaliers-2016']);
const fail = message => { throw Object.assign(new Error(message),{status:409}); };
const version = player => typeof player==='string'?player:player?.n||player?.id;
const identity = player => typeof player==='string'?player:player?.canonicalId||version(player);
const valid = value => typeof value==='string'&&value.length>0;

/** Draw without replacement using the caller's seeded random stream. Known
 * championship teams only; Olympic, fantasy, 73-win runners-up never eligible. */
export function selectChampions(historicalTeams, excludedBossIds=[], random) {
 if(!Array.isArray(historicalTeams)||typeof random!=='function')fail('冠军挑战名单或随机源无效');
 const excluded=new Set(excludedBossIds);
 const candidates=[...new Set(historicalTeams.filter(t=>t&&CHAMPIONS.has(t.id)&&t.kind==='historical'&&!t.olympicDate&&!t.finalBoss).map(t=>t.id))]
  .filter(id=>!excluded.has(id)).sort();
 if(candidates.length<3)fail('可用且不重复的历届冠军队不足三支');
 return Array.from({length:3},()=>{
  const value=random();
  if(!Number.isFinite(value)||value<0||value>=1)fail('冠军挑战随机值超出范围');
  return candidates.splice(Math.floor(value*candidates.length),1)[0];
 });
}

/** Preserve the first legal copy of every original. Reserve ALL original
 * identities before selecting substitutions so an earlier replacement cannot
 * remove a later legitimate historical player. The injected callback owns
 * season/role matching; this module enforces the actual roster invariants. */
export function prepareChampionOpponent(stage,ownRoster,replaceOrdinary) {
 if(!stage||!Array.isArray(stage.players)||stage.players.length<5||stage.players.length>12||
   !valid(stage.season)||!Array.isArray(ownRoster)||typeof replaceOrdinary!=='function')fail('冠军挑战阵容或替换策略无效');
 if([...stage.players,...ownRoster].some(p=>!valid(identity(p))||!valid(version(p))))fail('冠军挑战球员身份缺失');
 const originalIds=new Set(stage.players.map(identity)),originalVersions=new Set(stage.players.map(version));
 const used=new Set(ownRoster.map(identity)),usedVersions=new Set(ownRoster.map(version));
 const players=[],replacements=[];
 for(const [slot,original] of stage.players.entries()){
  const oid=identity(original),vid=version(original);
  let selected=original;
  if(used.has(oid)||usedVersions.has(vid)){
   const unavailable=new Set([...originalIds,...used]);
   const response=replaceOrdinary(structuredClone(original),stage.season,unavailable,slot);
   selected=response?.player??response;
   const sid=identity(selected),svid=version(selected);
   if(!selected||typeof selected!=='object'||!valid(sid)||!valid(svid)||originalIds.has(sid)||used.has(sid)||
     originalVersions.has(svid)||usedVersions.has(svid))fail('冠军挑战无合法且不重复的替代球员');
   const reason=typeof response?.reason==='string'&&response.reason.trim()?response.reason:'身份冲突 · 相近球员补位';
   replacements.push({from:structuredClone(original),to:structuredClone(selected),reason});
  }
  used.add(identity(selected));usedVersions.add(version(selected));players.push(structuredClone(selected));
 }
 return {...structuredClone(stage),players,replacements};
}
