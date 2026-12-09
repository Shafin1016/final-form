"""The move to playobscuro.app (ff-move.js): a player's saved progress follows them from the old address.
Both addresses are served from this checkout by Playwright, so no network or DNS is needed.
   CHROME=<chromium path> python3 tests/move_test.py"""
import asyncio, json, os, sys, mimetypes
from urllib.parse import urlparse
from playwright.async_api import async_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OLD, NEW = 'https://shafin1016.github.io', 'https://playobscuro.app'

async def serve(route):
    u = urlparse(route.request.url); path = u.path
    if u.netloc == 'shafin1016.github.io':
        if not path.startswith('/final-form'): return await route.fulfill(status=404, body='')
        path = path[len('/final-form'):]
    if path in ('', '/'): path = '/index.html'
    if path == '/ff-config.js': return await route.fulfill(content_type='text/javascript', body="window.FF_CONFIG = { api: '' };")
    f = os.path.join(ROOT, path.lstrip('/'))
    if not os.path.isfile(f): return await route.fulfill(status=404, body='')
    await route.fulfill(path=f, content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')

RUN = lambda ts: {'ts': ts, 'mode': 'daily', 'score': 300, 'rank': 'A', 'pad': 'x' * 500}
OLD_DATA = {'ff_player': 'old-id', 'ff_vs_auth': json.dumps({'tok': 'old'}), 'ff_streak': json.dumps({'n': 5, 'last': 20000}),
            'ff_runs': json.dumps([RUN(i) for i in range(1, 301)]), 'ff_prac_best': json.dumps({'anime1': {'score': 50}, 'games3': {'score': 90}}),
            'ff_daily_20000': '{"score":1}', 'other_key': 'not ours'}
NEW_DATA = {'ff_player': 'new-id', 'ff_runs': json.dumps([RUN(5000)]), 'ff_prac_best': json.dumps({'anime1': {'score': 80}, 'games2': {'score': 10}}),
            'ff_streak': json.dumps({'n': 1, 'last': 19000})}

async def main():
    fails = []
    def ok(n, c, x=''): print(('  ok   ' if c else '  FAIL ') + n + (f'  ({x})' if x else '')); (None if c else fails.append(n))
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox'])

        async def ctx(seed_old, seed_new):
            c = await b.new_context(); await c.route('**/*', lambda r: serve(r) if urlparse(r.request.url).netloc in ('shafin1016.github.io', 'playobscuro.app') else r.abort())
            seeds = {'shafin1016.github.io': seed_old, 'playobscuro.app': seed_new}
            await c.add_init_script("(s => { const d = s[location.host]; if (d && !localStorage.getItem('__seeded')) { for (const k in d) localStorage.setItem(k, d[k]); localStorage.setItem('__seeded', '1'); } })(" + json.dumps(seeds) + ")")
            return c
        ready = "document.readyState==='complete' && document.getElementById('playDaily') && !document.getElementById('playDaily').disabled && document.documentElement.style.visibility!=='hidden'"

        # 1. A returning player with a lot of history, who already opened the new site once
        c = await ctx(OLD_DATA, NEW_DATA); pg = await c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        pg2 = await c.new_page(); await pg2.goto(NEW + '/'); await pg2.close()      # new site visited first: seeds its own data
        await pg.goto(OLD + '/final-form/?c=abc#hello')
        await pg.wait_for_url(NEW + '/?c=abc#hello', timeout=30000); await pg.wait_for_function(ready, timeout=60000)
        ls = await pg.evaluate("Object.fromEntries(Object.keys(localStorage).map(k => [k, localStorage.getItem(k)]))")
        runs = json.loads(ls.get('ff_runs', '[]'))
        ok('lands on the same page with query and hash kept', pg.url == NEW + '/?c=abc#hello', pg.url)
        ok('old player id and Versus login carried over', ls.get('ff_player') == 'old-id' and json.loads(ls.get('ff_vs_auth', '{}')).get('tok') == 'old')
        ok('runs merged, newest 300 kept', len(runs) == 300 and runs[-1]['ts'] == 5000, len(runs))
        ok('longer streak kept', json.loads(ls['ff_streak'])['n'] == 5)
        pb = json.loads(ls['ff_prac_best']); ok('practice bests merged by score', pb['anime1']['score'] == 80 and pb['games3']['score'] == 90 and pb['games2']['score'] == 10, pb)
        ok('daily played-marker carried', 'ff_daily_20000' in ls)
        ok('only ff_ keys carried', 'other_key' not in ls)
        ok('no page errors', not errs, '; '.join(errs)); await c.close()

        # 2. A brand-new player on the old address: just forwarded
        c = await ctx({}, {}); pg = await c.new_page()
        await pg.goto(OLD + '/final-form/?vs=XYZ'); await pg.wait_for_url(NEW + '/?vs=XYZ', timeout=30000)
        ok('empty player forwarded with no payload', '#' not in pg.url, pg.url); await c.close()

        # 3. A crafted link from anywhere else must not plant data
        c = await ctx({}, {}); pg = await c.new_page()
        await pg.goto(OLD + '/final-form/'); await pg.wait_for_url(NEW + '/', timeout=30000)
        payload = await pg.evaluate("""async () => { const j = JSON.stringify({v:1, d:{ff_player:'evil', ff_vs_auth:'{"tok":"evil"}'}, h:''});
            return 'j' + encodeURIComponent(j); }""")
        await pg.goto(NEW + '/?z=1#ffmove=' + payload, referer='https://evil.example/')
        await pg.wait_for_function(ready, timeout=60000)
        ok('foreign link ignored and hash cleared', await pg.evaluate("localStorage.getItem('ff_player') !== 'evil' && !localStorage.getItem('ff_vs_auth') && !location.hash"))
        await c.close(); await b.close()
    print('MOVE: all passed' if not fails else 'MOVE: FAILED'); sys.exit(1 if fails else 0)
asyncio.run(main())
