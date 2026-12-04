/* Final Form — prototype game flow: title → rounds (prompt, clock, strikes) → seal → attack → counter/K.O. → results,
   plus the animation lab. Offline: real prompt bank and matcher, production rarity and combat rules, no backend. */
(() => {
  const { CFG, TIERS, ORDER, foe, dynTier, outcome, rankOf } = window.FFRules;
  const A = window.FFAudio, M = window.FFMoves, core = window.FFCore;
  const $ = id => document.getElementById(id), app = $('app');
  const E = new window.FFEngine.Engine($('cv'));
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const Q = new URLSearchParams(location.search);
  const ico = k => `<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#t-${k}"/></svg>`;
  const RANK_INK = { Bronze: '#c0804e', Silver: '#d3cdc1', Gold: '#d6a01e', Platinum: '#9fd9cc' };

  const PROMPTS = window.FF_PROMPTS.map(p => Object.assign({}, p, core.parseAnswers(p.a, TIERS)));
  const POOLS = [1, 2, 3, 4, 5, 6, 7].map(l => PROMPTS.filter(p => p.lvl === l));
  const DAY = Math.max(0, Math.floor((Date.now() - Date.UTC(2026, 0, 1)) / 864e5));
  const dailySet = () => POOLS.map((pool, i) => pool[(DAY + i * 3) % pool.length]);
  const practiceSet = () => POOLS.map(pool => pool[Math.floor(Math.random() * pool.length)]);
  $('dayNo').textContent = 'No. ' + (DAY + 1);
  $('tierKey').innerHTML = ORDER.map(k => `<span style="--c:${TIERS[k].ink}">${ico(k)}${TIERS[k].name}</span>`).join('');

  /* ---------- layout: tell the camera how much of the canvas the HUD and panel cover ---------- */
  function frame() {
    const h = app.clientHeight, cine = app.classList.contains('cine') || app.classList.contains('lab');
    const hud = app.classList.contains('home') ? 0 : $('hud').offsetHeight + 8, deck = cine ? 0 : $('deck').offsetHeight + 16;
    app.style.setProperty('--hudH', hud + 'px'); app.style.setProperty('--deckH', deck + 'px');
    const w = app.clientWidth, lab = app.classList.contains('lab');
    // the lab is a side panel on wide screens and a bottom sheet (56%) on phones
    return { top: hud / h, bot: lab ? (w > 640 ? 0 : .56) : deck / h, r: lab && w > 640 ? 330 / w : 0 };
  }
  function reframe(dur = .45) { const v = frame(); if (dur) E.tween(E.view, v, dur, 'io'); else Object.assign(E.view, v); }
  const setVH = () => { app.style.setProperty('--vh', (window.visualViewport ? visualViewport.height : innerHeight) + 'px'); E.resize(); reframe(0); };
  (window.visualViewport || window).addEventListener('resize', setVH); setVH();
  function cine(on) { app.classList.toggle('cine', on); reframe(.45); }

  /* ---------- HUD ---------- */
  let G = null, shown = { hp: CFG.hp, rv: CFG.rivalHP };
  function bars() {
    const h = Math.max(0, shown.hp) / CFG.hp, r = Math.max(0, shown.rv) / CFG.rivalHP;
    for (const [id, v] of [['hpBar', h], ['rvBar', r]]) { const b = $(id); b.querySelector('.fill').style.transform = `scaleX(${v})`; b.querySelector('.lag').style.transform = `scaleX(${v})`; }
    $('hpN').textContent = Math.max(0, shown.hp); $('rvN').textContent = Math.max(0, shown.rv);
  }
  const knock = id => { const b = $(id); b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit'); };
  E.on('damage', d => { if (!G) return; if (d.who === 'foe') { shown.rv -= d.n; knock('rvBar'); } else { shown.hp -= d.n; knock('hpBar'); } bars(); });
  function pips() {
    $('pips').innerHTML = Array.from({ length: CFG.rounds }, (_, i) => { const r = G && G.res[i];
      return r ? `<i class="done" style="--c:${r.tier ? TIERS[r.tier].ink : '#3a322b'}">${ico(r.tier || 'x')}</i>` : `<i class="${G && i === G.round ? 'now' : ''}"></i>`; }).join('');
  }
  function score(n) { const s = $('score'); s.textContent = n + ' pts'; s.classList.remove('bump'); void s.offsetWidth; s.classList.add('bump'); }
  function view(id) { document.querySelectorAll('.view').forEach(v => v.classList.toggle('on', v.id === id)); requestAnimationFrame(() => reframe(.35)); }
  E.on('title', d => { const t = $('title'), s = t.querySelector('span'); s.textContent = d.text; t.classList.remove('on'); void t.offsetWidth; t.classList.add('on'); });
  function callout(tier) { const c = $('callout'), T = TIERS[tier]; c.style.setProperty('--c', T.ink); c.querySelector('use').setAttribute('href', '#t-' + tier); c.querySelector('b').textContent = T.move; c.querySelector('small').textContent = T.name; c.classList.remove('on'); void c.offsetWidth; c.classList.add('on'); }
  function clock(left) {
    const f = Math.max(0, Math.min(1, left / CFG.time)), c = $('clock');
    $('arc').style.strokeDashoffset = 226.2 * (1 - f); $('clockN').textContent = Math.max(0, Math.ceil(left));
    c.classList.toggle('low', left > 0 && left < 6); c.classList.remove('idle');
  }
  // the last 8 seconds: the camera creeps in, the light reddens, the Oni starts to stalk
  function tension(v) {
    E.tension = v; if (!G) return;
    const on = v > .45; if (on === !!G.stalk) return; G.stalk = on;
    E.pose(E.foe, on ? 'stalk' : 'idle', .4, 'io'); E.pose(E.hero, on ? 'guard' : 'idle', .35, 'io');
  }

  /* ---------- moves: rarer attacks play a little faster once you've seen them ---------- */
  const seen = (() => { try { return JSON.parse(localStorage.getItem('ff_proto_seen') || '{}'); } catch (e) { return {}; } })();
  let lastRun = null;
  function run(name, o = {}) {
    let rate = o.rate || 1;
    if (!o.lab && 'CBAS'.includes(name)) { if (seen[name]) rate = name === 'S' ? 1.3 : 1.35; seen[name] = (seen[name] || 0) + 1; try { localStorage.setItem('ff_proto_seen', JSON.stringify(seen)); } catch (e) { } }
    if (E.reduce) rate = Math.max(rate, 1.5);
    lastRun = { name, o: { ...o, rate: 1 } };
    return E.play(M[name], { ...o, ink: o.ink || (TIERS[name] && TIERS[name].ink), rate });
  }

  /* ---------- game ---------- */
  function start(mode) {
    A.unlock(); E.paused = false;
    G = { mode, prompts: mode === 'daily' ? dailySet() : practiceSet(), round: 0, hp: CFG.hp, rv: CFG.rivalHP, rvN: 0, score: 0, res: [], kos: 0 };
    shown = { hp: G.hp, rv: G.rv }; E.reset('oni'); $('rvName').textContent = foe(0).name;
    app.classList.remove('home', 'lab', 'res'); bars(); $('score').textContent = '0 pts'; round();
  }
  let timer = 0, tEnd = 0, lastTick = 0;
  function round() {
    const p = G.prompts[G.round]; G.strikes = 0; G.locked = false; G.tried = new Set(); G.stalk = false;
    $('meta').innerHTML = `Round ${G.round + 1} of ${CFG.rounds} <em>· </em>`; $('meta').querySelector('em').textContent = '· ' + (p.src || p.cat);
    $('q').textContent = p.q;
    document.querySelectorAll('#strikes i').forEach(i => i.classList.remove('x')); $('note').textContent = ''; $('ans').value = '';
    pips(); view('vRound'); setTimeout(() => $('ans').focus({ preventScroll: true }), 60);
    tEnd = performance.now() + CFG.time * 1000; lastTick = 0; cancelAnimationFrame(timer); tick();
  }
  function tick() {
    const left = (tEnd - performance.now()) / 1000;
    clock(left); tension(Math.max(0, Math.min(1, (8 - left) / 8)));
    if (left < 6 && Math.ceil(left) !== lastTick) { lastTick = Math.ceil(left); if (left > 0) A.play('tick', left < 3); }
    if (left <= 0) return resolve(null, 'time');
    timer = requestAnimationFrame(tick);
  }
  $('ans').addEventListener('input', () => A.play('key'));
  $('form').addEventListener('submit', e => { e.preventDefault(); A.unlock(); const raw = $('ans').value.trim(); if (raw && G && !G.locked) guess(raw); });
  function guess(raw) {
    const p = G.prompts[G.round], m = core.match(p, raw);
    if (m.ans) return resolve(m.ans);
    const s = !G.sugSkip && core.suggest(p, raw);
    if (s) { G.sugSkip = true; $('note').innerHTML = `<span class="sug">Did you mean <b></b>? <button type="button" id="sY">Yes</button><button type="button" id="sN">No</button></span>`; $('note').querySelector('b').textContent = s.name;
      $('sY').onclick = () => { G.sugSkip = false; resolve(s); }; $('sN').onclick = () => { G.sugSkip = false; wrong(raw); }; return; }
    G.sugSkip = false; wrong(raw);
  }
  function wrong(raw) {
    const key = core.norm(raw); if (G.tried.has(key)) { $('note').textContent = 'You already tried that one.'; return; } G.tried.add(key);
    G.strikes++; document.querySelectorAll('#strikes i')[G.strikes - 1].classList.add('x'); A.play('wrong');
    const a = $('ans'); a.classList.remove('shake'); void a.offsetWidth; a.classList.add('shake'); a.select();
    const left = CFG.strikes - G.strikes; $('note').textContent = left ? `Not on the list. ${left} ${left === 1 ? 'try' : 'tries'} left.` : '';
    E.pose(E.foe, 'roar', .08, 'snap'); setTimeout(() => G && E.pose(E.foe, G.stalk ? 'stalk' : 'idle', .3, 'io'), 420);
    if (!left) resolve(null, 'strikes');
  }

  async function resolve(ans, why) {
    if (G.locked) return; G.locked = true; cancelAnimationFrame(timer); $('ans').blur();
    if (G.stalk) { G.stalk = false; E.pose(E.foe, 'idle', .4, 'io'); E.pose(E.hero, 'idle', .35, 'io'); } E.tween(E, { tension: 0 }, .4, 'out');
    const p = G.prompts[G.round], tier = ans ? dynTier(p, ans) : null, out = outcome(tier, G.rv), T = tier && TIERS[tier];
    G.res[G.round] = { tier, name: ans ? ans.name : null, src: p.src || p.cat, pts: out.pts, dealt: out.dealt, taken: tier ? out.taken : CFG.missDmg };
    // the seal
    const seal = $('seal'), rv = $('rv'), ink = tier ? T.ink : '#3a322b';
    seal.className = 'seal'; seal.style.setProperty('--c', ink); seal.querySelector('use').setAttribute('href', '#t-' + (tier || 'x')); seal.querySelector('em').textContent = tier ? T.name : 'Miss';
    rv.style.setProperty('--c', tier ? T.ink : 'var(--mute)');
    rv.querySelector('small').textContent = tier ? `${T.name} · ${T.move}` : (why === 'time' ? "Time's up" : 'Out of tries');
    rv.querySelector('b').textContent = tier ? ans.name : 'No attack';
    rv.querySelector('span').textContent = tier ? (tier === 'S' ? `Instant K.O. · +${out.pts}` : `${out.dealt} damage · +${out.pts}${out.counter ? ` · counter −${out.taken}` : ''}`) : `The rival counters for ${CFG.missDmg}.`;
    $('bNext').style.visibility = 'hidden'; view('vReveal'); pips();
    requestAnimationFrame(() => { seal.classList.add('go'); setTimeout(() => { const d = $('deck'); d.classList.remove('thud'); void d.offsetWidth; d.classList.add('thud'); A.play(tier ? 'stamp' : 'wrong', tier); }, 190); });
    await wait(tier && 'BAS'.includes(tier) ? 820 : 560);
    const big = tier && 'BAS'.includes(tier);
    if (big) { cine(true); await wait(380); }
    if (tier) { callout(tier); await run(tier, { dmg: out.dealt }); }
    else await run('foe', { dmg: CFG.missDmg });
    G.score += out.pts; G.rv -= out.dealt; G.hp -= tier ? 0 : CFG.missDmg; if (out.pts) score(G.score);
    if (out.counter) { await wait(120); await run('foe', { dmg: out.taken, rate: 1.25 }); G.hp -= out.taken; }
    shown = { hp: G.hp, rv: Math.max(0, G.rv) }; bars();
    if (G.rv <= 0) {
      G.kos++; await run('ko', { quiet: tier === 'S' }); G.rvN++; G.rv = CFG.rivalHP; E.setFoe('oni'); $('rvName').textContent = foe(0).name + ' ' + ['II', 'III', 'IV', 'V', 'VI', 'VII'][Math.min(G.rvN, 6) - 1];
      shown.rv = G.rv; bars(); await run('enter');
    }
    if (big) cine(false);
    if (G.hp <= 0) { E.pose(E.hero, 'down', .3); E.emit('title', { text: 'Defeated' }); await wait(1200); }
    G.round++;
    const done = G.round >= CFG.rounds || G.hp <= 0;
    const b = $('bNext'); b.innerHTML = (done ? 'Results' : 'Next') + ' <kbd>↵</kbd>'; b.style.visibility = 'visible'; b.focus({ preventScroll: true });
    b.onclick = () => done ? results() : round();
  }

  /* ---------- results: the rank is stamped after the score counts up ---------- */
  function results() {
    const r = rankOf(G.score), rb = $('rankB'), sc = $('resScore');
    $('rank').textContent = r.name; rb.style.setProperty('--c', RANK_INK[r.name]); rb.classList.remove('go');
    $('resSub').textContent = `points · ${G.kos} K.O.${G.kos === 1 ? '' : 's'} · ${G.res.filter(x => x.tier).length} of ${CFG.rounds} landed`;
    const rows = $('rounds'); rows.innerHTML = '';
    G.res.forEach((x, i) => {
      const li = document.createElement('li'); li.style.setProperty('--c', x.tier ? TIERS[x.tier].ink : '#3a322b'); li.style.animationDelay = (.25 + i * .07) + 's';
      li.innerHTML = `<i>${ico(x.tier || 'x')}</i><span></span><b></b>`;
      const s = li.querySelector('span'); s.textContent = x.tier ? x.name + ' ' : 'Missed '; const sm = document.createElement('small'); sm.textContent = x.tier ? `${TIERS[x.tier].move}${x.tier === 'S' ? ' · K.O.' : ` · ${x.dealt} dmg`}` : `took ${x.taken}`; s.append(sm);
      li.querySelector('b').textContent = x.tier ? '+' + x.pts : '0'; rows.append(li);
    });
    for (let i = G.res.length; i < CFG.rounds; i++) { const li = document.createElement('li'); li.style.setProperty('--c', '#2c2621'); li.style.animationDelay = (.25 + i * .07) + 's'; li.innerHTML = `<i></i><span><small>Not reached</small></span><b></b>`; rows.append(li); }
    app.classList.add('res'); view('vRes'); $('shareNote').textContent = ''; E.pose(E.hero, G.hp > 0 ? 'win' : 'down', .4, 'io');
    const t0 = performance.now(), dur = E.reduce ? 0 : 900, total = G.score;
    (function count() { const k = dur ? Math.min(1, (performance.now() - t0) / dur) : 1; sc.textContent = Math.round(total * (1 - Math.pow(1 - k, 3)));
      if (k < 1) { if (Math.random() < .3) A.play('key'); return requestAnimationFrame(count); }
      rb.classList.add('go'); setTimeout(() => A.play('stamp', r.min >= 240 ? 'A' : 'C'), 200); })();
  }
  $('bShare').onclick = () => {
    const sq = { S: '🟥', A: '🟨', B: '🟪', C: '🟩', D: '🟦', E: '⬜' }, t = `Final Form ${G.mode === 'daily' ? 'No. ' + (DAY + 1) : 'practice'} · ${rankOf(G.score).name} · ${G.score}\n${G.res.map(x => x.tier ? sq[x.tier] : '⬛').join('')}`;
    (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => $('shareNote').textContent = 'Copied.', () => $('shareNote').textContent = t);
  };
  $('bAgain').onclick = home;
  function home() { G = null; E.tension = 0; app.classList.add('home'); app.classList.remove('cine', 'lab', 'res'); view('vHome'); E.reset('oni'); $('clock').classList.add('idle'); }
  $('bDaily').onclick = () => start('daily'); $('bPractice').onclick = () => start('practice');
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && document.activeElement === $('bNext')) { e.preventDefault(); $('bNext').click(); } });

  /* ---------- lab: forced-tier test fixtures ---------- */
  $('labTiers').innerHTML = ORDER.map(k => `<button data-m="${k}" style="--c:${TIERS[k].ink}" class="t">${ico(k)}<span><b>${TIERS[k].name}</b><small>${TIERS[k].move}</small></span></button>`).join('');
  $('labFoe').innerHTML = `<button data-a="foe">Rival counter</button><button data-a="ko">K.O. + rematch</button><button data-a="enter">Entrance</button><button data-a="tense">Last 8 seconds</button>`;
  $('labSpeed').innerHTML = [1, .5, .25, .1].map(s => `<button data-s="${s}" class="${s === 1 ? 'on' : ''}">${s}×</button>`).join('');
  $('labOpt').innerHTML = `<button data-o="step" class="on">Poses on 15s</button><button data-o="snd" class="on">Sound</button><button data-o="rm" class="${E.reduce ? 'on' : ''}">Reduced motion</button>`;
  let busy = false;
  async function labDo(fn) { if (busy) return; busy = true; A.unlock(); E.paused = false; E.tension = 0; $('scrubT').textContent = 'live'; $('scrub').value = 0; E.reset('oni'); try { await fn(); } finally { busy = false; } }
  const labPlay = name => labDo(async () => { if (TIERS[name]) callout(name); await run(name, { dmg: name === 'S' ? 200 : TIERS[name] ? TIERS[name].pts : 20, lab: true }); });
  $('lab').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.m) labPlay(b.dataset.m);
    else if (b.dataset.a === 'foe') labPlay('foe');
    else if (b.dataset.a === 'ko') labDo(async () => { await run('ko', { lab: true }); E.setFoe('oni'); await run('enter', { lab: true }); });
    else if (b.dataset.a === 'enter') labDo(async () => { E.setFoe('oni'); await run('enter', { lab: true }); });
    else if (b.dataset.a === 'tense') labDo(async () => { E.pose(E.foe, 'stalk', .4, 'io'); E.pose(E.hero, 'guard', .35, 'io'); for (let i = 0; i <= 80; i++) { E.tension = i / 80; if (i % 10 === 0) A.play('tick', i > 50); await wait(100); } E.tween(E, { tension: 0 }, .3, 'out'); E.pose(E.foe, 'idle', .4, 'io'); E.pose(E.hero, 'idle', .35, 'io'); });
    else if (b.dataset.s) { E.speed = +b.dataset.s; $('labSpeed').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); }
    else if (b.dataset.o === 'step') { E.step = E.step ? 0 : 1 / 15; b.classList.toggle('on', !!E.step); }
    else if (b.dataset.o === 'snd') { A.on = !A.on; b.classList.toggle('on', A.on); }
    else if (b.dataset.o === 'rm') { E.reduce = !E.reduce; b.classList.toggle('on', E.reduce); }
  });
  $('scrub').addEventListener('input', () => {
    if (!lastRun) return; const r = lastRun; E.freezeAt(M[r.name], 0, { ...r.o, foe: 'oni' }); const d = E.lastDur || 1, t = +$('scrub').value * d;
    E.freezeAt(M[r.name], t, { ...r.o, foe: 'oni', ink: r.o.ink || (TIERS[r.name] && TIERS[r.name].ink), pre: r.name === 'enter' ? (en => en.setFoe('oni')) : null }); $('scrubT').textContent = `${r.name} @ ${t.toFixed(2)} s`;
  });
  setInterval(() => { $('fps').textContent = `${E.frameMs.toFixed(1)} ms/frame`; }, 500);
  function openLab() { G = null; E.tension = 0; app.classList.add('lab'); app.classList.remove('home', 'cine', 'res'); reframe(); }
  $('bLab').onclick = openLab; $('bLab2').onclick = () => app.classList.contains('lab') ? home() : openLab(); $('labX').onclick = home;
  addEventListener('keydown', e => { if (!app.classList.contains('lab')) return; const k = e.key.toUpperCase(); if (ORDER.includes(k)) labPlay(k); if (k === 'X') labPlay('foe'); });

  // deep links for checking a single frame: ?lab&move=S&t=3.7
  if (Q.has('lab')) { openLab(); const mv = Q.get('move');
    if (mv && M[mv]) { lastRun = { name: mv, o: { dmg: mv === 'S' ? 200 : TIERS[mv] ? TIERS[mv].pts : 20, lab: true } };
      if (Q.has('t')) E.freezeAt(M[mv], +Q.get('t'), { ...lastRun.o, foe: 'oni', ink: TIERS[mv] && TIERS[mv].ink }); else labPlay(mv); } }
  // hidden QA hook: ?results shows the results screen with a sample run (fixture, not a real score)
  if (Q.has('results')) { G = { mode: 'practice', hp: 55, score: 305, kos: 1, res: [{ tier: 'E', name: 'Naruto', pts: 20, dealt: 20 }, { tier: 'C', name: 'Kakashi', pts: 35, dealt: 35 }, { tier: null, taken: 20 }, { tier: 'S', name: 'Shikamaru', pts: 100, dealt: 145 }, { tier: 'B', name: 'Itachi', pts: 50, dealt: 50 }, { tier: 'A', name: 'Gaara', pts: 75, dealt: 75 }, { tier: 'D', name: 'Sakura', pts: 25, dealt: 25 }] };
    shown = { hp: G.hp, rv: 0 }; app.classList.remove('home'); bars(); results(); }
  bars();
})();
