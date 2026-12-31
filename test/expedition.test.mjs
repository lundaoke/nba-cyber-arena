import test from 'node:test';import assert from 'node:assert/strict';
import {createExpedition,expeditionAction,expeditionView,identity,historicalCatalog} from '../src/expedition.mjs';
import {createArenaServer} from '../server.mjs';
import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
const act=(s,type,extra={},options)=>expeditionAction(s,{revision:s.revision,type,...extra},options);
async function draft(seed=42){let s=createExpedition({seed});delete s.rosterLimit;delete s.cards.seat;s=await act(s,'hireCoach',{id:s.coachOffer.find(id=>id!=='grandma')});for(let i=0;i<5;i++)s=await act(s,'draft',{id:s.offer[0]});return s}
async function finishLive(s,first={}){
 for(let i=0;s.phase==='live';i++){
  assert.ok(i<40);
  s=await act(s,'liveNext',{fast:!s.live.intermission,...(i===0?first:{})});
 }
 assert.equal(s.phase,'review');
 return s;
}
async function addSignings(s,count=1){
 for(let i=0;i<count;i++){
  s.cards.recruit++; s=await act(s,'recruitOpen');s=await act(s,'recruit',{id:s.recruitOffer[0]});
 }
 return s;
}
function fake(winner,diff=10){return async({teams,seed})=>{
 const score=winner===0?[100+diff,100]:[100,100+diff];
 const zero={pts:0,fgm:0,fga:0,tpm:0,tpa:0,ftm:0,fta:0,orb:0,drb:0,ast:0,to:0,stl:0,blk:0,pf:0};
 return {seed,winner,score,stats:teams.map(t=>t.map(p=>({n:p.n,...zero}))),teamTurnovers:[0,0],quarters:[],history:[]};
}}
async function claim(s){while(s.phase==='reward')s=await act(s,'reward',{card:s.reward.includes('recruit')?'recruit':s.reward[0]});return s}
async function swapCandidate(s,key,index){
 const before=[...s[key]],id=before[index];
 const next=await act(s,'refreshOne',{id});
 assert.deepEqual(next[key].filter((_,i)=>i!==index),before.filter((_,i)=>i!==index));
 assert.ok(!before.some(k=>identity(s.pool[k])===identity(s.pool[next[key][index]])));
 assert.deepEqual(next.roster,s.roster);
 assert.deepEqual(next.cards,s.cards);
 assert.deepEqual(next[key],(await act(s,'refreshOne',{id}))[key]);
 await assert.rejects(act(next,'refreshOne',{id}));
 await assert.rejects(expeditionAction(next,{type:'refreshOne',id:next[key][index],revision:s.revision}));
 return next;
}
test('each TOP 15 slot can be redrawn once and the batch preserves the individually replaced slot',async()=>{
 let s=createExpedition({seed:42});
 await assert.rejects(act(s,'refreshOne',{id:s.coachOffer[0]}));
 s=await act(s,'hireCoach',{id:s.coachOffer.find(id=>id!=='grandma')});
 for(const index of [0,1,2]){
  const swapped=await swapCandidate(s,'offer',index);
  assert.equal(swapped.refreshes,2);
  await assert.rejects(act(swapped,'refreshOne',{id:swapped.offer[index]}));
  const next=await act(swapped,'refresh');
  assert.equal(expeditionView(next).starRound,true);
  assert.equal(next.offer[index],swapped.offer[index]);
  assert.ok(next.offer.every(id=>!s.offer.includes(id)));
  assert.ok(next.offer.every(id=>next.top15.includes(id)));
  assert.equal(expeditionView(next).draftSlot,null);
  assert.equal(next.refreshes,0);
  await assert.rejects(act(next,'refreshOne',{id:next.offer[index]}));
  await assert.rejects(act(next,'refresh'));
 }
});
test('single redraw is saved once per postgame or recruit offer, including five-player scout offers',async()=>{
 let s=await draft(42);s.cards.recruit=2;s.cards.refresh=1;s.cards.scout=1;
 await assert.rejects(act(s,'refreshOne',{id:s.roster[0]}));
 s=await act(s,'liveStart');s=await act(await finishLive(s),'reviewContinue');
 s=await swapCandidate(s,'postOffer',1);
 assert.equal(expeditionView(s).singleRefreshes,0);
 await assert.rejects(act(JSON.parse(JSON.stringify(s)),'refreshOne',{id:s.postOffer[2]}));
 const signed=s.postOffer[1];s=await claim(await act(s,'postPick',{id:signed}));
 assert.ok(s.roster.includes(signed));
 s=await act(s,'recruitOpen',{useScout:true});assert.equal(s.recruitOffer.length,5);
 s=await swapCandidate(s,'recruitOffer',4);
 s=await act(s,'recruitRefresh');assert.equal(expeditionView(s).singleRefreshes,0);
 await assert.rejects(act(s,'refreshOne',{id:s.recruitOffer[0]}));
 s=await act(s,'recruit',{id:s.recruitOffer[0]});
 s=await act(s,'recruitOpen');assert.equal(expeditionView(s).singleRefreshes,1);
 s=await swapCandidate(s,'recruitOffer',0);
 assert.equal(s.recruitOffer.length,3);
});
test('five positional offers, per-round redraws, bench low value support; fixed seed and no hidden raw ratings',async()=>{
 let s=createExpedition({seed:22});assert.deepEqual(s.coachOffer,createExpedition({seed:22}).coachOffer);s=await act(s,'hireCoach',{id:s.coachOffer.find(id=>id!=='grandma')});
 const old=s.offer;s=await act(s,'refresh');assert.ok(s.offer.every(x=>!old.includes(x)));
 assert.equal(s.refreshes,0);await assert.rejects(act(s,'refresh'));
 for(let i=0;i<5;i++){assert.equal(s.offer.length,3);assert.equal(new Set(s.offer).size,3);if(!expeditionView(s).starRound)assert.ok(s.offer.slice(0,2).every(id=>s.pool[id].pos.includes(expeditionView(s).draftSlot)));if(expeditionView(s).starRound)assert.ok(s.offer.every(id=>s.top15.includes(id)));else assert.ok(s.offer.every(id=>!s.locked.includes(identity(s.pool[id]))));s=await act(s,'draft',{id:s.offer[2]})}
 assert.equal(s.phase,'ready');assert.equal(s.roster.length,12);assert.equal(s.autoBench.length,0);assert.ok(s.roster.slice(5).every(id=>s.pool[id].valueScore<=2.5));assert.equal(new Set(s.roster.map(id=>identity(s.pool[id]))).size,12);
 assert.ok(s.opponent.players.every(p=>!s.roster.map(id=>identity(s.pool[id])).includes(identity(p))));
 const publicView=expeditionView(s);assert.ok(!Object.hasOwn(publicView,'pool')&&!Object.hasOwn(publicView.roster[0],'r'));
 assert.equal(historicalCatalog().length,10);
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
 let s=await addSignings(await draft(),2);s=await act(s,'play',{}, {runner:fake(1,10)});assert.equal(s.round,1);assert.equal(s.roster.length,8);assert.equal(s.eliminated.length,1);
 s=await act(s,'play',{}, {runner:fake(1,11)});assert.equal(s.roster.length,6);assert.ok(s.guest);assert.equal(s.favorTriggered,true);
 const old=s.guest.n;let seen;
 s=await act(s,'play',{}, {runner:async args=>{seen=args.teams[0].map(p=>p.n);return fake(0)(args)}});
 assert.ok(seen.includes(old));assert.equal(s.guest,null);assert.equal(s.roster.length,5);assert.ok(s.eliminated.every(x=>!s.roster.includes(x)));
});
test('shield excludes selected player from loss; card consumption and no invalid revision mutation',async()=>{
 let s=await draft();s.cards.shield=1;const id=s.roster[0];s=await act(s,'shield',{id});assert.equal(s.cards.shield,0);
 const old=structuredClone(s);await assert.rejects(expeditionAction(s,{revision:s.revision-1,type:'play'}));assert.deepEqual(s,old);
 s=await act(s,'play',{}, {runner:fake(1,2)});assert.ok(s.roster.includes(id));assert.equal(s.shielded,null);
});
test('S summon draws from the current regular boss only, deterministic, no client targets or wasted cards',async()=>{
 let s=await draft(1);s.cards.summon=1;
 assert.equal(expeditionView(s).canSummon,false);
 await assert.rejects(act(s,'summon'),/当前常规/);
 for(let i=0;i<3;i++)s=await claim(await act(s,'play',{}, {runner:fake(0,2)}));
 assert.equal(s.round,3);
 const boss=s.bosses[s.route[s.round].bossId],members=boss.members;
 assert.equal(expeditionView(s).canSummon,true);
 const saved=structuredClone(s);
 for(const invalid of [{id:members[0]},{bossId:boss.id},{bossId:s.route.at(-1).bossId},{release:'unknown'}])
  await assert.rejects(act(s,'summon',invalid));
 assert.deepEqual(s,saved);
 const next=await act(s,'summon'),draw=next.roster.at(-1);
 assert.deepEqual(next,await act(saved,'summon'));
 assert.ok(members.includes(draw));assert.equal(next.cards.summon,0);
 assert.ok(!next.opponent.players.some(p=>p.n===draw));
 assert.ok(next.opponent.players.some(p=>boss.reserves.includes(p.n)));
 const bad=structuredClone(s);bad.bosses[boss.id].reserves=[];
 assert.equal(expeditionView(bad).canSummon,false);await assert.rejects(act(bad,'summon'),/没有可征召/);
 assert.equal(bad.cards.summon,1);
 const hidden=structuredClone(s);hidden.route[3].hidden=true;
 assert.equal(expeditionView(hidden).canSummon,false);await assert.rejects(act(hidden,'summon'));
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
  res=await fetch(url+'/expedition-events.js');assert.equal(res.status,200);assert.match(await res.text(),/pregameEventMarkup/);
  async function post(path,data,expected=200){const r=await fetch(url+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});assert.equal(r.status,expected);return r.json()}
  let s=await post('/api/expeditions',{seed:41},201),path='/api/expeditions/'+s.id;assert.equal(s.phase,'coach');assert.equal(s.simulation,'spatial');s=await post(path+'/action',{revision:s.revision,type:'hireCoach',id:s.coachOffer.find(c=>c.id!=='grandma').id});
  while(s.phase==='draft')s=await post(path+'/action',{revision:s.revision,type:'draft',id:s.offer[0].id});
  assert.equal(s.phase,'ready');
  await post(path+'/action',{revision:s.revision-1,type:'play'},409);
  s=await post(path+'/action',{revision:s.revision,type:'play'});assert.equal(s.matches.length,1);
  const game=await (await fetch(url+path+'/matches/0')).json();assert.ok(game.result.history.length>0);assert.ok(game.result.score.every(Number.isFinite));
  const archive=await (await fetch(url+'/api/history')).json();assert.equal(archive.total,1);assert.equal(archive.items[0].mode,'expedition');const history=await (await fetch(url+'/api/history/'+encodeURIComponent(archive.items[0].id))).json();assert.deepEqual(history.result.score,game.result.score);assert.ok(history.result.history.length>0);
  await stop();url=await start();
  const loaded=await (await fetch(url+path)).json();assert.deepEqual(loaded,s);assert.equal((await (await fetch(url+'/api/expeditions')).json()).runs.length,1);
 }finally{if(server?.listening)await stop();rmSync(dir,{recursive:true,force:true})}
});
test('temporary guest permits 13 only for one match and does not enter permanent recruitment pool',async()=>{
 let s=await addSignings(await draft(),2);s=await act(s,'play',{}, {runner:fake(1,10)});s=await act(s,'play',{}, {runner:fake(1,12)});assert.ok(s.guest);
 const seen=new Set([...s.locked,...s.eliminated.map(id=>identity(s.pool[id])),...s.roster.map(id=>identity(s.pool[id]))]);
 for(const p of Object.values(s.pool)){if(s.roster.length===12)break;if(!seen.has(identity(p))){s.roster.push(p.n);seen.add(identity(p));}}
 let actual;s=await act(s,'play',{}, {runner:async args=>{actual=args.teams[0].length;return fake(0)(args)}});
 assert.equal(actual,13);assert.equal(s.roster.length,11);assert.equal(s.guest,null);
});
test('skill rewards are awarded also after a loss on designated completed regular stages',async()=>{
 let s=await addSignings(await draft());
 for(let i=0;i<2;i++){s=await act(s,'play',{}, {runner:fake(0,1)});s=await claim(s)}
 s=await act(s,'play',{}, {runner:fake(1,1)});assert.equal(s.rewardKind,'skill');assert.equal(s.eliminated.length,1);
 s=await act(s,'reward',{card:s.reward[0]});assert.equal(s.round,3);assert.equal(s.phase,'ready');
});
test('Flu Game applies only to a match-local Jordan snapshot in first nine normal games, once',async()=>{
 let s=await draft();const orig=structuredClone(s.pool.Jordan);
 // Give this event fixture a Jordan card independently of the random summon.
 if(!s.roster.includes('Jordan'))s.roster[0]='Jordan';s.events.flu.scheduled=1;
 const id='Jordan';assert.equal(expeditionView(s).activeEvents[0].id,'flu');let actual;
 s=await act(s,'play',{}, {runner:async args=>{actual=args.teams[0].find(p=>p.n===id);return fake(0,1)(args)}});
 assert.equal(actual.stam,orig.stam-35);assert.equal(actual.r[1],orig.r[1]+8);assert.equal(actual.r[2],orig.r[2]+8);
 assert.deepEqual(s.pool.Jordan,orig);assert.equal(s.events.flu.used,true);assert.equal(s.matches[0].events[0].id,'flu');
 s=await claim(s);assert.deepEqual(expeditionView(s).activeEvents,[]);
});
test('Death Stare after two losses is probability based, once, match-only and no database mutation',async()=>{
 let found=false;
 for(let seed=1;seed<35&&!found;seed++){
  let s=await addSignings(await draft(seed),2);if(!s.roster.includes('LeBron')){s.eliminated=['LeBron'];s.cards.revive=1;s=await act(s,'restore',{id:'LeBron',release:s.roster[0]});}const base=structuredClone(s.pool.LeBron);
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
 let s=await draft(42);for(const id of ['Jordan','LeBron'])if(!s.roster.includes(id))s.roster.push(id);
 s.events.flu.scheduled=1;s.events.death.pending=true;assert.deepEqual(expeditionView(s).activeEvents.map(e=>e.id),['death']);
 s.guest={n:'favor-lebron-michael-curry'};assert.deepEqual(expeditionView(s).activeEvents,[]);s.guest=null;
 s.round=9;assert.deepEqual(expeditionView(s).activeEvents,[]);
 let found=false;
 for(let seed=1;seed<50&&!found;seed++){
  let q=await draft(seed);if(!q.roster.includes('Dr J'))q.roster[0]='Dr J';
  // Dr J is not in modern award opponents; this fixture isolates event arbitration.
  const ev=expeditionView(q).activeEvents.find(e=>e.id==='air');if(!ev)continue;
  const orig=structuredClone(q.pool['Dr J']);let p;
  q=await act(q,'play',{}, {runner:async args=>{p=args.teams[0].find(x=>x.n==='Dr J');return fake(0,1)(args)}});
  assert.equal(q.matches[0].events.length,1);assert.ok(q.events.used.includes('air'));assert.equal(p.r[0],orig.r[0]+9);assert.deepEqual(q.pool['Dr J'],orig);found=true;
 }
 assert.ok(found)
});
test('late identity mirror uses distinct IDs, preserves legend roster, optional true-body card and 5% variation',async()=>{
 let s=await draft(42);
 const final=s.route.at(-1).bossId;if(!s.roster.includes('Jordan'))s.roster.push('Jordan');
 assert.ok(s.bosses[final].members.includes('Jordan'));
 for(let i=0;i<11;i++){s=await act(s,'play',{}, {runner:fake(0,1)});s=await claim(s)}
 assert.equal(s.round,11);const original=structuredClone(s.pool.Jordan);const m=expeditionView(s).mirrors.find(p=>p.ownId==='Jordan');assert.ok(m);
 s.cards.real=1;s=await act(s,'real',{id:'Jordan'});assert.equal(s.cards.real,1);assert.equal(expeditionView(s).mirrors.find(p=>p.ownId==='Jordan').trueSide,0);
 let match;
 s=await act(s,'play',{}, {runner:async args=>{match=args.teams;return fake(0,1)(args)}});
 assert.equal(s.cards.real,0);assert.equal(s.phase,'won');const r=match[0].find(p=>p.n==='Jordan'),c=match[1].find(p=>identity(p)===identity(r));
 assert.equal(r.mirrorRole,'real');assert.equal(c.mirrorRole,'clone');assert.notEqual(c.n,r.n);assert.equal(c.portraitId,'Jordan');
 for(let i=0;i<4;i++)assert.ok([.95,1.05].some(f=>Math.round(r.r[i]*f)===c.r[i]));
 assert.deepEqual(s.pool.Jordan,original);assert.equal(new Set(match.flat().map(p=>p.n)).size,match.flat().length);
});
test('Wilt event restores maximum opening energy and endurance without mutating player data',async()=>{
 let found=false;
 for(let seed=1;seed<=40&&!found;seed++){
  let s=await draft(seed);const boss=s.route.find(row=>row.kind==='boss'&&s.bosses[row.bossId].members.includes('Wilt'));if(!boss)continue;
  if(!s.roster.includes('Wilt'))s.roster.push('Wilt');
  const event=expeditionView(s).activeEvents.find(e=>e.id==='hundred');if(!event)continue;let energy,actual;const base=structuredClone(s.pool.Wilt);
  s=await act(s,'play',{}, {runner:async args=>{energy=args.initialEnergyByPlayer.Wilt;actual=args.teams[0].find(p=>p.n==='Wilt');return fake(0,1)(args)}});
  assert.equal(energy,100);assert.equal(actual.stam,100);assert.deepEqual(s.pool.Wilt,base);found=true;
 }
 assert.ok(found);
});

test('random summon excludes same-person versions, eliminated players and protected releases even at capacity',async()=>{
 let s=await draft(2);s.cards.summon=1;s.round=11;
 const boss=s.bosses[s.route.at(-1).bossId],alias='Jordan-alias';
 s.pool[alias]={...s.pool.Jordan,n:alias,canonicalId:identity(s.pool.Jordan)};
 boss.members=boss.members.map(x=>x==='Jordan'?alias:x);
 s.roster.push('Jordan');s.eliminated=boss.members.filter(id=>id!==alias&&!s.roster.includes(id));
 assert.equal(expeditionView(s).canSummon,false);
 await assert.rejects(act(s,'summon',{release:'Jordan'}));
 s.roster.pop();s.eliminated.push('Jordan');await assert.rejects(act(s,'summon'));
 s.cards.revive=1;s=await act(s,'restore',{id:'Jordan'});assert.ok(s.roster.includes('Jordan'));
 s.eliminated.shift();s.cards.recruit=3;
 while(s.roster.length<12){s=await act(s,'recruitOpen');s=await act(s,'recruit',{id:s.recruitOffer[0]})}
 s.shielded=s.roster[0];assert.equal(expeditionView(s).canSummon,true);
 await assert.rejects(act(s,'summon'));await assert.rejects(act(s,'summon',{release:s.shielded}));
 const release=s.roster[1];s=await act(s,'summon',{release});
 assert.equal(s.roster.length,12);assert.ok(!s.roster.includes(release));assert.equal(s.cards.summon,0);
 assert.ok(boss.members.includes(s.roster.at(-1)));assert.notEqual(s.roster.at(-1),alias);
 assert.ok(expeditionView(s).mirrors.some(x=>x.ownId===s.roster.at(-1)));
});

test('first-round legendary core survives refresh and gift, remaining positions and opening lineup hold',async()=>{
 for(const seed of [1,22,50,99,123,12345,56789,91192]){
  let s=createExpedition({seed});
  s=await act(s,'hireCoach',{id:s.coachOffer.includes('grandma')?'grandma':s.coachOffer[0]});
  assert.equal(s.top15.length,15);assert.ok(s.top15.every(id=>s.pool[id].valueScore>=7.5&&!id.includes('@')));
  assert.equal(expeditionView(s).starRound,true);
  const old=s.offer;
  for(let i=0;i<3;i++){
   s=await act(s,'refreshOne',{id:s.offer[i]});
   assert.ok(!old.includes(s.offer[i])&&!s.roster.includes(s.offer[i]));
   if(!s.draftedStar)assert.ok(s.offer.every(id=>s.top15.includes(id)));
  }
  assert.equal(s.refreshes,0);
  const card=expeditionView(s).offer[0],base=s.pool[card.id],raw=structuredClone(base);
  const {projectedShooter}=await import('../src/shot-profile.mjs');
  assert.equal(card.skills.three,projectedShooter(base).r[2]);
  if(card.skills.three!==base.r[2])assert.match(card.ratingNotice,/远投/);
  assert.deepEqual(s.pool[card.id],raw);
  assert.equal(Object.keys(card.skills).length,8);
  const chosen=s.offer[seed%3];s=await act(s,'draft',{id:chosen});
  const slots=[];assert.equal(s.draftedStar,chosen);
  while(s.phase==='draft'){
   const slot=expeditionView(s).draftSlot;slots.push(slot);
   assert.ok(s.offer.slice(0,2).every(id=>s.pool[id].pos.includes(slot)));
   s=await act(s,'draft',{id:s.offer[0]});
  }
  assert.deepEqual(slots,[0,1,2,3,4].filter(pos=>pos!==s.coreSlot));
  assert.ok(s.roster.slice(+s.giftedShaq,5+(+s.giftedShaq)).includes(s.draftedStar));
  s=await act(s,'liveStart');
  assert.ok(s.live.snapshot.actions[0].plans[0].lineup.includes(s.draftedStar));
 }
});
test('saved live segments equal uninterrupted play, no future score exposed, mandatory postgame choice',async()=>{
 const start=await draft(42),expected=await act(start,'play');
 let s=await act(start,'liveStart'),count=0;
 const view=expeditionView(s);
 assert.equal(view.matches.length,0);assert.ok(view.live.frames.length>0);
 assert.deepEqual(Object.keys(view.live).sort(),['courtBrains','finished','frames','names','playmakers','tactical','timeline']);
 assert.equal(view.live.timeline.length,view.live.frames.length+1);
 for(const [i,frame] of view.live.frames.entries()){
  assert.deepEqual(view.live.timeline[i+1].map(team=>team.reduce((sum,p)=>sum+p.pts,0)),frame.score);
  for(const team of view.live.timeline[i+1])assert.ok(team.every(p=>p.energy>=0&&p.energy<=100));
 }
 await assert.rejects(act(s,'play'));await assert.rejects(act(s,'liveNext',{directive:'cheat'}));
 const breaks=[];
 while(s.phase==='live'){
  if(s.live.intermission)breaks.push(s.live.snapshot.quarters.at(-1).quarter);
  assert.ok(++count<200);s=await act(JSON.parse(JSON.stringify(s)),'liveNext');
 }
 assert.deepEqual(breaks,expected.matches[0].result.quarters.slice(0,-1).map(q=>q.quarter));
 assert.ok(count>10);assert.equal(s.phase,'review');
 assert.equal(expeditionView(s).postOffer,null);await assert.rejects(act(s,'postSkip'));
 assert.deepEqual(expeditionView(s).review.stats,s.matches[0].result.stats);
 s=await act(JSON.parse(JSON.stringify(s)),'reviewContinue');
 assert.equal(s.phase,'postgame');await assert.rejects(act(s,'reviewContinue'));
 assert.deepEqual(JSON.parse(JSON.stringify(s.matches[0])),JSON.parse(JSON.stringify(expected.matches[0])));
 assert.equal(s.postOffer.length,3);assert.ok(s.postOffer.every(id=>!s.locked.includes(identity(s.pool[id]))&&!s.eliminated.includes(id)));
 await assert.rejects(act(s,'liveStart'));await assert.rejects(act(s,'postPick',{id:'invalid'}));
 const id=s.postOffer[0],picked=await act(s,'postPick',{id});
 assert.ok(picked.roster.includes(id));assert.equal(picked.cards.recruit,0);assert.equal(picked.postOffer,null);
 await assert.rejects(act(picked,'postPick',{id}));assert.deepEqual((await act(s,'postSkip')).roster,s.roster);
});
test('live directive changes the next validated plan, leaves earlier possessions and seed untouched',async()=>{
 const s=await act(await draft(123),'liveStart'),before=structuredClone(s.live.snapshot);
 const review=await finishLive(s,{directive:'control'}),next=await act(review,'reviewContinue');
 const result=next.matches[0].result;
 assert.equal(result.seed,s.live.match.seed);assert.deepEqual(result.history.slice(0,before.s.history.length),before.s.history);
 const change=result.decisions[before.actions.length];
 assert.equal(change.plans[0].pace,-1);assert.match(change.plans[0].reason,/稳住节奏/);
 assert.equal(next.matches[0].coachReport.orders[0].directive,'control');
 assert.equal(next.phase,'postgame');
 const full=structuredClone(next);full.roster.push(...Object.keys(full.pool).filter(id=>!full.roster.includes(id)&&!full.postOffer.includes(id)&&!full.eliminated.includes(id)).slice(0,12-full.roster.length));
 await assert.rejects(act(full,'postPick',{id:full.postOffer[0]}));
 assert.equal((await act(full,'postPick',{id:full.postOffer[0],release:full.roster[0]})).roster.length,12);
});
test('period fast forward stops before the next tip, even during a buffered horn, without changing the result',async()=>{
 const start=await draft(123),expected=(await act(start,'play')).matches[0].result;
 let s=await act(start,'liveStart');
 while(s.live.snapshot?.pending!=='period-break')s=await act(s,'liveNext');
 for(const q of expected.quarters){
  s=await act(s,'liveNext',{fast:true});
  if(s.phase==='review')break;
  const live=expeditionView(s).live;
  assert.deepEqual(live.intermission.at(-1),q);
  assert.equal(s.live.snapshot.s.history.at(-1).q,q.quarter);
  assert.equal(s.live.snapshot.s.clock,q.quarter>=4?300:720);
  assert.deepEqual(live.status.map(team=>team.reduce((total,p)=>total+p.pts,0)),q.score);
  await assert.rejects(act(s,'liveNext',{fast:true}));
  s=await act(JSON.parse(JSON.stringify(s)),'liveNext');
 }
 assert.equal(s.phase,'review');assert.equal(s.matches.length,1);
 assert.deepEqual(JSON.parse(JSON.stringify(s.matches[0].result)),JSON.parse(JSON.stringify(expected)));
});
test('S card is limited to ordinary boss wins 4 and 8, only one offer even when declined',async()=>{
 let offered=false,missed=false;
 for(const seed of [1,2,3,4,5,6,7,8,9,10]){
  let s=await draft(seed),offers=0;
  for(let i=1;i<=12;i++){
   s=await act(s,'play',{}, {runner:fake(0,1)});
   while(s.phase==='reward'){
    if(s.reward.includes('summon')){
     assert.equal(s.rewardKind,'victory');assert.ok(i===4||i===8);offers++;
    }
    s=await act(s,'reward',{card:s.reward[0]});
   }
  }
  assert.ok(offers<=1);if(offers)offered=true;else missed=true;
 }
 assert.ok(offered&&missed);
});
test('three temporary signings depart one at a time, never enter revival or consume a protection card',async()=>{
 let s=await draft(123);const original=s.autoBench.slice();
 assert.equal(original.length,3);assert.equal(s.roster.length,8);
 assert.equal(expeditionView(s).roster.filter(p=>p.temporary).length,3);
 s.cards.shield=1;await assert.rejects(act(s,'shield',{id:original[0]}));
 for(let i=0;i<4;i++){
  const played=await act(s,'play',{}, {runner:fake(0,1)}),m=played.matches.at(-1);
  assert.equal(played.autoBench.length,Math.max(0,2-i));
  assert.equal(played.roster.length,5+played.autoBench.length);
  if(i<3){assert.ok(original.includes(m.departed.id));assert.ok(!played.roster.includes(m.departed.id))}
  else assert.equal(m.departed,undefined);
  assert.deepEqual(played.eliminated,[]);s=await claim(played);
 }
 const pending=await act(await draft(42),'liveStart');
 assert.equal(pending.autoBench.length,3);
 const review=await finishLive(pending);assert.equal(review.autoBench.length,2);
 const after=await act(review,'reviewContinue');assert.deepEqual(after.autoBench,review.autoBench);
});
test('opt-in streak boost is frozen before tip, capped, resets on defeat and never edits cards',async()=>{
 let s=await addSignings(await draft(123),2);s.opponentBoostEnabled=true;
 const original=structuredClone(s.pool);
 for(const [i,expected] of [0,0,0,0,1,2,3,4,5,5,0,1].entries()){
  const v=expeditionView(s);assert.equal(v.aiBoost,expected);
  const first=s.opponent.players[0];
  if(i<9)assert.equal(v.opponent.players[0].skills.three,Math.round(first.r[2]*(100+expected)/100));
  if(i===4){
   const start=await act(s,'liveStart'),after=await act(start,'liveNext',{fast:true});
   assert.equal(start.live.match.aiBoost,expected);assert.deepEqual(after.live.match.teams,start.live.match.teams);
   assert.equal(after.live.match.teams[1][0].pass,Math.round(first.pass*1.01));
  }
  s=await act(s,'play',{}, {runner:fake(i===9?1:0,1)});
  assert.equal(s.matches.at(-1).aiBoost,expected);
  s=await claim(s);
 }
 assert.deepEqual(s.pool,original);
});
test('playmaker is informational and a team with no eligible caller can still play',async()=>{
 const s=await draft(45);
 for(const id of s.roster)Object.assign(s.pool[id],{pass:70,handle:70});
 assert.ok(expeditionView(s).roster.every(p=>!p.playmaker&&p.courtBrain.id==='executor'));
 const live=await act(s,'liveStart');
 assert.equal(live.phase,'live');
 const marked=expeditionView(await draft(42)).roster.find(p=>p.playmaker);
 assert.ok(marked.courtBrain.maxPlays>=2);
});
test('core templates choose one starter, draft four other slots and keep legal boss rosters',async()=>{
 const initial=createExpedition({seed:42});
 assert.throws(()=>createExpedition({seed:42,template:'fake'}),/建队核心/);
 for(const id of initial.top15){
  let s=createExpedition({seed:42,template:id});
  s=await act(s,'hireCoach',{id:s.coachOffer.find(c=>c!=='grandma')});
  assert.deepEqual(s.roster,[id]);const slots=[];
  while(s.phase==='draft'){
   const v=expeditionView(s);slots.push(v.draftSlot);
   assert.ok(v.offer.slice(0,2).every(p=>p.positions.includes(v.draftSlot)));
   assert.ok(!s.offer.includes(id));
   s=await act(s,'draft',{id:s.offer[0]});
  }
  assert.equal(slots.length,4);assert.ok(!slots.includes(s.template.slot));
  assert.equal(s.roster.length,12);assert.equal(s.autoBench.length,0);
  const live=await act(s,'liveStart');assert.ok(live.live.snapshot.actions[0].plans[0].lineup.includes(id));
  for(const stage of s.route.slice(0,9).filter(r=>r.kind==='boss'))assert.ok(!s.bosses[stage.bossId].members.includes(id));
 }
});

test('Death Stare also qualifies after three nonconsecutive regular losses, never after just two separated losses',async()=>{
 let triggered=0,notTriggered=0;
 for(let seed=1;seed<=16;seed++){
  let s=createExpedition({seed:Math.imul(seed,0x9e3779b9)>>>0||1,template:'LeBron'});
  s=await act(s,'hireCoach',{id:s.coachOffer.find(id=>id!=='grandma')});
  while(s.phase==='draft')s=await act(s,'draft',{id:s.offer[0]});
  const order=[1,0,1,0,1];
  for(const [i,winner] of order.entries()){
   if(winner===1){s.cards.shield++;s=await act(s,'shield',{id:'LeBron'})}
   s=await act(s,'play',{}, {runner:fake(winner,1)});
   s=await claim(s);
   assert.ok(s.roster.includes('LeBron'));
   if(i<4)assert.equal(s.events.death.pending,false);
  }
  if(!s.events.death.pending){notTriggered++;continue}
  triggered++;assert.ok(expeditionView(s).activeEvents.some(e=>e.id==='death'));
  let actual;
  s=await act(s,'play',{}, {runner:async args=>{actual=args.teams[0].find(p=>p.n==='LeBron');return fake(0,1)(args)}});
  assert.equal(actual.pass,s.pool.LeBron.pass+5);assert.equal(s.events.death.used,true);
  s=await claim(s);s.cards.shield++;s=await act(s,'shield',{id:'LeBron'});
  s=await act(s,'play',{}, {runner:fake(1,1)});s=await claim(s);
  assert.equal(s.events.death.pending,false);assert.ok(!expeditionView(s).activeEvents.some(e=>e.id==='death'));
 }
 assert.ok(triggered>0&&notTriggered>0,'50% random trigger is neither impossible nor unconditional: '+triggered+'/'+notTriggered);
});

test('pre-existing random draft saves still use positional first round and fifth-round legend guarantee',async()=>{
 let s=createExpedition({seed:42});delete s.draftOrder;delete s.coreSlot;delete s.draftBudget;delete s.rosterLimit;delete s.cards.seat;
 s=await act(s,'hireCoach',{id:s.coachOffer.find(id=>id!=='grandma')});
 assert.equal(expeditionView(s).draftSlot,0);assert.equal(expeditionView(s).starRound,false);
 for(let i=0;i<4;i++)s=await act(s,'draft',{id:s.offer[0]});
 assert.equal(expeditionView(s).draftSlot,4);assert.ok(expeditionView(s).starRound);
 assert.ok(s.offer.every(id=>s.top15.includes(id)));
});
