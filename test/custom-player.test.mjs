import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {database,generateExampleRosters} from '../src/data.mjs';
import {playGame} from '../src/simulate.mjs';
import {generateCustomPlayer,rollCustomTalent,customAbilityTotal,publicCustomPlayer,loadCustomPlayers,saveCustomPlayers,CUSTOM_PREFERENCE_KEYS} from '../src/custom-player.mjs';
const base={name:'Fictional Star',cn:'测试球员',nicknameZh:'小试验',nicknameEn:'Test Star',basketballCountry:'CHN',nationalities:['CHN'],season:'2025–26',positions:[0,1],appearance:{hairStyle:'curly',skinColor:'#aabbcc',jerseyColor:'#BADA55'}};
const anchors=Object.values(database.players).filter(p=>!p.custom&&Number.isFinite(p.valueScore)).sort((a,b)=>b.valueScore-a.valueScore).slice(0,20);
const keySet=new Set(anchors.map(p=>p.valueScore+':'+customAbilityTotal(p)));
const ratingFields=['r','d','pass','handle','reb','ft','stam','draw','w'];
const seed=0x12345678;
test('fixed seed reproduces shape, hidden budget, appearance, metadata and exact roll tier',()=>{
 const p=generateCustomPlayer({...base,preferences:{three:'focus',post:'weak'}},{seed});
 assert.deepEqual(p,generateCustomPlayer({...base,preferences:{post:'weak',three:'focus'}},{seed}));
 assert.ok(keySet.has(p.valueScore+':'+customAbilityTotal(p)));
 assert.deepEqual(rollCustomTalent({seed}),{tier:p.talentTier,valueScore:p.valueScore});
 assert.equal(p.w.reduce((s,x)=>s+x,0),100);assert.ok(p.w.every(x=>x>0));
 assert.equal(p.appearance.hairStyle,'curly');assert.equal(p.appearance.skinColor,'#AABBCC');assert.equal(p.yearEnd,2026);
 assert.equal(p.basketballCountry,'CHN');assert.deepEqual(p.pos,[0,1]);
 const collision=generateCustomPlayer({...base,preferences:{three:'focus',post:'weak'}},{seed,existingIds:[p.n]});
 assert.notEqual(collision.n,p.n);for(const key of ratingFields)assert.deepEqual(collision[key],p[key]);
 for(const key of ['seed','budget','anchor','referencePlayer'])assert.ok(!(key in p));
});
test('many independent seeds/preferences and positions conserve exact sampled total and vary actual ratings',()=>{
 let seen=new Set(),valueSet=new Set();
 for(let i=1;i<=120;i++){
  const seed=(i*0x9e3779b9)>>>0||1;
  const input={...base,positions:[i%5],preferences:Object.fromEntries(CUSTOM_PREFERENCE_KEYS.map((k,j)=>[k,['weak','balanced','focus'][(i+j)%3]]))};
  const p=generateCustomPlayer(input,{seed});
  seen.add(JSON.stringify(p.r));valueSet.add(p.valueScore);
  assert.ok(keySet.has(p.valueScore+':'+customAbilityTotal(p)));
  assert.ok([...p.r,...p.d,p.pass,p.handle,p.reb,p.stam,p.ft*100,p.draw].every(n=>Number.isFinite(n)&&n>=0&&n<=100));
  assert.equal(p.w.reduce((s,x)=>s+x,0),100);
 }
 assert.ok(seen.size>90);assert.ok(valueSet.size>=5);
});
test('single focus improves relative skill and all-focus/weak cannot increase total',()=>{
 for(let i=1;i<30;i++){
  const seed=(i*0x9e3779b9)>>>0||1;
  const balance=generateCustomPlayer({...base},{seed}),strong=generateCustomPlayer({...base,preferences:{three:'focus',post:'weak'}},{seed}),weak=generateCustomPlayer({...base,preferences:{three:'weak',post:'focus'}},{seed});
  assert.equal(customAbilityTotal(strong),customAbilityTotal(balance));assert.equal(customAbilityTotal(weak),customAbilityTotal(balance));
  assert.ok(strong.r[2]>=weak.r[2]);assert.ok(strong.r[3]<=weak.r[3]);
  for(const level of ['focus','weak']){
   const all=generateCustomPlayer({...base,preferences:Object.fromEntries(CUSTOM_PREFERENCE_KEYS.map(k=>[k,level]))},{seed});
   assert.equal(customAbilityTotal(all),customAbilityTotal(balance));assert.equal(all.valueScore,balance.valueScore);
  }
 }
});
test('public projection carries qualitative scouting bands but never numeric custom ratings or seed',()=>{
 const p=generateCustomPlayer(base,{seed}),visible=publicCustomPlayer(p,{includeValueScore:true});
 assert.equal(visible.id,p.n);assert.equal(visible.valueScore,p.valueScore);assert.equal(typeof visible.abilityLevels.three,'string');
 for(const key of [...ratingFields,'seed','preferences','ratingBasis','budget'])assert.ok(!(key in visible));
 assert.ok(!('valueScore' in publicCustomPlayer(p)));
});
test('strict bad input fails, including attempts to specify hidden numeric abilities',()=>{
 for(const bad of [
  {name:''},{name:'<script>'},{positions:[0,0]},{positions:[0,1,2,3]},{positions:[5]}, {season:'2025–28'}, {basketballCountry:'china'}, {nationalities:['CHN','CHN']},
  {preferences:{three:99}},{preferences:{unknown:'focus'}},{appearance:{skinColor:'url(javascript:alert(1))'}},{appearance:{hairStyle:'<svg>'}},{appearance:{image:'file:///x'}},{valueScore:10},{r:[99,99,99,99]}
 ])assert.throws(()=>generateCustomPlayer({...base,...bad},{seed}),/Custom player/);
 for(const seed of [0,-1,1.5,NaN,2**32])assert.throws(()=>generateCustomPlayer(base,{seed}),/seed/);
});
test('custom player can participate in actual deterministic engine game',async()=>{
 const players=generateExampleRosters({teamCount:2,rosterSize:10,draftSeed:0x444555});
 const p=generateCustomPlayer({...base,positions:[0,1]},{seed});
 players[0][0]=p;
 const game=await playGame({teams:players,seed:0x888999,keepHistory:false});
 assert.ok(game.score.every(n=>Number.isFinite(n)&&n>0));
 assert.ok(game.stats[0].some(s=>s.n===p.n));
 assert.ok(game.seconds[0][0]>0);assert.ok(Number.isFinite(game.stats[0][0].pts));
});
test('local player records atomically roundtrip and refuse malformed/tampered files',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'nba-custom-player-test-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const file=join(dir,'players.json'),p=generateCustomPlayer(base,{seed});
 assert.deepEqual(loadCustomPlayers(file),{});
 saveCustomPlayers(file,[p]);assert.deepEqual(loadCustomPlayers(file),{[p.n]:p});
 assert.throws(()=>saveCustomPlayers(file,[p,p]),/duplicate/);
 assert.deepEqual(loadCustomPlayers(file),{[p.n]:p});
 const store=JSON.parse(await readFile(file,'utf8'));store.players[0].r[0]=101;await writeFile(file,JSON.stringify(store));
 assert.throws(()=>loadCustomPlayers(file),/ratings/);
 await writeFile(file,'not json');assert.throws(()=>loadCustomPlayers(file),/corrupt/);
 if(process.platform!=='win32'){const link=join(dir,'link.json');await symlink(file,link);assert.throws(()=>loadCustomPlayers(link),/storage/);assert.throws(()=>saveCustomPlayers(link,[p]),/storage/);}
});
