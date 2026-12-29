/** Reproducible Chromium/CDP integration: CHROMIUM_PATH=<chrome> node scripts/validate-home-menu-browser.mjs
 * Add --mobile after building mobile/www to exercise the packaged WebView's worker bridge.
 * Requires Node 22+ (native WebSocket); runs all products with isolated temporary storage.
 */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,extname} from 'node:path';
import {createArenaServer} from '../server.mjs';
const mobile=process.argv.includes('--mobile'),chromePath=process.env.CHROMIUM_PATH;
if(!chromePath)throw Error('Set CHROMIUM_PATH to a Chromium headless executable');
const state=mkdtempSync(join(tmpdir(),'arena-home-menu-'));
process.env.NBA_CHATGPT_STORAGE_DIR=join(state,'private-auth');
const out=resolve('outputs/home-menu-browser');mkdirSync(out,{recursive:true});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const until=async(fn,ms=25000)=>{let last;for(const end=Date.now()+ms;Date.now()<end;){try{if(await fn())return}catch(e){last=e}await sleep(100)}throw Error('Timed out: '+(last?.message??'condition'))};
const root=resolve('mobile/www'),contentTypes={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.webp':'image/webp','.png':'image/png'};
const server=mobile?createServer((req,res)=>{
 const path=new URL(req.url,'http://127.0.0.1').pathname,local=resolve(root,'.'+(path==='/'?'/index.html':path));
 if(!local.startsWith(root+'/')){res.writeHead(403);res.end();return}
 try{const buf=readFileSync(local);res.writeHead(200,{'Content-Type':contentTypes[extname(local)]??'application/octet-stream'});res.end(buf)}catch{res.writeHead(404);res.end()}
}):createArenaServer({models:{},historyDirectory:join(state,'history'),customPlayerFile:join(state,'players.json'),expeditionDirectory:join(state,'expeditions')});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port;
async function testViewport(width,height){
 const profile=join(state,'profile-'+width),chrome=spawn(chromePath,['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size='+width+','+height,'about:blank'],{stdio:['ignore','ignore','pipe']});
 let port,ws;
 chrome.stderr.on('data',b=>{const m=b.toString().match(/DevTools listening on ws:\/\/[^:]+:(\d+)\//);if(m)port=Number(m[1])});
 try{
  await until(()=>port);const tabs=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  ws=new WebSocket(tabs[0].webSocketDebuggerUrl);await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true})});
  let id=0,waiting=new Map(),errors=[];
  ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=waiting.get(m.id);waiting.delete(m.id);m.error?p?.reject(m.error):p?.resolve(m.result)}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text);else if(m.method==='Page.javascriptDialogOpening')void send('Page.handleJavaScriptDialog',{accept:true})});
  const send=(method,params={})=>new Promise((resolve,reject)=>{const i=++id;waiting.set(i,{resolve,reject});ws.send(JSON.stringify({id:i,method,params}))});
  await send('Runtime.enable');await send('Page.enable');await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
  const ev=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value};
  const check=async(expr,label)=>{assert.equal(Boolean(await ev(expr)),true,label);console.log(width,label+': PASS')};
  const click=id=>ev('document.getElementById('+JSON.stringify(id)+').click()');
  const set=(id,value)=>ev('(function(){const x=document.getElementById('+JSON.stringify(id)+');x.value='+JSON.stringify(value)+';x.dispatchEvent(new Event("change",{bubbles:true}));})()');
  const shot=async label=>{await sleep(100);const p=await send('Page.captureScreenshot',{format:'png'});writeFileSync(join(out,(mobile?'packaged':'desktop')+'-'+width+'-'+label+'.png'),Buffer.from(p.data,'base64'));await check('document.documentElement.scrollWidth<=innerWidth',label+' fits viewport')};
  const visible=id=>'!document.getElementById('+JSON.stringify(id)+').hidden';
  await send('Page.navigate',{url:base});await until(()=>ev('!document.querySelector("#home-free").disabled && document.querySelector("#history-open")'));
  await check('!document.querySelector("#home").hidden && document.querySelector("#lobby").hidden && document.querySelector("#model-view").hidden && document.querySelector("#arena-steps").hidden && document.querySelectorAll(".mode-entry").length===5 && document.querySelector("#home-career.mode-entry")?.getAttribute("href")==="/career.html" && document.querySelector("#home-story.mode-entry")?.getAttribute("href")==="/story.html"','mode-only launch page with story entry');await shot('home');
  await click('home-model');await check(visible('model-view')+' && document.querySelector("#lobby").hidden && document.querySelector("#arena-steps").hidden','model settings separate');
  await check(mobile?'document.querySelector("#mobile-model-panel details").open':'!!document.querySelector("#chatgpt-plan-panel")','provider configuration preserved');await click('model-home');
  await click('history-open');await until(()=>ev('document.querySelector("#history-dialog")?.open'));await check(visible('home'),'history dialog launched from home');
  await ev('document.querySelector("#history-dialog .history-close").click()');
  await click('custom-open');await until(()=>ev('document.querySelector("#custom-player-dialog").open'));await ev('document.querySelector("#custom-player-dialog").close()');
  await click('home-free');await check(visible('lobby')+' && '+visible('free-settings')+' && document.querySelector("#historical-panel").hidden && document.querySelector("#model-view").hidden && !document.querySelector("#arena-steps").hidden','free game has only free configuration');await shot('free');
  await set('team-count','3');await ev('document.querySelectorAll(".seat-name")[2].value="保留队"');await click('coach-model-open');await click('model-home');await check('document.querySelector("#team-count").value==="3" && document.querySelectorAll(".seat-name")[2].value==="保留队"','model roundtrip restores setup');
  await click('setup-home');await click('home-historical');await until(()=>ev('document.querySelector("#historical-a").options.length>=2'));
  await check('document.querySelector("#free-settings").hidden && !document.querySelector("#historical-panel").hidden && document.querySelectorAll(".seat").length===2 && [...document.querySelectorAll(".seat-name,.seat-era,.seat-pool")].every(e=>e.hidden) && !document.querySelector("#series-best-of").disabled && document.querySelector("#create").hidden','historical mode has fixed teams and no free draft parameters');await shot('historical');
  await set('historical-a','dream-1992');await set('historical-b','dream-2008');
  await check('document.querySelector("#historical-a").value==="dream-1992" && document.querySelector("#historical-b").value==="dream-2008"','both Olympic teams offered in historic mode');
  await ev('document.querySelectorAll(".seat-type").forEach(e=>e.value="npc-normal")');await click('historical-create');await until(()=>ev('!document.querySelector("#draft").hidden&&document.querySelector("#start-panel").hidden===false'));
  await check('document.querySelector("#draft-step-label").textContent==="阵容预览" && document.querySelector("#draft-actions").hidden && document.querySelectorAll("#rosters .roster").length===2 && document.querySelectorAll("#rosters li").length===24','historical ready roster preview with 24 Olympic players');await shot('historical-rosters');
  await ev('document.querySelector("#manual").checked=false');await click('start');await until(()=>ev('!document.querySelector("#game").hidden && document.querySelector("#game-status").textContent.includes("赛事已结束")'),45000);
  await check('!document.querySelector("#game").hidden&&document.querySelectorAll("#results .result-card").length===1','historical match actually played');
  await click('restart');await click('home-free');
  await check('!document.querySelector("#free-settings").hidden && document.querySelector("#team-count").value==="3" && document.querySelectorAll(".seat-name")[2].value==="保留队"','switching modes preserves free config');
  await set('team-count','2');await set('roster-size','5');await ev('document.querySelectorAll(".seat-type").forEach(e=>e.value="npc-normal")');await click('create');await until(()=>ev('!document.querySelector("#draft").hidden&&document.querySelector("#start-panel").hidden===false'),30000);
  await check('document.querySelector("#draft-step-label").textContent==="球员选秀" && document.querySelectorAll("#rosters li").length===10','free game drafts actual rosters');
  await ev('document.querySelector("#manual").checked=false');await click('start');await until(()=>ev('!document.querySelector("#game").hidden && document.querySelector("#game-status").textContent.includes("赛事已结束")'),45000);await check('!document.querySelector("#game").hidden && document.querySelectorAll("#results .result-card").length===1','free match actually played');await click('restart');
  await click('history-open');await until(()=>ev('document.querySelector("#history-dialog .history-match-card")'));await check('document.querySelectorAll("#history-dialog .history-match-card").length>=2','both game modes retained in local history');await ev('document.querySelector("#history-dialog .history-close").click()');
  await ev('document.querySelector(".mode-expedition").click()');await until(()=>ev('!!document.querySelector("#exp-home")'));await check('!!document.querySelector("#exp-home") && !document.querySelector("#free-settings") && !document.querySelector("#template-picker").open && document.querySelector("#core-template").value===""','expedition remains standalone with collapsed random core');
  await ev('document.querySelector(".exp-head a").click()');await until(()=>ev('!!document.querySelector("#home")&&!document.querySelector("#home").hidden'));await check('document.querySelector("#lobby").hidden','expedition return lands on menu');
  assert.equal(errors.length,0,errors.join(';'));console.log(width,'no runtime exceptions: PASS');
 }finally{ws?.close();chrome.kill('SIGTERM')}
}
try{for(const [w,h] of mobile?[[390,844]]:[[1440,900],[390,844]])await testViewport(w,h)}
finally{await new Promise(r=>server.close(r));rmSync(state,{recursive:true,force:true,maxRetries:5,retryDelay:150})}
