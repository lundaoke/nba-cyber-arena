"""Exercise the desktop story worker and its real IndexedDB saves in fresh browser contexts."""
import argparse
import os
import subprocess
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
SERVER = """
import {createArenaServer} from './server.mjs';
const server=createArenaServer({models:{},expeditionDirectory:process.argv[1]});
server.listen(0,'127.0.0.1',()=>console.log(server.address().port));
"""
READ = """async ({chapter})=>{
 const {storyRequest}=await import('/story-client.js');
 const {game:g,...v}=await storyRequest({type:'load',chapter});
 if(!g)return v;
 return {...v,game:{title:g.title,teams:g.teams,score:g.score,q:g.q,clock:g.clock,
 events:g.events,timeouts:g.timeoutsLeft,players:g.players.map(t=>t.map(p=>p.id)),
 frames:g.segment.history.length,paused:g.segment.history.some(e=>e.event==='timeout')}};
}"""


def check(p, url, width, seed):
    mobile = width < 600
    errors = []
    print(width, 'seed', seed, flush=True)
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.set_default_timeout(20000)
    find = p.locator
    def act(name):
        return find(f'[data-act="{name}"]')

    def state(chapter=None):
        return p.evaluate(READ, {'chapter': chapter})

    def fit(stage):
        dims = p.evaluate('[innerWidth,document.documentElement.scrollWidth]')
        assert dims[1] <= dims[0]+1, (stage, dims)
        assert not errors, errors

    def click(locator):
        locator.click()
        expect(find('#story-content[aria-busy]')).to_have_count(0, timeout=20000)
        if find('#story-error').is_visible():
            raise AssertionError(find('#story-error').inner_text())
        assert not errors, errors

    def home():
        click(find('#story-restart'))
        expect(find('.story-cover')).to_have_count(5)

    def start(chapter, side=None):
        find('.seed-option summary').click()
        find('#story-seed').fill(str(seed))
        click(find(f'[data-act=new][data-chapter="{chapter}"]'))
        if side:
            expect(act('choose')).to_have_count(2)
            fit(chapter+' choice')
            click(find(f'[data-side="{side}"]'))
        expect(find('#order-form')).to_be_visible()
        expect(find('.story-objective')).to_be_visible()
        assert find('.plan-choice:visible').count() == 3
        fit(chapter+' opening')
        v = state(chapter)
        assert v['side'] == side and v['seed'] == seed and v['phase'] == 'live'
        return v

    def inspect_roster(g, partial=False):
        click(act('roster'))
        expect(find('#story-dialog')).to_be_visible()
        if partial:
            expect(find('.stats-title')).to_contain_text('仅接手后')
        for i, team in enumerate(g['players']):
            expect(find('.roster-teams tbody').nth(i).locator('meter')).to_have_count(len(team))
        assert find('#story-dialog').evaluate('d=>d.scrollWidth<=d.clientWidth+1')
        click(act('close'))

    def skip():
        if act('skip').is_visible():
            click(act('skip'))
        expect(find('#story-turn')).to_be_visible()

    def finish():
        for _ in range(12):
            if find('#story-turn .story-report').is_visible():
                return
            click(find('#story-fast'))
            skip()
        raise AssertionError('The game did not finish after twelve period advances')

    def replay(index, score, partial=False):
        click(find(f'[data-act=replay][data-id="{index}"]'))
        expect(find('#story-dialog')).to_be_visible()
        expect(find('#record-film .tracking-player')).to_have_count(10)
        if partial:
            expect(find('#story-dialog .stats-title')).to_contain_text('仅接手后')
        slider = find('#record-film input[type=range]')
        assert int(slider.get_attribute('max')) > 0
        slider.press('End')
        assert find('#record-film .tracking-score b').all_text_contents() == [str(x) for x in score]
        fit('full replay')
        click(act('close'))
    p.goto(url)
    find('#home-story').click()
    expect(find('.story-cover')).to_have_count(5)
    fit('independent menu')
    assert not any(state()['slots'].values())
    opening = start('farewell')
    assert opening['game']['score'] == [0, 0] and opening['game']['clock'] == 720
    expect(find('#story-timeout')).to_be_disabled()
    inspect_roster(opening['game'])
    find('[name=choice][value=star]').check()
    click(find('#story-next'))
    play = find('#story-film .replay-controls .primary')
    rate = find('#story-film select[aria-label="回放速度"]')
    slider = find('#story-film input[type=range]')
    expect(play).to_have_text('暂停')
    rate.select_option('2')
    expect(slider).not_to_have_value('0')
    play.click()
    expect(play).to_have_text('播放')
    paused = slider.input_value()
    p.wait_for_timeout(140)
    assert paused == slider.input_value()
    fit('paused')
    p.reload()
    click(find('[data-act=resume][data-chapter=farewell]'))
    expect(play).to_have_text('播放')
    assert paused == slider.input_value() and rate.input_value() == '2'
    rate.select_option('16')
    play.click()
    expect(play).to_have_text('暂停')
    skip()
    expect(find('#story-timeout')).to_be_enabled()
    budget = state('farewell')['game']['timeouts']
    find('#story-timeout').check()
    find('[name=choice][value=curl]').check()
    click(find('#story-next'))
    skip()
    expect(find('#story-turn .coach-current-plan')).to_have_count(2)
    after = state('farewell')['game']
    assert after['paused'] and after['timeouts'] < budget
    finish()
    report = state('farewell')['reports'][-1]
    assert bool(find('.keepsake').count()) == (report['won'] and report['kobe'] >= 60)
    replay(report['id'], report['score'])
    click(act('retry'))
    expect(find('#order-form')).to_be_visible()
    assert state('farewell')['game']['score'] == [0, 0]
    home()
    print(width, 'farewell: pause, resume, 2x/16x, timeout', budget, '->', after['timeouts'],
          'result', report['score'], 'individual points', report['kobe'], 'replay + retry passed', flush=True)

    for chapter, teams, score, clock in [('2011', ['DAL11','MIA11'], [73,88], 434),
                                          ('2013', ['MIA13','SAS13'], [92,95], 19.4)]:
        side = teams[int(mobile)]
        opening = start(chapter, side)
        game = opening['game']
        assert game['q'] == 4 and game['clock'] == clock
        assert game['score'] == (score[::-1] if mobile else score)
        expect(find('.opening-score')).to_contain_text('7:14' if chapter == '2011' else '19.4 秒')
        inspect_roster(game, True)
        if chapter == '2013':
            click(find('#story-fast'))
            # Exercise natural end-of-segment reveal as well as the skip button.
            expect(find('#story-turn')).to_be_visible(timeout=30000)
        finish()
        end = state(chapter)
        final = end['reports'][-1]
        assert end['phase'] == 'report'
        replay(final['id'], final['score'], True)
        print(width, chapter, side, clock, 'start', game['score'], 'finish', final['score'], 'replay passed', flush=True)
        home()
    for chapter, teams in [('2016',['CLE','GSW']),('2026',['NYK','SAS'])]:
        side = teams[int(mobile)]
        next_game = start(chapter, side)
        expected = {code:0 for code in teams}
        game_count = 0
        while max(expected.values()) < 4:
            game_count += 1
            assert game_count <= 7 and next_game['wins'] == expected
            g = next_game['game']
            assert g['q'] == 1 and g['clock'] == 720 and g['score'] == [0,0]
            if game_count == 5 and chapter == '2016':
                rally = expected == {'GSW':3,'CLE':1}
                assert ('draymond_green' not in g['players'][int(side!='GSW')]) == rally
                if rally:
                    expect(find('.story-events')).to_contain_text('停赛')
                    expect(find('.story-events')).to_contain_text('强化')
                print(width, chapter, 'G5 suspension and boost', rally, flush=True)
            if chapter == '2026':
                expect(find('.story-events')).to_contain_text('马刺')
                if find('[name=choice][value=safe]').count():
                    if not find('[name=choice][value=safe]').is_visible():
                        find('.story-more-orders summary').click()
                    find('[name=choice][value=safe]').check()
            finish()
            current = state(chapter)
            report = current['reports'][-1]
            assert len(current['reports']) == game_count and current['phase'] == 'report'
            assert report['won'] == (report['score'][0] > report['score'][1])
            expected[side if report['won'] else next(c for c in teams if c != side)] += 1
            assert current['wins'] == expected
            click(act('continue'))
            next_game = state(chapter)
        assert next_game['phase'] == 'champion'
        expect(find('.report-list article')).to_have_count(game_count)
        first = next_game['reports'][0]
        replay(first['id'], first['score'])
        assert state(chapter)['wins'] == expected
        print(width, chapter, side, 'completed series', expected, 'all reports and archived G1 replay passed', flush=True)
        home()

    p.reload()
    expect(act('resume')).to_have_count(5)
    slots = state()['slots']
    assert slots['farewell']['phase'] == 'live'
    assert all(slots[k]['phase'] == 'report' for k in ['2011','2013'])
    assert all(slots[k]['phase'] == 'champion' for k in ['2016','2026'])
    click(find('[data-act=restart][data-chapter="2011"]'))
    click(find('#story-dialog [data-act=new]'))
    expect(act('choose')).to_have_count(2)
    click(find('[data-side='+('DAL11' if mobile else 'MIA11')+']'))
    home()
    again = state()['slots']
    assert again['2011']['phase'] == 'live'
    assert all(again[k] == slot for k,slot in slots.items() if k != '2011')
    fit('reopened saves')
    print(width, 'independent saves and restart passed', flush=True)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--shell', default=os.getenv('CHROMIUM_PATH'),
                        help='path to Chromium Headless Shell (defaults to Playwright headless shell)')
    parser.add_argument('--seed', type=int, default=42)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix='arena-stories-') as temp, sync_playwright() as pw:
        service = subprocess.Popen(['node', '--input-type=module', '-e', SERVER, temp],
                                   cwd=ROOT, stdout=subprocess.PIPE, text=True)
        try:
            port = int(service.stdout.readline().strip())
            browser = pw.chromium.launch(executable_path=args.shell, headless=True)
            try:
                for width, height in [(390, 844), (1360, 940)]:
                    page = browser.new_page(viewport={'width': width, 'height': height}, has_touch=width<600)
                    try:
                        check(page, f'http://127.0.0.1:{port}/', width, args.seed)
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
