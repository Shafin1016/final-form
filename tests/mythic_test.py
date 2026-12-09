"""The Mythic stays secret and stays rare: a missed round, the rarest picks and the answer list never name it before the
   player finds it, and once recent players start giving it, it stops being the Mythic.
   BASE=http://localhost:8790 CHROME=... python3 tests/mythic_test.py"""
import asyncio, os, sys
from playwright.async_api import async_playwright
BASE = os.environ.get('BASE', 'http://localhost:8765')
async def main():
    fails = []
    def ok(n, c, x=''): print(('  ok   ' if c else '  FAIL ') + n + (f'  ({x})' if x else '')); (None if c else fails.append(n))
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 1100, 'height': 1300})
        await ctx.route('**/ff-config.js', lambda r: r.fulfill(content_type='text/javascript', body="window.FF_CONFIG={api:''};"))
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(BASE + '/index.html?fast&set=' + ','.join(['op-strawhats', 'consoles', 'game-guns', 'any-anime', 'death-note']))
        await pg.wait_for_function("!document.getElementById('playPractice').disabled", timeout=90000)
        myth = await pg.evaluate("(p => p.answers.find(a => __ff.dynTier(p, a) === 'S').name)(__ff.PROMPTS.find(p => p.id === 'game-guns'))")
        # recent plays: 60 players in the last 28 days, 40 of them gave the Mythic -> it is no longer the rarest answer
        key = await pg.evaluate(f"__ff.PROMPTS.find(p => p.id === 'game-guns').answers.find(a => a.name === {myth!r}).key")
        await pg.evaluate("k => __ff.setStats({ n: 60, bins: [], pn: { 'game-guns': 60 }, ans: { 'game-guns': {} }, rpn: { 'game-guns': 60 }, rans: { 'game-guns': { [k]: 40 } } })", key)
        t = await pg.evaluate(f"(p => __ff.dynTier(p, p.answers.find(a => a.name === {myth!r})))(__ff.PROMPTS.find(p => p.id === 'game-guns'))")
        ok('a Mythic that recent players keep giving stops being the Mythic', t != 'S', f'{myth} is now {t}')
        await pg.evaluate("__ff.setStats({ n: 0, bins: [], pn: {}, ans: {} })")
        # a missed round: the reveal suggests answers, but never the Mythic
        await pg.click('#playPractice'); await pg.wait_for_selector('#ans', state='visible', timeout=60000)
        names = []
        for r in range(4):
            await pg.wait_for_function(f"__ff.state().round==={r} && !__ff.state().locked", timeout=30000)
            names.append(await pg.evaluate(f"(p => p.answers.find(a => __ff.dynTier(p, a) === 'S').name)(__ff.state().prompts[{r}])"))
            await pg.click('#idkBtn'); await pg.wait_for_function(f"__ff.state().round==={r + 1} || __ff.state().over", timeout=30000)
            could = await pg.inner_text('#rvCould')
            ok(f'round {r + 1} miss names no Mythic', names[-1] not in could and 'Mythic' not in could, could[:90])
        await pg.wait_for_selector('#results.on', timeout=30000)
        recap = await pg.inner_text('#recap')
        ok('rarest picks never name a Mythic', not any(n in recap for n in names), recap[:120])
        await pg.locator('.abtog').first.click(); await pg.wait_for_timeout(300)
        lst = await pg.inner_text('.ab-list')
        ok('answer list hides the Mythic', names[0] not in lst and 'Hidden until you find it' in lst)
        ok('no page errors', not errs, errs[:2])
        await b.close()
    print('FAILED' if fails else 'ALL PASS'); sys.exit(1 if fails else 0)
asyncio.run(main())
