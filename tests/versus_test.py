"""Versus end to end: two browsers pick usernames, one invites, the other joins by link, both play a live match,
   both see each other's name and the result, and the solo game's data is untouched.
   Needs the dev server (fake auth + Realtime):  bun tests/dev-server.ts &   then   CHROME=... BASE=http://localhost:8790 python3 tests/versus_test.py"""
import asyncio, os, sys, random
from playwright.async_api import async_playwright
BASE = os.environ.get('BASE', 'http://localhost:8790')
SOLO_KEYS = "Object.keys(localStorage).filter(k => !k.startsWith('ff_vs_')).sort().map(k => k + '=' + localStorage.getItem(k)).join('\\n')"

async def main():
    fails = []
    def ok(n, c, x=''): print(('  ok   ' if c else '  FAIL ') + n + (f'  ({x})' if x else '')); (None if c else fails.append(n))
    tag = str(random.randint(1000, 9999)); A, B = 'Alice_' + tag, 'Bob_' + tag
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
        pages, errs, runs = [], [], []
        for who in 'AB':
            ctx = await b.new_context(viewport={'width': 1100, 'height': 1100})
            # some solo progress already on this device: it must come out of the match unchanged
            await ctx.add_init_script("if (!localStorage.getItem('ff_streak')) { localStorage.setItem('ff_streak', JSON.stringify({ n: 3, last: 1 })); localStorage.setItem('ff_prac_best', JSON.stringify({ anime1: { score: 120, rank: 'bronze' } })); }")
            pg = await ctx.new_page(); pg.on('pageerror', lambda e, w=who: errs.append(w + ': ' + str(e)))
            pg.on('request', lambda r: runs.append(r.url) if r.method == 'POST' and r.url.rstrip('/').endswith('/run') else None)
            pages.append(pg)
        pa, pb = pages
        await pa.goto(BASE + '/index.html?fast'); await pa.wait_for_function("!document.getElementById('playVersus').disabled", timeout=90000)
        before = await pa.evaluate(SOLO_KEYS)
        # A: username, then an Anime invite
        await pa.click('#playVersus'); await pa.wait_for_selector('#vsNameForm', state='visible')
        await pa.fill('#vsName', 'x y'); await pa.click('#vsNameForm button[type=submit]')
        ok('a bad username is refused', 'letters' in (await pa.inner_text('#vsNameFb')))
        await pa.fill('#vsName', A); await pa.click('#vsNameForm button[type=submit]')
        await pa.wait_for_selector('#vsCreate', state='visible'); ok('signed in under the username', await pa.inner_text('#vsMeName') == A)
        await pa.click('.vkind[data-kind="anime"]'); await pa.click('#vsCreate'); await pa.wait_for_selector('#vsCodeBig', state='visible')
        code = (await pa.inner_text('#vsCodeBig')).strip(); link = await pa.input_value('#vsLink')
        ok('invite has a 5-letter code and a link', len(code) == 5 and link.endswith('?vs=' + code), link)
        ok('lobby names the set', 'Anime set' in await pa.inner_text('#vsLobbyTxt'))
        await pa.wait_for_function("__ff.vs().rt === 'live'", timeout=10000); ok('host listens on Realtime', True)
        # B: opens the link, the same name is taken, picks another, joins straight in
        await pb.goto(link + '&fast'); await pb.wait_for_selector('#vsNameForm', state='visible', timeout=90000)
        await pb.fill('#vsName', A.lower()); await pb.click('#vsNameForm button[type=submit]')
        await pb.wait_for_function("document.getElementById('vsNameFb').textContent.includes('taken')", timeout=10000); ok('usernames are unique (ignoring case)', True)
        await pb.fill('#vsName', B); await pb.click('#vsNameForm button[type=submit]')
        for pg in pages: await pg.wait_for_selector('#play.on', timeout=60000)
        ok('both enter the fight', True)
        ok('same seven prompts on both screens', await pa.evaluate("__ff.state().prompts.map(p=>p.id).join()") == await pb.evaluate("__ff.state().prompts.map(p=>p.id).join()"))
        ok('the set is an anime practice set', await pa.evaluate("FF_SETS.practice.anime.some(s => s.join() === __ff.state().prompts.map(p=>p.id).join())"))
        ok("A's HUD: own name and B as the rival", await pa.inner_text('#meName') == A and await pa.inner_text('#rvName') == B, await pa.inner_text('#rvName'))
        ok("B's HUD: own name and A as the rival", await pb.inner_text('#meName') == B and await pb.inner_text('#rvName') == A)
        ok('name tags: own name over you, friend over the double', [await pa.inner_text('#tagMe'), await pa.inner_text('#tagOp'), await pb.inner_text('#tagMe'), await pb.inner_text('#tagOp')] == [A, B, B, A])
        ok('the rival on screen is the double', await pa.evaluate("__ff.curFoe()") == 'twin')
        # play it out: A answers every round with a listed answer, B lets every round go
        async def play(pg, answer):
            for r in range(7):
                await pg.wait_for_function(f"document.getElementById('vsres').classList.contains('on') || (__ff.state().round === {r} && __ff.state().vsGo === {r} && !__ff.state().locked && document.getElementById('askView').style.display !== 'none')", timeout=60000)
                if await pg.evaluate("document.getElementById('vsres').classList.contains('on')"): return
                if answer:
                    nm = await pg.evaluate("__ff.state().prompts[__ff.state().round].answers.find(a => !a.extra && !a.ai).name")
                    await pg.fill('#ans', nm); await pg.press('#ans', 'Enter')
                else: await pg.click('#idkBtn')
        both = asyncio.gather(play(pa, True), play(pb, False))
        await pa.wait_for_function("__ff.state().round >= 1 || __ff.state().over", timeout=60000)
        await pa.wait_for_function("(__ff.state().vsCalls || []).length >= 1", timeout=30000)
        ok("A sees B's round at the top: skipped, no damage", await pa.evaluate("__ff.state().vsCalls[0]") == f"✕|{B}'s answer|Skipped|No damage|", await pa.evaluate("__ff.state().vsCalls[0]"))
        ok('the versus HUD shows damage counters, not health bars', await pa.evaluate("getComputedStyle(document.getElementById('vsDl')).display !== 'none' && getComputedStyle(document.querySelector('.hpo')).display === 'none'"))
        await both
        for pg in pages: await pg.wait_for_selector('#vsres.on', timeout=60000)
        va, vb = await pa.inner_text('#vrVerdict'), await pb.inner_text('#vrVerdict')
        ok('A wins, B loses', va == 'VICTORY' and vb == 'DEFEAT', f'{va} / {vb} ' + await pa.evaluate("JSON.stringify([document.getElementById('vrWhy').textContent, __ff.vs().m.forfeit, __ff.vs().m.r, __ff.vs().m.rounds.map(r=>[r.start,r.done,r.readyAt])])"))
        ok("A's result names both players", A in await pa.inner_text('#vrMe') and B in await pa.inner_text('#vrOpp'))
        ok("B's result names both players", B in await pb.inner_text('#vrMe') and A in await pb.inner_text('#vrOpp'))
        ok('both screens agree on the damage', await pa.evaluate("[__vsResult.me.dealt, __vsResult.them.dealt].join()") == await pb.evaluate("[__vsResult.them.dealt, __vsResult.me.dealt].join()"))
        ok('A answered first every round: +10 bonus on each hit', await pa.evaluate("__vsResult.me.hits.every(h => h.tier && h.bonus === 10 && h.dealt === h.base + 10)"), await pa.evaluate("JSON.stringify(__vsResult.me.hits)"))
        ok("B took exactly A's damage, A took none", await pb.evaluate("__vsResult.me.taken") == await pa.evaluate("__vsResult.me.dealt") and await pa.evaluate("__vsResult.me.taken") == 0)
        dl = await pa.evaluate("__vsResult.me.dealt")
        ok("counters: +dealt over A's rival, −taken over B", await pa.inner_text('#vsDl span') == f'+{dl}' and await pb.inner_text('#vsTk span') == f'−{dl}', f"{await pa.inner_text('#vsDl span')} / {await pb.inner_text('#vsTk span')}")
        ok('match kept in the versus history', await pa.evaluate("JSON.parse(localStorage.getItem('ff_vs_hist')).length") == 1)
        # player data: no run saved, no streak/practice/daily keys changed
        ok('no run was sent to the leaderboard', not runs, runs[:2])
        ok("A's solo data unchanged", await pa.evaluate(SOLO_KEYS) == before)
        ok("B's solo data unchanged", 'ff_streak={"n":3,"last":1}' in await pb.evaluate(SOLO_KEYS) and not await pb.evaluate("Object.keys(localStorage).some(k => /^ff_(daily|anime|games)/.test(k))"))
        await pa.screenshot(path='/tmp/versus-result.png')
        ok('no page errors', not errs, errs[:3])
        await b.close()
    print('FAILED' if fails else 'ALL PASS'); sys.exit(1 if fails else 0)
asyncio.run(main())
