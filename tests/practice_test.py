"""Practice sets browser, the "I don't know" button and the death screen.
   python3 -m http.server 8765 &   then   CHROME=... python3 tests/practice_test.py"""
import asyncio, os, sys
from playwright.async_api import async_playwright
BASE = os.environ.get('BASE', 'http://localhost:8765')
async def main():
    fails = []
    def ok(n, c, x=''): print(('  ok   ' if c else '  FAIL ') + n + (f'  ({x})' if x else '')); (None if c else fails.append(n))
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
        ctx = await b.new_context(viewport={'width': 1100, 'height': 1300})
        await ctx.route('**/ff-config.js', lambda r: r.fulfill(content_type='text/javascript', body="window.FF_CONFIG={api:''};"))
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(BASE + '/index.html?fast')
        await pg.wait_for_function("!document.getElementById('playPractice').disabled", timeout=90000)
        # the practice browser: three rows of numbered sets
        await pg.click('#playPractice'); await pg.wait_for_selector('#practice.on')
        for k in ['daily', 'anime', 'games']: ok(f'{k} row lists 40 sets', await pg.locator(f'#ps-{k} .pcard').count() == 40)
        await pg.click('.pa[data-k="anime"][data-d="1"]'); await pg.wait_for_timeout(600)
        ok('arrow scrolls the strip', await pg.evaluate("document.getElementById('ps-anime').scrollLeft") > 0)
        await pg.locator('.pcard[data-kind="anime"][data-n="5"]').click(); await pg.wait_for_selector('#ans', state='visible')
        want = await pg.evaluate("FF_SETS.practice.anime[4].join()"); got = await pg.evaluate("__ff.state().prompts.map(p=>p.id).join()")
        ok('anime set 5 deals its seven prompts', want == got, got[:80])
        # "I don't know": the round ends at once and the rival counterattacks like a timeout
        await pg.click('#idkBtn'); await pg.wait_for_function("__ff.state().round===1 && !__ff.state().locked", timeout=10000)
        r0 = await pg.evaluate("__ff.state().res[0]")
        ok('skip ends the round with no answer', r0['why'] == 'skip' and r0['tier'] is None, r0['why'])
        ok('skip costs 25 HP', await pg.evaluate("__ff.state().hp") == 75)
        for k in range(3):
            await pg.click('#idkBtn'); await pg.wait_for_function(f"__ff.state().round==={k + 2} || __ff.state().over", timeout=10000); await pg.wait_for_timeout(100)
        await pg.wait_for_selector('#results.on', timeout=20000)
        ok('four skips end the run', await pg.evaluate("__ff.state().hp") == 0)
        ok('results name the set', 'anime set 5' in (await pg.inner_text('#resHead')).lower(), await pg.inner_text('#resHead'))
        await pg.click('#againBtn'); await pg.wait_for_selector('#practice.on')
        best = await pg.inner_text('.pcard[data-kind="anime"][data-n="5"] .pbest'); ok('best score kept on the card', 'Best' in best, best)
        ok('no page errors (fast)', not errs, errs[:2])
        # death screen at real speed: four skips, the overlay waits for the player, then the results
        pg2 = await ctx.new_page(); errs2 = []; pg2.on('pageerror', lambda e: errs2.append(str(e)))
        await pg2.goto(BASE + '/index.html?set=' + ','.join(['op-strawhats'] * 7))
        await pg2.wait_for_function("!document.getElementById('playPractice').disabled", timeout=90000)
        await pg2.click('#playPractice'); await pg2.wait_for_selector('#ans', state='visible', timeout=60000)
        for k in range(4):
            await pg2.wait_for_function("document.getElementById('askView').style.display!=='none' && !__ff.state().locked", timeout=60000)
            await pg2.click('#idkBtn')
            if k < 3: await pg2.wait_for_selector('#nextBtn', state='visible', timeout=60000); await pg2.click('#nextBtn')
        await pg2.wait_for_selector('#death.on', timeout=60000); await pg2.wait_for_timeout(1600)
        ok('death screen shows on HP zero', await pg2.is_visible('#deathBtn'))
        ok('death screen names the round', 'round 4 of 7' in (await pg2.inner_text('#deathSub')).lower(), await pg2.inner_text('#deathSub'))
        ok('results wait for the player', not await pg2.evaluate("__ff.state().over"))
        await pg2.screenshot(path='/tmp/death.png')
        await pg2.click('#deathBtn'); await pg2.wait_for_selector('#results.on', timeout=20000)
        ok('then the results', 'defeated' in (await pg2.inner_text('#resHead')).lower())
        ok('no page errors (real speed)', not errs2, errs2[:2])
        await b.close()
    print('FAILED' if fails else 'ALL PASS'); sys.exit(1 if fails else 0)
asyncio.run(main())
