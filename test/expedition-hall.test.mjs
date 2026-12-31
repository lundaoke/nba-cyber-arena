import {combinedHistoryList,expeditionHistoryId} from '../src/expedition-history.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {aggregateExpeditionHall,lineupHallCandidate} from '../src/expedition-hall.mjs';
import {createExpeditionStore} from '../src/expedition-store.mjs';
import {createStores} from '../mobile/runtime/stores.mjs';

const ids=['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'];
const people=Array.from({length:5},(_,i)=>({id:'p'+i,canonicalId:i===0?'legend':('p'+i),name:'Player '+i,fullName:'Player '+i,valueScore:i===0?8:1,season:'2000–01'}));
const opponents=people.map((p,i)=>({...p,id:'o'+i,canonicalId:'o'+i}));
function box(p,pts,ast=0,reb=0){return {n:p.id,pts,ast,orb:0,drb:reb,fgm:0,fga:0,ftm:0,fta:0,stl:0,blk:0,pf:0,to:0}}
function match({win=true,hidden=false,mirror=false,round=1,history=true}={}){
 const own=people.map(p=>({...p}));if(mirror){own[0].id='mirror-0-p0';own[0].name='Clone'}
 const score=win?[60,40]:[40,60];
 const stats=[own.map((p,i)=>box(p,i===0?score[0]:0,i===0?12:0,i===0?21:0)),opponents.map((p,i)=>box(p,i===0?score[1]:0))];
 const h=Array.from({length:10},(_,i)=>({team:i%2,lineup:[own.map(p=>p.id),opponents.map(p=>p.id)],before:[i*2,i],score:[i*2+2,i+1]}));
 return {round,hidden,opponent:'Opponent',teams:[own,opponents],result:{winner:win?0:1,score,stats,seconds:[Array(5).fill(100),Array(5).fill(100)],...(history?{history:h}:{})},mvp:{id:own[0].id,canonicalId:'legend',side:0}};
}
const pool=Object.fromEntries(people.map(p=>[p.id,{...p,n:p.id,cn:p.name}]));
function run(id,matches,state={}){return {id,updatedAt:'2026-12-28T00:00:00Z',state:{schema:1,revision:matches.length,phase:'ready',pool,roster:['p0'],top15:['p0'],matches,...state}}}
test('hall counts committed wins, main/hidden streaks, actual records, canonical medals and legends, never live game',()=>{
 const a=run(ids[0],[match(),match({mirror:true,round:2}),match({hidden:true,win:false,round:3}),match({round:4})],{phase:'review',reviewNext:'won',mainWon:true,live:{result:{winner:0,score:[500,2]}}});
 const b=run(ids[1],[match({win:false})],{phase:'lost'});
 const before=structuredClone([a,b]),h=aggregateExpeditionHall([b,a,a]);
 assert.deepEqual([a,b],before);assert.deepEqual(h,aggregateExpeditionHall([a,b]));
 assert.deepEqual(h.summary.main,{games:4,wins:3,losses:1,longestWinStreak:3});
 assert.deepEqual(h.summary.hidden,{games:1,wins:0,losses:1,longestWinStreak:0});
 assert.equal(h.summary.runs,2);assert.equal(h.summary.completed,2);assert.equal(h.summary.champions,1);
 assert.equal(h.records.main.points.value,60);assert.equal(h.records.main.assists.value,12);assert.equal(h.records.main.rebounds.value,21);
 assert.equal(h.records.main.bestLineup.basis,'possession-start');assert.equal(h.records.main.bestLineup.netPer100,100);
 assert.equal(h.gameMvp[0].player.canonicalId,'legend');assert.equal(h.gameMvp[0].main,4);assert.equal(h.gameMvp[0].hidden,1);
 assert.equal(h.legends[0].runs,2);assert.equal(h.legends[0].playedGames,5);assert.equal(h.campaignMvp[0].runs,2);
 assert.ok(!JSON.stringify(h).includes('"live"'));
});
test('corrupt runs/matches are skipped, missing old box/history does not invent records or wins',()=>{
 const broken=match();broken.result.score=[10,10];
 const old=match({history:false,round:2});delete old.result.stats;delete old.result.seconds;
 const start=run(ids[0],[broken,old],{phase:'live',live:match()});
 const h=aggregateExpeditionHall([null,start],{unreadableRuns:1});
 assert.equal(h.summary.unreadableRuns,2);assert.equal(h.summary.skippedMatches,1);assert.equal(h.summary.missingStatsGames,1);
 assert.equal(h.summary.main.games,1);assert.equal(h.records.main.points,null);assert.equal(h.records.main.bestLineup,null);assert.equal(h.summary.champions,0);
 assert.equal(h.legends[0].playedGames,0);assert.equal(h.campaignMvp.length,0);
});
test('best lineup requires ten valid observed five-player possession starts and actual canonical identity',()=>{
 const m=match();assert.equal(lineupHallCandidate(m).possessions,10);
 m.result.history.pop();assert.equal(lineupHallCandidate(m),null);
 m.result.history.push({team:0,lineup:[['p0','p0','p2','p3','p4']],before:[0,0],score:[1,0]});assert.equal(lineupHallCandidate(m),null);
});
test('challenge achievement comes from qualifying committed regular matches and terminal main win',()=>{
 const matches=Array.from({length:3},(_,i)=>({...match({round:i+1}),challengeEvidence:{version:1,id:'no-superstar',regularRound:i+1,verified:true,conditionMet:true,won:true,qualified:true,finalRegular:i===2}}));
 const row=run(ids[0],matches,{phase:'won',mainWon:true,challenge:{id:'no-superstar',version:1}});
 const result=aggregateExpeditionHall([row]);
 assert.equal(result.achievements.find(x=>x.id==='challenge-no-superstar')?.count,1);
 row.state.matches[2].result.winner=1; // corrupt score/winner must not qualify
 assert.equal(aggregateExpeditionHall([row]).achievements.find(x=>x.id==='challenge-no-superstar').earned,false);
});
function memory(){
 const tables=new Map(),table=name=>{if(!tables.has(name))tables.set(name,new Map());return tables.get(name)};
 const key=JSON.stringify,get=(name,id)=>structuredClone(table(name).get(key(id)));
 return {get,list:name=>structuredClone([...table(name).values()]),update(names,id,fn){const writes=[];function put(name,id,value){assert.ok(names.includes(name));const copy=structuredClone(value);writes.push(()=>table(name).set(key(id),copy))}const result=fn(get(names[0],id),{put,add:put});for(const write of writes)write();return result},close(){}};
}
async function play(store){
 let r=await store.create({seed:41,challenge:'underdog',simulation:'classic'});
 assert.equal(r.simulation,'spatial');
 assert.equal(r.challenge.id,'underdog');
 r=await store.action(r.id,{revision:r.revision,type:'hireCoach',id:r.coachOffer.find(x=>x.id!=='grandma').id});
 while(r.phase==='draft')r=await store.action(r.id,{revision:r.revision,type:'draft',id:r.offer[0].id});
 assert.equal((await store.hall()).summary.main.games,0);
 r=await store.action(r.id,{revision:r.revision,type:'play'});
 return r;
}
test('desktop actual save and restart: hall is deterministic and does not alter files, corrupt save preserved',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'nba-hall-test-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const store=createExpeditionStore({directory:dir}),r=await play(store),path=join(dir,r.id+'.json');
 await writeFile(join(dir,ids[0]+'.json'),'corrupt');const raw=await readFile(path);
 const reopened=createExpeditionStore({directory:dir}),h=reopened.hall();
 const saved=JSON.parse(raw).state;assert.ok(saved.acquiredPlayers.length>=8);assert.ok(saved.roster.every(id=>saved.acquiredPlayers.includes(id)));
 assert.equal(h.summary.main.games,1);assert.equal(h.summary.unreadableRuns,1);assert.equal(h.summary.missingStatsGames,0);
 assert.equal(h.statistics.warmup.games,1);assert.equal(h.statistics.regular.games,0);assert.equal(h.statistics.all.completeBoxGames,1);assert.equal(h.statistics.all.points,r.matches[0].score[0]);assert.equal(milestone(h,'first-main-win').earned,false);
 assert.ok(h.records.main.bestLineup?.possessions>=10);assert.deepEqual(reopened.hall(),h);assert.deepEqual(await readFile(path),raw);
 assert.equal((await readFile(join(dir,ids[0]+'.json'),'utf8')),'corrupt');
 const archive=await combinedHistoryList(null,reopened);assert.equal(archive.total,1);assert.equal(archive.items[0].mode,'expedition');assert.equal(archive.items[0].dateEstimated,false);
 const key=expeditionHistoryId(archive.items[0].id),record=reopened.historyRecord(key.runId,key.index);assert.deepEqual(record.result.score,r.matches[0].score);assert.ok(record.result.history.length>0);assert.equal(record.teams[0].players.length,15);assert.deepEqual(await readFile(path),raw);
 assert.equal(reopened.list().runs[0].challenge,'underdog');assert.equal(reopened.list().challenges.length,4);
});
test('mobile actual store commits compact candidate and legacy replay lookup is read-only',async()=>{
 const db=memory(),store=createStores(db).expedition,r=await play(store);
 const before=db.get('runs',r.id);
 assert.ok(before.state.matches[0].hallLineup?.possessions>=10);
 assert.equal(before.state.matches[0].result.history,undefined);
 const h=await store.hall();assert.equal(h.summary.main.games,1);
 assert.equal(h.statistics.warmup.games,1);assert.equal(h.statistics.regular.games,0);assert.equal(h.statistics.all.completeBoxGames,1);assert.equal(h.statistics.all.points,r.matches[0].score[0]);
 assert.ok(h.records.main.bestLineup?.possessions>=10);assert.deepEqual(await store.hall(),h);assert.deepEqual(db.get('runs',r.id),before);
 // Emulate a previous released version: remove cached Hall candidate while
 // retaining its already committed replay. Hall must derive identical stats.
 db.update(['runs'],r.id,(_,tx)=>{const copy=structuredClone(before);delete copy.state.matches[0].hallLineup;tx.put('runs',r.id,copy)});
 const legacy=db.get('runs',r.id);
 assert.deepEqual(await store.hall(),h);assert.deepEqual(db.get('runs',r.id),legacy);
 const union=await combinedHistoryList(null,store);assert.equal(union.total,1);assert.equal(union.items[0].dateEstimated,false);
 const key=expeditionHistoryId(union.items[0].id),replay=await store.historyRecord(key.runId,key.index);assert.ok(replay.result.history.length>0);assert.deepEqual(replay.result.score,r.matches[0].score);assert.deepEqual(db.get('runs',r.id),legacy);
 assert.equal((await store.list()).runs[0].challenge,'underdog');
});

test('duplicate stored rounds do not count and an impossible champion without a committed win is not credited',()=>{
 const first=match(),row=run(ids[0],[first,structuredClone(first)]);
 const h=aggregateExpeditionHall([row]);assert.equal(h.summary.main.games,1);assert.equal(h.summary.skippedMatches,1);
 assert.equal(aggregateExpeditionHall([run(ids[1],[],{phase:'won',mainWon:true})]).summary.champions,0);
});

test('acquired-but-released legend is collected without inventing an appearance',()=>{
 const row=run(ids[0],[],{roster:[],acquiredPlayers:['p0','p0','not-a-player']});
 const h=aggregateExpeditionHall([row]);assert.equal(h.legends.length,1);assert.equal(h.legends[0].runs,1);assert.equal(h.legends[0].playedGames,0);
});

const milestone=(hall,key)=>hall.milestones.find(m=>m.id===key);
function statisticalMatch(options={}){
 const m=match(options);
 for(const [side,rows] of m.result.stats.entries()){
  for(const p of rows){p.tpm=0;p.tpa=0}
  const player=rows[0];
  player.fga=30;player.fgm=player.pts/2;
  if(player.pts===60){
   player.fgm=25;player.tpm=10;player.tpa=12;player.ast=15;player.stl=5;player.blk=5;
  }
 }
 return m;
}
test('dashboard separates warm-up, formal and hidden games, keeps truthful cumulative metrics and milestone progress',()=>{
 const warm={...statisticalMatch({round:1}),warmup:true};
 const loss=statisticalMatch({round:2,win:false});
 const win=statisticalMatch({round:3,mirror:true});
 const hidden=statisticalMatch({round:4,hidden:true});
 const row=run(ids[0],[warm,loss,win,hidden],{phase:'won',mainWon:true,route:[{}, {}, {}, {hidden:true}]});
 const h=aggregateExpeditionHall([row,structuredClone(row)]);
 const {regular,warmup,hidden:bonus,all,records,players}=h.statistics;
 assert.deepEqual([regular.games,warmup.games,bonus.games,all.games],[2,1,1,4]);
 assert.deepEqual([regular.wins,warmup.wins,bonus.wins,all.wins],[1,1,1,3]);
 assert.equal(regular.points,100);assert.equal(regular.pointsAgainst,100);
 assert.equal(regular.pointsPerGame,50);assert.equal(regular.winRate,.5);
 assert.equal(regular.completeBoxGames,2);assert.equal(regular.missingBoxGames,0);
 assert.equal(regular.threeMade,10);assert.equal(regular.threeAttempts,12);assert.equal(regular.threeBoxGames,2);
 assert.equal(regular.assists,27);assert.equal(regular.rebounds,42);assert.equal(regular.tripleDoubles,2);
 assert.equal(regular.minutes,Math.round(1000/60*100)/100);
 assert.equal(records.regular.points.value,60);assert.equal(records.regular.threeMade.value,10);
 const legend=players.find(p=>p.player.canonicalId==='legend');
 assert.equal(legend.games,4);assert.equal(legend.regularGames,2);assert.equal(legend.warmupGames,1);assert.equal(legend.hiddenGames,1);
 assert.equal(legend.points,220);assert.equal(legend.threeMade,30);assert.equal(legend.threeBoxGames,4);
 assert.equal(legend.pointsPerGame,55);
 assert.equal(milestone(h,'first-main-win').earned,true);
 assert.equal(milestone(h,'ten-main-wins').current,1);assert.equal(milestone(h,'ten-main-wins').target,10);
 assert.equal(milestone(h,'three-main-streak').earned,false);
 assert.equal(milestone(h,'main-champion').earned,true);
 assert.equal(milestone(h,'unbeaten-main').earned,false);
 assert.equal(milestone(h,'hidden-win').earned,true);
 assert.equal(milestone(h,'ten-threes').earned,true);
 assert.equal(milestone(h,'triple-double').earned,true);
 assert.equal(milestone(h,'five-legends').current,1);
 assert.equal(new Set(h.milestones.map(m=>m.id)).size,h.milestones.length);
 assert.ok(h.milestones.every(m=>m.earned===(m.current>=m.target)&&m.current>=0&&m.target>0&&m.description&&m.unit));
});
test('no progression from empty, live, warm-up-only, malformed duplicate or incomplete records',()=>{
 const empty=aggregateExpeditionHall([]);
 assert.ok(empty.milestones.every(m=>!m.earned&&m.current===0));assert.equal(empty.statistics.regular.winRate,null);assert.equal(empty.statistics.regular.pointsPerGame,null);
 const warm={...statisticalMatch({round:1}),warmup:true};
 const row=run(ids[0],[warm],{mainWon:true,phase:'won',live:{result:{winner:0,score:[999,1]}}});
 const onlyWarm=aggregateExpeditionHall([row]);
 assert.equal(milestone(onlyWarm,'first-main-win').earned,false);assert.equal(milestone(onlyWarm,'fifty-points').earned,false);
 assert.equal(milestone(onlyWarm,'main-champion').earned,false);
 const old=match({round:2});delete old.result.stats;delete old.result.seconds;
 const invalid=statisticalMatch({round:3});invalid.result.score=[30,30];
 const h=aggregateExpeditionHall([run(ids[0],[warm,old,structuredClone(old),invalid],{phase:'won',mainWon:true})]);
 assert.equal(h.statistics.regular.games,1);assert.equal(h.statistics.regular.wins,1);
 assert.equal(h.statistics.regular.points,60);assert.equal(h.statistics.regular.completeBoxGames,0);assert.equal(h.statistics.regular.missingBoxGames,1);
 assert.equal(h.statistics.regular.assistsPerGame,null);assert.equal(h.statistics.regular.threePointRate,null);
 assert.equal(milestone(h,'first-main-win').earned,true);assert.equal(milestone(h,'fifty-points').earned,false);
 assert.equal(milestone(h,'ten-threes').earned,false);assert.equal(milestone(h,'main-champion').earned,false);
 assert.equal(h.statistics.players.find(p=>p.player.canonicalId==='legend').games,1);
 assert.equal(h.summary.skippedMatches,2);
});
test('series champion milestone requires an actual completed final regular series win',()=>{
 const start=statisticalMatch({round:1});
 const final=statisticalMatch({round:2});
 const state={heartMode:true,phase:'review',reviewNext:'won',mainWon:true,route:[{},{}]};
 Object.assign(start,{seriesGame:1,seriesBestOf:1,seriesScore:[1,0],seriesComplete:true,seriesWinner:0});
 Object.assign(final,{seriesGame:1,seriesBestOf:5,seriesScore:[1,0],seriesComplete:false,seriesWinner:null});
 const row=run(ids[0],[start,final],state);
 assert.equal(milestone(aggregateExpeditionHall([row]),'main-champion').earned,false);
 const finale=[...Array.from({length:3},(_,i)=>({...statisticalMatch({round:2}),seriesGame:i+1,seriesBestOf:5,seriesScore:[i+1,0],seriesComplete:i===2,seriesWinner:i===2?0:null}))];
 const trueWon=run(ids[0],[start,...finale],state);
 const h=aggregateExpeditionHall([trueWon]);
 assert.equal(h.statistics.verifiedChampions,1);assert.equal(h.statistics.verifiedUnbeaten,1);
 assert.equal(milestone(h,'main-champion').earned,true);assert.equal(milestone(h,'unbeaten-main').earned,true);
 assert.equal(h.statistics.regular.games,4);assert.equal(h.statistics.regular.longestWinStreak,4);
 const wrongRound=run(ids[0],[start,...finale],{...state,route:[{},{},{}]});
 assert.equal(milestone(aggregateExpeditionHall([wrongRound]),'main-champion').earned,false);
});
test('legacy boxes preserve known metrics but do not fabricate three-point stats',()=>{
 const row=run(ids[0],[match({round:1}),statisticalMatch({round:2})]);
 const h=aggregateExpeditionHall([row]);
 assert.equal(h.statistics.regular.completeBoxGames,2);assert.equal(h.statistics.regular.threeBoxGames,1);
 assert.equal(h.statistics.regular.threeMade,10);assert.equal(h.statistics.regular.threePointRate,.8333);
 assert.equal(h.statistics.records.regular.threeMade.value,10);
 assert.equal(h.statistics.records.regular.threeMade.matchIndex,1);
});

test('a final series score cannot award a title without corresponding game results; hidden corruption cannot erase a completed main title',()=>{
 const finale={...statisticalMatch({round:2}),seriesGame:3,seriesBestOf:5,seriesScore:[3,0],seriesComplete:true,seriesWinner:0};
 const state={heartMode:true,phase:'won',mainWon:true,route:[{},{}]};
 const fake=run(ids[0],[finale],state);
 assert.equal(milestone(aggregateExpeditionHall([fake]),'main-champion').earned,false);
 const warm={...statisticalMatch({round:1}),warmup:true};
 const final=statisticalMatch({round:2});
 const brokenHidden=match({round:3,hidden:true});brokenHidden.result.score=[1,1];
 const main=run(ids[0],[warm,final,brokenHidden],{mainWon:true,phase:'won',route:[{},{},{hidden:true}]});
 const h=aggregateExpeditionHall([main]);
 assert.equal(milestone(h,'main-champion').earned,true);
 assert.equal(h.statistics.regular.mvpAwards,1);assert.equal(h.statistics.all.mvpAwards,2);
 assert.equal(milestone(h,'first-mvp').earned,true);
});

test('missing regular rounds cannot grant a new verified title or unbeaten achievement',()=>{
 const final=statisticalMatch({round:3});
 const h=aggregateExpeditionHall([run(ids[0],[final],{mainWon:true,phase:'won',route:[{},{},{}]})]);
 assert.equal(h.statistics.verifiedChampions,0);assert.equal(milestone(h,'unbeaten-main').earned,false);
});

test('new challenge milestone corroborates the saved final-round and full schedule, preserving the legacy challenge API',()=>{
 const matches=Array.from({length:3},(_,i)=>({...match({round:i+1}),challengeEvidence:{version:1,id:'no-superstar',regularRound:i+1,verified:true,conditionMet:true,won:true,qualified:true,finalRegular:i===2}}));
 const row=run(ids[0],matches,{phase:'won',mainWon:true,challenge:{id:'no-superstar',version:1},route:[{},{},{}]});
 let h=aggregateExpeditionHall([row]);
 assert.equal(milestone(h,'challenge-no-superstar').earned,true);
 assert.equal(milestone(h,'all-challenges').current,1);
 row.state.route.push({});
 h=aggregateExpeditionHall([row]);
 assert.equal(h.achievements.find(x=>x.id==='challenge-no-superstar').earned,true); // legacy summary retained
 assert.equal(milestone(h,'challenge-no-superstar').earned,false);
 assert.equal(milestone(h,'all-challenges').current,0);
});
