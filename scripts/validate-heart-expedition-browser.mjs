/** Reproducible Chromium/CDP integration: CHROMIUM_PATH=<chrome> node scripts/validate-heart-expedition-browser.mjs
 * Add --mobile after building mobile/www to exercise the packaged WebView's worker bridge.
 * Requires Node 22+ (native WebSocket); runs all products with isolated temporary storage.
 */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync,cpSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,extname} from 'node:path';
import {createArenaServer} from '../server.mjs';
const mobile=process.argv.includes('--mobile'),chromePath=process.env.CHROMIUM_PATH;
if(!chromePath)throw Error('Set CHROMIUM_PATH to a Chromium headless executable');
const state=mkdtempSync(join(tmpdir(),'arena-heart-'));
process.env.NBA_CHATGPT_STORAGE_DIR=join(state,'private-auth');
const out=resolve('outputs/heart-expedition-browser');mkdirSync(out,{recursive:true});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const until=async(fn,ms=25000)=>{let last;for(const end=Date.now()+ms;Date.now()<end;){try{if(await fn())return}catch(e){last=e}await sleep(100)}throw Error('Timed out: '+(last?.message??'condition'))};
if(!mobile&&process.env.LEGACY_EXPEDITION_DIR)cpSync(process.env.LEGACY_EXPEDITION_DIR,join(state,'expeditions'),{recursive:true});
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
  const act=async(name)=>ev('(function(){const b=Array.from(document.querySelectorAll('+JSON.stringify('[data-act='+name+']')+')).find(x=>x.getClientRects().length>0);if(!b)return false;b.click();return true})()');
  const wait=selector=>until(()=>ev('Array.from(document.querySelectorAll('+JSON.stringify(selector)+')).some(x=>x.getClientRects().length>0)'),30000);
  const waitTitle=text=>until(()=>ev('document.querySelector("#exp-title").textContent.includes('+JSON.stringify(text)+')'),30000);
  await send('Page.navigate',{url:base+(mobile?'/expedition.html':'/expedition')});
  await until(()=>ev('!!document.querySelector("#core-template option:nth-child(2)")'));await check('document.querySelector("#exp-home").textContent.includes("15 关") && document.querySelector("#exp-series-format").value==="auto" && !document.querySelector("#exp-conquest").checked','new campaign configuration');await shot('start');
  if(!mobile&&process.env.LEGACY_EXPEDITION_DIR){
   const oldId=process.env.LEGACY_EXPEDITION_ID;
   await ev('document.querySelector('+JSON.stringify('[data-act=resume][data-id="'+oldId+'"]')+').click()');await wait('[data-act=play]');
   await check('document.querySelector("#exp-heart-series").hidden && document.querySelector("#exp-route").children.length===12 && document.querySelector("#exp-decision").textContent.includes("失利减1席")','legacy save keeps 12-stage seat rules');await click('exp-home-btn');await wait('[data-act=resume]');
  }
  await set('exp-series-format','5');await ev('document.querySelector("#exp-conquest").checked=true;document.querySelector("#exp-seed").value="123";document.querySelector("#difficulty").value="easy"');
  await click('exp-new');await wait('[data-act=hireCoach]');await check('document.querySelector(".heart-icons").getAttribute("aria-label")==="3 / 3 颗心"','three lives');
  await ev('document.querySelector(\"[data-act=hireCoach]:not([data-id=grandma])\").click()');
  for(let i=0;i<15;i++){await wait('[data-act=draft]');await act('draft');await until(()=>ev('!document.querySelector("#exp-sub").textContent.includes("第 '+(i+1)+' 轮")'))}
  await wait('[data-act=play]');await check('document.querySelector("#exp-route").children.length===15 && !document.querySelector("#exp-decision").textContent.includes("失利减") && !document.querySelector("[data-act=protect]")','15 opponent route, no legacy loss rules');await shot('ready');
  async function play(){
   await act('play');try{await wait('#floor')}catch(e){throw Error('play: '+await ev('document.querySelector("#exp-sub").textContent+" / "+document.querySelector("#exp-title").textContent+" / "+document.querySelector("#exp-error").textContent')+'; '+e.message)}
   for(let q=1;q<=15;q++){
    await act('finish');await until(()=>ev('!!document.querySelector("#interval,[data-act=reviewContinue]")'),30000);
    if(await ev('!!document.querySelector("[data-act=reviewContinue]")'))break;
    await act('nextPeriod');await wait('#floor');
   }
   await wait('[data-act=reviewContinue]');await shot('review');await act('reviewContinue');
   await until(()=>ev('!!document.querySelector("[data-act=postCard],[data-act=play],[data-act=conquestSkip]")||document.querySelector("#exp-title").textContent.includes("征途结束")'),30000);
  }
  await play();await wait('[data-act=postCard]');
  await check('document.querySelectorAll("[data-act=postPick]").length===2 && document.querySelectorAll("[data-act=postCard]").length===1 && !document.querySelector("[data-act=refreshOne]")','exclusive two players plus one skill');await shot('reward');
  await act('postCard');await wait('[data-act=play]');
  await check('!!document.querySelector("[data-act=train]")','first reward grants actual training inventory');{await act('train');await until(()=>ev('document.querySelector(".training-panel")?.textContent.includes("已锁定")'));await check('!document.querySelector("[data-act=train]")','single training card applied');await shot('training')}
  await check('!document.querySelector("[data-act=postPick],[data-act=postCard]")','reward disappears after one pick');
  await click('exp-home-btn');await wait('[data-act=resume]');await ev('document.querySelectorAll("[data-act=resume]")[0].click()');await wait('[data-act=play]');await check('document.querySelector("#exp-sub").textContent.includes("第 2 关")','saved campaign resumes next opponent');
  for(let i=2;i<=3;i++){await play();if(await ev('!!document.querySelector("[data-act=postSkip]")')){await act('postSkip');await wait('[data-act=play]')}else break}
  if(await ev('!!document.querySelector("[data-act=skipHidden]")')){await act('skipHidden');await wait('[data-act=play]');await until(()=>ev('!document.querySelector("[data-act=skipHidden]")'));}
  if(await ev('!!document.querySelector("[data-act=play]")')){
   await check('document.querySelector(".series-panel").textContent.includes("BO5")','fourth opponent best-of-five');await shot('series-ready');await play();
   if(await ev('!!document.querySelector("[data-act=play]")')){
    await check('!document.querySelector("[data-act=postPick],[data-act=postCard]") && document.querySelector(".series-panel").textContent.includes("BO5")','intermediate series game stays at same opponent, no reward');
   }
   for(let n=0;n<6&&await ev('!!document.querySelector("[data-act=play]")');n++)await play();
   await check('!!document.querySelector("[data-act=postSkip],[data-act=conquestSkip]")||document.querySelector("#exp-title").textContent.includes("征途结束")','series terminates at required wins');
   if(await ev('!!document.querySelector("[data-act=conquestClaim]")')){
    await act('conquestClaim');await wait('[data-act=signReplace]');await check('document.querySelector("#exp-dialog").open && document.querySelectorAll(".metric").length===11','conquest signing comparison');await shot('conquest');await act('signReplace');await wait('[data-act=postCard]');await check('document.querySelectorAll("[data-act=postPick]").length===2','conquest preserves ordinary reward');
   }
   await act('team');await wait('#exp-dialog[open]');await check('document.querySelector("#exp-dialog-title").textContent.includes("15/15")','completed series retains full roster');await act('close');
  }
  assert.equal(errors.length,0,errors.join(';'));console.log(width,'no runtime exceptions: PASS');
 }finally{ws?.close();chrome.kill('SIGTERM')}
}
try{for(const [w,h] of mobile?[[390,844]]:[[1440,900],[390,844]])await testViewport(w,h)}
finally{await new Promise(r=>server.close(r));rmSync(state,{recursive:true,force:true,maxRetries:5,retryDelay:150})}
