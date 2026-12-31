import test from 'node:test';
import assert from 'node:assert/strict';
import {recommendTeamCores,resolveTeamCores,validateTeamCores,applyTeamCorePlan,coreAbility} from '../src/team-cores.mjs';
import {createExpedition,expeditionAction,expeditionView} from '../src/expedition.mjs';
import {createEngine} from '../src/engine.mjs';
import {publicView,validatePlan} from '../src/coach.mjs';
import {createExpeditionCoach} from '../src/expedition-coaches.mjs';
import {database,loadRosters} from '../src/data.mjs';
import {createArenaServer} from '../server.mjs';
const p=(n,v)=>({n,valueScore:v/10,r:Array(4).fill(v),d:Array(4).fill(v),pass:v,handle:v,reb:v,stam:v,recovery:v});
test('coach recommendation thresholds: single, double, auxiliary and exact boundary; manual selections reject duplicate and missing identities',()=>{
 const roster=[p('A',100),p('B',95),p('C',85),p('D',84)];
 assert.equal(coreAbility(roster[0]),100);
 const cases=[[roster,['A','B'],'C'],[[p('A',100),p('B',94),p('C',84)],['A'],'B'],[[p('A',100),p('B',84)],['A'],null],[[p('A',100),p('B',96),p('C',84)],['A','B'],null]];
 for(const [r,primary,auxiliary] of cases){const c=recommendTeamCores(r);assert.deepEqual(c.primary,primary);assert.equal(c.auxiliary,auxiliary);}
 assert.deepEqual(validateTeamCores(roster,{primary:['B','D'],auxiliary:'C'}),{primary:['B','D'],auxiliary:'C'});
 for(const config of [{primary:[]},{primary:['A','B','C']},{primary:['A','A']},{primary:['A'],auxiliary:'A'},{primary:['Z']},{primary:['A'],auxiliary:'Z'},{}])assert.throws(()=>validateTeamCores(roster,config));
 const after=resolveTeamCores(roster.filter(x=>x.n!=='A'),{primary:['A','B'],auxiliary:'C'});assert.deepEqual(after.primary,['B']);assert.equal(after.auxiliary,'C');assert.equal(after.automatic,false);
 assert.equal(resolveTeamCores(roster,null).automatic,true);
 assert.ok(coreAbility(database.players.Wilt)>coreAbility(database.players.Shaq)-5);
 const stars=[database.players.LeBron,database.players.Shaq,database.players.Curry,database.players.alex_caruso];
 const recommended=recommendTeamCores(stars);assert.ok(![...recommended.primary,recommended.auxiliary].includes('alex_caruso'));assert.ok(coreAbility(database.players.Curry)>coreAbility(database.players.alex_caruso));
});
test('structured core plan gives both primary cores high usage; tired or unavailable cores not forced into play',async()=>{
 const teams=loadRosters('example-duel');teams[0][4]=database.players.Wilt;const G=createEngine(teams),g=G.make(17),view=publicView(g,teams,0,'opening');
 view.teamCores={primary:['Wilt','luka_doncic'],auxiliary:'Tatum'};
 const bare=await createExpeditionCoach('popovich','trust')(view),plan=applyTeamCorePlan(bare,view);
 validatePlan(plan,view);assert.deepEqual(plan.lineup,bare.lineup);
 for(const id of view.teamCores.primary.filter(n=>plan.lineup.includes(n)))assert.equal(plan.playerTactics[id].usage,'high');
 if(plan.lineup.includes('Wilt'))assert.equal(plan.playerTactics.Wilt.role,'post');
 const tired=structuredClone(view);tired.ownEnergy[tired.ownRoster.findIndex(p=>p.n==='Wilt')]=20;
 const before=await createExpeditionCoach('popovich','rest')(tired);const after=applyTeamCorePlan(before,tired,{preferTactics:false});
 assert.deepEqual(after.lineup,before.lineup);assert.notEqual(after.playerTactics.Wilt?.usage,'high');validatePlan(after,tired);
});
const act=(s,type,extra={})=>expeditionAction(s,{type,revision:s.revision,...extra});
test('journey manual dual core and auxiliary persist across save and freeze match roles; invalid changes leave original state untouched',async()=>{
 let s=createExpedition({seed:42});s=await act(s,'hireCoach',{id:s.coachOffer.find(x=>x!=='grandma')});while(s.phase==='draft')s=await act(s,'draft',{id:s.offer[0]});
 const a=expeditionView(s).teamCores;assert.ok(a.automatic&&a.primary.length>=1);
 const [x,y,z]=s.roster;
 const before=structuredClone(s);await assert.rejects(act(s,'teamCores',{cores:{primary:[x,x],auxiliary:z}}));assert.deepEqual(s,before);
 s=await act(s,'teamCores',{cores:{primary:[x,y],auxiliary:z}});assert.deepEqual(expeditionView(JSON.parse(JSON.stringify(s))).teamCores.primary,[x,y]);
 s=await act(s,'liveStart');assert.deepEqual(s.live.match.coreRoles[0].primary,[x,y]);assert.equal(s.live.match.coreRoles[0].auxiliary,z);
 await assert.rejects(act(s,'teamCores',{cores:null}));assert.ok(s.live.snapshot.actions[0].plans[0].reason.includes('核心安排'));
});
test('historical duel human manager API accepts legal team-only core configuration and auto reset',async()=>{
 const app=createArenaServer({models:{}});await new Promise(r=>app.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+app.address().port,post=async(path,data)=>{const r=await fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});return {status:r.status,body:await r.json()}};
 try{
  const initial=await post('/api/historical-sessions',{ids:['celtics-1986','top-ten'],seats:[{name:'A',type:'human'},{name:'B',type:'npc'}],simulation:'classic'});
  assert.ok(initial.status<300,JSON.stringify(initial.body));const s=initial.body,ids=s.draft.teams[0],path='/api/sessions/'+s.id+'/team-cores';assert.ok(s.teamCores[0].primary.length);
  const good=await post(path,{team:0,cores:{primary:ids.slice(0,2),auxiliary:ids[2]}});assert.ok(good.status<300,JSON.stringify(good.body));assert.deepEqual(good.body.teamCores[0].primary,ids.slice(0,2));
  assert.ok((await post(path,{team:1,cores:null})).status>=400);
  assert.ok((await post(path,{team:0,cores:{primary:[ids[0]],auxiliary:ids[0]}})).status>=400);
  const reset=await post(path,{team:0,cores:null});assert.ok(reset.body.teamCores[0].automatic);
 }finally{await new Promise(r=>app.close(r))}
});

test('journey keeps the drafted legend as default single lead and respects a manual change and reset',async()=>{
 let s=createExpedition({seed:52,heartMode:true,fullDraft:true,template:'Jordan'});
 s=await act(s,'hireCoach',{id:s.coachOffer.find(x=>x!=='grandma')});
 while(s.phase==='draft')s=await act(s,'draft',{id:s.offer[0]});
 // Add a peer who would otherwise qualify for co-primary status.
 s.roster[1]='LeBron';
 const view=expeditionView(s);
 assert.deepEqual(view.teamCores.primary,['Jordan']);
 assert.equal(view.teamCores.auxiliary,'LeBron');
 assert.ok(view.roster.every(p=>p.positions.includes(p.assignedPosition)));
 s=await act(s,'teamCores',{cores:{primary:['LeBron']}});
 assert.deepEqual(expeditionView(s).teamCores.primary,['LeBron']);
 s=await act(s,'teamCores',{cores:null});
 assert.deepEqual(expeditionView(s).teamCores.primary,['Jordan']);
 const released=structuredClone(s);released.roster.shift();
 assert.ok(!expeditionView(released).teamCores.primary.includes('Jordan'));
});
test('journey defensive orders preserve a legal attack for a scoring creator, independent of player ID',async()=>{
 for(const id of ['Jordan','unlisted-scorer']){
  const teams=loadRosters('example-duel');
  const creator={...database.players.Jordan,n:id,canonicalId:id};
  teams[0]=[database.players['Chris Paul'],creator,database.players.Pippen,database.players.Duncan,database.players.Shaq];
  const v=publicView(createEngine(teams).make(13),teams,0,'opening');
  v.teamCores={primary:[id],auxiliary:null};
  const bare=await createExpeditionCoach('popovich','arc')(v);
  const plan=applyTeamCorePlan(bare,v,{journey:true});
  assert.equal(plan.defense,bare.defense);assert.deepEqual(plan.lineup,bare.lineup);
  assert.equal(plan.handler,id);assert.equal(plan.playFocus,'roll');
  assert.deepEqual(plan.playerTactics[id].playbook.slice(0,2),['roll','isolation']);
  const noPost=structuredClone(v);
  for(const p of noPost.ownRoster.slice(3))p.w[3]=0;
  const attack=applyTeamCorePlan(bare,noPost,{journey:true});
  assert.equal(attack.handler,id);assert.equal(attack.playFocus,'isolation');
  assert.deepEqual(attack.playerTactics[id].playbook.slice(0,2),['isolation','roll']);
  const three=await createExpeditionCoach('popovich','three')(v);
  const outside=applyTeamCorePlan(three,v,{journey:true,preferTactics:false});
  assert.equal(outside.playFocus,three.playFocus);assert.equal(outside.handler,three.handler);
 }
});
