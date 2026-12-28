/** Actual expedition live status, final stats and replay at mobile/tablet widths.
 * Run after mobile build, with CHROMIUM_PATH pointing to Chromium. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {createServer} from 'node:http';
import {resolve,extname,join} from 'node:path';
import {createArenaServer} from '../server.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const chromePath=process.env.CHROMIUM_PATH;if(!chromePath)throw Error('Specify CHROMIUM_PATH');
const mobile=process.argv.includes('--mobile');
const root=resolve('mobile/www'),types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.json':'application/json'};
const browser=await chromium.launch({executablePath:chromePath,headless:true,args:['--no-sandbox']});
mkdirSync('outputs/player-names-browser',{recursive:true});
try{
 for(const width of mobile?[390,320]:[1440,390]){
  const temp=mkdtempSync(join(tmpdir(),'nba-stat-names-'));
  const server=mobile?createServer((req,res)=>{
   const path=new URL(req.url,'http://localhost').pathname,file=resolve(root,'.'+(path==='/'?'/index.html':path));
   if(!file.startsWith(root+'/')){res.writeHead(403).end();return}
   try{res.writeHead(200,{'Content-Type':types[extname(file)]??'application/octet-stream'}).end(readFileSync(file))}catch{res.writeHead(404).end()}
  }):createArenaServer({models:{},expeditionDirectory:join(temp,'runs')});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+server.address().port+(mobile?'/expedition.html':'/expedition');
  const page=await browser.newPage({viewport:{width,height:844}});page.setDefaultTimeout(20000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  const click=act=>page.locator('[data-act="'+act+'"]').first().click();
  try{
   await page.goto(base);await page.waitForFunction(()=>document.querySelector('#exp-challenge').options.length===5);
   await page.getByText('指定种子').click();await page.locator('#exp-seed').fill('20');await page.locator('#exp-new').click();
   await page.locator('[data-act=hireCoach][data-id=sloan]').click();await page.locator('[data-act=draft][data-id=LeBron]').click();
   await page.locator('[data-act=draft][data-id="Nate Archibald"]').click();
   const mc=page.locator('.exp-pick').filter({has:page.locator('[data-act=draft][data-id=McGrady]')});
   const fullName=await mc.locator('.identity-meta strong').textContent();assert.match(fullName,/特雷西.*麦克格雷迪/);
   await mc.locator('[data-act=draft]').click();
   for(let n=4;n<=5;n++){await page.waitForFunction(k=>document.querySelector('#exp-sub').textContent.includes('第 '+k+' 轮'),n);await click('draft')}
   await page.locator('[data-act=play]').waitFor();await click('play');await page.locator('#floor').waitFor();
   await page.waitForFunction(()=>document.querySelector('#ball').hasAttribute('cx'));await click('pause');await click('team');
   await page.locator('#exp-dialog .player-lines:visible').first().waitFor();
   // Verify the rendered full-text identity and sibling role, within a sticky
   // bounded cell, plus the ability to horizontally scroll numeric columns.
   async function nameCells(scope,expected,tag){
    const names=scope.locator('.stat-player-name:visible');
    assert.ok(await names.count()>=5,tag+' has actual player rows');
    if(expected)assert.ok((await names.allTextContents()).includes(expected),tag+' exact full name');
    const issues=await names.evaluateAll(elements=>elements.flatMap(el=>{
     const r=el.getBoundingClientRect(),cell=el.closest('td'),c=cell.getBoundingClientRect(),css=getComputedStyle(el),cellCSS=getComputedStyle(cell);
     const range=document.createRange();range.selectNodeContents(el);
     const rects=[...range.getClientRects()];
     const meta=cell.querySelector('.stat-player-meta');
     const ok=css.whiteSpace!=='nowrap'&&cellCSS.textOverflow!=='ellipsis'&&
       el.scrollWidth<=el.clientWidth+1&&rects.every(x=>x.left>=c.left-1&&x.right<=c.right+1&&x.top>=c.top-1&&x.bottom<=c.bottom+1)&&
       (!meta||(meta.getBoundingClientRect().top>=r.bottom-1&&getComputedStyle(meta).whiteSpace!=='nowrap'&&meta.scrollWidth<=meta.clientWidth+1));
     return ok?[]:[{name:el.textContent,cellWidth:c.width,elementWidth:r.width,scroll:el.scrollWidth,rects:rects.length}];
    }));
    assert.deepEqual(issues,[],tag+' no text clipping');
    const table=scope.locator('.player-lines:visible').first();
    const scroll=await table.evaluate(el=>{
     const name=el.querySelector('tbody td:first-child'),numeric=el.querySelector('tbody td:nth-child(2)');
     const before=name.getBoundingClientRect().left,nb=numeric.getBoundingClientRect().left;
     const target=Math.min(150,el.scrollWidth-el.clientWidth);el.scrollLeft=target;
     const after=name.getBoundingClientRect().left,na=numeric.getBoundingClientRect().left;
     const geometry={target,sticky:Math.abs(before-after)<2,numeric:target===0||Math.abs(nb-na)>1,bodyFits:document.documentElement.scrollWidth<=innerWidth+1};
     el.scrollLeft=0;return geometry
    });
    assert.ok(scroll.target===0||scroll.sticky&&scroll.numeric,tag+' numeric scrolling/sticky name');
    assert.ok(scroll.bodyFits,tag+' viewport');
    await page.screenshot({path:'outputs/player-names-browser/'+(mobile?'mobile':'desktop')+'-'+width+'-'+tag+'.png',fullPage:true});
   }
   const dialog=page.locator('#exp-dialog');await nameCells(dialog,fullName,'live-own');
   await dialog.locator('[data-tab="1"]').click();await nameCells(dialog,null,'live-opponent');await click('close');
   for(let q=1;q<=10;q++){
    await click('finish');await page.locator('#interval, [data-act=reviewContinue]').waitFor();
    if(await page.locator('[data-act=reviewContinue]').count()){assert.ok(q>=4);break}
    await click('nextPeriod');await page.locator('#floor').waitFor();
   }
   const decision=page.locator('#exp-decision');
   for(const team of await decision.locator('.result-line strong').all())assert.ok(await team.evaluate(x=>getComputedStyle(x).whiteSpace!=='nowrap'&&x.scrollWidth<=x.clientWidth+1),'final team name can wrap');
   await decision.locator('[data-tab="1"]').click();
   await nameCells(decision,fullName,'final-own');await decision.locator('[data-tab="2"]').click();await nameCells(decision,null,'final-opponent');
   await click('replay');await page.locator('#exp-replay').waitFor();
   await dialog.locator('[data-tab="1"]').click();await nameCells(dialog,fullName,'replay-own');
   await dialog.locator('[data-tab="2"]').click();await nameCells(dialog,null,'replay-opponent');
   assert.deepEqual(errors,[]);
   console.log((mobile?'mobile bundle':'desktop')+' '+width+': full player identity, separate role, numeric-only scroll, live/finish/replay both sides PASS');
  }finally{await page.close();await new Promise(r=>server.close(r));rmSync(temp,{recursive:true,force:true,maxRetries:5})}
 }
}finally{await browser.close()}
