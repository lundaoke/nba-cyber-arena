"""Actual mobile-size expedition: decision evidence, read-only preview, execution feedback."""
import argparse
from playwright.sync_api import sync_playwright, expect
parser=argparse.ArgumentParser()
parser.add_argument('--url',default='http://127.0.0.1:7791')
parser.add_argument('--shell',required=True)
args=parser.parse_args()
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=args.shell,headless=True,args=['--no-sandbox'])
    for width,height in [(320,704),(390,858)]:
        page=browser.new_page(viewport={'width':width,'height':height},has_touch=True)
        page.set_default_timeout(45000)
        errors=[];page.on('pageerror',lambda err: errors.append(str(err)))
        page.goto(args.url+'/expedition.html')
        expect(page.locator('#exp-action-dock #exp-new')).to_be_visible()
        page.locator('details').filter(has=page.locator('#exp-seed')).locator('summary').click()
        page.locator('#exp-seed').fill('42')
        page.locator('#exp-gm-events').check()
        page.locator('#exp-new').click()
        page.locator('[data-act=hireCoach]:not([data-id=grandma])').first.click()
        for i in range(12):
            page.locator('[data-act=draft]').first.click()
            if i<11:expect(page.locator('#exp-sub')).to_contain_text('第 '+str(i+2)+' 轮')
        page.locator('[data-act=play]').click()
        page.locator('[data-act=startStory]').first.click()
        page.locator('[data-act=finish]').click()
        expect(page.locator('.gm-evidence')).to_be_visible()
        expect(page.locator('.gm-event-options article')).to_have_count(3)
        expect(page.locator('.gm-preview')).to_have_count(3)
        page.evaluate('scrollTo(0,0)')
        fit=page.evaluate('''()=>{const e=document.querySelector('.gm-evidence').getBoundingClientRect(),a=document.querySelector('.gm-event-options article').getBoundingClientRect(),d=document.querySelector('#exp-action-dock').getBoundingClientRect();return {fit:document.documentElement.scrollWidth<=innerWidth+1,evidence:e.top,first:a.top,dock:d.top}}''')
        print(width,fit,flush=True)
        assert fit['fit'] and fit['evidence']>=0 and fit['first']<fit['dock'],fit
        page.screenshot(path='/tmp/nba-clarity-'+str(width)+'.png')
        preview=page.locator('.gm-preview summary').first
        preview.click()
        expect(page.locator('.gm-preview').first).to_have_attribute('open','')
        expect(page.locator('.gm-preview').first).to_contain_text('五人：')
        preview.click()
        with page.expect_response(lambda r:'/action' in r.url and r.request.post_data_json.get('type')=='gmEventChoice') as response:
            page.locator('.gm-event-options [data-act=gmEventChoice]').first.click()
        obj=response.value.json();assert response.value.ok,obj
        assert obj['gmDecisionLog'][-1]['applied']['lineup']
        expect(page.locator('.gm-feedback')).to_be_visible()
        page.locator('.gm-feedback summary').click()
        expect(page.locator('.gm-feedback')).to_contain_text('实际采用')
        page.locator('[data-act=finish]').click()
        expect(page.locator('.gm-prior')).to_be_visible()
        assert not errors,errors
        print(width,'PASS',flush=True);page.close()
    browser.close()
