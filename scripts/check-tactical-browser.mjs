/** Real player-facing expedition browser workflow. No mocked simulation. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createArenaServer} from '../server.mjs';
import {createExpedition,expeditionAction} from '../src/expedition.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=mkdtempSync(join(tmpdir(),'arena-skills-ui-'));
const act=(s,type,extra={})=>expeditionAction(s,{type,revision:s.revision,...extra});
let s=createExpedition({seed:42,heartMode:true,fullDraft:true,gmDecisionMode:'interactive',simulation:'spatial'});
s=await act(s,'hireCoach',{id:s.coachOffer.find(x=>x!=='grandma')});
while(s.phase==='draft')s=await act(s,'draft',{id:s.offer[0]});
s=await act(s,'directive',{directive:'rest'});
s=await act(s,'liveStart');
const id='00000000-0000-4000-8000-000000000041';
const path=join(root,id+'.json'),write=()=>writeFileSync(path,JSON.stringify({id,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),state:s}));
const read=()=>JSON.parse(readFileSync(path,'utf8')).state;
const app=createArenaServer({models:{},historyDirectory:root,expeditionDirectory:root});
await new Promise(r=>app.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox']});
try{
 for(const width of [320,390,960]){
  write();const errors=[],page=await browser.newPage({viewport:{width,height:width===960?800:width*2.2|0}});
  page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(120000);
  await page.goto('http://127.0.0.1:'+app.address().port+'/expedition');
  await page.locator('[data-act=resume][data-id="'+id+'"]').click();
  await page.locator('#exp-tracking svg').waitFor();
  await page.locator('#speed').selectOption('1');
  const court=page.locator('#exp-tracking svg');await court.scrollIntoViewIfNeeded();const rect=await court.boundingBox();
  await page.mouse.move(rect.x+rect.width*.5,rect.y+rect.height*.5);
  await page.mouse.down();await page.locator('.hold-speed-badge').waitFor({state:'visible'});
  assert.match(await page.locator('.hold-speed-badge').textContent(),/8×/);
  assert.equal(await page.locator('#speed').inputValue(),'1');
  await page.mouse.up();await page.locator('.hold-speed-badge').waitFor({state:'hidden'});
  assert.equal(await page.locator('#speed').inputValue(),'1');
  await page.locator('[data-act=directiveMenu]').click();
  await page.locator('[data-act=coachSkill][data-id=spread]').waitFor();
  const before=read(),hist=before.live.snapshot.s.history.length;
  await page.locator('[data-act=coachSkill][data-id=spread]').click();
  await page.waitForFunction(()=>document.querySelector('[data-act=coachSkill][data-id=spread]')?.textContent.includes('已排队'));
  const queued=read();assert.equal(queued.live.snapshot.s.history.length,hist);assert.equal(queued.live.snapshot.s.tacticalSkills.teams[0].queue,'spread');
  assert.equal(await page.locator('[data-act=coachSkill][data-id=spread]').isDisabled(),true);
  await page.locator('[data-act=cancelCoachSkill]').click();
  await page.waitForFunction(()=>!document.querySelector('[data-act=coachSkill][data-id=spread]')?.disabled);
  assert.equal(read().live.snapshot.s.tacticalSkills.teams[0].queue,null);
  assert.equal(read().live.snapshot.s.history.length,hist);
  await page.locator('[data-act=coachSkill][data-id=spread]').click();
  await page.waitForFunction(()=>document.querySelector('[data-act=coachSkill][data-id=spread]')?.textContent.includes('已排队'));

  await page.locator('[data-act=tacticalMode][data-mode=auto]').click();
  await page.waitForFunction(()=>document.querySelector('[data-act=tacticalMode][data-mode=auto]')?.getAttribute('aria-pressed')==='true');
  await page.locator('[data-act=tacticalMode][data-mode=manual]').click();
  await page.waitForFunction(()=>document.querySelector('[data-act=tacticalMode][data-mode=manual]')?.getAttribute('aria-pressed')==='true');
  assert.equal(read().live.snapshot.s.tacticalSkills.teams[0].queue,'spread');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(await page.locator('[data-act=playerSkill]').count(),0);
  await page.locator('#exp-dialog [data-act=close]').click();
  await page.locator('[data-act=finish]').click();
  await page.locator('.gm-event').waitFor();
  assert.equal(read().gmDecision.key,'q1-end');
  assert.ok(read().live.snapshot.s.history.some(r=>r.events?.some(e=>e.event==='coachSkill'&&e.skill==='spread'&&e.team===0)));
  assert.deepEqual(errors,[]);
  console.log(width+'px: long-press/release, queue, duplicate, auto/manual, normal/fast, no mid-quarter prompt passed');
  await page.close();
 }
}finally{await browser.close();await new Promise(r=>app.close(r));rmSync(root,{recursive:true,force:true})}
