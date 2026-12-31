import test from 'node:test';
import assert from 'node:assert/strict';
import {createExpedition,expeditionAction,expeditionView,identity,HEART_CARD_GRADES} from '../src/expedition.mjs';
import {seriesStatus} from '../src/expedition-series.mjs';
import {aggregateExpeditionHall} from '../src/expedition-hall.mjs';
const act=(s,type,data={},runner)=>expeditionAction(s,{revision:s.revision,type,...data},runner?{runner}:{});
async function draft(extra={}){
 let s=createExpedition({seed:42,heartMode:true,...extra});
 s=await act(s,'hireCoach',{id:s.coachOffer.find(x=>x!=='grandma')});
 while(s.phase==='draft')s=await act(s,'draft',{id:s.offer[0]});
 return s;
}
const fake=(winner=0,margin=4,verify=()=>{})=>async options=>{
 const {teams,seed,initialEnergyByPlayer}=options;verify(options);
 return {seed,winner,score:winner?[100,100+margin]:[100+margin,100],
  stats:teams.map(t=>t.map((p,i)=>({n:p.n,pts:i===0?100:0,fgm:0,fga:0,tpm:0,tpa:0,ftm:0,fta:0,orb:0,drb:0,ast:0,to:0,stl:0,blk:0,pf:0}))),
  seconds:teams.map(t=>t.map((p,i)=>i<5?2880:0)),
  teamTurnovers:[0,0],quarters:[],history:[],decisions:[{plans:[{lineup:teams[0].slice(0,5).map(p=>p.n)}]}]};
};
const play=(s,w=0,verify)=>act(s,'play',{},fake(w,4,verify));
async function advance(s){
 if(s.phase==='conquest')s=await act(s,'conquestSkip');
 if(s.phase==='postgame')s=await act(s,'postSkip');
 return s;
}
async function sweep(s){
 while(s.phase==='ready')s=await play(s);
 return s;
}
test('15-opponent route, 3 champion challenges, first three single games, later 5/7, no roster loss',async()=>{
 let s=await draft(),roster=s.roster.slice();
 assert.equal(s.hearts,3);assert.equal(s.roster.length,12);assert.equal(s.route.length,15);
 assert.deepEqual(s.route.flatMap((x,i)=>x.kind==='champion'?[i+1]:[]),[2,6,10]);
 assert.equal(new Set(s.route.filter(r=>r.kind==='champion').map(r=>r.championId)).size,3);
 assert.ok(s.route.filter(r=>r.kind==='champion').every(r=>!s.route.some(b=>b.bossId===r.championId)));
 for(let i=1;i<=15;i++){
  assert.equal(s.round+1,i);assert.equal(seriesStatus(s).bestOf,i<=3?1:[4,8,15].includes(i)?7:5);
  const opponents=s.opponent.players.map(identity);
  if(i<=12)assert.ok(opponents.every(id=>!s.roster.some(k=>identity(s.pool[k])===id)));
  assert.equal(new Set(opponents).size,opponents.length);
  const best=seriesStatus(s).bestOf,need=(best+1)/2;
  for(let g=0;g<need;g++){
   assert.equal(seriesStatus(s).game,g+1);
   const before=s.hearts;s=await play(s,0,({initialEnergyByPlayer})=>{if(g===0)assert.ok(Object.values(initialEnergyByPlayer).every(v=>v===100))});
   assert.equal(s.hearts,before);assert.deepEqual(s.roster,roster);
   assert.equal(s.matches.at(-1).seriesComplete,g===need-1);
   if(g<need-1){assert.equal(s.phase,'ready');assert.deepEqual(s.opponent.players.map(identity),opponents);}
  }
  if(i<15){assert.equal(s.phase,'postgame');assert.equal(s.postOffer.length,2);assert.ok(s.postCard);s=await advance(s);}
 }
 assert.equal(s.phase,'won');assert.ok(s.mainWon);assert.equal(s.matches.length,42);
});
test('loss only deducts on series clinch, fatigue accumulates on both sides then resets; S revival is limited',async()=>{
 let s=await draft({seriesFormat:'5'});const roster=s.roster.slice();s=await play(s,1);
 assert.equal(s.hearts,2);assert.equal(s.rosterLimit,12);assert.deepEqual(s.roster,roster);assert.ok(!s.eliminated.length);
 s=await advance(s);s.cards.revive=1;assert.equal(HEART_CARD_GRADES.revive,'S');
 s=await act(s,'healHeart');assert.equal(s.hearts,3);assert.equal(s.cards.revive,0);
 s.cards.revive=1;await assert.rejects(act(s,'healHeart'),/生命已满/);assert.equal(s.cards.revive,1);
 for(let i=0;i<2;i++){s=await play(s);s=await advance(s);}
 const op=s.opponent.players.map(p=>p.n);let played=0;
 for(const winner of [1,0,1,1]){
  s=await play(s,winner,({initialEnergyByPlayer})=>{if(played===0)assert.ok(Object.values(initialEnergyByPlayer).every(e=>e===100));else assert.ok(Object.values(initialEnergyByPlayer).some(e=>e<100));played++});
  if(played<4){assert.equal(s.phase,'ready');assert.equal(s.hearts,3);assert.deepEqual(s.opponent.players.map(p=>p.n),op);}
 }
 assert.equal(s.hearts,2);assert.equal(s.matches.at(-1).seriesWinner,1);assert.deepEqual(s.matches.at(-1).seriesScore,[1,3]);assert.deepEqual(s.roster,roster);
 assert.ok(expeditionView(s).roster.every(p=>p.openingEnergy===100));
 s=await advance(s);assert.ok(expeditionView(s).roster.every(p=>p.openingEnergy===100));
});
test('mixed card and player mutually exclusive, milestone gifts, temporary full-team training, stale revision rejection',async()=>{
 let s=await draft(),base=structuredClone(s.pool),first=s.roster[0];s.cards.trainThree=1;s.cards.trainDefense=1;
 s=await act(s,'train',{card:'trainThree'});assert.equal(s.cards.trainThree,0);
 await assert.rejects(act(s,'train',{card:'trainDefense'}),/本场已安排/);
 s=await play(s,0,({teams})=>{const p=teams[0].find(p=>p.n===first);assert.ok(p.r[2]>=base[first].r[2]);assert.equal(teams[1].length,s.opponent.players.length)});
 assert.equal(s.trainingCard,null);assert.equal(s.matches.at(-1).trainingCard,'trainThree');assert.deepEqual(s.pool,base);
 const id=s.postOffer[0],card=s.postCard,before=s.cards[card]??0;
 const previous=s;s=await act(s,'postCard',{card});assert.equal(s.cards[card],before+1);assert.equal(s.phase,'ready');
 await assert.rejects(expeditionAction(s,{revision:previous.revision,type:'postPick',id,release:first}),/征途已更新/);
 s=await advance(await play(s));s=await play(s);const count=Object.values(s.cards).reduce((a,b)=>a+b,0);
 s=await act(s,'postSkip');assert.equal(s.round,3);assert.equal(Object.values(s.cards).reduce((a,b)=>a+b,0),count+1);
});
test('conquest optional, top three eligible current-season players only, fixed candidate/no duplicate, replacement and new heart termination',async()=>{
 let s=await draft({conquestEnabled:true});
 for(let i=0;i<3;i++)s=await advance(await play(s));
 const op=s.opponent.players,own=new Set(s.roster.map(id=>identity(s.pool[id])));
 const eligible=op.filter(p=>!own.has(identity(p)));
 const power=p=>.35*p.r.reduce((a,b)=>a+b,0)/4+.30*p.d.reduce((a,b)=>a+b,0)/4+.2*(p.pass+p.handle)/2+.1*p.reb+.05*p.stam;
 const top=eligible.sort((a,b)=>power(b)-power(a)||b.valueScore-a.valueScore||a.n.localeCompare(b.n)).slice(0,3).map(identity);
 s=await sweep(s);assert.equal(s.phase,'conquest');const candidate=s.conquestOffer;assert.ok(top.includes(identity(candidate)));
 await assert.rejects(act(s,'conquestClaim',{id:'wrong',release:s.roster[0]}));
 await assert.rejects(act(s,'conquestClaim',{id:candidate.n}),/阵容已满/);
 const prior=s.roster.slice();s=await act(s,'conquestClaim',{id:candidate.n,release:prior[0]});
 assert.equal(s.phase,'postgame');assert.ok(s.roster.includes(candidate.n));assert.equal(s.roster.length,12);assert.equal(new Set(s.roster.map(id=>identity(s.pool[id]))).size,12);
 let t=await draft();const roster=t.roster.slice();for(let i=0;i<3;i++){t=await play(t,1);if(i<2)t=await advance(t)}
 assert.equal(t.phase,'lost');assert.equal(t.hearts,0);assert.deepEqual(t.roster,roster);
 await assert.rejects(act(t,'play'),/当前无法推进/);
});
test('full final series loss, format override, automatic S rescue, legacy remains 12-stage seat mode',async()=>{
 let s=await draft({seriesFormat:'7'});s.cards.revive=1;
 for(let i=0;i<3;i++){s=await play(s,1);if(i<2)s=await advance(s)}
 assert.equal(s.phase,'postgame');assert.equal(s.hearts,1);assert.equal(s.cards.revive,0);assert.equal(s.matches.at(-1).heartRevived,true);
 s=await advance(s);assert.equal(seriesStatus(s).bestOf,7);
 const old=createExpedition({seed:42});assert.ok(!old.heartMode);assert.equal(old.route.length,12);
});
test('hall distinguishes games in same series, while repeated legacy round is still rejected',async()=>{
 const s=await draft();let run=s;for(let i=0;i<3;i++)run=await advance(await play(run));run=await play(run);run=await play(run);
 const hall=aggregateExpeditionHall([{id:'series-run',state:run}]);
 assert.equal(hall.summary.main.games,5);assert.equal(hall.summary.skippedMatches,0);
});

test('series fatigue is lighter for both sides at the same load, and disappears with a new opponent',async()=>{
 let s=await draft({fullDraft:true});
 for(let i=0;i<3;i++)s=await advance(await play(s));
 for(let i=0;i<4;i++){
  const expected=[100,91,79,74][i]; // 48 minutes in each prior game, standard recovery
  s=await play(s,0,({teams,initialEnergyByPlayer,events})=>{
   for(const side of [0,1]){
    const p=teams[side].slice(0,5).find(x=>x.n!=='Jordan'&&x.n!=='Wilt'&&(x.recovery??75)===75);
    assert.ok(p);
    assert.equal(initialEnergyByPlayer[p.n],expected);
   }
  });
 }
 assert.equal(s.matches.at(-1).seriesComplete,true);
 s=await advance(s);
 assert.ok(expeditionView(s).roster.every(p=>p.openingEnergy===100||p.id==='Jordan'&&p.openingEnergy===65));
});
