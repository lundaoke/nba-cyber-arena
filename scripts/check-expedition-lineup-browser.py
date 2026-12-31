"""Android bundled Web UI: seed actual engine snapshots into isolated test IndexedDB.
No user data, and only displayed long strings changed for controlled wrapping.
Run after npm ci --prefix mobile && npm run build --prefix mobile.
"""
import json, subprocess, threading, functools, pathlib, os
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright, expect
ROOT=pathlib.Path(__file__).resolve().parents[1]
NODE=r"""
import {createExpedition,expeditionAction,expeditionView} from './src/expedition.mjs';
const act=(s,type,extra={})=>expeditionAction(s,{type,revision:s.revision,...extra});
let fixture;
for(let seed=1;seed<=45&&!fixture;seed++){
 let s=createExpedition({seed,simulation:'spatial'});
 s=await act(s,'hireCoach',{id:s.coachOffer.find(x=>x!=='grandma')});
 for(let i=0;i<5;i++)s=await act(s,'draft',{id:s.offer[0]});
 if(!s.roster.includes('Magic'))s.roster[0]='Magic';
 if(expeditionView(s).activeEvents[0]?.id==='showtime'){s.cards.recruit=1;fixture=s;}
}
let d=createExpedition({seed:42,simulation:'spatial',heartMode:true,fullDraft:true,gmDecisionMode:'interactive'});
d=await act(d,'hireCoach',{id:d.coachOffer.find(x=>x!=='grandma')});
while(d.phase==='draft')d=await act(d,'draft',{id:d.offer[0]});
d=await act(d,'liveStart');
for(let i=0;i<60&&!d.gmDecision;i++)d=await act(d,'liveNext');
if(!fixture||!d.gmDecision)throw Error('fixture missing');
console.log(JSON.stringify([fixture,d]));
"""
fixtures=json.loads(subprocess.check_output(['node','--input-type=module','-e',NODE],cwd=ROOT))
server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(SimpleHTTPRequestHandler,directory=str(ROOT/'mobile/www')))
threading.Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_address[1]}/expedition.html'
ids=['00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002']
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('QA_CHROME','/usr/bin/chromium'),args=['--no-sandbox'],headless=True)
 page=b.new_page(viewport={'width':390,'height':858},device_scale_factor=3.692)
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_default_timeout(30000)
 page.goto(url);expect(page.locator('#exp-new')).to_be_enabled()
 page.evaluate("""async ({fixtures,ids})=>{await new Promise((resolve,reject)=>{const r=indexedDB.open('nba-cyber-arena',1);r.onsuccess=()=>{const db=r.result,tx=db.transaction(['runs','runList'],'readwrite');fixtures.forEach((state,i)=>{const id=ids[i],stamp=new Date().toISOString();tx.objectStore('runs').put({id,createdAt:stamp,updatedAt:stamp,state},id);tx.objectStore('runList').put({id,updatedAt:stamp,phase:state.phase,round:state.round+1,seed:state.seed,roster:state.roster.length,played:state.matches.length},id)});tx.oncomplete=()=>{db.close();resolve()};tx.onerror=()=>reject(tx.error)};r.onerror=()=>reject(r.error)})}""",{'fixtures':fixtures,'ids':ids})
 page.reload();page.locator(f'[data-act=resume][data-id="{ids[0]}"]').click()
 evt=page.locator('.pregame-event');expect(evt).to_contain_text('Showtime');expect(evt).to_contain_text('约翰逊');expect(evt).to_contain_text('耐力')
 page.locator('#exp-team').click();page.locator('#starter-strategy').select_option('energy');page.locator('[data-act=saveStarters]').click()
 expect(page.locator('.lineup-overview')).to_contain_text('体力优先');expect(evt).to_have_count(1)
 page.locator('.pregame-resources summary').click();page.locator('[data-act=recruitOpen]').first.click();expect(page.locator('.recruit-card').first).to_be_visible()
 cases=0
 for width in [320,360,390,412,430]:
  page.set_viewport_size({'width':width,'height':int(width*2.2)})
  for scale in [1,1.3,1.45]:
   checks=page.evaluate("""async scale=>{for(const e of document.querySelectorAll('.recruit-card .identity-meta strong,.recruit-card .player-meta,.recruit-card .pick-buttons button')){e.style.fontSize='';e.style.fontSize=parseFloat(getComputedStyle(e).fontSize)*scale+'px'}await new Promise(r=>requestAnimationFrame(r));return [...document.querySelectorAll('.recruit-card')].map(c=>{
    const r=c.getBoundingClientRect(),n=c.querySelector('.identity-meta'),nr=n.getBoundingClientRect(),buttons=[...c.querySelectorAll('.pick-buttons button,.recruit-card>.primary')].map(e=>e.getBoundingClientRect());return {nameWidth:nr.width,cardWidth:r.width,inside:buttons.every(x=>x.left>=r.left-1&&x.right<=r.right+1&&x.height<110),separate:buttons.every(x=>x.top>=nr.bottom-1),overflow:c.scrollWidth<=c.clientWidth+1};})}""",scale)
   for x in checks: assert x['nameWidth']>x['cardWidth']*.45 and x['inside'] and x['separate'] and x['overflow'],(width,scale,x)
   cases+=1
 print('recruit layout',cases,'width/font combinations passed')
 page.locator('[data-act=defer]').click();expect(evt).to_be_visible()
 page.locator('[data-act=play]').click();expect(page.locator('#exp-tracking .tracking-call')).to_be_visible();page.locator('[data-act=pause]').click()
 for width in [320,360,390,412,430]:
  page.set_viewport_size({'width':width,'height':int(width*2.2)})
  for scale in [1,1.3,1.45]:
   report=page.evaluate("""async scale=>{const c=document.querySelector('#exp-tracking .tracking-call');c.style.fontSize='';c.style.fontSize=parseFloat(getComputedStyle(c).fontSize)*scale+'px';c.textContent='罗伯特·帕里什 · 挡拆顺下 · 配合目标 拉里·伯德 · 杰伦·威廉姆斯 · 协防到位 · 拉马库斯·阿尔德里奇篮下补防';await new Promise(r=>requestAnimationFrame(r));let r=c.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(c);return {inside:[...range.getClientRects()].every(x=>x.top>=r.top-1&&x.bottom<=r.bottom+1),noScroll:c.scrollHeight<=c.clientHeight+1,atTop:c.scrollTop===0};}""",scale)
   assert all(report.values()),(width,scale,report)
 print('live commentary 15 width/font combinations passed')
 page.reload();page.locator(f'[data-act=resume][data-id="{ids[1]}"]').click();expect(page.locator('.gm-event')).to_be_visible()
 page.locator('[data-act=lineupMenu]').first.click();page.locator('[data-act=lineupPreset][data-strategy=energy]').click();expect(page.locator('.lineup-overview')).to_contain_text('体力优先')
 expect(page.locator('.gm-event')).to_be_visible();page.locator('[data-act=gmEventChoice][data-choice=skip]').click()
 expect(page.locator('#exp-tracking')).to_be_visible();assert not errors,errors
 print('actual bundled mobile event, scouting, opening and in-decision lineup controls passed')
 b.close()
server.shutdown()
