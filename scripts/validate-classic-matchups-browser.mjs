/** Real desktop and bundled Android browser flow. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,extname,join} from 'node:path';
import {createArenaServer} from '../server.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox']});
const root=resolve('mobile/www'),mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.txt':'text/plain; charset=utf-8'};
try{
 for(const [mobile,width] of [[false,1440],[true,390],[true,320]]){
  const dir=mkdtempSync(join(tmpdir(),'duel-ui-'));
  const app=mobile?createServer((req,res)=>{
   const path=new URL(req.url,'http://localhost').pathname,file=resolve(root,'.'+(path==='/'?'/index.html':path));
   if(!file.startsWith(root+'/'))return res.writeHead(403).end();
   try{res.writeHead(200,{'Content-Type':mime[extname(file)]??'application/octet-stream'}).end(readFileSync(file))}catch{res.writeHead(404).end()}
  }):createArenaServer({models:{},historyDirectory:dir});
  await new Promise(r=>app.listen(0,'127.0.0.1',r));
  const page=await browser.newPage({viewport:{width,height:900}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(45000);
  try{
   await page.goto('http://127.0.0.1:'+app.address().port+'/');
   await page.locator('#home-historical:not([disabled])').click();
   await page.locator('#historical-matchup option[value=finals-2016]').waitFor({state:'attached'});
   assert.equal(await page.locator('#historical-matchup option').count(),8);
   await page.locator('#historical-matchup').selectOption('era-duel');
   assert.equal(await page.locator('#historical-a').inputValue(),'era-1990');
   await page.locator('#historical-b').selectOption('dream-2008');
   assert.equal(await page.locator('#historical-matchup').inputValue(),'');
   await page.locator('#historical-matchup').selectOption('finals-2016');
   assert.equal(await page.locator('#historical-a').inputValue(),'cavaliers-2016');
   assert.equal(await page.locator('#historical-b').inputValue(),'warriors-2016');
   assert.match(await page.locator('#matchup-note').innerText(),/73胜/);
   assert.equal(await page.locator('.seat-coach').nth(0).inputValue(),'historical:lue');
   assert.equal(await page.locator('.seat-coach').nth(1).inputValue(),'historical:kerr');
   assert.equal(await page.locator('.seat-coach').nth(1).isVisible(),true);
   assert.equal(await page.locator('#series-best-of option').count(),4);
   for(const best of ['0','5','7','3','0']){
    await page.locator('#series-best-of').selectOption(best);
    assert.equal(await page.locator('#series-pause-wrap').isVisible(),best!=='0');
   }
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.locator('#historical-create').click();
   await page.locator('#manager-ready [data-manager-focus]').waitFor();
   assert.match(await page.locator('#rosters').innerText(),/2015–16 · 31岁/);
   assert.match(await page.locator('#rosters').innerText(),/冠军指挥官/);
   assert.match(await page.locator('#rosters').innerText(),/勇士传切体系/);
   await page.locator('#rosters .coach-bond summary').first().click();
   assert.match(await page.locator('#rosters .coach-bond').first().innerText(),/主要持球/);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.locator('#start').click();
   await page.locator('#results .result-card').first().waitFor();
   assert.match(await page.locator('#results .manager-outcome').innerText(),/获胜|失利/);
   await page.locator('#results details').last().locator('summary').click();
   assert.match(await page.locator('#results details').last().innerText(),/泰伦·卢|专属羁绊/);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   assert.equal(errors.length,0,errors.join(';'));
   console.log(mobile?'mobile '+width:'desktop '+width,'7 presets, manual switch reset, four series formats, named NPC coach, season/age and touch bond details, actual Finals game PASS');
  }finally{await page.close();await new Promise(r=>app.close(r));rmSync(dir,{recursive:true,force:true})}
 }
}finally{await browser.close()}
