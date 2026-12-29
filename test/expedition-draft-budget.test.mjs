import test from 'node:test';
import assert from 'node:assert/strict';
import {createExpedition,expeditionAction,expeditionView,expeditionPoolOptions,identity} from '../src/expedition.mjs';
import {createDraftBudget,draftBudgetCandidates,recordDraftBudgetPick,draftBudgetView} from '../src/expedition-draft-budget.mjs';

const act=(s,type,extra={})=>expeditionAction(s,{revision:s.revision,type,...extra});
const card=(n,valueScore,pos,canonicalId=n)=>({n,valueScore,pos,canonicalId});
const plan=(min,max,selectedUnits=0)=>({version:1,minUnits:min*2,maxUnits:max*2,selectedUnits,selectedIds:[]});
const filter=(budget,candidates,ordinary,slots)=>draftBudgetCandidates({budget,candidates,ordinary,remainingSlotsFor:()=>slots});
test('integer half-point boundaries, canonical identities and future positional-offer scarcity',()=>{
 const candidates=[card('below',1,[0]),card('min',1.5,[0]),card('middle',2,[0]),card('max',2.5,[0]),card('above',3,[0])];
 assert.deepEqual(filter(plan(18,19,33),candidates,[],[]).map(p=>p.n),['min','middle','max']);
 // The same canonical person may have two seasons covering different slots,
 // but cannot be the only remaining player for both positions.
 const core=card('core',4,[2]),aliases=[card('a1',2,[0],'same'),card('a2',2,[1],'same')];
 assert.deepEqual(filter(plan(8,8),[core],aliases,[0,1]),[]);
 // One exact-budget last pick exists, yet a future 2-positional + 1-free
 // offer cannot be generated; the parent candidate must not be offered.
 const scarce=[card('only',2,[0]),card('wrong1',1.5,[0]),card('wrong2',2.5,[0]),card('other',2,[1])];
 assert.deepEqual(filter(plan(6,6),[core],scarce,[0]),[]);
 const enough=[card('one',2,[0]),card('two',2,[0]),card('free',2,[1])];
 assert.deepEqual(filter(plan(6,6),[core],enough,[0]).map(p=>p.n),['core']);
});
test('sparse pool uses smallest symmetric creation-time widening, otherwise rejects rather than allowing dead ends',()=>{
 const cores=[card('core1',8,[4]),card('core2',8,[4]),card('core3',8,[4])];
 const ordinary=Array.from({length:12},(_,i)=>card('ordinary'+i,2,[Math.floor(i/3)]));
 const b=createDraftBudget({difficulty:'normal',cores,ordinary,coreSlot:()=>4});
 assert.equal(b.adjusted,true);assert.equal(b.minUnits/2,16);assert.equal(b.maxUnits/2,26);
 assert.throws(()=>createDraftBudget({difficulty:'normal',cores,ordinary:ordinary.slice(0,10),coreSlot:()=>4}),/无法满足/);
});
test('budget view uses half-point totals and freezes selected cards',()=>{
 const b=plan(18,24);for(const [i,v] of [8.5,3.5,2,2.5,2].entries())recordDraftBudgetPick(b,card('card'+i,v,[i]));
 const d=draftBudgetView(b);assert.equal(d.selectedCount,5);assert.equal(d.selectedValue,18.5);assert.equal(d.complete,true);
 assert.equal(d.remainingSlots,0);assert.equal(d.remainingMin,0);assert.equal(d.remainingMax,0);
 assert.throws(()=>recordDraftBudgetPick(b,card('more',.5,[0])));
});
test('all six era pools x three difficulties x four challenges plus normal complete legal five-card planning',async()=>{
 let cases=0,adjusted=0;
 for(const preset of expeditionPoolOptions())for(const difficulty of ['easy','normal','hard'])for(const challenge of [null,'underdog','twin-towers','international','no-superstar']){
  let s=createExpedition({seed:37+cases,difficulty,poolPreset:preset.id,challenge});
  const initial=expeditionView(s).draftBudget;if(initial.adjusted)adjusted++;
  assert.deepEqual(initial.selectedIds,[]);
  s=await act(s,'hireCoach',{id:s.coachOffer.find(x=>x!=='grandma')??s.coachOffer[0]});
  // Alternate extreme high/low values to stress both range endpoints.
  for(let i=0;i<5;i++){
   assert.equal(s.offer.length,3,preset.id+' '+difficulty+' '+challenge+' '+i);
   assert.equal(new Set(s.offer.map(id=>identity(s.pool[id]))).size,3);
   const slot=expeditionView(s).draftSlot;if(slot!==null)assert.ok(s.offer.slice(0,2).every(id=>s.pool[id].pos.includes(slot)));
   const choices=[...s.offer].sort((a,b)=>s.pool[a].valueScore-s.pool[b].valueScore);
   const legal=challenge==='no-superstar'?choices.filter(id=>s.pool[id].valueScore<6):choices;
   // Nonstar alternative remains available across the initial draft.
   assert.ok(legal.length);const id=(cases+i)%2===0?legal[0]:legal.at(-1);
   s=await act(s,'draft',{id});
  }
  const end=expeditionView(s).draftBudget;assert.equal(s.phase,'ready');assert.equal(end.selectedCount,5);assert.equal(end.complete,true);
  assert.equal(end.selectedValue,end.selectedIds.reduce((n,id)=>n+s.pool[id].valueScore,0));
  assert.ok(end.selectedValue>=end.min&&end.selectedValue<=end.max);
  assert.equal(new Set(end.selectedIds.map(id=>identity(s.pool[id]))).size,5);
  assert.ok(s.autoBench.every(id=>!end.selectedIds.includes(id)));cases++;
 }
 assert.equal(cases,90);assert.ok(adjusted>=0&&adjusted<=90);
});
test('template counts once, gifted Shaq and temporary bench excluded, saved old draft remains unmodified',async()=>{
 let s=createExpedition({seed:42,template:'Jordan'});
 s=await act(s,'hireCoach',{id:s.coachOffer.find(x=>x!=='grandma')??s.coachOffer[0]});
 assert.equal(s.draftBudget.selectedUnits,20);assert.deepEqual(s.draftBudget.selectedIds,['Jordan']);
 for(let i=0;i<4;i++)s=await act(s,'draft',{id:s.offer[0]});
 assert.equal(s.draftBudget.selectedIds.length,5);assert.equal(s.draftBudget.selectedIds.filter(x=>x==='Jordan').length,1);
 let grandma;
 for(let seed=1;seed<100;seed++){const r=createExpedition({seed});if(r.coachOffer.includes('grandma')){grandma=r;break;}}
 assert.ok(grandma);
 s=await act(grandma,'hireCoach',{id:'grandma'});
 assert.deepEqual(s.roster,['Shaq']);assert.equal(s.draftBudget.selectedUnits,0);
 for(let i=0;i<5;i++)s=await act(s,'draft',{id:s.offer[0]});
 assert.equal(s.roster.length,12);assert.equal(s.draftBudget.selectedIds.length,5);assert.ok(!s.draftBudget.selectedIds.includes('Shaq'));
 let legacy=createExpedition({seed:42});delete legacy.draftBudget;
 legacy=await act(legacy,'hireCoach',{id:legacy.coachOffer[0]});
 for(let i=0;i<5;i++)legacy=await act(legacy,'draft',{id:legacy.offer[0]});
 assert.ok(!('draftBudget' in expeditionView(legacy)));
});
test('fixed seed deterministic and refresh actions preserve budget or reject atomically',async()=>{
 let a=createExpedition({seed:81,difficulty:'hard'}),b=createExpedition({seed:81,difficulty:'hard'});
 assert.deepEqual(a,b);const coach=a.coachOffer.find(x=>x!=='grandma')??a.coachOffer[0];
 a=await act(a,'hireCoach',{id:coach});b=await act(b,'hireCoach',{id:coach});assert.deepEqual(a.offer,b.offer);
 const original=[...a.offer];
 const first=a.offer[0],others=a.offer.slice(1);a=await act(a,'refreshOne',{id:first});assert.deepEqual(a.offer.slice(1),others);
 const locked=a.offer[0];a=await act(a,'refresh');assert.ok(a.offer.every(id=>!original.includes(id)));
 assert.equal(a.offer[0],locked);assert.equal(a.refreshes,0);
 const budgetBefore=structuredClone(a.draftBudget);assert.equal(budgetBefore.selectedUnits,0);
 for(let i=0;i<5;i++){const before=structuredClone(a);
  if(a.refreshes>0){try{a=await act(a,'refresh')}catch(e){assert.match(e.message,/身价规划|候选/);assert.deepEqual(a,before);}}
  a=await act(a,'draft',{id:a.offer[0]});
  assert.equal(a.refreshes,a.offer.length);
 }
 const d=expeditionView(a).draftBudget;assert.ok(d.selectedValue>=d.min&&d.selectedValue<=d.max);
});
