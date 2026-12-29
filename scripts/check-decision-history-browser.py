import argparse, pathlib, os
from playwright.sync_api import sync_playwright,expect,TimeoutError
parser=argparse.ArgumentParser(description='Real packaged WebView-size UI flow and dense historical list layout stress')
parser.add_argument('--url',default='http://127.0.0.1:7789',help='HTTP server serving mobile/www')
parser.add_argument('--shell',default=os.getenv('CHROMIUM_PATH'),help='Chromium executable')
parser.add_argument('--out',default='/tmp/nba-decision-screenshots')
parser.add_argument('--width',type=int,choices=[320,360,390,412],help='Run only this width')
parser.add_argument('--device-scale',type=float,default=1,help='Screenshot device pixel ratio (layout remains CSS pixels)')
args=parser.parse_args()
base=args.url.rstrip('/');out=pathlib.Path(args.out);out.mkdir(parents=True,exist_ok=True)
chrome=args.shell
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=chrome,headless=True,args=['--no-sandbox'])
 for w,h in [(320,640),(360,792),(390,858),(412,906)]:
  if args.width and w!=args.width:continue
  page=b.new_page(viewport={'width':w,'height':h},has_touch=True,device_scale_factor=args.device_scale)
  errs=[];page.on('pageerror',lambda e:errs.append(str(e)));page.set_default_timeout(30000)
  def snap(name):
   page.evaluate('scrollTo(0,0)');page.wait_for_timeout(150)
   if w==390:page.screenshot(path=str(out/(name+'.png')))
  def fit():
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
  def wait_text(loc,pat):expect(page.locator(loc)).to_contain_text(pat,timeout=45000)
  page.goto(base+'/expedition.html')
  page.locator('details').filter(has=page.locator('#exp-seed')).locator('summary').click();page.locator('#exp-seed').fill('42')
  page.locator('#exp-new').click();page.locator('[data-act=hireCoach]').first.wait_for()
  expect(page.locator('.coach-strengths')).to_have_count(3)
  assert page.locator('.coach-strengths').first.is_visible();page.locator('[data-act=coachOfferDetail]').first.click();expect(page.locator('#exp-dialog .coach-abilities')).to_be_visible();page.locator('#exp-dialog [data-act=close]').click();snap('02-coach');fit()
  page.locator('[data-act=hireCoach]:not([data-id=grandma])').first.click()
  for i in range(12):
   page.locator('[data-act=draft]').first.wait_for()
   expect(page.locator('.compact-cue')).to_have_count(3)
   assert page.locator('.candidate-strengths').first.is_visible()
   if i in [0,2,4,8]:
    snap('03-draft-'+str(i+1))
    bounds=page.evaluate("""()=>({dock:document.querySelector('#exp-action-dock').getBoundingClientRect().top,cards:[...document.querySelectorAll('.draft-card')].map(x=>({bottom:x.getBoundingClientRect().bottom,choose:x.querySelector('[data-act=draft]').getBoundingClientRect().bottom}))})""")
    assert all(c['choose']<=bounds['dock']+1 for c in bounds['cards']), (w,i,bounds)
   page.locator('[data-act=draft]').first.click()
   if i<11:wait_text('#exp-sub','第 '+str(i+2)+' 轮')
  page.locator('[data-act=play]').wait_for();expect(page.locator('.pregame-evidence')).to_be_visible();assert page.locator('.pregame-threats article').count()>=1
  assert not page.locator('.draft-budget').count();snap('04-pregame');fit()
  page.locator('[data-act=play]').click();page.locator('[data-act=startStory]').first.click()
  page.locator('#coach-current .coach-current-plan').first.wait_for();snap('06-live')
  page.locator('[data-act=finish]').click()
  page.locator('.gm-event').wait_for();snap('07-decision')
  fit();decision=page.evaluate("""()=>{const e=document.querySelector('.gm-event'),o=e.querySelector('.gm-event-options'),c=document.querySelector('.coach-current');return [e.getBoundingClientRect().top,o.getBoundingClientRect().bottom,c.getBoundingClientRect().top,document.querySelector('#exp-action-dock').getBoundingClientRect().top]}""")
  assert decision[0]<decision[2] and decision[1]<=decision[3]+1,(w,decision)
  # Only one width needs a full real match; all layouts get real draft/pregame/decision.
  if w==390:
   page.locator('[data-act=gmEventChoice][data-choice=auto]').click()
   for _ in range(45):
    page.wait_for_timeout(350)
    if page.locator('[data-act=reviewContinue]').is_visible():break
    for selector in ['[data-act=finish]','[data-act=nextPeriod]','[data-act=gmEventChoice][data-choice=auto]']:
     if page.locator(selector).is_visible():
      try:page.locator(selector).click(timeout=2000)
      except TimeoutError:pass
      break
   expect(page.locator('[data-act=reviewContinue]')).to_be_visible(timeout=60000)
   snap('08-review');page.locator('[data-act=reviewContinue]').click();expect(page.locator('.reward-player')).to_have_count(2);expect(page.locator('[data-act=postCard]')).to_be_visible();assert page.locator('.reward-pair-summary').count()==2;snap('09-next');fit()
   assert page.evaluate('''()=>[...document.querySelectorAll('.reward-player')].every(c=>{const b=c.getBoundingClientRect(),n=c.querySelector('.reward-identity').getBoundingClientRect(),a=c.querySelector('[data-act=postPick]').getBoundingClientRect();return n.width>b.width*.6&&a.width>b.width*.6&&a.top>=n.bottom&&a.bottom<=b.bottom+1})''')
  # test 89 synthetic list summaries using actual IndexedDB, not a screenshot mock.
  page.goto(base+'/')
  page.locator('#history-open').wait_for()
  page.evaluate("""()=>new Promise((resolve,reject)=>{const q=indexedDB.open('nba-cyber-arena',1);q.onerror=()=>reject(q.error);q.onsuccess=()=>{const db=q.result,t=db.transaction('historyList','readwrite');const store=t.objectStore('historyList');for(let i=0;i<89;i++){const id='00000000-0000-4000-8000-'+String(i+1).padStart(12,'0')+'-0';store.put({id,playedAt:new Date(Date.UTC(2025,11,29,0,i)).toISOString(),teams:[{name:i%2?'我的球队':'跨时代历史最佳阵容（测试长队名）'},{name:i%2?'1985–86 波士顿凯尔特人':'2025–26 年度最佳三阵历史对决特别队'}],score:[i%2?121:89,i%2?98:130],winner:i%2?0:1,mode:'expedition',round:i+1,seriesGame:i%7+1,mvp:{name:'扬尼斯·阿德托昆博'}},id)}t.oncomplete=()=>{db.close();resolve()};t.onerror=()=>reject(t.error)}})""")
  page.locator('#history-open').click();expect(page.locator('.history-match-card').first).to_be_visible(timeout=30000)
  for scale in (1,1.25,1.45):
   for idx in range(5):
    if scale>1:
     page.evaluate("""s=>{for(const e of document.querySelectorAll('#history-dialog .history-match-card, #history-dialog .history-match-card *')){if(!e.dataset.baseFont)e.dataset.baseFont=getComputedStyle(e).fontSize;e.style.fontSize=(parseFloat(e.dataset.baseFont)*s)+'px'}}""",scale)
    result=page.evaluate("""()=>{const cards=[...document.querySelectorAll('.history-match-card')];const r=cards.map(c=>{const b=c.getBoundingClientRect();return {t:b.top,b:b.bottom,h:b.height,clip:[...c.children].some(x=>x.getBoundingClientRect().bottom>b.bottom+1),overflow:c.scrollWidth>c.clientWidth+2}});return {count:r.length,bad:r.filter((v,i)=>v.clip||v.overflow||v.h<50||(i>0&&v.t<r[i-1].b-1))}}""")
    assert not result['bad'],(w,scale,idx,result)
    assert result['count']>0
    if w==390 and scale==1 and idx==0:page.screenshot(path=str(out/'history-89.png'))
    if idx<4:
     page.locator('.history-pagination button').last.click();expect(page.locator('.history-page-label')).to_contain_text('第 '+str(idx+2)+' /')
   for idx in range(4):
    page.locator('.history-pagination button').first.click();expect(page.locator('.history-page-label')).to_contain_text('第 '+str(4-idx)+' /')
  if w==390:
   # Real generated latest match is ahead of test list fixtures.
   page.locator('.history-match-card').first.click();expect(page.locator('.history-detail')).to_be_visible()
   expect(page.locator('.history-detail')).to_contain_text('球队与球员技术统计')
  page.locator('.history-close').click()
  page.locator('#home-achievements').click()
  expect(page.locator('.achievement-card').first).to_be_visible(timeout=30000)
  snap('achievement');page.locator('[data-act=hallTab][data-tab=statistics]').click();expect(page.locator('.hall-scope')).to_be_visible()
  page.locator('[data-act=hallScope][data-scope=warmup]').click()
  expect(page.locator('.hall-metrics').first).to_be_visible()
  if w==390:
   expect(page.locator('.hall-section').first).to_contain_text('完整己方技术统计 1 / 1')
   page.screenshot(path=str(out/'statistics.png'))
  assert not errs,(w,errs)
  print(w,h,'draft decision cues, scout, live decision layout, 89 history summaries at 3 text scales, achievements PASS',flush=True)
  page.close()
