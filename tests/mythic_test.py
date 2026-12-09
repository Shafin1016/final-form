"""The Mythic stays rare: it is shown as usual, but once recent players keep giving it, it stops being the Mythic and
   the game names its replacement instead.   BASE=http://localhost:8790 CHROME=... python3 tests/mythic_test.py"""
import asyncio, os, sys
from playwright.async_api import async_playwright
BASE = os.environ.get('BASE', 'http://localhost:8765')
MYTH = "(p => p.answers.find(a => !a.ai && __ff.dynTier(p, a) === 'S').name)"
async def main():
    fails = []
    def ok(n, c, x=''): print(('  ok   ' if c else '  FAIL ') + n + (f'  ({x})' if x else '')); (None if c else fails.append(n))
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 1100, 'height': 1300})
        await ctx.route('**/ff-config.js', lambda r: r.fulfill(content_type='text/javascript', body="window.FF_CONFIG={api:''};"))
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(BASE + '/index.html?fast&set=' + ','.join(['game-guns', 'consoles', 'op-strawhats', 'any-anime', 'death-note']))
        await pg.wait_for_function("!document.getElementById('playPractice').disabled", timeout=90000)
        G = "__ff.PROMPTS.find(p => p.id === 'game-guns')"
        old = await pg.evaluate(f"{MYTH}({G})")
        key = await pg.evaluate(f"{G}.answers.find(a => a.name === {old!r}).key")
        # 60 plays in the last 28 days, 40 of them gave the Mythic: it is no longer the rarest answer
        await pg.evaluate("k => __ff.setStats({ n: 60, bins: [], pn: { 'game-guns': 60 }, ans: { 'game-guns': {} }, rpn: { 'game-guns': 60 }, rans: { 'game-guns': { [k]: 40 } } })", key)
        t = await pg.evaluate(f"(p => __ff.dynTier(p, p.answers.find(a => a.name === {old!r})))({G})")
        new = await pg.evaluate(f"{MYTH}({G})")
        ok('a Mythic recent players keep giving is demoted', t != 'S', f'{old} is now {t}')
        ok('another answer becomes the Mythic', new and new != old, new)
        # a missed round never gives the Mythic away (it is only shown in the end-of-game answer list)
        await pg.click('#playPractice'); await pg.wait_for_selector('#ans', state='visible', timeout=60000)
        await pg.wait_for_function("__ff.state().round===0 && !__ff.state().locked", timeout=30000)
        await pg.evaluate("k => __ff.setStats({ n: 60, bins: [], pn: { 'game-guns': 60 }, ans: { 'game-guns': {} }, rpn: { 'game-guns': 60 }, rans: { 'game-guns': { [k]: 40 } } })", key)   # starting a run reloads the stats
        await pg.click('#idkBtn'); await pg.wait_for_function("__ff.state().round===1 || __ff.state().over", timeout=30000)
        could = await pg.inner_text('#rvCould')
        ok('a miss never names the Mythic', 'Mythic' not in could and new not in could and old not in could, could[:100])
        ok('no page errors', not errs, errs[:2])
        await b.close()
    print('FAILED' if fails else 'ALL PASS'); sys.exit(1 if fails else 0)
asyncio.run(main())
