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
  await page.goto(url);await page.getByText('指定种子').click();await page.locator('#exp-seed').fill('123');await page.locator('#exp-new').click();await page.locator('[data-act=hireCoach]').first().waitFor();await page.locator('[data-act=hireCoach]:not([data-id=grandma])').first().click();await page.locator('[data-act=draft]').first().waitFor();
  page.setDefaultTimeout(30000);
  const snap=async tag=>{
   await page.screenshot({path:'outputs/expedition-browser/'+tag+'-'+viewport.width+'.png',fullPage:true});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,tag);
  };
  const click=async act=>page.locator('[data-act='+act+']').first().click();
  const swapMiddle=async()=>{
   const cards=page.locator('[data-act=refreshOne]');
   const ids=()=>cards.evaluateAll(nodes=>nodes.map(n=>n.dataset.id));
   const before=await ids();
   await cards.nth(1).click();await page.locator('.exp-pick.redrawn').waitFor();
   const after=await ids();
   assert.equal(after[0],before[0]);assert.equal(after[2],before[2]);assert.ok(!before.includes(after[1]));
  };
  await swapMiddle();
  const swaps=page.locator('.draft-card [data-act=refreshOne]');
  const middle=await swaps.nth(1).getAttribute('data-id');
  assert.ok(await swaps.nth(1).isDisabled());
  await page.locator('.draft-card.redrawn .portrait-detail').click();
  await click('compareSwap');assert.equal(await page.locator('.metric').count(),11);await click('close');
  await click('refresh');await page.locator('[data-act=refresh]:disabled').waitFor();
  assert.equal(await page.locator('.draft-card [data-act=refreshOne]:disabled').count(),3);
  assert.equal(await swaps.nth(1).getAttribute('data-id'),middle);
  for(let n=0;n<12;n++){
   assert.equal(await page.locator('.draft-card .player-radar-button').count(),3);
   if(n>0)assert.equal(await page.locator('.draft-card [data-act=refreshOne]:enabled').count(),3);
   if(n===11)await snap('draft');
   await click('draft');
   await page.waitForFunction(n=>n===11?document.querySelector('[data-act=play]')!==null:document.querySelector('#exp-sub').textContent.includes('第 '+(n+2)+' 轮'),n);
  }
  await click('team');assert.match(await page.locator('#exp-dialog-title').textContent(),/12\/12/);await click('close');
  await snap('ready');
  const changed=page.waitForResponse(r=>r.url().endsWith('/action'));
  await page.locator('#exp-directive').click();await page.locator('[data-act=chooseDirective][data-directive=rest]').click();await changed;
  await click('play');await page.locator('#floor').waitFor();
  await page.waitForFunction(()=>document.querySelector('#ball').hasAttribute('cx'));
  await click('pause');const frozen=await page.locator('#ball').getAttribute('cx');
  const geometry=await page.evaluate(()=>{
   const caption=document.querySelector('#call'),team=document.querySelector('.scoreline strong:last-child'),controls=document.querySelector('.controls');
   const top=controls.getBoundingClientRect().top;
   team.querySelector('span').textContent='2013–14 马刺';
   document.querySelector('#score-a').textContent='109';document.querySelector('#score-b').textContent='116';
   caption.textContent='马努·吉诺比利进攻，蒂姆·邓肯掩护，托尼·帕克突破，蒂姆·邓肯抢到进攻篮板后补篮命中';
   return [top===controls.getBoundingClientRect().top,caption.clientHeight===caption.scrollHeight,[...document.querySelectorAll('.scoreline>b')].every(e=>getComputedStyle(e).whiteSpace==='nowrap'&&e.scrollWidth<=e.clientWidth+1)];
  });
  assert.deepEqual(geometry,[true,true,true]);
  await snap('live');assert.equal(await page.locator('#ball').getAttribute('cx'),frozen);
  await click('team');await page.locator('dialog [data-stat-panel="0"]').waitFor();
  assert.equal(await page.locator('dialog .player-lines:visible').first().locator('tbody tr').count(),5);
  await page.locator('dialog [data-tab="1"]').click();await snap('opponent-status');await click('close');
  await page.locator('#exp-home-btn').click();await click('resume');
  await page.locator('#floor').waitFor();await page.locator('#exp-directive').click();await page.locator('[data-act=chooseDirective][data-directive=control]').click();
  await page.locator('#speed').selectOption('8');
  await page.waitForFunction(()=>document.querySelector('#order')?.textContent.includes('稳住节奏'));
  for(let q=1;q<=10;q++){
   await click('finish');await page.locator('#interval, [data-act=reviewContinue]').waitFor();
   if(await page.locator('[data-act=reviewContinue]').count()){assert.ok(q>=4);break}
   assert.equal(await page.locator('#interval thead th').count(),q+2);
   if(q===1){
    await snap('interval');await click('status');await click('close');
    await page.locator('#exp-home-btn').click();await click('resume');await page.locator('#interval').waitFor();
   }
   await click('nextPeriod');await page.locator('#floor').waitFor();
  }
  assert.equal(await page.locator('[data-act=postPick]').count(),0);
  await snap('review');await page.locator('#exp-home-btn').click();await click('resume');
  await page.locator('[data-tab="2"]').click();await snap('opponent-stats');
  await click('reviewContinue');await page.locator('[data-act=postPick]').first().waitFor();
  await swapMiddle();
  assert.equal(await page.locator('[data-act=refreshOne]:disabled').count(),3);
  await snap('postgame');assert.equal(await page.locator('[data-act=postPick]').count(),3);
  await click('replay');await page.locator('#exp-replay').waitFor();assert.match(await page.locator('.exp-score').textContent(),/:/);
  assert.match(await page.locator('#exp-replay').textContent(),/稳住节奏/);
  await click('close');await click('postPick');await page.locator('[data-act=compareOut]').last().click();
  assert.equal(await page.locator('#exp-dialog').evaluate(d=>d.scrollWidth<=d.clientWidth),true,'comparison fits dialog');
  assert.equal(await page.locator('.metric').count(),11);await snap('compare');
  await click('signReplace');await page.locator('[data-act=postPick]').first().waitFor({state:'hidden'});
  await page.locator('#exp-home-btn').click();await click('resume');await click('history');await page.locator('dialog [data-act=replay]').waitFor();
  await click('close');await page.locator('#exp-home-btn').click();
  assert.equal(await page.locator('#template-picker').evaluate(x=>x.open),false);
  assert.equal(await page.locator('#core-template').inputValue(),'');
  await page.locator('#core-summary').click();
  await page.locator('[data-act=core][data-id=Jordan]').click();
  await page.locator('#core-info').waitFor();await snap('core');
  assert.equal(await page.locator('#core-template option').count(),16);
  await page.locator('#exp-new').click();await page.locator('[data-act=hireCoach]:not([data-id=grandma])').first().click();
  for(let n=2;n<=12;n++){
   await page.locator('#exp-sub').getByText('第 '+n+' 轮').waitFor();
   await click('draft');
  }
  await page.locator('[data-act=play]').waitFor();
  await click('team');assert.match(await page.locator('#exp-detail').innerText(),/乔丹/);
  assert.equal(await page.locator('#exp-detail .temporary').count(),0);
  assert.equal(errors.length,0,errors.join(';'));
  console.log(viewport.width,'draft, skills, live pause, resume, coaching, fast-forward, postgame pick, replay, layout: PASS');
  await page.close()
 }
}finally{await browser.close();await new Promise(r=>server.close(r))}
