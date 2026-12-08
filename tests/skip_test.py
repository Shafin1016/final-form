"""Enter skips cutscenes at real speed: on the reveal card (before the clip starts) and mid-clip.
   python3 -m http.server 8765 &   then   CHROME=... python3 tests/skip_test.py"""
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
        await pg.goto(BASE + '/index.html?set=' + ','.join(['op-strawhats'] * 7))
        await pg.wait_for_function("!document.getElementById('playPractice').disabled", timeout=90000)
        await pg.click('#playPractice')
        ask = "document.getElementById('askView').style.display!=='none' && !__ff.state().locked"
        await pg.wait_for_function(ask, timeout=60000)
        # 1: answer with Enter, press Enter again on the reveal card: the clip never plays
        await pg.fill('#ans', 'Luffy'); await pg.press('#ans', 'Enter')
        await pg.wait_for_timeout(250); t0 = await pg.evaluate('performance.now()')
        await pg.keyboard.press('Enter')
        await pg.wait_for_selector('#nextBtn', state='visible', timeout=20000)
        dt = await pg.evaluate('performance.now()') - t0
        ok('Enter on the reveal skips the coming clip', dt < 2500, f'{dt:.0f} ms')
        # Enter on the focused Next button still moves on
        await pg.keyboard.press('Enter'); await pg.wait_for_function(ask, timeout=20000)
        ok('Enter on Next starts the next prompt', await pg.evaluate("__ff.state().round") == 1)
        # 2: a miss (the counter clip): let it start, then Enter mid-clip
        await pg.click('#idkBtn')
        await pg.wait_for_selector('#skipBtn.on', timeout=20000); await pg.wait_for_timeout(700)
        t0 = await pg.evaluate('performance.now()'); await pg.keyboard.press('Enter')
        await pg.wait_for_selector('#nextBtn', state='visible', timeout=20000)
        dt = await pg.evaluate('performance.now()') - t0
        ok('Enter mid-clip skips it', dt < 1500, f'{dt:.0f} ms')
        ok("the rounds still count", await pg.evaluate("__ff.state().hp") == 55, await pg.evaluate("__ff.state().hp"))
        ok('no page errors', not errs, errs[:2])
        await b.close()
    print('FAILED' if fails else 'ALL PASS'); sys.exit(1 if fails else 0)
asyncio.run(main())
