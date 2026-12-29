import test from 'node:test';
import assert from 'node:assert/strict';
import {createExpedition,expeditionAction,expeditionView,expeditionPoolOptions,historicalCatalog,historicalDuelRosters,identity} from '../src/expedition.mjs';
import {database} from '../src/data.mjs';
import {MODEL_VERSION} from '../src/engine.mjs';
import {playGame} from '../src/simulate.mjs';
import {npcCoach} from '../src/npc.mjs';
import {createExpeditionStore} from '../src/expedition-store.mjs';
const act=(s,type,extra={},options)=>expeditionAction(s,{revision:s.revision,type,...extra},options);
const season=p=>Number(p.season.match(/^\d{4}/)?.[0]);
const legal=(p,preset)=> (preset.from==null||season(p)>=preset.from)&&(preset.to==null||season(p)<=preset.to);
const fake=async({teams,seed})=>({seed,winner:0,score:[110,103],stats:teams.map(t=>t.map(p=>({n:p.n,pts:0,fgm:0,fga:0,tpm:0,tpa:0,ftm:0,fta:0,orb:0,drb:0,ast:0,to:0,stl:0,blk:0,pf:0}))),teamTurnovers:[0,0],quarters:[],history:[]});
async function draft(s,seed){
 s=await act(s,'hireCoach',{id:s.coachOffer.find(c=>c!=='grandma')??s.coachOffer[0]});
 while(s.phase==='draft'){
  const view=expeditionView(s);
  assert.ok(s.offer.every(id=>legal(s.pool[id],view.poolPreset)));
  if(view.starRound){assert.equal(view.draftSlot,null);assert.ok(s.offer.every(id=>s.top15.includes(id)))}
  else assert.ok(s.offer.slice(0,2).every(id=>s.pool[id].pos.includes(view.draftSlot)));
  if(s.refreshes&&s.draftRound===4){
   const before=structuredClone(s),oldIds=new Set(s.offer.map(id=>identity(s.pool[id])));
   try{
    s=await act(s,'refresh');
    assert.ok(s.offer.every(id=>legal(s.pool[id],view.poolPreset)&&!oldIds.has(identity(s.pool[id]))));
    assert.equal(s.refreshes,0);
    assert.ok(expeditionView(s).draftRefreshUsed.every(Boolean));
   }catch(e){
    // A frozen budget may leave fewer than three new valid identities.
    // The offer is still playable, and failed refresh is fully atomic.
    assert.equal(e.status,409);assert.match(e.message,/身价规划内没有足够/);assert.deepEqual(s,before);
   }
  }
  s=await act(s,'draft',{id:s.offer[seed%3]});
 }
 return s;
}
test('six pools freeze the representative years and constrain core, draft, redraw, auto bench, recruit and ordinary opponent',async()=>{
 const pools=expeditionPoolOptions();
 assert.equal(pools.length,6);
 assert.ok(pools[0].playerCount>pools.at(-1).playerCount);
 assert.throws(()=>createExpedition({seed:1,poolPreset:'1990-2026'}),/未知球员年代池/);
 assert.throws(()=>createExpedition({seed:1,poolPreset:{from:1990}}),/未知球员年代池/);
 assert.throws(()=>createExpedition({seed:1,poolPreset:'2000-2019',template:'Jordan'}),/无效建队核心/);
 for(const preset of pools){
  assert.ok(preset.templates.every(p=>legal(p,preset)));
  for(const seed of [1,42,123,4951]){
   let s=createExpedition({seed,poolPreset:preset.id});
   assert.equal(s.poolPreset,preset.id);
   assert.ok(s.top15.every(id=>legal(s.pool[id],preset)));
   s=await draft(s,seed);
   assert.ok(s.roster.every(id=>legal(s.pool[id],preset)));
   assert.ok(s.opponent.players.every(p=>legal(p,preset)));
   assert.ok(s.opponent.players.every(p=>!s.roster.some(id=>identity(s.pool[id])===identity(p))));
   s.cards.recruit=1;s.cards.scout=1;s.cards.refresh=1;
   const before=s,after=await act(s,'recruitOpen',{useScout:true});
   assert.ok(after.recruitOffer.every(id=>legal(after.pool[id],preset)));
   assert.equal(before.cards.scout,1);
   const reroll=await act(after,'recruitRefresh');
   assert.ok(reroll.recruitOffer.every(id=>legal(reroll.pool[id],preset)&&!after.recruitOffer.includes(id)));
   s=await act(reroll,'recruit',{id:reroll.recruitOffer[0],release:reroll.roster.at(-1)});
   assert.ok(s.roster.every(id=>legal(s.pool[id],preset)));
   // Staged state transitions retain the pool after JSON save/reopen.
   s=JSON.parse(JSON.stringify(s));
   s=await act(s,'play',{}, {runner:fake});
   while(s.phase==='reward')s=await act(s,'reward',{card:s.reward[0]});
   assert.equal(expeditionView(s).poolPreset.id,preset.id);
   if(s.opponent.kind==='ordinary')assert.ok(s.opponent.players.every(p=>legal(p,preset)));
  }
 }
});
test('actual Olympic roster data has 12 distinct players, age estimates and no base card mutation',async()=>{
 const original=structuredClone(database.players);
 const catalog=historicalCatalog();
 const a=catalog.find(t=>t.id==='dream-1992'),b=catalog.find(t=>t.id==='dream-2008');
 for(const c of [a,b]){assert.equal(c.rosterSize,12);assert.equal(c.finalBoss,true);assert.ok(c.sources.length>=2);assert.ok(!Object.hasOwn(c,'editions'));}
 const {teams}=historicalDuelRosters([a.id,b.id]);
 assert.equal(teams[0].length,12);assert.equal(teams[1].length,12);
 assert.equal(new Set(teams.flat().map(identity)).size,24);
 assert.deepEqual(teams[0].map(p=>p.n),['Magic','Jordan','Pippen','Charles Barkley','Robinson','John Stockton','Clyde Drexler','Bird','Malone','Patrick Ewing','chris_mullin','christian_laettner']);
 assert.deepEqual(teams[1].map(p=>p.n),['Jason Kidd','Kobe','LeBron','Carmelo Anthony','dwight_howard','Chris Paul','Dwyane Wade','chris_bosh','deron_williams','tayshaun_prince','carlos_boozer','michael_redd']);
 for(const [t,team] of teams.entries())for(const p of team){
  assert.ok(p.ageAtEvent>=22&&p.ageAtEvent<=35);
  assert.equal(p.season,[a.season,b.season][t]);assert.ok(p.ratingNotice.includes('游戏估计'));
  assert.ok(p.r.length===4&&p.d.length===4&&p.w.length===4);
 }
 const find=(n)=>teams.flat().find(p=>p.n===n);
 assert.equal(find('Bird').ageAtEvent,35);assert.ok(find('Bird').stam<original.Bird.stam);
 assert.equal(find('Magic').ageAtEvent,32);assert.ok(find('Magic').r[0]<original.Magic.r[0]);
 assert.equal(find('Jason Kidd').ageAtEvent,35);assert.ok(find('Jason Kidd').stam<original['Jason Kidd'].stam);
 assert.equal(find('LeBron').ageAtEvent,23);assert.ok(find('LeBron').r[2]<original.LeBron.r[2]);
 assert.equal(find('dwight_howard').ageAtEvent,22);assert.ok(find('dwight_howard').r[3]<original.dwight_howard.r[3]);
 const opts={teams,seed:531927,coaches:[npcCoach('normal'),npcCoach('normal')]};
 const g=await playGame(opts);assert.deepEqual(await playGame(opts),g);
 assert.equal(g.stats.flat().length,24);assert.deepEqual(database.players,original);
});
test('both full Olympic teams are eligible final bosses, never ordinary early encounters, with frozen presets',()=>{
 const final=new Set();
 for(let seed=1;seed<=64;seed++){
  const s=createExpedition({seed:Math.imul(seed,0x9e3779b9)>>>0||1,poolPreset:'2000-2019'});
  assert.ok(s.route.slice(0,11).every(x=>!['dream-1992','dream-2008'].includes(x.bossId)));
  const b=s.route[11].bossId;final.add(b);
  if(b.startsWith('dream-'))assert.equal(s.bosses[b].members.length,12);
 }
 assert.ok(final.has('dream-1992')&&final.has('dream-2008'));
 const store=createExpeditionStore();
 assert.equal(store.list().poolOptions.length,6);
 const run=store.create({seed:1,poolPreset:'1990-2019'});
 assert.equal(store.get(run.id).poolPreset.id,'1990-2019');
 assert.throws(()=>store.create({seed:1,poolPreset:'invalid'}));
 assert.equal(store.list().runs.length,1);
});


test('Olympic final mirror never silently turns elderly Bird into his prime card',async()=>{
 let s=createExpedition({seed:1,template:'Bird'});
 assert.equal(s.route[11].bossId,'dream-1992');
 s=await draft(s,1);
 while(s.round<11){
  if(s.route[s.round].hidden){s=await act(s,'skipHidden');continue}
  s=await act(s,'play',{}, {runner:fake});
  while(s.phase==='reward')s=await act(s,'reward',{card:s.reward[0]});
 }
 assert.equal(s.opponent.players.find(p=>p.n==='Bird').ageAtEvent,35);
 const oldBird=s.opponent.players.find(p=>p.n==='Bird'),prime=structuredClone(s.pool.Bird);
 s.cards.real=1;s=await act(s,'real',{id:'Bird'});
 let match;
 await act(s,'play',{}, {runner:async args=>{match=args.teams;return fake(args)}});
 const old=match[1].find(p=>identity(p)===identity(prime));
 assert.equal(old.ageAtEvent,35);assert.equal(old.mirrorRole,'clone');
 // Final streak multiplier is 5%, applied after the mirror variation.
 assert.ok(old.stam<prime.stam);
 assert.ok(old.r[0]<prime.r[0]);
 assert.ok(old.ratingNotice.includes('奥运时代镜像'));
 assert.deepEqual(s.pool.Bird,prime);
});

test('both Olympic final bosses play real engine games against a filtered campaign',async()=>{
 for(const seed of [1,5]){
  let s=await draft(createExpedition({seed,poolPreset:'2000-2019'}),seed);
  const expected=seed===1?'dream-1992':'dream-2008';
  assert.equal(s.route.at(-1).bossId,expected);
  while(s.round<11){
   s=await act(s,'play',{}, {runner:fake});
   while(s.phase==='reward')s=await act(s,'reward',{card:s.reward[0]});
  }
  assert.equal(s.opponent.players.length,12);
  assert.ok(s.opponent.players.every(p=>Number.isInteger(p.ageAtEvent)));
  const before=structuredClone(s.pool);
  s=await act(s,'play');
  assert.ok(['won','lost'].includes(s.phase));
  assert.equal(s.matches.at(-1).result.stats[1].length,12);
  assert.equal(s.matches.at(-1).result.version,MODEL_VERSION);
  assert.deepEqual(s.pool,before);
 }
});
