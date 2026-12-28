/** Actual seed-20 draft on desktop and bundled mobile, including touch-readable pairing hints. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFileSync, mkdtempSync, rmSync} from 'node:fs';
import {resolve,extname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {createArenaServer} from '../server.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox']});
const root=resolve('mobile/www'),mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.json':'application/json'};
try{
 for(const [mobile,width] of [[false,1440],[true,390],[true,320]]){
  const dir=mkdtempSync(join(tmpdir(),'seat-hints-'));
  const server=mobile?createServer((req,res)=>{
   const file=resolve(root,'.'+new URL(req.url,'http://localhost').pathname);
   if(!file.startsWith(root+'/'))return res.writeHead(403).end();
   try{res.writeHead(200,{'Content-Type':mime[extname(file)]??'application/octet-stream'}).end(readFileSync(file))}catch{res.writeHead(404).end()}
  }):createArenaServer({models:{},expeditionDirectory:dir});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
  const page=await browser.newPage({viewport:{width,height:880}});const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(30000);
  try{
   await page.goto(base+(mobile?'/expedition.html':'/expedition'));
   await page.getByText('指定种子').click();await page.locator('#exp-seed').fill('20');
   await page.locator('#exp-new').click();await page.locator('[data-act=hireCoach][data-id=sloan]').click();
   await page.locator('[data-act=draft][data-id=LeBron]').click();await page.locator('[data-act=draft][data-id="Nate Archibald"]').click();
   const card=page.locator('.exp-pick').filter({has:page.locator('[data-act=draft][data-id=McGrady]')});
   await card.waitFor();assert.ok((await card.locator('.skills b').allTextContents()).every(x=>/^(顶尖|精通|优秀|良好|一般|未知)[+−]?$/.test(x)));assert.match(await card.locator('.exp-value').innerText(),/身价\s*3\.5/);const details=card.locator('.candidate-synergies');
   assert.match(await details.locator('summary').innerText(),/挡拆搭档/);
   await details.locator('summary').click();assert.equal(await details.evaluate(x=>x.open),true);
   assert.match(await details.innerText(),/勒布朗·詹姆斯/);assert.match(await details.innerText(),/同场/);
   assert.ok(await details.evaluate(x=>x.scrollWidth<=x.clientWidth));assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await card.locator('[data-act=draft]').click();for(let i=4;i<=5;i++){await page.waitForFunction(n=>document.querySelector('#exp-sub')?.textContent.includes('第 '+n+' 轮'),i);await page.locator('[data-act=draft]').first().click()}
   await page.locator('[data-act=play]').waitFor();assert.match(await page.locator('#exp-decision').innerText(),/12\/12 席/);
   await page.locator('[data-act=team]').first().click();assert.match(await page.locator('#exp-dialog-title').innerText(),/12\/12/);
   assert.equal(errors.length,0,errors.join(';'));console.log(mobile?'mobile '+width:'desktop '+width,'actual draft, candidate partner details, touch expansion, no overflow, twelve seats PASS');
  }finally{await page.close();await new Promise(r=>server.close(r));rmSync(dir,{recursive:true,force:true})}
 }
}finally{await browser.close()}
