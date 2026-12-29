"""Mobile WebView asset regression: real expedition worker/save/UI, controlled
score text only for layout checks (no changes to actual match state).
Run after npm run build --prefix mobile. Serve mobile/www locally.
"""
import argparse
from playwright.sync_api import sync_playwright, expect

def check(page, base, mode):
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.set_default_timeout(30000)
    loc=page.locator
    page.goto(base+'/expedition.html')
    expect(loc('#exp-new')).to_be_enabled()
    run=page.evaluate("""async mode=>{
      const {apiFetch}=await import('/bridge.js');
      const req=async(path,body)=>{
        const r=await apiFetch(path,body===undefined?{}:{method:'POST',body:JSON.stringify(body)});
        const data=await r.json();if(!r.ok)throw Error(data.error);return data;
      };
      let run=await req('/api/expeditions',{seed:42,simulation:mode,heartMode:true,fullDraft:true,gmDecisionMode:'off'});
      const act=async(type,extra={})=>{run=await req('/api/expeditions/'+run.id+'/action',{type,revision:run.revision,...extra});};
      await act('hireCoach',{id:run.coachOffer.find(c=>c.id!=='grandma').id});
      while(run.phase==='draft')await act('draft',{id:run.offer[0].id});
      await act('liveStart');return run.id;
    }""",mode)
    page.reload()
    loc(f'[data-act=resume][data-id="{run}"]').click()
    selector='.tracking-score' if mode=='spatial' else '.scoreline'
    expect(loc(selector)).to_be_visible()
    loc('[data-act=pause]').click()
    # Score fixtures exercise actual rendered nodes and computed layout, not the engine.
    for width in [320,360,390,430]:
        page.set_viewport_size({'width':width,'height':844})
        for scale in [1,1.3,1.5]:
            report=page.evaluate("""async ({selector,scale})=>{
              const root=document.querySelector(selector),[home,time,away]=[root.querySelectorAll(':scope>b')[0],root.querySelector(':scope>span'),root.querySelectorAll(':scope>b')[1]];
              const labels=[...root.querySelectorAll('.team-name-scroll')];
              for(const x of [home,away,time,...labels]){x.style.fontSize='';}
              for(const x of [home,away,time,...labels]){x.style.fontSize=(parseFloat(getComputedStyle(x).fontSize)*scale)+'px';}
              labels[1].firstElementChild.textContent='1985–86 波士顿凯尔特人历史传奇队';
              const wait=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
              function geometry(el){
                const range=document.createRange();range.selectNodeContents(el);
                const rs=[...range.getClientRects()],r=el.getBoundingClientRect();
                return {rects:rs.length,top:r.top,bottom:r.bottom,left:r.left,right:r.right,
                  textInside:rs.every(t=>t.left>=r.left-1&&t.right<=r.right+1),
                  nowrap:getComputedStyle(el).whiteSpace==='nowrap'};
              }
              let values=[];
              for(const [a,b,c] of [[9,99,'Q4 4:17'],[99,100,'Q4 4:17'],[121,73,'Q4 4:17'],[199,180,'OT10 12:00']]){
                home.textContent=a;away.textContent=b;time.textContent=c;await wait();
                const r=root.getBoundingClientRect(),scores=[home,time,away].map(geometry);
                const boxes=labels.map(e=>e.getBoundingClientRect());
                const name=labels[1],span=name.firstElementChild;
                const animation=span.getAnimations()[0];let marquee=true;
                if(name.classList.contains('name-overflow')&&animation){
                  animation.pause();const dur=animation.effect.getTiming().duration;
                  animation.currentTime=0;const start=span.getBoundingClientRect();
                  animation.currentTime=dur;const end=span.getBoundingClientRect();
                  marquee=Math.abs(start.left-boxes[1].left)<=2&&Math.abs(end.right-boxes[1].right)<=2;
                  animation.play();
                }
                values.push({a,b,c,scores,oneRow:scores.every(x=>x.rects===1&&x.textInside&&x.nowrap)&&Math.max(...scores.map(x=>x.top))<Math.min(...scores.map(x=>x.bottom)),
                  separate:boxes[0].right<=scores[0].left+1&&scores[0].right<=scores[1].left+1&&scores[1].right<=scores[2].left+1&&scores[2].right<=boxes[1].left+1,
                  onScreen:r.left>=-1&&r.right<=innerWidth+1,marquee,visibleName:boxes[1].width>8});
              }
              return values;
            }""",{'selector':selector,'scale':scale})
            for r in report:
                assert all(r[k] for k in ['oneRow','separate','onScreen','marquee','visibleName']),(mode,width,scale,r)
    print(mode,'48 layout cases passed (4 widths ×3 text scales ×4 scores)',flush=True)
    page.set_viewport_size({'width':390,'height':844})
    # Reopen actual save so artificial display-only values never persist.
    page.reload()
    loc(f'[data-act=resume][data-id="{run}"]').click()
    for _ in range(10):
        if loc('[data-act=reviewContinue]').is_visible():break
        if loc('[data-act=nextPeriod]').is_visible():
            loc('[data-act=nextPeriod]').click()
            expect(loc('[data-act=finish]')).to_be_visible()
        loc('[data-act=finish]').click()
        page.wait_for_function("document.querySelector('#interval') || document.querySelector('[data-act=reviewContinue]')")
    expect(loc('[data-act=reviewContinue]')).to_be_visible()
    expect(loc('.game-mvp-card')).to_have_count(1)
    state=page.evaluate("""async id=>{const {apiFetch}=await import('/bridge.js');const r=await apiFetch('/api/expeditions/'+id);return r.json()}""",run)
    award=state['matches'][-1]['mvp']
    assert award['side']==state['matches'][-1]['winner']
    expect(loc('.game-mvp-name')).to_have_text(award['name'])
    assert loc('.game-mvp-primary b').all_text_contents()==[str(award[k]) for k in ['points','rebounds','assists']]
    assert loc('.game-mvp-card').evaluate("e=>e.getBoundingClientRect().bottom<=document.querySelector('#exp-action-dock').getBoundingClientRect().top+1"),'MVP not visible above action dock'
    expect(loc('.game-mvp-details')).to_contain_text('投篮')
    expect(loc('.game-mvp-details')).to_contain_text('时间')
    loc('#exp-records').click()
    expect(loc('#exp-dialog')).to_be_visible()
    expect(loc('#exp-detail')).to_contain_text('MVP '+award['name'])
    loc('#exp-dialog [data-act=replay]').first.click()
    expect(loc('#exp-film .tracking-score')).to_be_visible()
    # Also cover replay: the same 3-digit issue in its own narrow dialog.
    page.set_viewport_size({'width':320,'height':844})
    report=page.evaluate('''async ()=>{
      const root=document.querySelector('#exp-film .tracking-score');
      const scores=[...root.querySelectorAll(':scope>b')],time=root.querySelector(':scope>span'),name=root.lastElementChild;
      scores[0].textContent='121';scores[1].textContent='118';time.textContent='OT10 12:00';
      for(const el of scores)el.style.fontSize='35px';
      name.firstElementChild.textContent='1985–86 波士顿凯尔特人历史传奇队';
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      return scores.every(e=>{const r=document.createRange();r.selectNodeContents(e);return r.getClientRects().length===1&&e.scrollWidth<=e.clientWidth+1})&&name.classList.contains('name-overflow');
    }''')
    assert report,(mode,'replay scoreboard')
    assert not errors,errors
    print(mode,'real game award, winner, stats, visible card, series history and replay passed',flush=True)


def check_story_career(page,base):
    page.set_default_timeout(60000)
    loc=page.locator
    for chapter,side in [('2013','MIA13'),('2016','CLE')]:
        page.goto(base+'/story.html')
        expect(loc('.story-cover')).to_have_count(5)
        result=page.evaluate('''async ({chapter,side})=>{
         const {storyRequest}=await import('/story-client.js');
         let v=await storyRequest({type:'start',chapter,seed:42});
         v=await storyRequest({type:'choose',chapter,side,revision:v.revision});
         for(let i=0;i<15&&v.phase==='live';i++)
          v=await storyRequest({type:'advance',chapter,choice:'trust',fast:true,revision:v.revision});
         if(v.phase!=='report')throw Error('story failed to settle');
         return v.reports.at(-1);
        }''',{'chapter':chapter,'side':side})
        page.reload()
        loc(f'[data-act=resume][data-chapter="{chapter}"]').click()
        # A report's recording can be playing; advancing its replay doesn't change the result.
        skip=loc('[data-act=skip]')
        page.wait_for_function("document.querySelector('.game-mvp-card') || document.querySelector('[data-act=skip]')")
        if skip.is_visible():skip.click()
        expect(loc('.game-mvp-card')).to_be_visible()
        expect(loc('.game-mvp-name')).to_have_text(result['mvp']['name'])
        assert result['mvp']['side']==(0 if result['won'] else 1)
        expect(loc('.game-mvp-label')).to_contain_text('接手阶段 MVP' if chapter=='2013' else '本场 MVP')
        print('story',chapter,'real completed game MVP before next action passed',flush=True)
    page.goto(base+'/career.html')
    expect(loc('#career-start')).to_be_visible()
    result=page.evaluate('''async ()=>{
      const {careerRequest}=await import('/career-client.js');
      let v=await careerRequest({type:'start',seed:42});
      for(const id of ['CLE-2004-short','team','ready','score']){
       v=await careerRequest({type:'choose',id,revision:v.revision});
      }
      return v.last;
    }''')
    page.reload()
    expect(loc('.game-mvp-card')).to_be_visible()
    expect(loc('.game-mvp-name')).to_have_text(result['mvp']['name'])
    assert result['mvp']['side']==(0 if result['won'] else 1)
    print('career actual game MVP from winning roster passed',flush=True)

if __name__=='__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('--url',default='http://127.0.0.1:18765')
    ap.add_argument('--chromium',default='/usr/bin/chromium')
    args=ap.parse_args()
    with sync_playwright() as p:
        b=p.chromium.launch(executable_path=args.chromium,headless=True,args=['--no-sandbox'])
        try:
            for mode in ['spatial','classic']:
                ctx=b.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
                try:check(ctx.new_page(),args.url,mode)
                finally:ctx.close()
            ctx=b.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
            try:check_story_career(ctx.new_page(),args.url)
            finally:ctx.close()
        finally:b.close()
