"""Exercise the actual web UI and persisted expedition API at mobile viewport size."""
import argparse
from playwright.sync_api import sync_playwright, expect

parser = argparse.ArgumentParser()
parser.add_argument('--url', default='http://127.0.0.1:7791')
parser.add_argument('--shell', required=True)
args = parser.parse_args()
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=args.shell, headless=True, args=['--no-sandbox'])
    page = browser.new_page(viewport={'width': 390, 'height': 858}, has_touch=True)
    page.set_default_timeout(45000)
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.goto(args.url + '/expedition.html')
    expect(page.locator('#exp-saves')).not_to_have_text('正在读取存档…')
    expect(page.locator('#exp-action-dock #exp-new')).to_be_visible()
    page.locator('details').filter(has=page.locator('#exp-seed')).locator('summary').click()
    page.locator('#exp-seed').fill('42')
    page.locator('#exp-gm-events').check()
    with page.expect_response(lambda r: r.url.endswith('/api/expeditions') and r.request.method == 'POST') as created:
        page.locator('#exp-new').click()
    assert created.value.ok, created.value.text()
    page.locator('[data-act=hireCoach]:not([data-id=grandma])').first.click()
    for i in range(15):
        page.locator('[data-act=draft]').first.click()
        if i < 14:
            expect(page.locator('#exp-sub')).to_contain_text('第 ' + str(i+2) + ' 轮')
    page.locator('[data-act=play]').click()
    page.locator('[data-act=startStory]').first.click()
    page.locator('[data-act=finish]').click()
    expect(page.locator('.gm-event')).to_be_visible()
    page.locator('[data-act=gmEventChoice][data-choice=auto]').click()
    cancel = page.locator('[data-act=gmCancelAuto]')
    expect(cancel).to_be_visible()
    # The control must be inside the visible fixed action dock at narrow widths.
    for width in (320, 390):
        page.set_viewport_size({'width': width, 'height': 858})
        assert page.evaluate("""()=>{const b=document.querySelector('[data-act=gmCancelAuto]').getBoundingClientRect(),d=document.querySelector('#exp-action-dock').getBoundingClientRect();return b.left>=d.left&&b.right<=d.right+1&&b.bottom<=innerHeight&&document.documentElement.scrollWidth<=innerWidth+1}""")
    pause = page.locator('[data-act=pause]')
    if pause.inner_text() == '暂停':
        pause.click()
    expect(pause).to_have_text('继续')
    page.locator('#exp-directive').click()
    page.locator('[data-act=directiveCategory][data-advanced=0]').click()
    page.locator('[data-act=chooseDirective][data-directive=rest]').click()
    expect(page.locator('#exp-directive')).to_contain_text('待执行')
    with page.expect_response(lambda r: '/action' in r.url and r.request.post_data_json.get('type') == 'gmCancelAuto') as result:
        cancel.click()
    response = result.value
    assert response.ok, response.status
    after = response.json()
    assert after['gmDecisionAuto'] is False and after['gmDecisionLog'][0]['choice'] == 'auto'
    expect(cancel).to_have_count(0)
    expect(pause).to_have_text('继续')
    expect(page.locator('#exp-directive')).to_contain_text('待执行')
    page.locator('[data-act=finish]').click()
    expect(page.locator('.gm-event')).to_be_visible()
    assert after['gmDecisionLog'][0]['key'] == 'q1-end'
    # Return to auto at the horn, then resume from the actual saved state.
    page.locator('[data-act=gmEventChoice][data-choice=auto]').click()
    expect(cancel).to_be_visible()
    assert not errors, errors
    print('mobile viewport 320/390: cancellation, pending instruction, paused playback, next interactive prompt, re-delegation PASS')
    browser.close()
