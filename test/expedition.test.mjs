import test from 'node:test';import assert from 'node:assert/strict';
import {createExpedition,expeditionAction,expeditionView,identity,historicalCatalog} from '../src/expedition.mjs';
import {createArenaServer} from '../server.mjs';
import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
const act=(s,type,extra={},options)=>expeditionAction(s,{revision:s.revision,type,...extra},options);
async function draft(seed=42){let s=createExpedition({seed});s=await act(s,'hireCoach',{id:s.coachOffer.find(id=>id!=='grandma')});for(let i=0;i<5;i++)s=await act(s,'draft',{id:s.offer[0]});return s}
function fake(winner,diff=10){return async({teams,seed})=>{
 const score=winner===0?[100+diff,100]:[100,100+diff];
 const zero={pts:0,fgm:0,fga:0,tpm:0,tpa:0,ftm:0,fta:0,orb:0,drb:0,ast:0,to:0,stl:0,blk:0,pf:0};
 return {seed,winner,score,stats:teams.map(t=>t.map(p=>({n:p.n,...zero}))),teamTurnovers:[0,0],quarters:[],history:[]};
}}
async function claim(s){while(s.phase==='reward')s=await act(s,'reward',{card:s.reward.includes('recruit')?'recruit':s.reward[0]});return s}
test('five positional offers, shared refresh limit, bench low value support; fixed seed and no hidden raw ratings',async()=>{
 let s=createExpedition({seed:22});assert.deepEqual(s.coachOffer,createExpedition({seed:22}).coachOffer);s=await act(s,'hireCoach',{id:s.coachOffer.find(id=>id!=='grandma')});
 for(let i=0;i<3;i++){const old=s.offer;s=await act(s,'refresh');assert.ok(s.offer.every(x=>!old.includes(x)));}await assert.rejects(act(s,'refresh'));
 for(let i=0;i<5;i++){assert.equal(s.offer.length,3);assert.equal(new Set(s.offer).size,3);assert.ok(s.offer.slice(0,2).every(id=>s.pool[id].pos.includes(i)));assert.ok(s.offer.every(id=>!s.locked.includes(identity(s.pool[id]))));s=await act(s,'draft',{id:s.offer[2]})}
 assert.equal(s.phase,'ready');assert.equal(s.roster.length,8);assert.equal(s.autoBench.length,3);assert.ok(s.autoBench.every(id=>s.pool[id].valueScore<=2.5));assert.equal(new Set(s.roster.map(id=>identity(s.pool[id]))).size,8);
 assert.ok(s.opponent.players.every(p=>!s.roster.map(id=>identity(s.pool[id])).includes(identity(p))));
 const publicView=expeditionView(s);assert.ok(!Object.hasOwn(publicView,'pool')&&!Object.hasOwn(publicView.roster[0],'r'));
 assert.equal(historicalCatalog().length,8);
});
test('12 regular rounds, extra rewards after 3,5,9,11, hidden only after three 10-point wins',async()=>{
 let s=await draft();const extra=[], regular=[];
 for(let i=0;i<12;i++){
  if(s.route[s.round].hidden)s=await act(s,'skipHidden');
  s=await act(s,'play',{}, {runner:fake(0,9)});regular.push(s.phase);
  while(s.phase==='reward'){if(s.rewardKind==='skill')extra.push(i+1);s=await act(s,'reward',{card:s.reward[0]})}
 }
 assert.equal(s.phase,'won');assert.equal(s.matches.length,12);assert.deepEqual(extra,[3,5,9,11]);assert.equal(s.easterTriggered,false);
 s=await draft();
 for(let i=0;i<3;i++){s=await act(s,'play',{}, {runner:fake(0,10)});s=await claim(s)}
 assert.equal(s.easterTriggered,true);assert.equal(s.route.length,13);assert.equal(s.opponent.name,'詹姆斯军团');
 assert.equal(s.opponent.players.length,10);assert.equal(new Set(s.opponent.players.map(identity)).size,1);assert.equal(new Set(s.opponent.players.map(p=>p.n)).size,10);
 s=await act(s,'skipHidden');assert.equal(s.route.length,12);assert.equal(s.phase,'ready');
});
test('losing continues with one permanent elimination, favor triggers after two heavy losses and expires after one game',async()=>{
 let s=await draft();s=await act(s,'play',{}, {runner:fake(1,10)});assert.equal(s.round,1);assert.equal(s.roster.length,7);assert.equal(s.eliminated.length,1);
 s=await act(s,'play',{}, {runner:fake(1,11)});assert.equal(s.roster.length,6);assert.ok(s.guest);assert.equal(s.favorTriggered,true);
 const old=s.guest.n;let seen;
 s=await act(s,'play',{}, {runner:async args=>{seen=args.teams[0].map(p=>p.n);return fake(0)(args)}});
 assert.ok(seen.includes(old));assert.equal(s.guest,null);assert.equal(s.roster.length,6);assert.ok(s.eliminated.every(x=>!s.roster.includes(x)));
});
test('shield excludes selected player from loss; card consumption and no invalid revision mutation',async()=>{
 let s=await draft();s.cards.shield=1;const id=s.roster[0];s=await act(s,'shield',{id});assert.equal(s.cards.shield,0);
 const old=structuredClone(s);await assert.rejects(expeditionAction(s,{revision:s.revision-1,type:'play'}));assert.deepEqual(s,old);
 s=await act(s,'play',{}, {runner:fake(1,2)});assert.ok(s.roster.includes(id));assert.equal(s.shielded,null);
});
test('summon replaces same identity on early future Bosses, retains final mirror, consumes only on success',async()=>{
 let s;
 for(let i=1;i<200;i++){s=await draft(i);if(s.route.some(r=>r.bossId==='bulls-1996'))break}
 assert.ok(s.route.some(r=>r.bossId==='bulls-1996'));s.cards.summon=1;
 const initial=structuredClone(s);s=await act(s,'summon',{id:'Jordan',bossId:'bulls-1996'});
 assert.equal(s.cards.summon,0);assert.ok(s.roster.includes('Jordan'));assert.ok(!s.bosses['bulls-1996'].members.includes('Jordan'));assert.ok(s.bosses[s.route.at(-1).bossId].members.includes('Jordan'));
 let bad=structuredClone(initial);bad.bosses['bulls-1996'].reserves=[];
 const frozen=structuredClone(bad);await assert.rejects(act(bad,'summon',{id:'Jordan',bossId:'bulls-1996'}));assert.deepEqual(bad,frozen);
});
test('recruit and refresh tokens, roster cap and eliminated identity exclusion',async()=>{
 let s=await draft();s.cards.recruit=5;s.cards.refresh=1;s.cards.scout=1;
 s=await act(s,'recruitOpen',{useScout:true});assert.equal(s.recruitOffer.length,5);assert.equal(s.cards.scout,0);
 const old=s.recruitOffer;s=await act(s,'recruitRefresh');assert.ok(s.recruitOffer.every(x=>!old.includes(x)));assert.equal(s.cards.refresh,0);
 s=await act(s,'recruit',{id:s.recruitOffer[0]});assert.equal(s.roster.length,9);
 for(let i=0;i<3;i++){s=await act(s,'recruitOpen');s=await act(s,'recruit',{id:s.recruitOffer[0]})}
 assert.equal(s.roster.length,12);s=await act(s,'recruitOpen');let before=structuredClone(s);await assert.rejects(act(s,'recruit',{id:s.recruitOffer[0]}));assert.deepEqual(s,before);
 s=await act(s,'recruit',{id:s.recruitOffer[0],release:s.roster[0]});assert.equal(s.roster.length,12);
});
test('actual same engine game and HTTP persistence, stale revision and page route',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'arena-exp-'));let server;
 async function start(){server=createArenaServer({expeditionDirectory:dir});await new Promise(r=>server.listen(0,'127.0.0.1',r));return 'http://127.0.0.1:'+server.address().port}
 async function stop(){await new Promise(r=>server.close(r))}
 try{
  let url=await start();let res=await fetch(url+'/expedition');assert.equal(res.status,200);assert.match(await res.text(),/传奇征途/);
  async function post(path,data,expected=200){const r=await fetch(url+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});assert.equal(r.status,expected);return r.json()}
  let s=await post('/api/expeditions',{seed:41},201),path='/api/expeditions/'+s.id;assert.equal(s.phase,'coach');s=await post(path+'/action',{revision:s.revision,type:'hireCoach',id:s.coachOffer.find(c=>c.id!=='grandma').id});
  for(let i=0;i<5;i++)s=await post(path+'/action',{revision:s.revision,type:'draft',id:s.offer[0].id});
  assert.equal(s.phase,'ready');
  await post(path+'/action',{revision:s.revision-1,type:'play'},409);
  s=await post(path+'/action',{revision:s.revision,type:'play'});assert.equal(s.matches.length,1);
  const game=await (await fetch(url+path+'/matches/0')).json();assert.ok(game.result.history.length>0);assert.ok(game.result.score.every(Number.isFinite));
  await stop();url=await start();
  const loaded=await (await fetch(url+path)).json();assert.deepEqual(loaded,s);assert.equal((await (await fetch(url+'/api/expeditions')).json()).runs.length,1);
 }finally{if(server?.listening)await stop();rmSync(dir,{recursive:true,force:true})}
});
test('temporary guest permits 13 only for one match and does not enter permanent recruitment pool',async()=>{
 let s=await draft();s=await act(s,'play',{}, {runner:fake(1,10)});s=await act(s,'play',{}, {runner:fake(1,12)});assert.ok(s.guest);
 const seen=new Set([...s.locked,...s.eliminated.map(id=>identity(s.pool[id])),...s.roster.map(id=>identity(s.pool[id]))]);
 for(const p of Object.values(s.pool)){if(s.roster.length===12)break;if(!seen.has(identity(p))){s.roster.push(p.n);seen.add(identity(p));}}
 let actual;s=await act(s,'play',{}, {runner:async args=>{actual=args.teams[0].length;return fake(0)(args)}});
 assert.equal(actual,13);assert.equal(s.roster.length,12);assert.equal(s.guest,null);
});
test('skill rewards are awarded also after a loss on designated completed regular stages',async()=>{
 let s=await draft();
 for(let i=0;i<2;i++){s=await act(s,'play',{}, {runner:fake(0,1)});s=await claim(s)}
 s=await act(s,'play',{}, {runner:fake(1,1)});assert.equal(s.rewardKind,'skill');assert.equal(s.eliminated.length,1);
 s=await act(s,'reward',{card:s.reward[0]});assert.equal(s.round,3);assert.equal(s.phase,'ready');
});
test('Flu Game applies only to a match-local Jordan snapshot in first nine normal games, once',async()=>{
 let s=await draft();const orig=structuredClone(s.pool.Jordan);
 // A successful legendary call is independently tested; here set the resulting roster as fixture.
 s.cards.summon=1;const boss=s.route.find(r=>r.kind==='boss'&&s.bosses[r.bossId].members.includes('Jordan'));s=await act(s,'summon',{bossId:boss.bossId,id:'Jordan',release:s.roster[0]});s.events.flu.scheduled=1;
 const id='Jordan';assert.equal(expeditionView(s).activeEvents[0].id,'flu');let actual;
 s=await act(s,'play',{}, {runner:async args=>{actual=args.teams[0].find(p=>p.n===id);return fake(0,1)(args)}});
 assert.equal(actual.stam,orig.stam-35);assert.equal(actual.r[1],orig.r[1]+8);assert.equal(actual.r[2],orig.r[2]+8);
 assert.deepEqual(s.pool.Jordan,orig);assert.equal(s.events.flu.used,true);assert.equal(s.matches[0].events[0].id,'flu');
 s=await claim(s);assert.deepEqual(expeditionView(s).activeEvents,[]);
});
test('Death Stare after two losses is probability based, once, match-only and no database mutation',async()=>{
 let found=false;
 for(let seed=1;seed<35&&!found;seed++){
  let s=await draft(seed);s.cards.summon=1;const boss=s.route.find(r=>r.kind==='boss'&&s.bosses[r.bossId].members.includes('LeBron'));s=await act(s,'summon',{id:'LeBron',bossId:boss.bossId,release:s.roster[0]});const base=structuredClone(s.pool.LeBron);
  s=await act(s,'play',{}, {runner:fake(1,1)});if(!s.roster.includes('LeBron'))continue;
  s=await act(s,'play',{}, {runner:fake(1,1)});if(!s.events.death.pending)continue;
  assert.ok(expeditionView(s).activeEvents.some(e=>e.id==='death'));let actual;
  s=await act(s,'play',{}, {runner:async args=>{actual=args.teams[0].find(x=>x.n==='LeBron');return fake(0,1)(args)}});
  assert.equal(actual.pass,base.pass+5);assert.deepEqual(actual.r,base.r.map(x=>x+5));assert.deepEqual(s.pool.LeBron,base);
  assert.equal(s.events.death.used,true);assert.equal(s.events.death.pending,false);found=true;
 }
 assert.ok(found);
});
test('random event arbitration: one per regular match, early nine only, guest has priority, generic event once',async()=>{
 let s=await draft(42);s.cards.summon=1;
 const boss=s.route.find(r=>r.kind==='boss'&&s.bosses[r.bossId].members.includes('Jordan'));
 s=await act(s,'summon',{id:'Jordan',bossId:boss.bossId});
 s.cards.summon=1;const other=s.route.find(r=>r.kind==='boss'&&s.bosses[r.bossId].members.includes('LeBron'));
 s=await act(s,'summon',{id:'LeBron',bossId:other.bossId});
 s.events.flu.scheduled=1;s.events.death.pending=true;assert.deepEqual(expeditionView(s).activeEvents.map(e=>e.id),['death']);
 s.guest={n:'favor-lebron-michael-curry'};assert.deepEqual(expeditionView(s).activeEvents,[]);s.guest=null;
 s.round=9;assert.deepEqual(expeditionView(s).activeEvents,[]);
 let found=false;
 for(let seed=1;seed<50&&!found;seed++){
  let q=await draft(seed);q.roster[0]='Dr J';
  // Dr J is not in modern award opponents; this fixture isolates event arbitration.
  const ev=expeditionView(q).activeEvents.find(e=>e.id==='air');if(!ev)continue;
  const orig=structuredClone(q.pool['Dr J']);let p;
  q=await act(q,'play',{}, {runner:async args=>{p=args.teams[0].find(x=>x.n==='Dr J');return fake(0,1)(args)}});
  assert.equal(q.matches[0].events.length,1);assert.ok(q.events.used.includes('air'));assert.equal(p.r[0],orig.r[0]+9);assert.deepEqual(q.pool['Dr J'],orig);found=true;
 }
 assert.ok(found)
});
test('late identity mirror uses distinct IDs, preserves legend roster, optional true-body card and 5% variation',async()=>{
 let s=await draft(45);
 const final=s.route.at(-1).bossId;s.cards.summon=1;
 s=await act(s,'summon',{bossId:final,id:'Jordan'});
 assert.ok(s.bosses[final].members.includes('Jordan'));
 for(let i=0;i<11;i++){s=await act(s,'play',{}, {runner:fake(0,1)});s=await claim(s)}
 assert.equal(s.round,11);const original=structuredClone(s.pool.Jordan);const m=expeditionView(s).mirrors.find(p=>p.ownId==='Jordan');assert.ok(m);
 s.cards.real=1;s=await act(s,'real',{id:'Jordan'});assert.equal(s.cards.real,1);assert.equal(expeditionView(s).mirrors.find(p=>p.ownId==='Jordan').trueSide,0);
 let match;
 s=await act(s,'play',{}, {runner:async args=>{match=args.teams;return fake(0,1)(args)}});
 assert.equal(s.cards.real,0);assert.equal(s.phase,'won');const r=match[0].find(p=>p.n==='Jordan'),c=match[1].find(p=>identity(p)===identity(r));
 assert.equal(r.mirrorRole,'real');assert.equal(c.mirrorRole,'clone');assert.notEqual(c.n,r.n);assert.equal(c.portraitId,'Jordan');
 for(let i=0;i<4;i++)assert.ok(Math.abs(Math.abs(c.r[i]/r.r[i]-1)-.05)<.012);
 assert.deepEqual(s.pool.Jordan,original);assert.equal(new Set(match.flat().map(p=>p.n)).size,match.flat().length);
});
test('Wilt event restores maximum opening energy and endurance without mutating player data',async()=>{
 let found=false;
 for(let seed=1;seed<=40&&!found;seed++){
  let s=await draft(seed);const boss=s.route.find(row=>row.kind==='boss'&&s.bosses[row.bossId].members.includes('Wilt'));if(!boss)continue;
  s.cards.summon=1;s=await act(s,'summon',{id:'Wilt',bossId:boss.bossId});
  const event=expeditionView(s).activeEvents.find(e=>e.id==='hundred');if(!event)continue;let energy,actual;const base=structuredClone(s.pool.Wilt);
  s=await act(s,'play',{}, {runner:async args=>{energy=args.initialEnergyByPlayer.Wilt;actual=args.teams[0].find(p=>p.n==='Wilt');return fake(0,1)(args)}});
  assert.equal(energy,100);assert.equal(actual.stam,100);assert.deepEqual(s.pool.Wilt,base);found=true;
 }
 assert.ok(found);
});

test('summon offers and transactions share identity and reserve eligibility; no self-replacement or card loss',async()=>{
 let s=await draft(42);const final=s.route.at(-1).bossId;s.cards.summon=3;
 s=await act(s,'summon',{id:'Jordan',bossId:final});
 const frozen=structuredClone(s);
 assert.ok(!expeditionView(s).summonOptions.flatMap(b=>b.players).some(p=>p.id==='Jordan'));
 for(const release of [null,'Jordan',s.roster[0]])await assert.rejects(act(s,'summon',{id:'Jordan',bossId:final,release}),/已在阵容中/);
 assert.deepEqual(s,frozen);
 // Different-season ID representing the same person is also ineligible.
 const alias='Jordan-season-alias';s.pool[alias]={...s.pool.Jordan,n:alias,canonicalId:identity(s.pool.Jordan)};
 s.bosses[final].members=s.bosses[final].members.map(id=>id==='Jordan'?alias:id);
 assert.ok(!expeditionView(s).summonOptions.flatMap(b=>b.players).some(p=>p.id===alias));
 const sameIdentity=structuredClone(s);await assert.rejects(act(s,'summon',{id:alias,bossId:final,release:'Jordan'}),/已在阵容中/);assert.deepEqual(s,sameIdentity);
 s.roster=s.roster.filter(id=>id!=='Jordan');s.eliminated.push('Jordan');s.cards.revive=1;
 assert.ok(!expeditionView(s).summonOptions.flatMap(b=>b.players).some(p=>p.id===alias));
 const eliminated=structuredClone(s);await assert.rejects(act(s,'summon',{id:alias,bossId:final}),/已被淘汰/);assert.deepEqual(s,eliminated);
 s=await act(s,'restore',{id:'Jordan'});assert.ok(s.roster.includes('Jordan'));assert.equal(s.cards.revive,0);assert.equal(s.cards.summon,2);
 let early;for(let i=1;i<200;i++){early=await draft(i);if(early.route.some(r=>r.bossId==='bulls-1996'))break}
 early.cards.summon=1;early.bosses['bulls-1996'].reserves=[];
 assert.ok(!expeditionView(early).summonOptions.flatMap(b=>b.players).some(p=>p.id==='Jordan'));
 const noReserve=structuredClone(early);await assert.rejects(act(early,'summon',{id:'Jordan',bossId:'bulls-1996'}),/无合法历史替补/);assert.deepEqual(early,noReserve);
 // Max-roster legitimate replacement remains possible.
 let full=await draft(42);full.cards.recruit=4;full.cards.summon=1;
 for(let i=0;i<4;i++){full=await act(full,'recruitOpen');full=await act(full,'recruit',{id:full.recruitOffer[0]})}
 const boss=full.route.at(-1).bossId,release=full.roster[0];
 assert.ok(expeditionView(full).summonOptions.find(b=>b.id===boss).players.some(p=>p.id==='Jordan'));
 full=await act(full,'summon',{id:'Jordan',bossId:boss,release});assert.equal(full.roster.length,12);assert.ok(full.roster.includes('Jordan')&&!full.roster.includes(release));assert.equal(full.cards.summon,0);
});
