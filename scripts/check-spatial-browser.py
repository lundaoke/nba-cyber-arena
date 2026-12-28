"""Optional Playwright smoke check. Use Chromium Headless Shell or a forwarded Android preview WebView."""
import argparse, json, os, subprocess, tempfile, time
from pathlib import Path
from urllib.request import urlopen
from urllib.parse import urljoin
from playwright.sync_api import sync_playwright, expect

args=argparse.ArgumentParser()
args.add_argument('--android',help='CDP URL for just the installed preview app')
args.add_argument('--lab', action='store_true')
args.add_argument('--compare',action='store_true',help='Compare completed desktop, desktop-cpu4 and Android recordings')
args.add_argument('--cpu',type=int,default=1)
args.add_argument('--seed',type=int,default=42)
args=args.parse_args()
if args.compare:
    games=[json.loads((Path('outputs')/name/'game.json').read_text(encoding='utf8'))
           for name in ('desktop','desktop-cpu4','android')]
    assert games[0]==games[1]==games[2], 'Cross-platform game mismatch'
    game=games[0]
    print('Identical results',game['score'],len(game['decisions']),'coach decisions',
          sum(len(x.get('spatial',{}).get('frames',[])) for x in game['history']),'keyframes')
    raise SystemExit(0)
tag='lab' if args.lab else 'android' if args.android else 'desktop'
if args.cpu>1:tag+='-cpu'+str(args.cpu)
out=Path('outputs')/tag
out.mkdir(exist_ok=True,parents=True)
def trace(*values):print(*values,flush=True)
def snap(name):
    dims=p.evaluate('[innerWidth,innerHeight,document.documentElement.scrollWidth]')
    trace(name,dims)
    assert dims[2]<=dims[0]+1
    p.screenshot(path=out/(name+'.png'))
def click(action): L('[data-act="'+action+'"]:visible').first.click()
def visible(selector): return L(selector).first.is_visible()
def parity(path):
    if not args.android:
        with urlopen(urljoin(url,path),timeout=60) as response:return json.load(response)
    return p.evaluate("""async path=>{
     const api=location.protocol==='https:'?(await import('/bridge.js')).apiFetch:window.fetch.bind(window);
     const result=await (await api(path)).json();
     if(result.error)throw Error(result.error);
     return JSON.parse(JSON.stringify(result));
    }""",path)
def court():
    expect(L('#exp-tracking .tracking-player')).to_have_count(10,timeout=20000)
def run_lab():
    p.goto(Path('outputs/Spatial-Court.html').resolve().as_uri())
    p.wait_for_timeout(650)
    L('#pause').click()
    L('.tracking-toggle').click()
    snap('demo')
    L('#next').click()
    L('#save').click()
    L('#end').click()
    original=L('#events').inner_text()
    trace(original)
    L('#load').click()
    L('#rate').select_option('4')
    L('#end').click()
    assert L('#events').inner_text()==original
    assert '出手' in original or '传球' in original
    for action in ['post','pop','handoff','offball','isolation']:
        L('#attack').select_option(action)
        L('button[type=submit]').click()
        L('#end').click()
        assert L('#events li').count()>=2
    trace('lab ok')
def run_game():
    p.goto(url,wait_until='domcontentloaded')
    L('#exp-simulation').select_option('spatial')
    L('#exp-gm-events').uncheck()
    p.get_by_text('指定种子',exact=True).click()
    L('#exp-seed').fill(str(args.seed))
    L('#exp-new').click()
    L('[data-act=hireCoach]:not([data-id=grandma])').first.click()
    for i in range(12):
        btn=L('[data-act=draft]').first
        btn.wait_for(timeout=15000)
        btn.click()
        p.wait_for_function("""n=>n===11?!!document.querySelector('[data-act=play]'):!document.querySelector('#exp-sub').textContent.includes('第 '+(n+1)+' 轮')""",arg=i)
    if L('[data-act=storyReply]').first.is_visible(): click('storyReply')
    click('play')
    court()
    L('#speed').select_option('2')
    L('.tracking-toggle').first.click()
    click('pause')
    ball=L('.tracking-ball').first
    paused=ball.get_attribute('transform')
    p.wait_for_timeout(330)
    assert paused==ball.get_attribute('transform')
    L('#exp-tracking').scroll_into_view_if_needed()
    snap('live')
    click('pause')
    stamps=p.evaluate("""async()=>{const t=performance.now(),points=[],times=[];let prev=t;
      while(performance.now()-t<1750){await new Promise(r=>requestAnimationFrame(r));
       const now=performance.now();times.push(now-prev);prev=now;points.push(document.querySelector('.tracking-ball')?.getAttribute('transform'))}
      return {moving:new Set(points).size, hz:1000*times.length/(prev-t), p95:times.sort((a,b)=>a-b)[Math.floor(times.length*.95)]}}""")
    trace(stamps)
    assert stamps['moving']>=3
    click('pause')
    bookmark=ball.get_attribute('transform')
    point=L('.tracking-player').evaluate_all("ps=>ps.map(p=>p.getAttribute('transform'))")
    click('team')
    expect(L('#exp-dialog')).to_be_visible()
    click('close')
    L('#exp-home-btn').click()
    L('[data-act=resume]').first.wait_for()
    uid=parity('/api/expeditions')['runs'][0]['id']
    p.reload()
    L('[data-act=resume][data-id="'+uid+'"]').click()
    court()
    assert L('[data-act=pause]').inner_text()=='继续'
    assert L('#speed').input_value()=='2'
    assert bookmark==ball.get_attribute('transform')
    assert point==L('.tracking-player').evaluate_all("ps=>ps.map(p=>p.getAttribute('transform'))")
    L('#speed').select_option('16')
    click('pause')
    # Run through at least one entire possession using real animation frames.
    p.wait_for_timeout(1650)
    times=[]
    for n in range(9):
        before=time.perf_counter()
        click('finish')
        p.locator('#interval, [data-act=reviewContinue]').first.wait_for(timeout=60000)
        times.append(round(time.perf_counter()-before,3))
        if visible('[data-act=reviewContinue]'):break
        expect(L('#interval thead th')).to_have_count(n+3)
        if n==0:snap('period')
        click('nextPeriod')
        court()
    assert len(times)>=4
    trace('period advance seconds',times)
    snap('final')
    click('replay')
    expect(L('#exp-film .tracking-player')).to_have_count(10,timeout=30000)
    L('#exp-film [aria-label="跳至节次"]').select_option('4')
    L('#exp-film [aria-label="回放速度"]').select_option('8')
    toggle=L('#exp-film .replay-controls button').nth(1)
    toggle.click()
    p.wait_for_timeout(420)
    toggle.click()
    snap('replay')
    r=parity('/api/expeditions/'+uid+'/matches/0')['result']
    assert r['simulation']=='spatial'
    assert len(r['quarters'])==len(times)
    counts={}
    for row in r['history']:
        for e in row.get('events',[]):
            counts[e['event']]=counts.get(e['event'],0)+1
    frames=sum(len(row['spatial']['frames']) for row in r['history'] if 'spatial' in row)
    trace(r['score'],r['possessions'],frames,counts)
    assert frames>10000 and all(k in counts for k in ['pass','release','shot','drb','orb','ft'])
    (out/'game.json').write_text(json.dumps(r,ensure_ascii=False,separators=(',',':')),encoding='utf8')
    (out/'stats.json').write_text(json.dumps(dict(sample=stamps,periodSeconds=times,score=r['score'],frames=frames,events=counts),indent=2))
with tempfile.TemporaryDirectory() as temp,sync_playwright() as pw:
    service=None
    try:
        if args.android:
            b=pw.chromium.connect_over_cdp(args.android)
            p=b.contexts[0].pages[0]
            assert p.url.startswith('https://localhost/')
            url='https://localhost/expedition.html'
        else:
            if not args.lab:
                service=subprocess.Popen(['node','--input-type=module','-e',
                   "import {createArenaServer} from './server.mjs';const s=createArenaServer({models:{},expeditionDirectory:process.argv[1]});s.listen(0,'127.0.0.1',()=>console.log(s.address().port))",temp],
                   stdout=subprocess.PIPE,text=True)
                url='http://127.0.0.1:'+service.stdout.readline().strip()+'/expedition'
            b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),headless=True)
            p=b.new_page(viewport={'width':390,'height':844} if args.cpu>1 else {'width':1360,'height':940})
        L=p.locator
        p.set_default_timeout(15000)
        errors=[]
        p.on('dialog',lambda d:d.accept())
        p.on('pageerror',lambda error:errors.append(str(error)))
        if args.cpu>1:
            session=p.context.new_cdp_session(p)
            session.send('Emulation.setCPUThrottlingRate',{'rate':args.cpu})
        try:
            if args.lab:run_lab()
            else:run_game()
            assert not errors,errors
        except Exception:
            trace('errors',errors)
            trace(L('body').inner_text()[:550],L('body').inner_text()[-480:])
            p.screenshot(path=out/'failure.png')
            raise
        finally:
            if not args.android:b.close()
    finally:
        if service:service.terminate();service.wait()
