/* Final Form — prototype game flow: title → rounds (prompt, fuse, strikes) → seal → attack → counter/K.O. → results,
   plus the animation lab. Offline: real prompt bank and matcher, production rarity and combat rules, no backend. */
(() => {
  const { CFG, TIERS, ORDER, FOES, foe, dynTier, outcome, rankOf } = window.FFRules;
  const A = window.FFAudio, M = window.FFMoves, core = window.FFCore;
  const $ = id => document.getElementById(id), app = $('app');
  const E = new window.FFEngine.Engine($('cv'));
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const Q = new URLSearchParams(location.search);

  const PROMPTS = window.FF_PROMPTS.map(p => Object.assign({}, p, core.parseAnswers(p.a, TIERS)));
  const POOLS = [1, 2, 3, 4, 5, 6, 7].map(l => PROMPTS.filter(p => p.lvl === l));
  const DAY = Math.max(0, Math.floor((Date.now() - Date.UTC(2026, 0, 1)) / 864e5));
  const dailySet = () => POOLS.map((pool, i) => pool[(DAY + i * 3) % pool.length]);
  const practiceSet = () => POOLS.map(pool => pool[Math.floor(Math.random() * pool.length)]);
  $('dayNo').textContent = 'No. ' + (DAY + 1);
  $('tierKey').innerHTML = ORDER.map(k => `<span style="--c:var(--${k})"><i></i>${TIERS[k].name}</span>`).join('');

  /* ---------- layout: tell the camera how much of the canvas the HUD and panel cover ---------- */
  function frame() {
    const h = app.clientHeight, cine = app.classList.contains('cine') || app.classList.contains('lab');
    const hud = app.classList.contains('home') ? 0 : $('hud').offsetHeight + 8, deck = cine ? 0 : $('deck').offsetHeight + 16;
    app.style.setProperty('--hudH', hud + 'px'); app.style.setProperty('--deckH', deck + 'px');
    const w = app.clientWidth, lab = app.classList.contains('lab') && w > 640;
    return { top: hud / h, bot: (lab ? 0 : deck / h), r: lab ? 330 / w : 0 };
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
  function pips() { $('pips').innerHTML = Array.from({ length: CFG.rounds }, (_, i) => { const r = G && G.res[i]; return r ? `<i class="done" style="background:${r.tier ? `var(--${r.tier})` : 'var(--ink)'}">${r.tier || '✕'}</i>` : `<i class="${G && i === G.round ? 'now' : ''}"></i>`; }).join(''); }
  function score(n) { const s = $('score'); s.textContent = n; s.classList.add('bump'); setTimeout(() => s.classList.remove('bump'), 180); }
  function view(id) { document.querySelectorAll('.view').forEach(v => v.classList.toggle('on', v.id === id)); requestAnimationFrame(() => reframe(.35)); }
  E.on('title', d => { const t = $('title'), s = t.querySelector('span'); s.textContent = d.text; t.classList.remove('on'); void t.offsetWidth; t.classList.add('on'); });
  function callout(tier) { const c = $('callout'), T = TIERS[tier]; c.style.setProperty('--c', T.ink); c.querySelector('b').textContent = T.move; c.querySelector('small').textContent = T.name; c.classList.remove('on'); void c.offsetWidth; c.classList.add('on'); }

  /* ---------- moves: rarer attacks play a little faster once you've seen them ---------- */
  const seen = (() => { try { return JSON.parse(localStorage.getItem('ff_proto_seen') || '{}'); } catch (e) { return {}; } })();
  function run(name, o = {}) {
    let rate = o.rate || 1;
    if (!o.lab && 'CBAS'.includes(name)) { if (seen[name]) rate = name === 'S' ? 1.3 : 1.35; seen[name] = (seen[name] || 0) + 1; try { localStorage.setItem('ff_proto_seen', JSON.stringify(seen)); } catch (e) { } }
    if (E.reduce) rate = Math.max(rate, 1.5);
    lastRun = { name, o: { ...o, rate: 1 }, foe: E.foe.kind };
    return E.play(M[name], { ...o, ink: o.ink || (TIERS[name] && TIERS[name].ink), rate });
  }
  let lastRun = null;

  /* ---------- game ---------- */
  function start(mode) {
    A.unlock(); E.paused = false;
    G = { mode, prompts: mode === 'daily' ? dailySet() : practiceSet(), round: 0, hp: CFG.hp, rv: CFG.rivalHP, rvN: 0, score: 0, res: [], kos: 0 };
    shown = { hp: G.hp, rv: G.rv }; E.reset(foe(0).id); $('rvName').textContent = foe(0).name;
    app.classList.remove('home', 'lab'); bars(); $('score').textContent = '0'; round();
  }
  let timer = 0, tEnd = 0, lastTick = 0;
  function round() {
    const p = G.prompts[G.round]; G.strikes = 0; G.locked = false; G.tried = new Set();
    $('meta').innerHTML = `Round ${G.round + 1} of ${CFG.rounds} <em>· ${p.src || p.cat}</em>`; $('q').textContent = p.q;
    document.querySelectorAll('#strikes i').forEach(i => i.classList.remove('x')); $('note').textContent = ''; $('ans').value = '';
    pips(); view('vRound'); setTimeout(() => $('ans').focus({ preventScroll: true }), 60);
    tEnd = performance.now() + CFG.time * 1000; lastTick = 0; cancelAnimationFrame(timer); fuse();
  }
  function fuse() {
    const left = (tEnd - performance.now()) / 1000, f = Math.max(0, left / CFG.time), el = $('fuse');
    el.style.setProperty('--f', f); el.style.setProperty('--ember', f < 1 ? 1 : 0); el.classList.toggle('low', left < 6);
    if (left < 6 && Math.ceil(left) !== lastTick) { lastTick = Math.ceil(left); if (left > 0) A.play('tick', left < 3); }
    if (left <= 0) return resolve(null, 'time');
    timer = requestAnimationFrame(fuse);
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
    E.pose(E.foe, 'roar', .08, 'snap'); setTimeout(() => E.pose(E.foe, 'idle', .3, 'io'), 420);
    if (!left) resolve(null, 'strikes');
  }

  async function resolve(ans, why) {
    if (G.locked) return; G.locked = true; cancelAnimationFrame(timer); $('ans').blur();
    const p = G.prompts[G.round], tier = ans ? dynTier(p, ans) : null, out = outcome(tier, G.rv), T = tier && TIERS[tier];
    G.res[G.round] = { tier, name: ans ? ans.name : null };
    // the seal
    const seal = $('seal'), rv = $('rv'); seal.className = 'seal' + (tier ? ' ' + tier : ' miss'); seal.style.setProperty('--c', tier ? T.ink : 'var(--ink)'); seal.textContent = tier || '✕';
    rv.style.setProperty('--c', tier ? T.ink : 'var(--ink2)');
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
      G.kos++; await run('ko'); G.rvN++; G.rv = CFG.rivalHP; E.setFoe(foe(G.rvN).id); $('rvName').textContent = foe(G.rvN).name;
      shown.rv = G.rv; bars(); await run('enter');
    }
    if (big) cine(false);
    if (G.hp <= 0) { E.pose(E.hero, 'down', .3); E.emit('title', { text: 'Defeated' }); await wait(1200); }
    G.round++;
    const done = G.round >= CFG.rounds || G.hp <= 0;
    const b = $('bNext'); b.innerHTML = (done ? 'Results' : 'Next') + ' <kbd>↵</kbd>'; b.style.visibility = 'visible'; b.focus({ preventScroll: true });
    b.onclick = () => done ? results() : round();
  }

  function results() {
    const r = rankOf(G.score); $('rank').textContent = r.name; $('resSub').textContent = `${G.score} points · ${G.kos} K.O.${G.kos === 1 ? '' : 's'}`;
    $('seals').innerHTML = G.res.map((x, i) => `<i class="${x.tier ? '' : 'x'}" style="--c:${x.tier ? TIERS[x.tier].ink : 'transparent'};animation-delay:${i * .07}s">${x.tier || '✕'}</i>`).join('');
    view('vRes'); $('shareNote').textContent = ''; E.pose(E.hero, G.hp > 0 ? 'tall' : 'down', .4, 'io');
  }
  $('bShare').onclick = () => {
    const sq = { S: '🟥', A: '🟨', B: '🟪', C: '🟩', D: '🟦', E: '⬜' }, t = `Final Form ${G.mode === 'daily' ? 'No. ' + (DAY + 1) : 'practice'} · ${rankOf(G.score).name} · ${G.score}\n${G.res.map(x => x.tier ? sq[x.tier] : '⬛').join('')}`;
    (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => $('shareNote').textContent = 'Copied.', () => $('shareNote').textContent = t);
  };
  $('bAgain').onclick = home;
  function home() { G = null; app.classList.add('home'); app.classList.remove('cine', 'lab'); view('vHome'); E.reset(E.foe.kind); }
  $('bDaily').onclick = () => start('daily'); $('bPractice').onclick = () => start('practice');
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && document.activeElement === $('bNext')) { e.preventDefault(); $('bNext').click(); } });

  /* ---------- lab ---------- */
  const foeKinds = FOES.map(f => f.id);
  $('labTiers').innerHTML = ORDER.map(k => `<button data-m="${k}" style="--c:${TIERS[k].ink}" class="t"><i></i><span><b>${TIERS[k].name}</b><small>${TIERS[k].move}</small></span></button>`).join('');
  $('labFoe').innerHTML = `<button data-a="foe">Rival attacks</button><button data-a="ko">K.O. + next rival</button>` + FOES.map(f => `<button data-f="${f.id}">${f.name}</button>`).join('');
  $('labSpeed').innerHTML = [1, .5, .25, .1].map(s => `<button data-s="${s}" class="${s === 1 ? 'on' : ''}">${s}×</button>`).join('');
  $('labOpt').innerHTML = `<button data-o="step" class="on">Poses on 15s</button><button data-o="snd" class="on">Sound</button><button data-o="rm" class="${E.reduce ? 'on' : ''}">Reduced motion</button><button data-o="ui">Show game panel</button>`;
  let busy = false;
  async function labPlay(name, extra = {}) {
    if (busy) return; busy = true; A.unlock(); E.paused = false; $('scrubT').textContent = 'live'; $('scrub').value = 0;
    E.reset(E.foe.kind); if (name === 'foe') extra.dmg = 20;
    if (name !== 'foe') callout(name);
    await run(name, { dmg: name === 'S' ? 200 : TIERS[name] ? TIERS[name].pts : 20, lab: true, ...extra });
    busy = false;
  }
  $('lab').addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.m) labPlay(b.dataset.m);
    else if (b.dataset.a === 'foe') labPlay('foe');
    else if (b.dataset.a === 'ko') { if (busy) return; busy = true; A.unlock(); E.paused = false; E.reset(E.foe.kind); await run('ko', { lab: true }); const nx = foeKinds[(foeKinds.indexOf(E.foe.kind) + 1) % 3]; E.setFoe(nx); await run('enter', { lab: true }); busy = false; }
    else if (b.dataset.f) { if (busy) return; busy = true; E.paused = false; E.reset(b.dataset.f); E.setFoe(b.dataset.f); await run('enter', { lab: true }); busy = false; }
    else if (b.dataset.s) { E.speed = +b.dataset.s; $('labSpeed').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); }
    else if (b.dataset.o === 'step') { E.step = E.step ? 0 : 1 / 15; b.classList.toggle('on', !!E.step); }
    else if (b.dataset.o === 'snd') { A.on = !A.on; b.classList.toggle('on', A.on); }
    else if (b.dataset.o === 'rm') { E.reduce = !E.reduce; b.classList.toggle('on', E.reduce); }
    else if (b.dataset.o === 'ui') { app.classList.toggle('cine'); reframe(); }
  });
  $('scrub').addEventListener('input', () => {
    if (!lastRun) return; const r = lastRun; E.freezeAt(M[r.name], 0, { ...r.o, foe: r.foe }); const d = E.lastDur || 1, t = +$('scrub').value * d;
    E.freezeAt(M[r.name], t, { ...r.o, foe: r.foe, ink: r.o.ink || (TIERS[r.name] && TIERS[r.name].ink), pre: r.name === 'enter' ? (en => en.setFoe(r.foe)) : null }); $('scrubT').textContent = `${r.name} @ ${t.toFixed(2)} s`;
  });
  setInterval(() => { $('fps').textContent = `${E.frameMs.toFixed(1)} ms/frame`; }, 500);
  function openLab() { G = null; app.classList.add('lab'); app.classList.remove('home', 'cine'); reframe(); }
  $('bLab').onclick = openLab; $('bLab2').onclick = () => app.classList.contains('lab') ? home() : openLab(); $('labX').onclick = home;
  addEventListener('keydown', e => { if (!app.classList.contains('lab')) return; const k = e.key.toUpperCase(); if (ORDER.includes(k)) labPlay(k); if (k === 'X') labPlay('foe'); });

  // deep links for checking a single frame: ?lab&move=S&t=3.7&foe=warden
  if (Q.has('lab')) { openLab(); const f = Q.get('foe'); if (f && foeKinds.includes(f)) { E.reset(f); } const mv = Q.get('move');
    if (mv && M[mv]) { lastRun = { name: mv, o: { dmg: mv === 'S' ? 200 : TIERS[mv] ? TIERS[mv].pts : 20, lab: true }, foe: E.foe.kind };
      if (Q.has('t')) E.freezeAt(M[mv], +Q.get('t'), { ...lastRun.o, foe: E.foe.kind, ink: TIERS[mv] && TIERS[mv].ink }); else labPlay(mv); } }
  // idle title screen: let the camera breathe
  bars();
})();
