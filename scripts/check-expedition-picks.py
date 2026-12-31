"""Optional browser validation. All campaign data stays under a new temporary directory."""
import argparse
import json
import os
import subprocess
import tempfile
from pathlib import Path
from uuid import UUID

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
SERVER = """
import {createArenaServer} from './server.mjs';
const s=createArenaServer({models:{},expeditionDirectory:process.argv[1]});
s.listen(0,'127.0.0.1',()=>console.log(s.address().port));
"""


def check(page, base, temp, width, seed):
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.set_default_timeout(12000)
    locate = page.locator

    def action(name):
        return locate(f'[data-act="{name}"]')

    def post(button):
        with page.expect_response(lambda r: r.request.method == 'POST' and '/api/expeditions' in r.url) as reply:
            button.click()
        response = reply.value
        data = response.json()
        assert response.ok, data.get('error')
        expect(locate('#exp-error')).to_be_hidden()
        assert not errors, errors
        return data

    def ids(elements):
        return elements.evaluate_all('buttons => buttons.map(b => b.dataset.id)')

    def fit(stage):
        dims = page.evaluate('[innerWidth,document.documentElement.scrollWidth]')
        assert dims[1] <= dims[0] + 1, (stage, dims)
        assert not errors, errors

    page.goto(base)
    expect(locate('#home-story')).to_have_attribute('href', '/story.html')
    expect(locate('.mode-entry')).to_have_count(4)
    page.locator('a.mode-expedition').click()
    expect(locate('#exp-new')).to_be_visible()
    locate('details').filter(has=locate('#exp-seed')).locator('summary').click()
    locate('#exp-seed').fill(str(seed))
    created = post(locate('#exp-new'))
    uid = str(UUID(created['id']))

    def resume():
        page.reload()
        locate(f'[data-act="resume"][data-id="{uid}"]').click()
        expect(locate('#exp-run')).to_be_visible()

    coaches = action('refreshCoach')
    expect(coaches).to_have_count(3)
    before = ids(coaches)
    assert before == ids(action('hireCoach'))
    fit('coach')
    # Keep the first ordinary coach so the player-draft scenario is stable.
    keep = next(i for i, value in enumerate(before) if value != 'grandma')
    slot = (keep + 1) % 3
    updated = post(coaches.nth(slot))
    expect(coaches.nth(slot)).to_be_disabled()
    after = ids(coaches)
    assert updated['coachRefreshes'] == 2 and after[slot] not in before
    assert all(after[i] == before[i] for i in range(3) if i != slot)
    resume()
    expect(coaches.nth(slot)).to_be_disabled()
    assert ids(action('hireCoach')) == after
    first = post(action('hireCoach').nth(keep))
    assert first['singleRefreshes'] == 3 and first['coachRefreshes'] == 0

    swaps = locate('.draft-card [data-act="refreshOne"]')
    for i in range(15):
        expect(locate('#exp-sub')).to_contain_text(f'第 {i+1} 轮')
        expect(locate('.draft-card [data-act="refreshOne"]:enabled')).to_have_count(3)
        expect(action('refresh')).to_be_enabled()
        fit('draft '+str(i+1))
        if i == 0:
            old = ids(swaps)
            one = post(swaps.nth(1))
            expect(swaps.nth(1)).to_be_disabled()
            assert one['singleRefreshes'] == 2
            new = ids(swaps)
            assert new[1] not in old and new[::2] == old[::2]
            expect(locate('.draft-card.redrawn')).to_have_count(1)
            locate('.draft-card.redrawn .portrait-detail').click()
            action('compareSwap').click()
            expect(locate('#exp-dialog-title')).to_have_text('刷新对比')
            action('close').click()
            resume()
            expect(swaps.nth(1)).to_be_disabled()
            assert ids(swaps) == new
            batch = post(action('refresh'))
            expect(action('refresh')).to_be_disabled()
            expect(locate('.draft-card [data-act="refreshOne"]:disabled')).to_have_count(3)
            assert batch['refreshes'] == 0
            assert ids(swaps)[1] == new[1] and not set(ids(swaps)).intersection(old)
        result = post(action('draft').first)
        assert result['draftRound'] == i + 1
    assert result['phase'] == 'ready'
    expect(action('play')).to_be_visible()
    # Seed inventory only in this disposable fixture, not in a user's campaign.
    filename = temp / (uid + '.json')
    record = json.loads(filename.read_text(encoding='utf8'))
    assert record['id'] == uid and record['state']['phase'] == 'ready'
    record['state']['cards'].update(recruit=2, refresh=1, scout=1)
    filename.write_text(json.dumps(record, ensure_ascii=False), encoding='utf8')
    resume()

    def verify_recruits(view, count):
        expect(action('recruit')).to_have_count(count)
        offers = view['recruitOffer']
        visible = [p['id'] for p in offers]
        expect(action('recruit').first).to_have_attribute('data-id', visible[0])
        assert len(set(visible)) == count and ids(action('recruit')) == visible
        expect(locate('.recruit-fit')).to_have_count(count)
        for i, card in enumerate(offers):
            expect(locate('.recruit-fit').nth(i)).to_contain_text(card['recruitFit']['reason'])
        fit(f'recruit {count}')
        return visible

    def sign(view):
        candidate = view['recruitOffer'][0]
        action('recruit').first.click()
        selected = locate('[data-act=compareOut][aria-pressed=true]')
        expect(selected).to_have_attribute('data-id', candidate['recruitFit']['replaceId'])
        expect(locate('#exp-dialog')).to_be_visible()
        assert locate('#exp-dialog').evaluate('d=>d.scrollWidth<=d.clientWidth+1')
        updated = post(action('signReplace'))
        roster = [c['id'] for c in updated['roster']]
        assert candidate['id'] in roster and candidate['recruitFit']['replaceId'] not in roster
        assert updated['cards']['recruit'] == view['cards']['recruit'] - 1
        expect(locate('#exp-dialog')).not_to_be_visible()
        return updated

    locate('.pregame-resources summary').click()
    opened = post(locate('[data-act=recruitOpen]:not([data-scout])'))
    assert opened['cards']['recruit'] == 2
    old = verify_recruits(opened, 3)
    single = post(action('refreshOne').nth(1))
    expect(locate('[data-act=refreshOne]:disabled')).to_have_count(3)
    new = verify_recruits(single, 3)
    assert old[::2] == new[::2] and new[1] not in old
    shuffled = post(action('recruitRefresh'))
    assert shuffled['cards']['refresh'] == 0
    assert shuffled['cards']['recruit'] == 2
    after = verify_recruits(shuffled, 3)
    assert not set(new).intersection(after)
    action('defer').click()
    locate('.pregame-resources summary').click()
    expect(action('recruitOpen')).to_be_visible()
    action('recruitOpen').click()
    verify_recruits(shuffled, 3)
    sign(shuffled)

    locate('.pregame-resources summary').click()
    scouted = post(locate('[data-act=recruitOpen][data-scout="1"]'))
    assert scouted['cards']['scout'] == 0
    verify_recruits(scouted, 5)
    resume()
    verify_recruits(scouted, 5)
    final = sign(scouted)
    assert final['cards']['recruit'] == 0
    expect(action('recruitOpen')).to_have_count(0)
    fit('signed')
    assert not errors, errors
    print(width, 'coach, 15 rounds, slot locks, save/reload, 3- and 5-card targeting, swaps and signings: PASS', flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--shell', default=os.getenv('CHROMIUM_PATH'),
                        help='path to Chromium Headless Shell (defaults to Playwright headless shell)')
    parser.add_argument('--seed', type=int, default=42)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix='arena-picks-') as temp, sync_playwright() as pw:
        service = subprocess.Popen(['node', '--input-type=module', '-e', SERVER, temp],
                                   cwd=ROOT, stdout=subprocess.PIPE, text=True)
        try:
            port = int(service.stdout.readline().strip())
            browser = pw.chromium.launch(executable_path=args.shell, headless=True)
            try:
                for width, height in [(390, 844), (1360, 940)]:
                    page = browser.new_page(viewport={'width': width, 'height': height}, has_touch=width<600)
                    try:
                        check(page, f'http://127.0.0.1:{port}/', Path(temp), width, args.seed)
                    except Exception:
                        print(page.locator('body').inner_text()[:800], flush=True)
                        raise
                    finally:
                        page.close()
            finally:
                browser.close()
        finally:
            service.terminate()
            service.wait(timeout=10)


if __name__ == '__main__':
    main()
