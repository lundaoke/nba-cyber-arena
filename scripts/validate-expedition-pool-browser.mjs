/** Desktop and mobile-sized browser test for frozen pool choices. */
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {createArenaServer} from '../server.mjs';
const require=createRequire(import.meta.url),{chromium}=require('playwright');
const server=createArenaServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port+'/expedition';
const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});
try{
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  const page=await browser.newPage({viewport});const errs=[];page.on('pageerror',err=>errs.push(err.message));
  await page.goto(url);
  await page.locator('#exp-player-pool option[value="2000-2019"]').waitFor({state:'attached'});
  assert.equal(await page.locator('#template-picker').evaluate(el=>el.open),false);
  assert.equal(await page.locator('#core-template').inputValue(),'');
  await page.locator('#core-summary').click();
  await page.locator('#core-template').selectOption('Jordan');
  assert.match(await page.locator('#core-summary').textContent(),/乔丹/);
  assert.match(await page.locator('#core-info').textContent(),/默认单核/);
  await page.locator('#exp-player-pool').selectOption('2000-2019');
  assert.equal(await page.locator('#core-template').inputValue(),'');
  assert.equal(await page.locator('#core-template option[value="Jordan"]').count(),0);
  assert.equal(await page.locator('#featured-cores [data-id="Jordan"]').count(),0);
  assert.match(await page.locator('#core-summary').textContent(),/默认随机/);
  await page.getByText('指定种子').click();await page.locator('#exp-seed').fill('4242');
  let res=page.waitForResponse(r=>r.url().endsWith('/api/expeditions')&&r.request().method()==='POST');
  await page.locator('#exp-new').click();const run=await (await res).json();
  assert.equal(run.poolPreset.id,'2000-2019');
  await page.locator('[data-act=hireCoach]').first().waitFor();
  res=page.waitForResponse(r=>r.url().includes('/action')&&r.request().method()==='POST');
  await page.locator('[data-act=hireCoach]').first().click();
  const after=await (await res).json();
  assert.equal(after.poolPreset.id,'2000-2019');
  assert.ok(after.starRound&&after.draftSlot===null&&after.offer.every(p=>after.top15.includes(p.id)));
  assert.match(await page.locator('#exp-title').textContent(),/传奇核心/);
  assert.ok(after.offer.every(p=>Number(p.season.slice(0,4))>=2000&&Number(p.season.slice(0,4))<=2019));
  const chosen=after.offer[0];
  res=page.waitForResponse(r=>r.url().includes('/action')&&r.request().method()==='POST');
  await page.locator('[data-act=draft]').first().click();const next=await (await res).json();
  assert.equal(next.draftedStar,chosen.id);assert.ok(!next.starRound&&next.draftSlot!==next.coreSlot);
  assert.ok(next.offer.slice(0,2).every(p=>p.positions.includes(next.draftSlot)));
  await page.reload();await page.locator('[data-act=resume][data-id="'+run.id+'"]').click();
  await page.locator('[data-act=draft]').first().waitFor();
  assert.match(await page.locator('#exp-sub').textContent(),/2000–2019/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errs,[]);
  await page.close();
  console.log(viewport.width+' pool choices, incompatible template removal, persisted filtered draft: PASS');
 }
}finally{await browser.close();await new Promise(r=>server.close(r))}
