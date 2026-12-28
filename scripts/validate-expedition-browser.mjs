import {createRequire} from 'node:module';import assert from 'node:assert/strict';import {mkdirSync} from 'node:fs';
mkdirSync('outputs/expedition-browser',{recursive:true});
import {createArenaServer} from '../server.mjs';
const require=createRequire(import.meta.url),{chromium}=require('playwright');
const server=createArenaServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port+'/expedition';
const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});
try{
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  const page=await browser.newPage({viewport});const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.goto(url);await page.locator('#exp-seed').fill('123');await page.locator('#exp-new').click();await page.locator('[data-act=hireCoach]').first().waitFor();await page.locator('[data-act=hireCoach]:not([data-id=grandma])').first().click();await page.locator('[data-act=draft]').first().waitFor();
  await page.screenshot({path:'outputs/expedition-browser/nba-exp-draft-'+viewport.width+'.png',fullPage:true});
  await page.locator('[data-act=refresh]').click();await page.waitForFunction(()=>document.querySelector('#exp-decision').textContent.includes('还剩 2 次'));
  for(let n=0;n<5;n++){
   await page.locator('[data-act=draft]').first().click();
   await page.waitForFunction(n=>n===4?document.querySelector('#exp-title').textContent==='赛前调整':document.querySelector('#exp-decision').textContent.includes('第 '+(n+2)+' 轮'),n)
  }
  assert.match(await page.locator('#exp-count').textContent(),/8 \/ 12/);
  await page.screenshot({path:'outputs/expedition-browser/nba-exp-ready-'+viewport.width+'.png',fullPage:true});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.locator('#exp-directive').selectOption('rest');await page.locator('[data-act=play]').waitFor({state:'visible'});
  await page.waitForFunction(()=>!document.querySelector('[data-act=play]').disabled);
  await page.locator('[data-act=play]').click();await page.locator('[data-act=replay]').first().waitFor();
  await page.locator('[data-act=replay]').first().click();await page.locator('#exp-replay').waitFor({state:'visible'});assert.ok((await page.locator('.exp-score').textContent()).includes(':'));
  await page.screenshot({path:'outputs/expedition-browser/nba-exp-replay-'+viewport.width+'.png',fullPage:true});
  await page.locator('#exp-home-btn').click();await page.locator('[data-act=resume]').first().waitFor();
  await page.locator('[data-act=resume]').first().click();await page.locator('[data-act=replay]').first().waitFor();assert.equal(errors.length,0,errors.join(';'));
  console.log(viewport.width,'draft refresh five picks, 8 roster, GM directive, real game, replay, resume, layout, zero page errors: PASS');
  await page.close()
 }
}finally{await browser.close();await new Promise(r=>server.close(r))}
