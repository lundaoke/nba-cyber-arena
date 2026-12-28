/** Actual historical matchup from the manager interface in desktop and bundled mobile. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,extname,join} from 'node:path';
import {createArenaServer} from '../server.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const chrome=process.env.CHROMIUM_PATH, browser=await chromium.launch({executablePath:chrome,headless:true,args:['--no-sandbox']});
const root=resolve('mobile/www'),mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.txt':'text/plain; charset=utf-8'};
try{
 for(const [mobile,width] of [[false,1440],[true,390],[true,320]]){
  const dir=mkdtempSync(join(tmpdir(),'gm-ui-'));
  const server=mobile?createServer((req,res)=>{
   const path=new URL(req.url,'http://localhost').pathname,file=resolve(root,'.'+(path==='/'?'/index.html':path));
   if(!file.startsWith(root+'/'))return res.writeHead(403).end();
   try{const bytes=readFileSync(file);res.writeHead(200,{'Content-Type':mime[extname(file)]??'application/octet-stream'}).end(bytes)}catch{res.writeHead(404).end()}
  }):createArenaServer({models:{},historyDirectory:dir});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const page=await browser.newPage({viewport:{width,height:900}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(45000);
  try{
   await page.goto('http://127.0.0.1:'+server.address().port+'/');
   await page.locator('#home-historical:not([disabled])').click();
   assert.equal(await page.locator('[data-control-mode=smart]').getAttribute('aria-pressed'),'true');
   assert.equal(await page.locator('#rules-controls').isVisible(),false);
   await page.locator('[data-control-mode=advanced]').click();assert.equal(await page.locator('#rules-controls').isVisible(),true);
   await page.locator('[data-control-mode=smart]').click();assert.equal(await page.locator('#rules-controls').isVisible(),false);
   await page.locator('#historical-a').selectOption('celtics-1986');await page.locator('#historical-b').selectOption('warriors-2017');
   const coach=page.locator('.seat-coach').first();await coach.selectOption('historical:popovich');
   const preview=page.locator('.seat-coach-preview').first();await preview.locator(':scope > .coach-abilities > summary').click();assert.match(await preview.innerText(),/巨星使用/);
   await page.locator('#historical-create').click();await page.locator('#manager-ready [data-manager-focus]').waitFor();
   assert.match(await page.locator('#manager-ready').innerText(),/波波维奇/);
   await page.locator('#manager-ready [data-manager-focus]').selectOption('stars');
   await page.waitForFunction(()=>document.querySelector('#manager-ready .coach-abilities em')?.textContent.includes('机动加强'));
   await page.locator('#manager-ready [data-manager-focus]').selectOption('rotation');
   await page.waitForFunction(()=>[...document.querySelectorAll('#manager-ready .coach-abilities em')].length===1&&document.querySelector('#manager-ready .coach-abilities em')?.parentNode.textContent.includes('轮换管理'));
   assert.equal(await page.locator('#manual').isVisible(),false);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.locator('#start').click();await page.locator('#results .result-card').first().waitFor();
   assert.equal(await page.locator('#coach-requests form').count(),0);assert.match(await page.locator('#results .manager-outcome').innerText(),/获胜|失利/);
   await page.locator('#results details').last().locator('summary').click();
   assert.match(await page.locator('#results details').last().innerText(),/波波维奇.*轮换管理/);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   assert.equal(errors.length,0,errors.join(';'));console.log(mobile?'mobile '+width:'desktop '+width,'smart/advanced, manager coach hire, focus replacement, actual automatic game and result PASS');
  }finally{await page.close();await new Promise(r=>server.close(r));rmSync(dir,{recursive:true,force:true})}
 }
}finally{await browser.close()}
