"""Run actual career choices against the local Worker with a clean browser profile."""
import argparse
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
SERVER = """
import {createArenaServer} from './server.mjs';
const service=createArenaServer({models:{},expeditionDirectory:process.argv[1]});
service.listen(0,'127.0.0.1',()=>console.log(service.address().port));
"""


def verify(p, base, width, seed, screens, full_run):
    mobile = width < 600
    errors = []
    p.on('pageerror', lambda exc: errors.append(str(exc)))
    p.set_default_timeout(20000)
    find = p.locator

    def click(selector):
        find(selector).click()
        expect(find('#career[aria-busy]')).to_have_count(0, timeout=30000)
        if find('#career-error').is_visible():
            raise AssertionError(find('#career-error').inner_text())
        assert not errors, errors

    def read():
        # Read the same public view the page gets after a reload. All writes
        # use real buttons; no direct IndexedDB changes or fabricated games.
        return p.evaluate("""async ()=>{
          const {careerRequest}=await import('/career-client.js');
          return careerRequest({type:'load'});
        }""")

    def layout(tag, capture=False):
        sizes = p.evaluate("""()=>{
          const dialog=document.querySelector('#career-dialog[open]');
          const buttons=[...document.querySelectorAll('button:not(:disabled)')]
            .filter(el=>el.offsetWidth&&el.scrollWidth>el.clientWidth+1)
            .map(el=>el.textContent.slice(0,36));
          return [document.documentElement.scrollWidth-innerWidth,
            dialog?dialog.scrollWidth-dialog.clientWidth:0,buttons];
        }""")
        assert sizes[0] <= 1 and sizes[1] <= 1 and not sizes[2], (tag,sizes)
        assert not errors, errors
        if capture and screens:
            p.mouse.move(1,1)
            if not tag.startswith('feedback-'):
                expect(find('#career-feedback')).not_to_be_visible()
            p.evaluate("""()=>Promise.all(document.getAnimations()
              .filter(a=>a.animationName==='career-enter').map(a=>a.finished))""")
            p.screenshot(path=screens / f'{width}-{tag}.png',full_page=not find('#career-dialog[open]').count())

    def modal(act):
        click(('' if act=='saves' else '#ledger ')+ '[data-act='+act+']')
        expect(find('#career-dialog')).to_be_visible()
        layout(act, True)

    def close():
        click('#career-dialog header [data-act=close]')
        expect(find('#career-dialog')).not_to_be_visible()

    def film(game, tag=None, controls=False):
        board=find('#career-film')
        expect(board).to_be_visible()
        expect(find('#career-title')).to_have_text(game['title'])
        play=board.locator('.replay-controls .primary')
        progress=board.locator('[aria-label="回放进度"]')
        speed=board.locator('[aria-label="回放速度"]')
        periods=board.locator('[aria-label="跳至节次"]')
        expect(play).to_have_text('暂停')
        expect(speed).to_have_value('8')
        expect(board.locator('.tracking-score strong')).to_have_text(game['teams'])
        if tag:
            # Autoplay must move the actual recorded players before the first pause.
            p.wait_for_function("""()=>document.querySelector('#career-film input').valueAsNumber>0
              &&document.querySelectorAll('#career-film .tracking-name[data-player]').length===10""")
            if controls:
                speed.select_option('16')
                expect(speed).to_have_value('16')
                layout('court',True)
            play.click()
            expect(play).to_have_text('播放')
            pos=progress.input_value()
            dots=board.locator('.tracking-player')
            expect(dots.locator('circle.tracking-body:visible')).to_have_count(10)
            expect(board.locator('.tracking-ball')).to_be_visible()
            labels=board.locator('.tracking-name').evaluate_all('a=>a.map(e=>[e.dataset.player,e.title])')
            assert len({row[0] for row in labels})==10 and all(row[1] for row in labels)
            assert dots.locator('title').all_text_contents()==[row[1] for row in labels]
            xy=dots.evaluate_all("a=>a.map(e=>e.getAttribute('transform'))")
            assert len(set(xy))>1 and all('translate(' in item and 'NaN' not in item for item in xy)
            assert progress.input_value()==pos
            if controls:
                play.click()
                p.wait_for_function("v=>document.querySelector('#career-film input').valueAsNumber>v",arg=float(pos))
                periods.select_option('3')
                expect(board.locator('.replay-title')).to_contain_text('Q3')
                expect(play).to_have_text('播放')
                assert float(progress.input_value())>float(pos)
                assert sum(map(int,board.locator('.tracking-score b').all_inner_texts()))>0
                board.locator('.tracking-toggle').click()
                expect(board.locator('.tracking-toggle')).to_have_attribute('aria-pressed','true')
            find('#career-dialog').evaluate('d=>d.scrollTop=0')
            layout(tag,True)
            if controls:
                start=progress.input_value()
                board.get_by_role('button',name='下一回合').click()
                assert float(progress.input_value())>float(start)
                board.get_by_role('button',name='上一回合').click()
                assert progress.input_value()==start
                person=board.locator('.tracking-name').first
                person.click()
                expect(person).to_have_attribute('aria-pressed','true')
                expect(board.locator('.tracking-player.selected')).to_have_count(1)
                find('#career-dialog').evaluate('d=>d.scrollTop=d.scrollHeight')
                layout('court-controls',True)
            progress.press('End')
            expect(board.locator('.tracking-score b')).to_have_text(list(map(str,game['score'])))
            if controls:
                board.locator('.replay-title b').click()
                find('#career-dialog').evaluate('d=>d.scrollTop=0')
                layout('court-final',True)
        if controls:
            click('#career-dialog .final-actions [data-act=close]')
            expect(find('#career-dialog')).not_to_be_visible()
        else:
            close()

    def league(state, complete=False):
        click('[data-act=league]')
        r=state['regular']
        rows=find('.season-list article')
        table=[team for conference in r['standings'] for team in conference]
        assert rows.count()==10+len(table) and len(table) in (29,30)
        for i,team in enumerate(state['fixtures']):
            expect(rows.nth(i).locator('b')).to_contain_text(state['teams'][team])
            if i<r['played']:
                g=r['playedGames'][i]
                expect(rows.nth(i).locator('span')).to_contain_text(' : '.join(map(str,g['score'])))
                expect(rows.nth(i).locator('[data-act=film]')).to_have_attribute('data-id',g['filmId'])
            else:
                expect(rows.nth(i).locator('span')).to_have_text('下一场' if i==r['played'] else '未赛')
        expect(find('.season-list .cutoff')).to_have_count(2)
        expect(find('.season-list .home-club')).to_have_count(1)
        layout('schedule-final' if complete else 'schedule',True)
        if complete:
            for i,team in enumerate(table):
                assert team['wins']+team['losses']==10
                expect(rows.nth(i+10)).to_contain_text(state['teams'][team['code']])
                expect(rows.nth(i+10)).to_contain_text(f"{team['wins']} 胜 {team['losses']} 负")
            for i,tag in enumerate(['east','west']):
                find('.season-list h3').nth(i).evaluate("h=>h.closest('dialog').scrollTop+=h.getBoundingClientRect().top-h.closest('dialog').querySelector('header').getBoundingClientRect().bottom")
                layout('standings-'+tag,True)
            close()
        else:
            click('.season-list article:first-child [data-act=film]')
            film(r['playedGames'][0],'schedule-replay')
            assert read()==state

    def bracket(state):
        click('[data-act=bracket]')
        rounds=state['bracket']['rounds']
        assert [len(r) for r in rounds]==[8,4,2,1]
        expect(find('#career-detail h3').first).to_contain_text(state['teams'][state['bracket']['champion']])
        pairs=find('.season-list details')
        expect(pairs).to_have_count(15)
        for i,pair in enumerate(pair for rnd in rounds for pair in rnd):
            assert max(pair['wins'])==4 and sum(pair['wins'])==len(pair['games'])
            expect(pairs.nth(i).locator('summary')).to_contain_text(' : '.join(map(str,pair['wins'])))
        layout('bracket',True)
        pairs.last.locator('summary').click()
        find('#career-dialog').evaluate('d=>d.scrollTop=d.scrollHeight')
        expect(pairs.last.locator('p')).to_have_count(len(rounds[-1][0]['games']))
        layout('bracket-final',True)
        close()

    def continue_after_reload(before):
        p.reload()
        expect(find('#career-stage')).to_have_attribute('data-phase', before['phase'], timeout=20000)
        assert read() == before, 'Career snapshot changed on reload'
        modal('saves')
        click('[data-act=load]')
        assert read() == before, 'Save panel did not load the same state'

    def menu_rows():
        rows=find('.career-options .decision').evaluate_all("""buttons=>buttons.map(b=>({
          id:b.dataset.id,menu:b.dataset.menu,targets:b.dataset.for?.split(' '),
          label:b.querySelector('b').textContent,disabled:b.disabled
        }))""")
        assert 1<=len(rows)<=3,rows
        return rows

    def inspect_tree(page='root'):
        # Follow every branch (even disabled leaves) and return without spending an action.
        expect(find('.career-options')).to_have_attribute('data-page',page)
        rows=menu_rows()
        leaves={}
        for row in rows:
            if row.get('id') is not None:
                assert row['id'] not in leaves
                leaves[row['id']]=row['disabled']
                continue
            menu=row['menu']
            click(f'.decision[data-menu="{menu}"]')
            layout('menu-'+menu,True)
            branch=inspect_tree(menu)
            assert sorted(row['targets'])==sorted(branch)
            assert not leaves.keys() & branch.keys()
            leaves.update(branch)
            click('.choice-trail button')
            expect(find('.career-options')).to_have_attribute('data-page',page)
        return leaves

    def choose(choice):
        for _ in range(3):
            rows=menu_rows()
            if any(r.get('id')==choice for r in rows):
                click(f'.decision[data-act=choose][data-id="{choice}"]')
                return
            click(f'.decision[data-act=career-menu][data-for~="{choice}"]')
        raise AssertionError(('Cannot reach option',choice))

    p.goto(base)
    expect(find('#home-career')).to_have_attribute('href','/career.html')
    expect(find('#home .mode-entry')).to_have_count(5)
    expect(find('#home-free')).to_be_enabled()
    bounds = find('#home .mode-entry').evaluate_all('a=>a.map(e=>e.getBoundingClientRect().toJSON())')
    assert all(0 <= b['left'] and b['right'] <= width + 1 for b in bounds)
    for i,b in enumerate(bounds):
        assert all(b['left'] >= old['right'] or b['top'] >= old['bottom'] for old in bounds[:i])
    layout('home', True)
    find('#home-career').click()
    expect(find('#career-start')).to_be_visible()
    assert read()['phase']=='intro'
    layout('rookie', True)
    click('.rookie [data-act=radar]')
    expect(find('.skill-radar .mark')).to_have_count(11)
    layout('rookie-radar',True)
    close()
    find('#career-start summary').click()
    find('#career-seed').fill(str(seed))
    layout('seed',True)
    click('#career-start button[type=submit]')
    state=read()
    assert state['phase']=='contract' and state['yearEnd']==2004 and state['seed']==seed
    modal('radar')
    expect(find('.skill-radar .mark')).to_have_count(11)
    close()
    modal('skills')
    expect(find('.ability-list meter')).to_have_count(11)
    close()
    modal('roster')
    expect(find('.teammates article')).to_have_count(len(state['roster']))
    expect(find('.teammates article').first.locator('.patch')).to_have_text('23')
    expect(find('.teammates article').first.locator('svg')).to_have_count(0)
    assert '—' not in find('.teammates .patch').all_inner_texts()
    close()
    clubs = []
    years = []
    games = 0
    ad_count = coach_count = 0
    early = False
    prior_game=None
    inspected=set()
    season_games=0
    regular_games=0
    periods=0
    for step in range(2000):
        phase=state['phase']
        year=state['yearEnd']
        expect(find('#career-stage')).to_have_attribute('data-phase',phase)
        assert not any(s in find('#career').inner_text() for s in ['NaN','undefined','[object Object]'])
        layout(phase, year==2004 and not season_games)
        if phase=='retired':
            break
        enabled=[o['id'] for o in state['options'] if not o.get('disabled')]
        expect(find('.career-options')).to_have_attribute('data-page','root')
        signature=(phase,len(state['options']))
        if signature not in inspected:
            assert inspect_tree()=={o['id']:bool(o.get('disabled')) for o in state['options']}
            # The exported helper must reveal (and never select) the same leaves.
            assert p.evaluate("""async ids=>{
              const {navigateTo}=await import('/career.js');
              return ids.every(id=>navigateTo(id)&&[...document.querySelectorAll('.decision')]
                .some(b=>b.dataset.id===id));
            }""",[o['id'] for o in state['options']])
            for _ in range(2):
                if find('.choice-trail button').count():
                    click('.choice-trail button')
            expect(find('.career-options')).to_have_attribute('data-page','root')
            assert read()==state, 'Menu navigation mutated the save'
            inspected.add(signature)
        assert enabled, state['title']
        if phase=='contract':
            if year==2011:
                early=any(r['champion'] and r['team']==state['teams']['CLE'] for r in state['history'])
                assert any(id.startswith('MIA-') for id in enabled) != early
                print(width, 'early CLE title, Miami route closed:', early, flush=True)
            club='LAL' if year>=2019 else 'MIA' if 2011<=year<2015 and not early else 'CLE'
            kind='short' if year==2019 else 'stable'
            choice=f'{club}-{year}-{kind}'
            clubs.append(club)
        elif phase=='event':
            choice='team' if year%2 else 'press'
        elif phase=='training':
            assert state['actionsLeft']==1 and periods==season_games
            assert [r['label'] for r in menu_rows()]==['训练','商演','恢复']
            if year==2004 and not season_games:
                expect(find('.decision .staff svg')).to_have_count(2)
                patterns=find('.decision .staff svg').evaluate_all('a=>a.map(svg=>svg.outerHTML)')
                assert patterns[0]!=patterns[1] and all('opacity=".31"' in p for p in patterns)
            order=['commercial'] if not periods else ['coach'] if periods==1 else []
            order+=['three','defense','mid','rim','conditioning','post','recover','rest','ready']
            choice=next(id for id in order if id in enabled)
            periods+=1
            if choice=='coach':
                coach_count+=1
            if choice=='commercial':
                ad_count+=1
        elif phase=='match':
            assert periods==season_games+1
            if not games:
                continue_after_reload(state)
            if season_games<10:
                assert state['regular']['played']==season_games
                assert state['regular']['wins']+state['regular']['losses']==season_games
                regular_games+=1
            else:
                assert state['bracket']['round'] in range(4)
            choice=['create','score','defend','conserve'][games%4]
            games+=1
            season_games+=1
        elif phase=='recap':
            season=state['history'][-1]
            assert season['yearEnd']==year
            assert 10<=season_games<=38 and regular_games==10
            assert len(season['games'])==season_games and season['games'][-1]==state['last']
            years.append(year)
            if year==2004:
                layout('recap',True)
                league(state,True)
                bracket(state)
                assert read()==state
            if not mobile or not full_run:
                break
            if year in [2010,2018,2026]:
                print(width, year, 'seasons',len(years),'games',games,'titles',state['titles'],flush=True)
                layout('recap-'+str(year),True)
            choice='next'
            season_games=regular_games=periods=0
        else:
            raise AssertionError(phase)
        assert choice in enabled,(phase,choice,enabled)
        before=state
        choose(choice)
        if phase!='match':
            expect(find('#career-feedback')).to_be_visible()
            if year==2004 and (phase=='contract' or choice in ('coach','commercial')):
                if screens:
                    p.wait_for_function("()=>Number(getComputedStyle(document.getElementById('career-feedback')).opacity)>.9")
                layout('feedback-'+(phase if phase=='contract' else choice),True)
        expect(find('#career-status')).not_to_be_visible()
        state=read()
        assert state['revision']==before['revision']+1
        if phase=='contract':
            assert state['club']==club and state['growth']['contract']['club']==club
        if phase=='training' and choice=='commercial':
            assert state['growth']['cash']>before['growth']['cash']
            assert state['growth']['budget']>before['growth']['budget']
        if phase=='training':
            assert state['phase']=='match'
            assert state['growth']['energy']==before['growth']['energy']
            if choice!='commercial':
                cost=next(o for o in before['options'] if o['id']==choice).get('cost',0)
                assert state['growth']['budget']==before['growth']['budget']-cost
        if phase=='training' and choice=='coach':
            if year==2004:
                assert state['growth']['skills']['pass']>before['growth']['skills']['pass']
                continue_after_reload(state)
        if phase=='match':
            game=state['last']
            assert game and game['seed']!=prior_game and game['score'][0]!=game['score'][1]
            assert game['won']==(game['score'][0]>game['score'][1])
            assert game['style']==choice and game['minutes']>=0
            prior_game=game['seed']
            assert state['phase'] in ['training','recap']
            film(game,'court-pause' if games==1 else None,controls=games==1)
            expect(find('.last-game .score strong')).to_have_text(' : '.join(map(str,game['score'])))
            if games==1:
                layout('report',True)
                click('.season-log summary')
                layout('season-log',True)
                click('.season-log summary')
                click('.last-game [data-act=film]')
                film(game,'replay')
                assert read()==state
                league(state)
            if not mobile and not screens and games>=2:
                break
    assert coach_count>0 and ad_count>0 and games>=2
    if mobile and full_run:
        assert state['phase']=='retired' and years==list(range(2004,2027))
        assert len(state['history'])==23
        assert state['titles']==sum(1 for season in state['history'] if season['champion'])
        assert {'CLE','LAL'} <= set(clubs)
        assert ('MIA' in clubs) != early
        assert games==sum(len(row['games']) for row in state['history'])
        layout('retired',True)
    if mobile or screens:
        assert years==(list(range(2004,2027)) if mobile and full_run else [2004])
        continue_after_reload(state)
        modal('history')
        expect(find('.timeline article')).to_have_count(len(years))
        find('.career-games summary').first.click()
        expect(find('.career-games').first.locator('div')).to_have_count(len(state['history'][-1]['games']))
        layout('history-open', True)
        click('.timeline article:first-child .career-games>div:first-of-type [data-act=film]')
        film(state['history'][-1]['games'][0],'history-replay')
        assert read()==state
        modal('honors')
        expect(find('#career-dialog .ring-list span')).to_have_count(state['titles'])
        close()
    modal('saves')
    click('#career-dialog [data-act=restart]')
    expect(find('#career-dialog')).to_contain_text('覆盖')
    click('#career-start summary')
    layout('restart',True)
    close()
    assert read()==state
    print(width, 'PASS:',state['phase'],'clubs',clubs,'completed seasons',len(years),
          'games',games,'trainer',coach_count,'commercial',ad_count,'titles',state['titles'],flush=True)


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--shell', default=os.getenv('CHROMIUM_PATH'),help='Path to Chromium Headless Shell')
    parser.add_argument('--seed',type=int,default=42)
    parser.add_argument('--full-run',action='store_true',help='Continue mobile play through all 23 seasons')
    parser.add_argument('--screens',type=Path,help='Optional screenshot directory')
    args=parser.parse_args()
    if args.screens:
        args.screens.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='career-qa-') as temp, sync_playwright() as pw:
        # Reloaded workers must use the same engine that generated the original
        # game, even if a development build changes during this browser run.
        snapshot=Path(temp)/'arena'
        snapshot.mkdir()
        for entry in ('server.mjs','package.json','LICENSE'):
            shutil.copy2(ROOT/entry,snapshot/entry)
        for folder in ('src','web','data'):
            shutil.copytree(ROOT/folder,snapshot/folder)
        service=subprocess.Popen(['node','--input-type=module','-e',SERVER,temp],
            cwd=snapshot,stdout=subprocess.PIPE,text=True)
        try:
            base='http://127.0.0.1:'+str(int(service.stdout.readline().strip()))+'/'
            browser=pw.chromium.launch(executable_path=args.shell,headless=True)
            try:
                for width,height in [(1360,940),(390,844)]:
                    page=browser.new_page(viewport={'width':width,'height':height},has_touch=width<600)
                    try:
                        verify(page,base,width,args.seed,args.screens,args.full_run)
                    except Exception:
                        print(page.locator('body').inner_text()[:850],flush=True)
                        if args.screens:
                            page.screenshot(path=args.screens/f'{width}-failure.png',full_page=True)
                        raise
                    finally:
                        page.close()
            finally:
                browser.close()
        finally:
            service.terminate()
            service.wait(timeout=10)


if __name__=='__main__':
    main()
