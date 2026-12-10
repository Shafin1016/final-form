"""Developer pages (ff-dev.js): players who open the move gallery or a cutscene directly are sent home,
an unlocked browser sees them, and cutscenes inside the game still play.
playobscuro.app is served from this checkout by Playwright (localhost is exempt from the gate, so it can't be used).
   CHROME=<chromium path> python3 tests/devgate_test.py"""
import asyncio, os, sys, mimetypes
from urllib.parse import urlparse
from playwright.async_api import async_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = 'https://playobscuro.app'

async def serve(route):
    path = urlparse(route.request.url).path
    if path in ('', '/'): path = '/index.html'
    if path == '/ff-config.js': return await route.fulfill(content_type='text/javascript', body="window.FF_CONFIG = { api: '' };")
    f = os.path.join(ROOT, path.lstrip('/'))
    if not os.path.isfile(f): return await route.fulfill(status=404, body='')
    await route.fulfill(path=f, content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')

def key():
    try:
        for line in open(os.path.join(ROOT, '.env.dev-unlock')):
            if line.startswith('DEV_UNLOCK_KEY='): return line.split('=', 1)[1].strip()
    except OSError: return None

async def main():
    fails = []
    def ok(n, c, x=''): print(('  ok   ' if c else '  FAIL ') + n + (f'  ({x})' if x else '')); (None if c else fails.append(n))
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox'])
        async def page():
            c = await b.new_context()
            await c.route('**/*', lambda r: serve(r) if urlparse(r.request.url).netloc == 'playobscuro.app' else r.abort())
            return await c.new_page()

        async def lands(pg, url):
            await pg.goto(url); await pg.wait_for_timeout(600); return urlparse(pg.url).path

        pg = await page()
        for path in ('/moves.html', '/cut/k.html', '/cut/a.html?embed=1&id=a', '/deaths.html', '/si-preview.html'):
            ok(f'player opening {path} is sent home', await lands(pg, SITE + path) in ('/', '/index.html'), pg.url)
        ok('wrong key is sent home', await lands(pg, SITE + '/moves.html#dev=wrong') in ('/', '/index.html'))

        pg = await page()
        await pg.goto(SITE + '/'); await pg.evaluate("localStorage.setItem('ff_dev','1')")
        ok('unlocked browser sees the move gallery', await lands(pg, SITE + '/moves.html') == '/moves.html')
        vis = await pg.evaluate("getComputedStyle(document.documentElement).visibility")
        ok('gallery is visible', vis == 'visible', vis)
        ok('unlocked browser sees a cutscene', await lands(pg, SITE + '/cut/k.html') == '/cut/k.html')

        k = key()
        if k:
            pg = await page()
            ok('the unlock link opens the gallery', await lands(pg, SITE + f'/moves.html#dev={k}') == '/moves.html')
            ok('the key leaves the address bar', 'dev=' not in pg.url, pg.url)
            ok('the unlock is remembered', await pg.evaluate("localStorage.getItem('ff_dev')") == '1')
        else: print('  skip unlock link (no .env.dev-unlock)')

        pg = await page()
        await pg.goto(SITE + '/'); await pg.wait_for_timeout(300)
        await pg.evaluate("""() => { const f = document.createElement('iframe'); f.id = 't'; f.src = 'cut/k.html?embed=1&id=k'; document.body.appendChild(f); }""")
        await pg.wait_for_timeout(800)
        src = await pg.evaluate("document.getElementById('t').contentWindow.location.pathname")
        ok('cutscene inside the game still loads', src == '/cut/k.html', src)
        await b.close()
    print('FAIL' if fails else 'devgate: all ok'); sys.exit(1 if fails else 0)

asyncio.run(main())
