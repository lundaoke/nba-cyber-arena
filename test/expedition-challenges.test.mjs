import test from 'node:test';
import assert from 'node:assert/strict';
import {createExpedition,expeditionAction,expeditionView,expeditionChallengeCatalog,expeditionChallengeProgress,expeditionPoolOptions} from '../src/expedition.mjs';
import {newExpeditionChallenge,evaluateExpeditionChallenge} from '../src/expedition-challenges.mjs';

const act=(s,type,extra={},opts)=>expeditionAction(s,{revision:s.revision,type,...extra},opts);
const card=(i,extra={})=>({n:'test-'+i,valueScore:1,canonicalId:'person-'+i,pos:[i%5],nationalities:['USA'],...extra});
const testGame=(players,seconds,{winner=0,lineups=[]}={})=>({winner,stats:[players.map(p=>({n:p.n})),[]],seconds:[seconds,[]],history:lineups.map(lineup=>({lineup:[lineup,[]]}))});
const evaluate=(id,team,result,meta={regularRound:1})=>evaluateExpeditionChallenge(newExpeditionChallenge(id),team,result,meta);

test('catalog optional; defaults and legacy saves do not change seeded state or introduce fields',async()=>{
 const all=expeditionChallengeCatalog();assert.deepEqual(all.map(x=>x.id),['underdog','twin-towers','international','no-superstar']);
 assert.ok(all.every(x=>x.label&&x.goals.length>=3&&x.hint&&x.target));
 const a=createExpedition({seed:103}),b=createExpedition({seed:103,challenge:'none'});
 assert.deepEqual(a,b);assert.ok(!('challenge' in expeditionView(a)));assert.equal(expeditionChallengeProgress(a),null);
 assert.throws(()=>createExpedition({seed:103,challenge:'fake'}));
 const chosen=createExpedition({seed:103,challenge:'international'});assert.deepEqual(chosen.challenge,{version:1,id:'international'});
 assert.equal(expeditionView(chosen).challenge.status,'active');
 assert.deepEqual(expeditionView(JSON.parse(JSON.stringify(chosen))).challenge,expeditionView(chosen).challenge);
 await assert.rejects(act(chosen,'challenge',{id:'underdog'}));
});
test('underdog and international achievements measure actual minutes, not bench counts/USA team affiliation',()=>{
 const players=[card(0,{valueScore:2.5,nationalities:['USA','AUS'],basketballCountry:'USA'}),
  card(1,{valueScore:3,nationalities:['USA','NGA'],basketballCountry:'USA'}),
  card(2,{valueScore:2.5,nationalities:[],basketballCountry:'CAN'}),
  card(3,{valueScore:3,nationalities:['USA'],birthCountry:'FRA'}),card(4,{valueScore:4,nationalities:['USA']})];
 let r=testGame(players,[500,0,500,500,500]);
 assert.equal(evaluate('underdog',players,r).qualified,true);
 assert.equal(evaluate('international',players,r).qualified,true);
 assert.equal(evaluate('international',players,r).metrics.eligibleSeconds,1000);
 r=testGame(players,[0,0,0,1000,1000]);
 assert.equal(evaluate('underdog',players,r).qualified,false);
 assert.equal(evaluate('international',players,r).qualified,false);
 r=testGame(players,[500,0,500,500,501]);
 assert.equal(evaluate('underdog',players,r).qualified,false);
 assert.equal(evaluate('international',players,r).qualified,false);
 r=testGame(players,[500,0,500,500,500],{winner:1});
 assert.equal(evaluate('international',players,r).conditionMet,true);assert.equal(evaluate('international',players,r).qualified,false);
 assert.equal(evaluate('international',players,{winner:0}).verified,false);
});
test('twin towers requires two actual in-game players, center coverage, 8 minute threshold and 20% valid lineup records',()=>{
 const team=[card(0),card(1),card(2),card(3,{pos:[3]}),card(4,{pos:[4]}),card(5,{pos:[0]})];
 const pair=team.slice(0,5).map(x=>x.n),apart=[...team.slice(0,4).map(x=>x.n),team[5].n];
 let r=testGame(team,[720,720,720,480,480,720],{lineups:[pair,apart,apart,apart,apart]});
 let e=evaluate('twin-towers',team,r);assert.equal(e.qualified,true);assert.equal(e.metrics.twinLineups,1);assert.equal(e.metrics.share,.2);
 r.seconds[0][4]=479;assert.equal(evaluate('twin-towers',team,r).qualified,false);
 r.seconds[0][4]=480;r.history.push({lineup:[apart,[]]});assert.equal(evaluate('twin-towers',team,r).qualified,false);
 r.history=[];assert.equal(evaluate('twin-towers',team,r).verified,false);
 const noCenter=team.map(x=>({...x,pos:x.pos.includes(4)?[3]:x.pos}));
 assert.equal(evaluate('twin-towers',noCenter,testGame(noCenter,[720,720,720,480,480,720],{lineups:[pair]})).qualified,false);
});
test('no-superstar examines whole game snapshot including non-playing superstar, not only actual minutes',()=>{
 const team=Array.from({length:6},(_,i)=>card(i,{valueScore:5.5}));
 const r=testGame(team,[600,600,600,600,600,0]);
 assert.equal(evaluate('no-superstar',team,r).qualified,true);
 const withStar=team.map((p,i)=>i===5?{...p,valueScore:6}:p);
 const e=evaluate('no-superstar',withStar,r);assert.equal(e.qualified,false);
 assert.equal(e.metrics.superstars[0].id,'test-5');
});
test('challenge counts only distinct regular wins with final evidence, rejects hidden games and permanent no-star breach',()=>{
 const team=Array.from({length:5},(_,i)=>card(i));
 const r=testGame(team,[720,720,720,720,720]);
 const c=newExpeditionChallenge('underdog');
 const rec=(i,final=false,hidden=false)=>({hidden,result:r,challengeEvidence:evaluateExpeditionChallenge(c,team,r,{regularRound:i,finalRegular:final,hidden})});
 const s={challenge:c,matches:[...Array.from({length:5},(_,i)=>rec(i+1)),rec(6,false,true),rec(1)],phase:'ready',mainWon:false};
 let v=expeditionChallengeProgress(s);assert.equal(v.progress.qualifiedWins,5);assert.equal(v.status,'active');
 s.matches.push(rec(12,true));s.mainWon=true;s.phase='won';v=expeditionChallengeProgress(s);assert.equal(v.status,'achieved');
 s.matches.at(-1).result={...r,winner:1};assert.equal(expeditionChallengeProgress(s).status,'failed');

 const ns=newExpeditionChallenge('no-superstar');
 const match=(i,players,final=false)=>({result:r,challengeEvidence:evaluateExpeditionChallenge(ns,players,r,{regularRound:i,finalRegular:final})});
 const run={challenge:ns,matches:[match(1,team.map((p,i)=>i===0?{...p,valueScore:8}:p)),match(2,team)],phase:'ready',mainWon:false};
 assert.equal(expeditionChallengeProgress(run).status,'failed');assert.ok(expeditionChallengeProgress(run).progress.permanentViolation);
 run.matches.push(match(3,team),match(12,team,true));run.mainWon=true;run.phase='won';
 assert.equal(expeditionChallengeProgress(run).status,'failed');
});
test('no-superstar compatible opening/refresh in each era pool, prevents forced superstar gift and incompatible template',async()=>{
 for(const preset of expeditionPoolOptions()){
  assert.throws(()=>createExpedition({seed:52,poolPreset:preset.id,template:preset.templates[0].id,challenge:'no-superstar'}),/取消预选/);
  let s=createExpedition({seed:52,poolPreset:preset.id,challenge:'no-superstar'});
  assert.ok(!s.coachOffer.includes('grandma'));
  s=await act(s,'hireCoach',{id:s.coachOffer[0]});
  assert.ok(s.offer.every(id=>s.pool[id].valueScore<6));
  s=await act(s,'refreshOne',{id:s.offer[0]});assert.ok(s.offer.every(id=>s.pool[id].valueScore<6));
  const kept=s.offer[0];
  s=await act(s,'refresh');assert.ok(s.offer.every(id=>s.pool[id].valueScore<6));
  assert.equal(s.offer[0],kept);
  await assert.rejects(act(s,'refreshOne',{id:kept}));
  for(let i=0;i<5;i++){
   const pick=s.offer.find(id=>s.pool[id].valueScore<6);assert.ok(pick,'offer must include non-superstar');
   s=await act(s,'draft',{id:pick});
  }
  assert.equal(s.phase,'ready');assert.equal(s.roster.length,12);assert.ok(s.roster.every(id=>s.pool[id].valueScore<6));
 }
});
test('actual expedition state machine stores completed game participation evidence, not client counters',async()=>{
 let s=createExpedition({seed:52,challenge:'underdog'});
 s=await act(s,'hireCoach',{id:s.coachOffer.find(c=>c!=='grandma')});
 for(let i=0;i<5;i++)s=await act(s,'draft',{id:s.offer[0]});
 const before=structuredClone(s);
 s=await act(s,'play',{qualifiedWins:999});
 const m=s.matches.at(-1),e=m.challengeEvidence;
 assert.ok(e.verified);assert.equal(e.metrics.totalSeconds,m.result.seconds[0].reduce((a,b)=>a+b,0));
 assert.equal(e.metrics.eligibleSeconds,m.result.seconds[0].reduce((n,t,i)=>n+(m.teams[0][i].valueScore<=2.5?t:0),0));
 assert.equal(e.qualified,m.result.winner===0&&e.conditionMet);
 assert.equal(expeditionView(s).challenge.progress.qualifiedWins,e.qualified?1:0);
 assert.deepEqual(expeditionView(s).matches.at(-1).challengeEvidence,e);
 assert.deepEqual(expeditionChallengeProgress(JSON.parse(JSON.stringify(s))),expeditionChallengeProgress(s));
 assert.equal(before.matches.length,0);
});
test('actual state machine produces twin lineup evidence and no-star full-roster evidence',async()=>{
 for(const challenge of ['twin-towers','no-superstar']){
  let s=createExpedition({seed:52,challenge});
  s=await act(s,'hireCoach',{id:s.coachOffer.find(c=>c!=='grandma')});
  for(let i=0;i<5;i++){
   const pick=challenge==='no-superstar'?s.offer.find(id=>s.pool[id].valueScore<6):s.offer.find(id=>s.pool[id].pos.includes(4))??s.offer[0];
   s=await act(s,'draft',{id:pick});
  }
  s=await act(s,'play');const m=s.matches.at(-1),e=m.challengeEvidence;
  assert.ok(e.verified,e.reason);
  if(challenge==='twin-towers'){
   assert.equal(e.metrics.totalLineups,m.result.history.filter(h=>Array.isArray(h.lineup?.[0])&&h.lineup[0].length===5).length);
   assert.ok(e.metrics.totalLineups>0);
  }else{assert.equal(e.conditionMet,true);assert.deepEqual(e.metrics.superstars,[]);assert.equal(e.metrics.rosterSize,m.teams[0].length);}
 }
});

test('optional achievement goals scale with chosen difficulty without changing match rules',()=>{
 for(const [difficulty,target] of [['easy',4],['normal',6],['hard',8]]){
  const a=createExpedition({seed:33,difficulty,challenge:'international'}),b=createExpedition({seed:33,difficulty});
  assert.equal(expeditionChallengeProgress(a).progress.target,target);assert.deepEqual(a.rules,b.rules);assert.deepEqual(a.route,b.route);
  assert.equal(expeditionChallengeProgress(createExpedition({seed:33,difficulty,challenge:'no-superstar'})).progress.target,3);
 }
});
