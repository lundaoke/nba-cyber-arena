import test from 'node:test';
import assert from 'node:assert/strict';
import {createExpedition,expeditionAction,expeditionView,starterLossChance,lossSeats,CARD_COPIES,CARD_GRADES} from '../src/expedition.mjs';
const act=(s,type,extra={},options)=>expeditionAction(s,{revision:s.revision,type,...extra},options);
async function draft(seed=42){
 let s=createExpedition({seed});
 s=await act(s,'hireCoach',{id:s.coachOffer.find(c=>c!=='grandma')});
 while(s.phase==='draft')s=await act(s,'draft',{id:s.offer[0]});
 return s;
}
const fake=(winner,margin)=>async({teams,seed})=>({
 seed,winner,score:winner?[100,100+margin]:[100+margin,100],
 stats:teams.map(t=>t.map(p=>({n:p.n,pts:0,fgm:0,fga:0,tpm:0,tpa:0,ftm:0,fta:0,orb:0,drb:0,ast:0,to:0,stl:0,blk:0,pf:0}))),
 teamTurnovers:[0,0],quarters:[],history:[],decisions:[{plans:[{lineup:teams[0].slice(0,5).map(p=>p.n)}]}]
});
async function settle(s,winner,margin){return act(s,'play',{}, {runner:fake(winner,margin)})}
async function claim(s){while(s.phase==='reward')s=await act(s,'reward',{card:s.reward[0]});return s}
test('new roster starts twelve permanent players, support is low-value, victory never reduces seats',async()=>{
 let s=await draft();
 assert.equal(s.rosterLimit,12);assert.equal(s.roster.length,12);assert.equal(s.autoBench.length,0);
 assert.ok(s.roster.slice(5).every(id=>s.pool[id].valueScore<=2.5));
 const before=s.roster.slice();s=await settle(s,0,4);
 assert.deepEqual(s.roster,before);assert.equal(s.matches.at(-1).departed,undefined);
 assert.equal(s.rosterLimit,12);
});
test('new loss schedule, margin boundary, first three single loss, fourth heavy loss two, stops below eight',async()=>{
 let s=await draft();
 for(const [round,margin,count] of [[1,15,1],[2,1,1],[3,15,1],[4,10,2]]){
  const old=s.roster.slice(),before=s.rosterLimit;
  s=await settle(s,1,margin);
  const m=s.matches.at(-1);
  assert.equal(m.seatLoss.count,count);assert.equal(m.seatLoss.round,round);
  assert.equal(m.seatLoss.before,before);assert.equal(m.seatLoss.after,before-count);
  assert.equal(m.eliminatedPlayers.length,count);
  assert.equal(new Set(m.eliminatedPlayers.map(p=>p.id)).size,count);
  assert.deepEqual(s.roster,old.filter(id=>!m.eliminatedPlayers.some(p=>p.id===id)));
  assert.equal(s.roster.length,s.rosterLimit);
  if(round<4)s=await claim(s);
 }
 assert.equal(s.rosterLimit,7);assert.equal(s.phase,'lost');await assert.rejects(act(s,'restoreSeat'));
 assert.deepEqual([1,2,3,4,5,6,7,8,9,12].map(starterLossChance),[.05,.1,.15000000000000002,.2,.25,.30000000000000004,.35000000000000003,.4,.4,.4]);
 assert.equal(lossSeats(3,80),1);assert.equal(lossSeats(4,9),1);assert.equal(lossSeats(4,10),2);
});
test('capacity persists after save and all ordinary recruitment, revival and invalid recovery cannot raise it',async()=>{
 let s=await claim(await settle(await draft(),1,2));
 s=JSON.parse(JSON.stringify(s));assert.equal(expeditionView(s).rosterLimit,11);
 s.cards.recruit=2;s.cards.revive=1;s=await act(s,'recruitOpen');const id=s.recruitOffer[0],old=structuredClone(s);
 await assert.rejects(act(s,'recruit',{id}),/阵容已满/);assert.deepEqual(s,old);
 const eliminated=s.eliminated[0];
 await assert.rejects(act(s,'restore',{id:eliminated}),/阵容已满/);
 s=await act(s,'recruit',{id,release:s.roster.at(-1)});assert.equal(s.roster.length,11);
 await assert.rejects(act(s,'restoreSeat'));assert.equal(s.rosterLimit,11);
 s.cards.seat=1;s=await act(s,'restoreSeat');assert.equal(s.rosterLimit,12);assert.equal(s.cards.seat,0);
 s=await act(s,'restore',{id:eliminated});assert.equal(s.roster.length,12);assert.equal(s.rosterLimit,12);
 s.cards.seat=1;await assert.rejects(act(s,'restoreSeat'));assert.equal(s.cards.seat,1);
});
test('actual opening starters determine first slot, second casualty is bench, protection always retained',async()=>{
 let base=await draft();
 // Reach fourth round without sacrificing seats, then force score only.
 for(let i=0;i<3;i++)base=await claim(await settle(base,0,1));
 base.cards.shield=1;const protectedId=base.roster[0];base=await act(base,'shield',{id:protectedId});
 let hits=0;
 // Vary RNG state at same stage, seeded evenly; exact result remains reproducible.
 for(let i=1;i<=200;i++){
  let s=structuredClone(base);s.random=Math.imul(i,0x9e3779b9)>>>0||1;
  const next=await settle(s,1,10),m=next.matches.at(-1),starter=new Set(s.roster.slice(0,5));
  assert.equal(m.seatLoss.starterChance,.2);assert.ok(next.roster.includes(protectedId));
  assert.ok(!starter.has(m.eliminatedPlayers[1].id));
  hits+=Number(starter.has(m.eliminatedPlayers[0].id));
  if(i===1)assert.deepEqual(next,await settle(JSON.parse(JSON.stringify(s)),1,10));
 }
 assert.ok(hits>=25&&hits<=55,'approximately 20% starter hit: '+hits);
});
test('graded quantities apply to weighted selection, rare seat only on milestone skill pool',async()=>{
 assert.deepEqual(CARD_COPIES,{S:1,A:3,B:6,C:10});assert.equal(CARD_GRADES.seat,'S');
 let s=await draft(123);s=await claim(await settle(s,0,1));s=await claim(await settle(s,0,1));
 let rare=0;
 for(let i=1;i<=200;i++){
  const fixture=structuredClone(s);fixture.random=Math.imul(i,0x9e3779b9)>>>0||1;
  const next=await settle(fixture,0,1);assert.equal(next.rewardKind,'victory');
  assert.ok(!next.reward.includes('seat'));assert.equal(new Set(next.reward).size,3);
  const skill=await act(next,'reward',{card:next.reward[0]});
  assert.equal(skill.rewardKind,'skill');assert.equal(new Set(skill.reward).size,3);
  if(skill.reward.includes('seat'))rare++;
 }
 assert.ok(rare>0&&rare<40,'rare S offers: '+rare);
});

test('candidate hints list only its distinct eligible partners and omit removed players',async()=>{
 const {candidatePairings}=await import('../web/scouting.js');
 const defs=[{id:'roll',label:'挡拆',actorTrait:'brain',partnerTrait:'roller',summary:'同场挡拆触发'},
 {id:'space',label:'空间',actorTrait:'shooter',partnerTrait:'spacer',summary:'同场空间触发'}];
 const card=(id,...traits)=>({id,name:id,traits:traits.map(id=>({id}))});
 const candidate=card('candidate','brain'),roller=card('roller','roller'),other=[card('a','shooter'),card('b','spacer')];
 const matches=candidatePairings(candidate,[roller,...other],defs);
 assert.deepEqual(matches.map(x=>x.id),['roll']);assert.deepEqual(matches[0].partners,[roller]);
 assert.deepEqual(candidatePairings(candidate,other,defs),[]);
 assert.deepEqual(candidatePairings({...candidate,canonicalId:'roller'},[roller],defs),[]);
});

test('default disables opponent attribute boosts at every difficulty; explicit opt-in alone enables streak',async()=>{
 for(const difficulty of ['easy','normal','hard']){
  let s=createExpedition({seed:42,difficulty});
  assert.equal(s.opponentBoostEnabled,false);
  s=await act(s,'hireCoach',{id:s.coachOffer.find(c=>c!=='grandma')});
  while(s.phase==='draft')s=await act(s,'draft',{id:s.offer[0]});
  for(let round=0;round<5;round++)s=await claim(await settle(s,0,2));
  const view=expeditionView(s),op=s.opponent.players[0];
  assert.equal(view.aiBoost,0);assert.equal(view.opponentBoostEnabled,false);assert.equal(view.opponent.players[0].skills.three,op.r[2]);
  const saved=JSON.parse(JSON.stringify(s));delete saved.opponentBoostEnabled;assert.equal(expeditionView(saved).aiBoost,0);
  const enhanced={...s,opponentBoostEnabled:true},v=expeditionView(enhanced);
  assert.equal(v.aiBoost,2);assert.equal(v.opponent.players[0].skills.three,Math.round(op.r[2]*1.02));
  const live=await act(s,'liveStart');assert.equal(live.live.match.aiBoost,0);assert.equal(live.live.match.teams[1][0].r[2],op.r[2]);
 }
 assert.throws(()=>createExpedition({seed:42,opponentBoostEnabled:'true'}),/无效的对手强化/);
 assert.equal(createExpedition({seed:42,opponentBoostEnabled:true}).opponentBoostEnabled,true);
});
