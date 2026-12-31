/** Actual new-game, one completed match, replay, and local Hall through the desktop and bundled mobile UI. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {createServer} from 'node:http';
import {resolve,extname,join} from 'node:path';
import {createArenaServer} from '../server.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const chromePath=process.env.CHROMIUM_PATH;
if(!chromePath)throw Error('Specify CHROMIUM_PATH');
const mobile=process.argv.includes('--mobile');
const root=resolve('mobile/www'),types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.json':'application/json'};
const browser=await chromium.launch({executablePath:chromePath,headless:true,args:['--no-sandbox']});
mkdirSync('outputs/expedition-depth-browser',{recursive:true});
try{
 for(const width of mobile?[390]:[1440,390]){
  const temporary=mkdtempSync(join(tmpdir(),'exp-depth-'));
  const server=mobile?createServer((req,res)=>{
   const path=new URL(req.url,'http://localhost').pathname,f=resolve(root,'.'+(path==='/'?'/index.html':path));
   if(!f.startsWith(root+'/')){res.writeHead(403).end();return}
   try{const bytes=readFileSync(f);res.writeHead(200,{'Content-Type':types[extname(f)]??'application/octet-stream'}).end(bytes)}catch{res.writeHead(404).end()}
  }):createArenaServer({models:{},expeditionDirectory:join(temporary,'runs')});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+server.address().port+(mobile?'/expedition.html':'/expedition');
  const page=await browser.newPage({viewport:{width,height:900}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  page.setDefaultTimeout(20000);
  const click=act=>page.locator('[data-act="'+act+'"]').first().click();
  const shot=async tag=>{
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),tag+' page width');
   if(await page.locator('#exp-dialog').evaluate(d=>d.open))assert.ok(await page.locator('#exp-dialog').evaluate(d=>d.scrollWidth<=d.clientWidth),tag+' dialog width');
   await page.screenshot({path:'outputs/expedition-depth-browser/'+(mobile?'mobile':'desktop')+'-'+width+'-'+tag+'.png',fullPage:true});
  };
  try{
   await page.goto(base);
   await page.waitForFunction(()=>document.querySelector('#exp-challenge').options.length===5);
   await click('hall');await page.locator('[data-act=hallTab][data-tab=records]').click();await page.locator('.hall-banner').waitFor();assert.match(await page.locator('.hall-metrics').innerText(),/征途次数/);
   assert.match(await page.locator('#exp-detail').innerText(),/暂无/);await click('close');
   await page.locator('#exp-challenge').selectOption('no-superstar');
   await page.locator('#exp-challenge-info').waitFor();
   assert.match(await page.locator('#exp-challenge-info').innerText(),/无超巨/);
   assert.ok(await page.locator('#template-picker').evaluate(d=>d.hidden));
   await shot('challenge-setup');
   await page.getByText('指定种子').click();await page.locator('#exp-seed').fill('123');
   await page.locator('#exp-new').click();await page.locator('[data-act=hireCoach]').first().waitFor();
   assert.equal(await page.locator('[data-act=hireCoach][data-id=grandma]').count(),0);
   await click('hireCoach');
   for(let n=0;n<5;n++){
    await page.locator('[data-act=draft]').first().waitFor();
    assert.match(await page.locator('#exp-sub').innerText(),new RegExp('第 '+(n+1)+' 轮'));
    if(!n)assert.match(await page.locator('#exp-title').innerText(),/非超巨核心/);
    await page.locator('.draft-budget').waitFor();
    // Select a non-superstar from the actual visible value labels when offered.
    const choices=page.locator('#exp-decision .exp-pick');let chosen=null;
    for(let i=0;i<await choices.count();i++){
     const card=choices.nth(i),value=Number(await card.locator('.exp-value').getAttribute('data-value'));
     assert.ok(await card.locator('.exp-value').evaluate(x=>{const badge=x.getBoundingClientRect(),box=x.closest('.exp-pick').getBoundingClientRect();return x.scrollWidth<=x.clientWidth&&badge.right<=box.right&&badge.bottom<=box.bottom&&getComputedStyle(x).visibility==='visible'}),'value badge not clipped');
     if(value<6&&!chosen)chosen=card.locator('[data-act=draft]');
    }
    assert.ok(chosen,'at least one legal non-superstar candidate per draft turn');
    await chosen.click();
    if(n===4)await page.locator('[data-act=play]').waitFor();
    else await page.waitForFunction(k=>document.querySelector('#exp-sub')?.textContent.includes('第 '+k+' 轮'),n+2);
   }
   assert.match(await page.locator('#exp-challenge-progress').innerText(),/无超巨夺冠/);
   assert.match(await page.locator('.draft-budget').innerText(),/达到规划范围/);
   await page.locator('.scout-panel').waitFor();assert.ok(await page.locator('.scout-panel .insight').count()>0);
   assert.ok(await page.locator('.scout-panel .insight').count()<=3);
   const command=page.locator('[data-recommended-directive]').first();
   if(await command.count()){
    const desired=await command.getAttribute('data-recommended-directive');await page.locator('#exp-directive').click();if(!await page.locator('[data-act=chooseDirective][data-directive="'+desired+'"]').count())await page.locator('[data-act=directiveCategory][data-advanced="1"]').click();await page.locator('[data-act=chooseDirective][data-directive="'+desired+'"]').click();await page.waitForFunction(x=>document.querySelector('#exp-directive')?.value===x,desired);
   }
   await shot('scouting');
   await click('play');await page.locator('#floor').waitFor();
   for(let q=1;q<=10;q++){
    await click('finish');await page.locator('#interval, [data-act=reviewContinue]').waitFor();
    if(await page.locator('[data-act=reviewContinue]').count()){assert.ok(q>=4);break}
    await click('nextPeriod');await page.locator('#floor').waitFor();
   }
   await page.locator('.review-insights').waitFor();
   assert.match(await page.locator('.review-insights').innerText(),/比赛结果/);
   assert.match(await page.locator('.review-insights').innerText(),/失误/);
   assert.match(await page.locator('#exp-challenge-progress').innerText(),/上一场/);
   await shot('postgame-review');
   await page.locator('#exp-home-btn').click();await click('hall');await page.locator('[data-act=hallTab][data-tab=records]').click();
   await page.locator('.hall-banner').waitFor();
   assert.match(await page.locator('#exp-detail').innerText(),/含热身.*1 场/);
   assert.ok(await page.locator('.hall-record b').count()>=3);
   const match=page.locator('[data-act=hallMatch]').first();assert.ok(await match.count());await shot('hall');
   await match.click();await page.locator('#exp-replay').waitFor();
   assert.match(await page.locator('#exp-replay .review-insights').innerText(),/比赛结果/);
   await click('close');
   await page.reload();await page.locator('[data-act=resume]').first().waitFor();
   await click('hall');await page.locator('[data-act=hallTab][data-tab=records]').click();await page.locator('.hall-banner').waitFor();
   assert.match(await page.locator('#exp-detail').innerText(),/含热身.*1 场/);
   await click('close');
   // The exact reported player with a long name and multiple positions.
   await page.locator('#exp-challenge').selectOption('none');
   await page.getByText('指定种子').click();await page.locator('#exp-seed').fill('20');
   await page.locator('#exp-new').click();
   await page.locator('[data-act=hireCoach][data-id=sloan]').click();
   await page.locator('[data-act=draft][data-id=LeBron]').click();
   await page.locator('[data-act=draft][data-id="Nate Archibald"]').click();
   const mc=page.locator('.exp-pick').filter({has:page.locator('[data-act=draft][data-id=McGrady]')});
   await mc.waitFor();assert.match(await mc.locator('.exp-value').innerText(),/身价\s*3\.5/);
   assert.ok(await mc.locator('.exp-value').evaluate(x=>x.scrollWidth<=x.clientWidth&&x.getBoundingClientRect().right<=x.closest('.exp-pick').getBoundingClientRect().right));
   await shot('mcgrady-value');
   assert.equal(errors.length,0,errors.join(';'));
   console.log((mobile?'mobile bundle':'desktop')+' '+width+': challenge selection and legal draft, scouting, actual game, review, Hall replay, reload and viewport PASS');
  }finally{await page.close();await new Promise(r=>server.close(r));rmSync(temporary,{recursive:true,force:true,maxRetries:5})}
 }
}finally{await browser.close()}
