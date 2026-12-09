"""The joint dailies in the browser: on a new-format date the Mixed daily has 7 rounds and the Anime and Games dailies 5,
   with round counts, results, share text and challenge links following the set; an old date keeps its 7-round
   category daily; practice sets stay 7.   BASE=http://localhost:8790 CHROME=... python3 tests/joint_test.py"""
import asyncio, os, sys, re
from playwright.async_api import async_playwright
BASE = os.environ.get('BASE', 'http://localhost:8765')
# pin the page clock to a date (time still runs from there)
def at(date): return "(() => { const R = Date, t0 = R.now(), T = new R('%sT12:00:00').getTime(); class D extends R { constructor(...a) { if (a.length) super(...a); else super(T + R.now() - t0); } static now() { return T + R.now() - t0; } } window.Date = D; })();" % date
async def main():
    fails = []
    def ok(n, c, x=''): print(('  ok   ' if c else '  FAIL ') + n + (f'  ({x})' if x else '')); (None if c else fails.append(n))
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
        async def page(date, url='/index.html?fast'):
            ctx = await b.new_context(viewport={'width': 1100, 'height': 1300})
            await ctx.route('**/ff-config.js', lambda r: r.fulfill(content_type='text/javascript', body="window.FF_CONFIG={api:''};"))
            await ctx.add_init_script(at(date))
            pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto(BASE + url); await pg.wait_for_function("!document.getElementById('playPractice').disabled", timeout=90000)
            return pg, errs
        async def play(pg, btn, n):
            await pg.click(btn); await pg.wait_for_selector('#ans', state='visible', timeout=60000)
            seen = set()
            for r in range(n):
                try: await pg.wait_for_function(f"__ff.state().round==={r} && !__ff.state().locked && document.getElementById('askView').style.display!=='none'", timeout=30000)
                except Exception: print(await pg.evaluate("JSON.stringify({n:__ff.state().prompts.length,hp:__ff.state().hp,res:__ff.state().res.map(x=>x&&x.tier),r:__ff.state().round,l:__ff.state().locked,v:document.getElementById('askView').style.display,over:__ff.state().over})")); raise
                seen.add(await pg.inner_text('#roundTxt'))
                name = await pg.evaluate(f"(a => (a.find(x => x.tier === 'A') || a.find(x => x.tier === 'B') || a[a.length - 1]).name)(__ff.state().prompts[{r}].answers)")
                await pg.fill('#ans', name); await pg.press('#ans', 'Enter')
                await pg.wait_for_function(f"__ff.state().round==={r + 1} || __ff.state().over", timeout=30000)
            await pg.wait_for_selector('#results.on', timeout=30000)
            return seen

        # ---- Dec 16 2026: the first joint date ----
        pg, errs = await page('2026-12-16')
        ok('the game is on day 29', await pg.evaluate('__ff.DAY') == 29)
        for i, (mode, btn, n) in enumerate([('daily', '#playDaily', 7), ('daily-anime', '#playAnime', 5), ('daily-games', '#playGames', 5)]):
            want = await pg.evaluate(f"FF_SETS.joint.days[0][{i}].join()")
            seen = await play(pg, btn, n)
            got = await pg.evaluate("__ff.state().prompts.map(p=>p.id).join()")
            ok(f'{mode} deals its planned {n} prompts', got == want, got[:70])
            ok(f'{mode} shows "Round k / {n}"', seen == {f'Round {k} / {n}' for k in range(1, n + 1)}, sorted(seen)[:2])
            ok(f'{mode} has {n} progress pips', await pg.locator('#pips i').count() == n)
            sub = await pg.inner_text('#resSub'); ok(f'{mode} results count {n} answers', f'{n}/{n} answers' in sub, sub[:40])
            run = await pg.evaluate("window.__lastRun")
            share = await pg.evaluate("__ff.shareText(window.__lastRun)")
            ok(f'{mode} share text has {n} squares', len(share.split('\n')[2]) == n, share.split('\n')[2])
            ok(f'{mode} run keeps {n} answers', len(run['ans']) == n)
            if n == 5:
                await pg.click('#chalBtn'); link = await pg.input_value('#chalLink')
                ok('challenge copy says 5 prompts', await pg.inner_text('#chalN') == '5')
                await pg.click('#chalClose')
            await pg.click('#homeBtn'); await pg.wait_for_timeout(300)
        streak = await pg.evaluate("JSON.parse(localStorage.getItem('ff_streak'))")
        ok('the streak counts the day once', streak and streak.get('n') == 1 and streak.get('last') == 29, streak)
        ok('all three dailies marked played', await pg.evaluate("Object.keys(__ff.DAILY_MODES).every(m => localStorage.getItem(__ff.DAILY_MODES[m].key + 29))"))
        # a 5-prompt challenge link reopens the same five prompts
        pc, errc = await page('2026-12-16', '/index.html?fast&c=' + link.split('?c=')[1])
        ok('challenge box names 5 prompts', 'same 5 prompts' in await pc.inner_text('#chalText'), await pc.inner_text('#chalText'))
        seen = await play(pc, '#playChal', 5)
        ok('challenge plays the five linked prompts', await pc.evaluate("__ff.state().prompts.length") == 5 and 'Round 5 / 5' in seen)
        # practice sets keep their seven-prompt lineups on a joint date
        await pg.click('#playPractice'); await pg.wait_for_selector('#practice.on')
        await pg.locator('.pcard[data-kind="games"][data-n="3"]').click(); await pg.wait_for_selector('#ans', state='visible')
        ok('practice games set 3 is its stored seven', await pg.evaluate("__ff.state().prompts.map(p=>p.id).join() === FF_SETS.practice.games[2].join()"))
        ok('no page errors (joint date)', not errs and not errc, (errs + errc)[:2])

        # ---- Dec 9 2026: an old date keeps its 7-prompt category daily ----
        po, erro = await page('2026-12-09')
        want = await po.evaluate("FF_SETS.cats.anime.sets[22 - FF_SETS.cats.anime.from].join()")
        seen = await play(po, '#playAnime', 7)
        ok('old anime daily keeps its seven prompts', await po.evaluate("__ff.state().prompts.map(p=>p.id).join()") == want)
        ok('old anime daily counts to 7', 'Round 7 / 7' in seen and '7/7 answers' in await po.inner_text('#resSub'))
        ok('no page errors (old date)', not erro, erro[:2])
        await b.close()
    print('FAILED' if fails else 'ALL PASS'); sys.exit(1 if fails else 0)
asyncio.run(main())
