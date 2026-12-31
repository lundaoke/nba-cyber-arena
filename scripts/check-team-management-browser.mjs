/** Real browser regression for the consolidated expedition workspace.
 * Isolated synthetic games generated through the real product actions.
 * Run: CHROMIUM_PATH=/path/to/chrome-headless-shell node scripts/check-team-management-browser.mjs
 */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createArenaServer} from '../server.mjs';
import {createExpedition,expeditionAction,expeditionView} from '../src/expedition.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=mkdtempSync(join(tmpdir(),'arena-team-ui-'));
const act=(s,type,extra={})=>expeditionAction(s,{type,revision:s.revision,...extra});
let ready=createExpedition({seed:42,heartMode:true,fullDraft:true,legendStories:true,gmDecisionMode:'interactive',simulation:'spatial'});
ready=await act(ready,'hireCoach',{id:ready.coachOffer.find(x=>x!=='grandma')});
while(ready.phase==='draft')ready=await act(ready,'draft',{id:ready.offer[0]});
const cp=expeditionView(ready);
let decision=await act(ready,'liveStart',{storyKey:cp.story.key,storyChoice:'skip'});
for(let i=0;!decision.gmDecision&&i<60;i++)decision=await act(decision,'liveNext',{fast:!decision.live.intermission});
assert.ok(decision.gmDecision);
const ids=['00000000-0000-4000-8000-000000000031','00000000-0000-4000-8000-000000000032'];
const save=(id,s)=>writeFileSync(join(root,id+'.json'),JSON.stringify({id,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),state:s}));
const stored=id=>JSON.parse(readFileSync(join(root,id+'.json'),'utf8')).state;
const app=createArenaServer({models:{},historyDirectory:root,expeditionDirectory:root});
await new Promise(r=>app.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox']});
try{
 for(const width of [320,390,960]){
  save(ids[0],ready);save(ids[1],decision);
  const page=await browser.newPage({viewport:{width,height:width<500?Math.round(width*2.2):800}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(30000);
  const loc=s=>page.locator(s),click=s=>loc(s).click();
  const shot=async name=>{if(process.env.SCREENSHOT_DIR&&width===390)await page.screenshot({path:join(process.env.SCREENSHOT_DIR,name+'.png')});};
  const visibleCount=async s=>loc(s).evaluateAll(es=>es.filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden').length);
  const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&[...document.querySelectorAll('.team-management-tabs,.starter-slot,.starter-row')].filter(e=>e.getClientRects().length).every(e=>e.scrollWidth<=e.clientWidth+2)), 'horizontal overflow at '+width);
  await page.goto(base+'/expedition');
  assert.equal(await loc('#exp-simulation').count(),0);
  await click('[data-act=resume][data-id="'+ids[0]+'"]');
  await loc('#exp-team').waitFor();assert.equal(await loc('#exp-team').textContent(),'球队管理');
  assert.equal(await visibleCount('[data-act=lineupMenu]'),0);
  assert.equal(await loc('[data-act=scoutDirective]').count(),0);await shot('pregame');
  await click('#exp-team');await loc('.team-management').waitFor();
  assert.equal(await visibleCount('[data-team-content]'),1);
  assert.equal(await loc('#starter-lineup-rows [data-lineup-slot]').count(),5);
  await fit();await shot('lineup');
  await loc('#starter-strategy').selectOption('energy');
  await click('[data-team-panel=cores]');await fit();await shot('cores');
  const prior=stored(ids[0]),core=loc('[data-core-role=first]'),coreIds=await core.locator('option').evaluateAll(es=>es.map(x=>x.value).filter(Boolean));
  await core.selectOption(coreIds[0]);await loc('[data-core-role=second]').selectOption(coreIds[0]);
  await click('[data-act=saveStarters]');await loc('.core-error').waitFor();
  assert.match(await loc('.core-error').innerText(),/重复/);
  assert.deepEqual(stored(ids[0]),prior);
  await loc('[data-core-role=second]').selectOption(coreIds[1]);await loc('[data-core-role=auxiliary]').selectOption(coreIds[2]);
  await click('[data-team-panel=roster]');await fit();
  await loc('[data-team-content=roster] .portrait-detail').first().click();
  await click('[data-act=returnTeam]');await click('[data-team-panel=cores]');
  assert.equal(await loc('[data-core-role=second]').inputValue(),coreIds[1]);
  assert.equal(await loc('[data-core-role=auxiliary]').inputValue(),coreIds[2]);
  await click('[data-team-panel=lineup]');assert.equal(await loc('#starter-strategy').inputValue(),'energy');
  await click('[data-act=saveStarters]');await loc('#exp-dialog').waitFor({state:'hidden'});
  assert.deepEqual(stored(ids[0]).teamCoreConfig.primary,coreIds.slice(0,2));assert.equal(stored(ids[0]).teamCoreConfig.auxiliary,coreIds[2]);
  assert.equal(stored(ids[0]).openingSelection.strategy,'energy');
  // Reopen and verify the persisted core and strategy; cancel a dirty edit.
  await click('#exp-team');await click('[data-team-panel=cores]');assert.equal(await core.inputValue(),coreIds[0]);
  await click('[data-core-auto]');await click('[data-team-panel=roles]');await fit();await shot('roles');
  const last=loc('.starter-row').last().locator('[data-points=defensePoints]');await last.scrollIntoViewIfNeeded();
  const lastBox=await last.boundingBox(),saveBox=await loc('.team-management-save').boundingBox();assert.ok(lastBox.y+lastBox.height<=saveBox.y+1,'footer covers last role controls');
  const row=loc('.starter-row').first();await row.locator('[data-role-axis=offense]').selectOption('5');
  await row.locator('[data-points=defensePoints]').evaluate(e=>{e.value='0';e.dispatchEvent(new Event('input',{bubbles:true}));});
  const unchanged=stored(ids[0]);await click('#exp-dialog [data-act=close]');assert.deepEqual(stored(ids[0]),unchanged);
  // Actual saved role change is separate from core changes, with the five preserved.
  await click('#exp-team');await click('[data-team-panel=roles]');const id=await loc('.starter-row').first().getAttribute('data-starter');
  await row.locator('[data-role-axis=offense]').selectOption('5');await row.locator('[data-points=defensePoints]').evaluate(e=>{e.value='0';e.dispatchEvent(new Event('input',{bubbles:true}));});
  await click('[data-act=saveStarters]');await loc('#exp-dialog').waitFor({state:'hidden'});
  assert.equal(stored(ids[0]).tendencies.find(x=>x.id===id)?.defensePoints,0);
  // A decision has one visible lineup edit and one status entry, which is read-only.
  await click('#exp-home-btn');await click('[data-act=resume][data-id="'+ids[1]+'"]');await loc('.gm-event').waitFor();
  assert.equal(await visibleCount('[data-act=lineupMenu]'),1);await shot('decision');
  assert.equal(await visibleCount('#exp-team,[data-act=decisionCharts],[data-act=status]'),1);
  await click('#exp-team');assert.equal(await visibleCount('#exp-detail [data-act=lineupMenu]'),0);
  await click('#exp-dialog [data-act=close]');
  await click('[data-act=lineupMenu]');await click('[data-act=lineupPreset][data-strategy=energy]');await loc('#exp-dialog').waitFor({state:'hidden'});
  const queued=stored(ids[1]);assert.equal(queued.live.pendingLineup.strategy,'energy');assert.deepEqual(queued.openingSelection,decision.openingSelection);assert.deepEqual(queued.teamCoreConfig,decision.teamCoreConfig);
  await fit();assert.deepEqual(errors,[]);
  await page.close();console.log(width,'px: unique entries, core/lineup/roles save cancel return & legal live scope PASS');
 }
 // Creation via actual browser sends spatial, with no classic choice.
 const p=await browser.newPage();
 await p.goto(base+'/expedition');const req=p.waitForRequest(r=>r.url().endsWith('/api/expeditions')&&r.method()==='POST');
 await p.locator('#exp-new').click();assert.equal((await req).postDataJSON().simulation,'spatial');
 await p.goto(base+'/');await p.locator('#home-free').click();assert.equal(await p.locator('#simulation').count(),0);
 await p.close();console.log('new-player UI: spatial-only expedition and arena controls PASS');
}finally{await browser.close();await new Promise(r=>app.close(r));rmSync(root,{recursive:true,force:true})}
