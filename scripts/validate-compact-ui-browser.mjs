/** Verify the compact default UI and accessible details on desktop and bundled mobile. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,extname,join} from 'node:path';
import {createArenaServer} from '../server.mjs';
import {createExpedition,expeditionAction,expeditionView} from '../src/expedition.mjs';
import {abilityDisplay} from '../web/scouting.js';
const {chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox']});
// Advance a deterministic campaign using fixture box scores, then open the
// actual stored finals via the production server and tap both detail controls.
async function mirrorDetails(page,base,dir,mobile=false){
 const act=(s,type,extra={},options)=>expeditionAction(s,{revision:s.revision,type,...extra},options);
 const fake=async({teams,seed})=>({seed,winner:0,score:[101,100],stats:teams.map(t=>t.map(p=>({n:p.n,pts:0,fgm:0,fga:0,tpm:0,tpa:0,ftm:0,fta:0,orb:0,drb:0,ast:0,to:0,stl:0,blk:0,pf:0}))),teamTurnovers:[0,0],quarters:[],history:[]});
 for(const [seed,trueSide] of [[7,0],[4,1]]){
  let s=createExpedition({seed});delete s.rosterLimit;delete s.cards.seat;
  s=await act(s,'hireCoach',{id:s.coachOffer.find(id=>id!=='grandma')});
  for(let i=0;i<5;i++)s=await act(s,'draft',{id:s.offer[0]});
  if(!s.roster.includes('Kobe'))s.roster.push('Kobe');
  // The legacy route has 12 stages: stop before its final (round index 11).
  for(let i=0;i<11;i++){assert.equal(s.phase,'ready');s=await act(s,'play',{}, {runner:fake});while(s.phase==='reward')s=await act(s,'reward',{card:s.reward.includes('recruit')?'recruit':s.reward[0]});}
  assert.equal(s.phase,'ready');assert.equal(s.round,11);const before=structuredClone(s),v=expeditionView(s);
  assert.deepEqual(s,before);assert.equal(v.mirrors.find(p=>p.ownId==='Kobe')?.trueSide,trueSide);
  const own=v.roster.find(p=>p.id==='Kobe'),opp=v.opponent.players.find(p=>p.id==='Kobe'),control=v.opponent.players.find(p=>!v.roster.some(q=>q.canonicalId===p.canonicalId));
  assert.equal(own.mirrorRole,trueSide===0?'real':'clone');assert.equal(opp.mirrorRole,trueSide===1?'real':'clone');
  assert.notDeepEqual(own.skills,opp.skills);
  const id='00000000-0000-0000-0000-00000000000'+trueSide,now=new Date().toISOString();
  const saved=JSON.parse(JSON.stringify({id,createdAt:now,updatedAt:now,state:s}));
  const url=base+(mobile?'/expedition.html':'/expedition');
  if(mobile){
   // The bundled app reads its actual IndexedDB save store, not a mocked API.
   await page.goto(url);
   await page.locator('#exp-challenge option').nth(1).waitFor({state:'attached'});
   await page.evaluate(saved=>new Promise((resolve,reject)=>{
    const req=indexedDB.open('nba-cyber-arena',1);
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{const db=req.result,tx=db.transaction(['runs','runList'],'readwrite');
     tx.objectStore('runs').put(saved,saved.id);
     tx.objectStore('runList').put({id:saved.id,updatedAt:saved.updatedAt,phase:saved.state.phase,round:saved.state.round+1,seed:saved.state.seed,played:saved.state.matches.length,roster:saved.state.roster.length},saved.id);
     tx.oncomplete=()=>{db.close();resolve()};tx.onabort=()=>{db.close();reject(tx.error)};
    };
   }),saved);
  }else writeFileSync(join(dir,id+'.json'),JSON.stringify(saved));
  await page.goto(url);await page.locator('[data-act=resume][data-id="'+id+'"]').click();
  for(const [source,card,open] of [['opponent',opp,'[data-act=opponent]'],['roster',own,'#exp-team'],['opponent',control,'[data-act=opponent]']]){
   for(const selector of ['.portrait-detail','.player-radar-button']){
    await page.locator(open).click();
    if(source==='roster'&&await page.locator('[data-team-panel=roster]').count())await page.locator('[data-team-panel=roster]').click();
    await page.locator('#exp-dialog '+selector+'[data-id="'+card.id+'"]').click();
    assert.equal(await page.locator('#exp-dialog-title').innerText(),(source==='opponent'?'对方':'我方')+' · '+card.name+' · 球员详情');
    assert.equal(await page.locator('#exp-detail .skills b').allTextContents().then(a=>a.join('|')),Object.values(card.skills).map(x=>abilityDisplay(Math.min(100,x)).label).join('|'));
    if(card.mirrorRole)assert.match(await page.locator('#exp-detail .detail-player-head').innerText(),card.mirrorRole==='clone'?/分身/:/真身/);
    await page.locator('#exp-dialog [data-act=close]').click();
   }
  }
  const after=mobile?await page.evaluate(id=>new Promise((resolve,reject)=>{
   const req=indexedDB.open('nba-cyber-arena',1);req.onerror=()=>reject(req.error);
   req.onsuccess=()=>{const db=req.result,read=db.transaction('runs','readonly').objectStore('runs').get(id);read.onsuccess=()=>{db.close();resolve(read.result)};read.onerror=()=>{db.close();reject(read.error)}};
  }),id):JSON.parse(readFileSync(join(dir,id+'.json'),'utf8'));
  assert.deepEqual(after,saved);
 }
 console.log('mirror scout: both true-side directions, portrait/radar, non-mirror and unchanged saved state PASS');
}
const root=resolve('mobile/www'),mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.txt':'text/plain; charset=utf-8'};
try{
 for(const [mobile,width] of [[false,1440],[true,390],[true,320]].filter(x=>!process.env.CHECK_WIDTH||x[1]===Number(process.env.CHECK_WIDTH))){
  const dir=mkdtempSync(join(tmpdir(),'compact-arena-'));
  const app=mobile?createServer((req,res)=>{
   const path=new URL(req.url,'http://localhost').pathname,file=resolve(root,'.'+(path==='/'?'/index.html':path));
   if(!file.startsWith(root+'/'))return res.writeHead(403).end();
   try{res.writeHead(200,{'Content-Type':mime[extname(file)]??'application/octet-stream'}).end(readFileSync(file))}catch{res.writeHead(404).end()}
  }):createArenaServer({models:{},historyDirectory:dir,expeditionDirectory:dir});
  await new Promise(r=>app.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+app.address().port,page=await browser.newPage({viewport:{width,height:mobile?(width===390?780:640):900}}),errors=[];
  page.setDefaultTimeout(45000);page.on('pageerror',e=>errors.push(e.message));
  const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'horizontal overflow');
  const closed=async loc=>assert.equal(await loc.evaluate(e=>e.open),false);
  try{
   await page.goto(base+'/');
   const mute=page.locator('[data-sound-toggle]');await mute.click();assert.equal(await mute.getAttribute('aria-pressed'),'false');
   await page.locator('#arena-help').click();
   assert.match(await page.locator('#scout-dialog-body').innerText(),/三种玩法|经理与教练/);
   await page.locator('#scout-dialog button').click();
   await page.locator('#home-free:not([disabled])').click();
   assert.equal(await page.locator('#setup-description').isVisible(),false);
   await closed(page.locator('#free-settings .inline-help'));
   await page.locator('#free-settings .inline-help summary').click();
   assert.match(await page.locator('#mode-desc').innerText(),/反转球队顺序/);
   await fit();
   await page.locator('#setup-home').click();
   await page.locator('#home-historical').click();
   await page.locator('#historical-matchup option[value=finals-2016]').waitFor({state:'attached'});
   await page.locator('#historical-matchup').selectOption('finals-2016');
   await closed(page.locator('#historical-details'));
   assert.equal(await page.locator('#historical-preview').isVisible(),false);
   await page.locator('#historical-details summary').click();
   assert.match(await page.locator('#matchup-note').innerText(),/73胜/);
   await page.locator('#historical-b').selectOption('cavaliers-2016');
   assert.match(await page.locator('#historical-preview').innerText(),/不同阵容/);await fit();
   await page.locator('#historical-a').selectOption('celtics-1986');
   await page.locator('#historical-b').selectOption('top-ten');
   await page.locator('#historical-create').click();
   await page.locator('#rosters .roster').first().waitFor();
   assert.equal(await page.locator('#rosters .roster').count(),2);
   assert.ok(await page.locator('#arena-action-dock #start').isVisible());
   assert.match(await page.locator('#rosters').innerText(),/凯尔特人/);
   assert.match(await page.locator('#rosters').innerText(),/历史十杰/);
   const manager=page.locator('#manager-ready .manager-core-details').first();await manager.locator('summary').click();
   const select=manager.locator('[data-core-role=first]'),ids=await select.locator('option').evaluateAll(o=>o.map(x=>x.value).filter(Boolean));
   await select.selectOption(ids[0]);await manager.locator('[data-core-role=second]').selectOption(ids[1]);await manager.locator('[data-core-role=auxiliary]').selectOption(ids[2]);
   await manager.locator('[data-core-save]').click();
   await page.waitForFunction(()=>document.querySelector('#manager-ready .manager-core-details summary')?.textContent.includes('双核'));

   await fit();
   // View campaign help and walk into a real game.
   await page.goto(base+(mobile?'/expedition.html':'/expedition'));
   assert.equal(await page.locator('[data-sound-toggle]').getAttribute('aria-pressed'),'false');
   await page.locator('.exp-head [data-act=help]').click();
   assert.match(await page.locator('#exp-detail').innerText(),/三心与系列赛|奖励与夺将/);
   await page.locator('#exp-dialog [data-act=close]').click();
   await page.locator('#exp-challenge option').nth(1).waitFor({state:'attached'});
   const challenge=await page.locator('#exp-challenge option').nth(1).getAttribute('value');
   await page.locator('#exp-challenge').selectOption(challenge);
   await closed(page.locator('#exp-challenge-info'));
   await page.locator('#exp-challenge-info summary').click();
   assert.ok((await page.locator('#exp-challenge-info').innerText()).length>8);
   await page.locator('#exp-challenge').selectOption('none');
   await page.locator('details').filter({has:page.locator('#exp-seed')}).locator('summary').click();
   await page.locator('#exp-seed').fill('42');
   assert.equal(await page.locator('#exp-simulation').count(),0);
   const spatial=true;
   await page.locator('#exp-new').click();
   const coaches=page.locator('[data-act=refreshCoach]');
   await coaches.first().waitFor();
   const beforeCoaches=await coaches.evaluateAll(list=>list.map(b=>b.dataset.id));
   assert.equal(beforeCoaches.length,3);
   await coaches.nth(2).click();
   await page.locator('[data-act=refreshCoach]:disabled').waitFor();
   const afterCoaches=await coaches.evaluateAll(list=>list.map(b=>b.dataset.id));
   assert.deepEqual(afterCoaches.slice(0,2),beforeCoaches.slice(0,2));
   assert.ok(!beforeCoaches.includes(afterCoaches[2]));
   assert.ok(await coaches.nth(2).isDisabled());
   await fit();
   await page.locator('[data-act=hireCoach]:not([data-id=grandma])').first().click();
   assert.equal(await page.locator('#exp-error').isVisible(),false);
   let pairsSeen=0;
   for(let i=0;i<15;i++){
    await page.locator('[data-act=draft]').first().waitFor();
    assert.equal(await page.locator('.draft-card [data-act=refreshOne]:enabled').count(),3);
    if(mobile){
     // Verify the actual tappable choices, not merely that their DOM nodes exist.
     await page.evaluate(()=>{scrollTo(0,0);document.documentElement.style.setProperty('--inset-top','22px');document.documentElement.style.setProperty('--inset-bottom','20px');});
     const bounds=await page.evaluate(()=>{
      const dock=document.querySelector('#exp-action-dock').getBoundingClientRect();
      const chart=document.querySelector('.draft-charts').getBoundingClientRect();
      const cards=[...document.querySelectorAll('.compact-candidates .draft-card')].map(c=>({left:c.getBoundingClientRect().left,top:c.getBoundingClientRect().top,bottom:c.getBoundingClientRect().bottom,buttons:[...c.querySelectorAll('[data-act=draft],[data-act=refreshOne]')].map(b=>({bottom:b.getBoundingClientRect().bottom,height:b.getBoundingClientRect().height}))}));
      return {dock:dock.top,chart:chart.height,cards};
     });
     assert.equal(bounds.cards.length,3);
     assert.ok(bounds.chart<=145,'阵容图过高 '+JSON.stringify(bounds));
     assert.ok(bounds.cards.every(c=>c.bottom<=bounds.dock+1&&c.buttons.every(b=>b.bottom<=bounds.dock+1&&b.height>=39)),'候选或选择按钮未同屏 '+JSON.stringify(bounds));
     assert.ok(bounds.cards.every(c=>Math.abs(c.top-bounds.cards[0].top)<2),'候选未并列');
     await fit();
    }
    if(i===0||i===1){
     const charts=page.locator('.draft-charts');assert.ok(await charts.isVisible());
     assert.match(await charts.innerText(),new RegExp(i+' 人'));
     assert.equal(await page.locator('.player-radar-button').count(),3);
     if(i===0){
      await page.locator('.player-radar-button').first().click();await page.locator('#exp-dialog').waitFor();
      assert.match(await page.locator('#exp-detail').innerText(),/球员简介/);
      assert.match(await page.locator('#exp-detail').innerText(),/打法特点|游戏定位/);
      await page.locator('#exp-dialog [data-act=close]').click();
      await page.locator('.portrait-detail').first().click();await page.locator('#exp-dialog').waitFor();
      assert.match(await page.locator('#exp-detail').innerText(),/球员简介/);
      await page.locator('#exp-dialog [data-act=close]').click();
      if(mobile){
       const first=page.locator('.draft-card [data-act=refreshOne]').first(),id=await first.getAttribute('data-id');
       await first.click();await page.locator('.draft-card [data-act=refreshOne]').first().filter({hasText:'已更换'}).waitFor();
       assert.ok(await first.isDisabled());
       assert.equal(await page.locator('.draft-card [data-act=refreshOne]:enabled').count(),2);
       await page.locator('.draft-card.redrawn').waitFor();
       assert.notEqual(await page.locator('.draft-card [data-act=refreshOne]').first().getAttribute('data-id'),id);
       assert.equal(await page.locator('.draft-card .swap-details').count(),0);
       await page.locator('.draft-card.redrawn .portrait-detail').click();
       await page.locator('#exp-dialog [data-act=compareSwap]').click();
       assert.match(await page.locator('#exp-dialog-title').innerText(),/刷新对比/);
       await page.locator('#exp-dialog [data-act=close]').click();
       assert.ok(await page.locator('.draft-card.redrawn').evaluate(c=>c.getBoundingClientRect().bottom<=document.querySelector('#exp-action-dock').getBoundingClientRect().top+1));
      }
     }else {
      await charts.click();assert.match(await page.locator('#exp-detail').innerText(),/人员配比/);
      await page.locator('#exp-dialog [data-act=close]').click();
     }
     await fit();
    }
    pairsSeen+=await page.locator('.exp-pick .candidate-synergies .pair-row:visible').count();
    await page.locator('[data-act=draft]').first().click();
    if(i<14)await page.locator('#exp-sub').filter({hasText:new RegExp('第 '+(i+2)+' 轮')}).waitFor();
    else await page.locator('[data-act=play]').first().waitFor();
   }
   if(mobile)await page.evaluate(()=>{document.documentElement.style.removeProperty('--inset-top');document.documentElement.style.removeProperty('--inset-bottom');});
   assert.ok(pairsSeen>0,'candidate partner names not visible');
   await page.locator('[data-act=play]').waitFor();
   assert.ok(await page.locator('#exp-action-dock [data-act=play]').isVisible());
   assert.match(await page.locator('#exp-sub').innerText(),/热身赛/);
   assert.match(await page.locator('#exp-decision').innerText(),/阵容 15\/15 人/);
   const scout=page.locator('.scout-panel').first();
   if(await scout.count()){await closed(scout);await scout.locator('summary').click();assert.ok(await scout.locator('.insight').count()>0);await scout.locator('summary').click();}
   assert.ok(!(await page.locator('#exp-decision').innerText()).includes('系列内疲劳；对手结束后'));
   await fit();
   await page.locator('#exp-team').click();await page.locator('[data-team-panel=cores]').click();
   const coreBox=page.locator('#exp-dialog .core-picker'),coreIds=await coreBox.locator('[data-core-role=first] option').evaluateAll(o=>o.map(x=>x.value).filter(Boolean));
   await coreBox.locator('[data-core-role=first]').selectOption(coreIds[0]);await coreBox.locator('[data-core-role=second]').selectOption(coreIds[0]);await page.locator('[data-act=saveStarters]').click();
   assert.match(await coreBox.locator('.core-error').innerText(),/重复/);
   await coreBox.locator('[data-core-role=second]').selectOption(coreIds[1]);await coreBox.locator('[data-core-role=auxiliary]').selectOption(coreIds[2]);await page.locator('[data-act=saveStarters]').click();
   await page.locator('#exp-dialog').waitFor({state:'hidden'});assert.match(await page.locator('#exp-decision .core-overview').innerText(),/经理指定.*双核/s);
   await page.locator('#exp-team').click();await page.locator('[data-team-panel=cores]').click();await page.locator('#exp-dialog [data-core-auto]').click();await page.locator('[data-act=saveStarters]').click();
   await page.locator('#exp-dialog').waitFor({state:'hidden'});assert.match(await page.locator('#exp-decision .core-overview').innerText(),/教练推荐/);
   // Ready-mode custom two-tier picker uses existing IDs, not a native dropdown.
   await page.locator('#exp-directive').click();
   assert.deepEqual(await page.locator('[data-act=chooseDirective]').evaluateAll(xs=>xs.map(x=>x.dataset.directive)),['trust','rest','control','tempo']);
   await page.locator('[data-act=directiveCategory][data-advanced="1"]').click();
   assert.equal(await page.locator('[data-act=chooseDirective]').count(),8);
   await page.locator('[data-act=chooseDirective][data-directive=paint]').click();
   await page.waitForFunction(()=>document.querySelector('#exp-directive')?.value==='paint');
   await page.locator('#exp-directive').click();
   await page.locator('[data-act=directiveCategory][data-advanced="0"]').click();
   await page.locator('[data-act=chooseDirective][data-directive=trust]').click();
   await page.waitForFunction(()=>document.querySelector('#exp-directive')?.value==='trust');
   const play=page.locator('[data-act=play]');assert.equal(await page.locator('#exp-decision .legend-story').count(),0);await play.click();
   const story=page.locator('#exp-dialog .legend-story');await story.first().waitFor();assert.match(await story.innerText(),/虚构传奇篇章/);
   await page.locator('#exp-dialog [data-act=close]').click();assert.ok(await play.isVisible());
   await play.click();await page.locator('[data-act=startStory]').first().click();await page.locator('#exp-dialog').waitFor({state:'hidden'});
   if(spatial){
    await page.locator('#exp-tracking .tracking-player').first().waitFor();
    assert.equal(await page.locator('#exp-tracking .tracking-player').count(),10);
    await page.locator('#coach-current .coach-current-plan').first().waitFor();
    assert.ok(await page.locator('#exp-action-dock [data-act=finish]').isVisible());
   }else {await page.locator('#tactic-read').filter({hasText:/推进|战术执行|防守回应|机会选择|出手/}).waitFor();await page.locator('#coach-current .coach-current-plan').first().waitFor();}
   await page.locator('#coach-current .coach-current-plan').first().waitFor();
   assert.equal(await page.locator('#coach-current .coach-current-plan').count(),2);
   assert.match(await page.locator('#coach-current').innerText(),/进攻.*防守/s);
   // Pause on the actual painted frame; both active fives and their energy
   // must match the detailed statistical sheet. Check physical placement.
   await page.locator('[data-act=pause]').click();
   await page.waitForFunction(()=>document.querySelectorAll('#exp-live-status [data-player]:not([data-player=""])').length===10);
   const energy=await page.locator('#exp-live-status .live-condition').evaluateAll(els=>els.map(e=>({id:e.dataset.player,energy:Number(e.dataset.energy),name:e.title.split(' · ')[0]})));
   assert.equal(new Set(energy.map(x=>x.id)).size,10);assert.ok(energy.every(x=>x.energy>=0&&x.energy<=100));
   assert.ok(!(await page.locator('#exp-heart-series').isVisible()));assert.ok(!(await page.locator('#exp-route').isVisible()));
   if(mobile){
    await page.evaluate(()=>{scrollTo(0,0);document.documentElement.style.setProperty('--inset-top','22px');document.documentElement.style.setProperty('--inset-bottom','20px')});
    const geometry=await page.evaluate(()=>{
     const floor=document.querySelector('.tracking-floor'),dock=document.querySelector('#exp-action-dock'),strip=document.querySelector('#exp-live-status'),header=document.querySelector('.tracking-score');
     return {floorTop:floor.getBoundingClientRect().top,floorBottom:floor.getBoundingClientRect().bottom,dockTop:dock.getBoundingClientRect().top,stripTop:strip.getBoundingClientRect().top,headerTop:header.getBoundingClientRect().top};
    });
    assert.ok(geometry.floorTop<250&&geometry.floorBottom<=geometry.dockTop,'球场被顶栏或操作栏遮挡 '+JSON.stringify(geometry));
    assert.ok(geometry.stripTop<geometry.headerTop);await fit();
    if(process.env.SCREEN_DIR)await page.screenshot({path:join(process.env.SCREEN_DIR,'live-'+width+'.png')});
   }
   await page.locator('#exp-team').click();
   for(const t of [0,1]){
    await page.locator('#exp-dialog [data-tab="'+t+'"]').click();
    const panel=page.locator('#exp-dialog [data-stat-panel="'+t+'"] .player-lines').first();
    assert.equal(await panel.locator('tbody tr').count(),5);
    const actual=await panel.locator('tbody tr').evaluateAll(rows=>rows.map(r=>[r.querySelector('.stat-player-name').textContent,r.cells[1].textContent]));
    assert.deepEqual(actual,energy.slice(t*5,t*5+5).map(x=>[x.name,x.energy+'%']));
   }
   await page.locator('#exp-dialog [data-act=close]').click();
   await page.locator('#exp-directive').click();
   await page.locator('[data-act=directiveCategory][data-advanced="1"]').click();
   if(process.env.SCREEN_DIR&&mobile)await page.screenshot({path:join(process.env.SCREEN_DIR,'directive-'+width+'.png')});
   await page.locator('[data-act=chooseDirective][data-directive=defensive]').click();
   assert.match(await page.locator('#exp-directive').innerText(),/待执行/);
   await page.locator('[data-act=pause]').click();
   let decisions=0;
   for(let i=0;i<180;i++){
    const review=page.locator('[data-act=reviewContinue]');
    if(await review.isVisible())break;
    const finish=page.locator('[data-act=finish]'),next=page.locator('[data-act=nextPeriod]'),event=page.locator('.gm-event');
    if(await event.isVisible()){
     assert.equal(await event.locator('.gm-event-options button').first().getAttribute('data-key'),'q'+(decisions+1)+'-end');
     const choices=await event.locator('.gm-event-options button').allTextContents();
     assert.ok([2,3].includes(choices.length));
     if(choices.length===2){
      assert.ok(!choices.includes('交由教练判断'));
      assert.match(await page.locator('[data-act=gmEventChoice][data-choice=skip]').innerText(),/继续由教练判断/);
     }
     assert.equal(await page.locator('#exp-heart-series').isVisible(),false);
     assert.equal(await page.locator('#exp-route').isVisible(),false);
     assert.match(await page.locator('#exp-sub').innerText(),/♥ 3\/3/);
     assert.equal(await page.locator('.decision-chart .compare-row').count(),3);
     if(decisions===0){
      if(mobile){
       const score=page.locator('.decision-score b'),named=page.locator('.decision-score .team-name-scroll');
       assert.ok(await score.evaluate(e=>getComputedStyle(e).whiteSpace==='nowrap'&&e.scrollWidth<=e.clientWidth+1));
       assert.ok((await named.innerText()).length>2);await fit();
       const choiceBounds=await page.evaluate(()=>({dock:document.querySelector('#exp-action-dock').getBoundingClientRect().top,choices:[...document.querySelectorAll('.gm-event-options button')].map(b=>({bottom:b.getBoundingClientRect().bottom,height:b.getBoundingClientRect().height}))}));
       assert.ok(choiceBounds.choices.every(x=>x.bottom<=choiceBounds.dock+1&&x.height>=39),'临场决策选项未同屏 '+JSON.stringify(choiceBounds));
       if(process.env.SCREEN_DIR)await page.screenshot({path:join(process.env.SCREEN_DIR,'decision-'+width+'.png')});
      }
      // The comparison chart is a read-only summary; details have one canonical entry.
      assert.equal(await page.locator('.decision-chart').getAttribute('role'),'group');
      assert.match(await page.locator('.decision-chart .chart-hint').innerText(),/顶部「双方状态」/);
      await page.locator('#exp-team').click();
      await page.locator('#exp-dialog').waitFor();
      assert.match(await page.locator('#exp-detail').innerText(),/双方累计数据/);
      assert.match(await page.locator('#exp-detail').innerText(),/场上五人/);
      await page.locator('#exp-dialog [data-act=close]').click();
     }
     decisions++;const key=await event.locator('.gm-event-options button').first().getAttribute('data-key');await event.locator('.gm-event-options button').first().click();await page.locator('.gm-event-options button[data-key="'+key+'"]').first().waitFor({state:'detached'});}else if(await finish.isVisible()){
     // Natural playback may reach a decision between locating and clicking.
     try{await finish.click({timeout:1500})}catch(e){if(!await event.isVisible()&&!await next.isVisible()&&!await review.isVisible())throw e}
    }else if(await next.isVisible())await next.click();
    await page.waitForTimeout(350);
   }
   await page.locator('[data-act=reviewContinue]').waitFor();
   assert.equal(decisions,3,'only three intermission decisions, no mid-quarter interruption');
   assert.match(await page.locator('[data-act=reviewContinue]').innerText(),/结束本轮/);
   assert.ok(await page.locator('[data-act=reviewContinue]').evaluate(e=>{const d=e.closest('#exp-action-dock');return d&&getComputedStyle(d).position==='fixed'&&e.getBoundingClientRect().bottom<=innerHeight+1}));
   assert.equal(await page.locator('.heart-icons').getAttribute('aria-label'),'3 / 3 颗心');
   assert.match(await page.locator('.match-mvp').innerText(),/抢断.*盖帽.*投篮.*三分.*罚球.*时间/s);
   const rec=page.locator('.review-insights').first();await closed(rec);await rec.locator('summary').click();
   assert.ok(await rec.locator('.insight').count()>0);await fit();
   await page.locator('[data-act=reviewContinue]').click();await page.locator('[data-act=postCard]').waitFor();
   assert.equal(await page.locator('[data-act=postPick]').count(),2);
   assert.ok(await page.locator('#exp-action-dock [data-act=postSkip]').isVisible());
   assert.match(await page.locator('.reward-top').innerText(),/随机换人 [01] 次/);
   const redraw=page.locator('[data-act=refreshOne]').first();
   if(await redraw.isEnabled()){
    const id=await redraw.getAttribute('data-id');await redraw.click();
    for(let j=0;j<60&&await page.locator('[data-act=refreshOne]').first().getAttribute('data-id')===id;j++)await page.waitForTimeout(100);
    assert.notEqual(await page.locator('[data-act=refreshOne]').first().getAttribute('data-id'),id);
    assert.match(await page.locator('.reward-top').innerText(),/随机换人 0 次/);
   }
   assert.ok(!(await page.locator('#exp-decision').innerText()).includes('球员和技能卡只可领取一项'));
   await fit();
   await page.goto(base+'/');await page.locator('#history-open').click();
   await page.locator('.history-match-card').first().waitFor();
   assert.match(await page.locator('.history-status').innerText(),/共 1 场/);
   assert.match(await page.locator('.history-match-card').first().innerText(),/传奇征途.*热身/s);
   await page.locator('.history-match-card').first().click();
   await page.locator('.history-detail').waitFor();assert.match(await page.locator('.history-detail').innerText(),/球队与球员技术统计/);
   await fit();await mirrorDetails(page,base,dir,mobile);assert.equal(errors.length,0,errors.join(';'));
   console.log(mobile?'mobile '+width:'desktop '+width,'help, collapsed setup and scout/review, draft, actual match, mixed-reward and viewport PASS');
  }catch(e){console.error('browser failure',width,await page.locator('#exp-error').count()?await page.locator('#exp-error').textContent():'',(await page.locator('body').innerText()).slice(0,2000),errors);throw e}finally{await page.close();await new Promise(r=>app.close(r));rmSync(dir,{recursive:true,force:true})}
 }
}finally{await browser.close()}
