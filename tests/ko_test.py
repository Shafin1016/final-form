"""K.O. sequence on the ink engine: tier move -> 'ko' (kneel, then the K.O. stamp) -> 'enter' (next rival leaps in).
Last round K.O. leaves the dais empty. Run: python3 -m http.server 8765 &  then  python3 tests/ko_test.py"""
import asyncio, os, sys, time
from playwright.async_api import async_playwright
BASE = os.environ.get('BASE', 'http://localhost:8765')
PROBE = "(()=>{const bn=document.getElementById('banner').classList.contains('on')?document.getElementById('bannerB').textContent:'';const nb=getComputedStyle(document.getElementById('nextBtn')).display!=='none';return (__ff.move()||'-')+'|'+bn+(nb?'|next':'')})()"
async def main():
    fails = []
    def ok(n, c, x=''): print(('  ok   ' if c else '  FAIL ') + n + (f'  ({x})' if x else '')); (None if c else fails.append(n))
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
        pg = await b.new_page(viewport={'width': 1100, 'height': 900}); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.route('**/ff-config.js', lambda r: r.fulfill(content_type='text/javascript', body="window.FF_CONFIG={api:''};"))
        await pg.goto(BASE + '/index.html?set=' + ','.join(['op-strawhats'] * 7))
        await pg.wait_for_function("!document.getElementById('playDaily').disabled", timeout=120000)
        await pg.click('#playPractice'); await pg.wait_for_selector('#ans', state='visible', timeout=60000); await pg.wait_for_timeout(400)
        await pg.evaluate("__ff.state().rv = 1")
        await pg.fill('#ans', 'Nami'); await pg.press('#ans', 'Enter')
        seq = []; t0 = time.time()
        while time.time() - t0 < 40:
            v = await pg.evaluate(PROBE)
            if not seq or seq[-1] != v: seq.append(v)
            if v.endswith('|next'): break
            await asyncio.sleep(.03)
        print('  sequence:', ' -> '.join(seq))
        moves = [s.split('|')[0] for s in seq]
        def first(x): return next((i for i, m in enumerate(moves) if m == x), -1)
        ko_title = next((i for i, s in enumerate(seq) if s.split('|')[1] == 'K.O.'), -1)
        ok('attack plays before the K.O.', 0 <= first('ko') and any(m not in ('-', 'ko', 'enter') for m in moves[:first('ko')]), str(moves))
        ok('K.O. stamp lands during the ko move, after it starts', ko_title > first('ko') >= 0)
        ok('next rival leaps in after the K.O.', first('enter') > first('ko'))
        ok('rival changed', (await pg.evaluate("__ff.state().rvN")) == 1 and 'II' in await pg.text_content('#rvName'))
        ok('no page errors', not errs, '; '.join(errs))
        await b.close()
    print('KO: all passed' if not fails else 'KO: FAILED'); sys.exit(1 if fails else 0)
asyncio.run(main())
