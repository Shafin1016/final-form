/* Final Form cutscene: player. Resolves a frame from the exposure sheets, then draws it either as the motion-only
   block-out (locked camera, no effects, no sound) or the styled shot (the shrine arena, camera cuts, the Mythic negative,
   effects and synthesized sound). Effects run in a fixed-step sim from frame 0, so any frame renders identically. */
(function (root) {
  const RIG = root.FFRig, SC = root.FFScene, { GY, solve, freeClub, add, sub, mul, mix, unit, perp } = RIG;
  const W = 960, H = 540, FPS = SC.fps, N = SC.SHEET.len, RED = '#d23a2a', GOLD = '#d6a01e';
  // the game's two palettes (proto/engine.js PAL), copied so this page stays independent of the engine
  const PAL = {
    base: { paper: [234, 226, 209], ground: [222, 212, 193], ink: [20, 17, 14], back: [70, 63, 55], wash: [150, 138, 120], fleck: [60, 52, 44], bone: [226, 214, 190], shade: [50, 44, 38], mid: [118, 108, 94] },
    neg: { paper: [16, 12, 11], ground: [26, 18, 16], ink: [243, 234, 214], back: [160, 146, 128], wash: [90, 32, 24], fleck: [214, 164, 60], bone: [52, 40, 34], shade: [190, 176, 156], mid: [96, 44, 34] },
  };
  const css = (c, a = 1) => a >= 1 ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const mixC = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const at = (list, f) => { let v = list[0]; for (const e of list) if (e[0] <= f) v = e; return v; };
  const inStop = f => SC.SHEET.stop.some(([a, n]) => f >= a && f < a + n);
  const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

  /* ---------- the frame: which drawing each fighter holds ---------- */
  function frame(f) {
    const hk = at(SC.SHEET.hero, f)[1], ok = at(SC.SHEET.oni, f)[1];
    const hero = solve('hero', SC.HERO[hk]), oni = solve('oni', SC.ONI[ok]);
    const cf = SC.SHEET.club.filter(e => e[0] <= f).pop();
    return { f, hk, ok, hero, oni, club: oni.club || (cf && freeClub(cf[1])) };
  }
  // the authoring check: every key reachable (no foot stretched off its mark)
  function check() {
    const out = [];
    for (const [n, k] of Object.entries(SC.HERO)) { const J = solve('hero', k); if (J.warn.length) out.push(`hero.${n}: ${J.warn.join(', ')}`); }
    for (const [n, k] of Object.entries(SC.ONI)) { const J = solve('oni', k); if (J.warn.length) out.push(`oni.${n}: ${J.warn.join(', ')}`); }
    return out;
  }

  /* ---------- camera ---------- */
  const view = (c, cam, sh = [0, 0]) => { const z = 1.5 * cam[2]; c.setTransform(z, 0, 0, z, W / 2 - (cam[0] + sh[0]) * z, 302 - (cam[1] + sh[1]) * z); };
  const LOCK = [0, 480, 330, 1];
  const toScreen = (cam, p) => { const z = 1.5 * cam[3]; return [W / 2 + (p[0] - cam[1]) * z, 302 + (p[1] - cam[2]) * z]; };

  /* ---------- motion only ---------- */
  function drawMotion(c, f, o = {}) {
    const F = frame(f);
    c.setTransform(1, 0, 0, 1, 0, 0);
    if (!o.clear) { c.fillStyle = '#efefef'; c.fillRect(0, 0, W, H); } else c.clearRect(0, 0, W, H);
    view(c, LOCK.slice(1));
    if (!o.clear) { c.fillStyle = '#d6d6d6'; c.fillRect(-200, GY, 1400, 200); c.fillStyle = '#9a9a9a'; c.fillRect(-200, GY - .5, 1400, 1.5); }
    RIG.block(c, F.oni); if (!F.oni.club && F.club) RIG.blockClub(c, F.club); RIG.block(c, F.hero);
    return F;
  }

  /* ---------- styled: the sim that owns cloth, particles, stains and shake ---------- */
  function Sim() { this.reset(); }
  Sim.prototype.reset = function () {
    this.f = -1; this.t = 0; this.r = rng(11); this.parts = []; this.stains = []; this.cracks = []; this.trauma = 0; this.flash = 0; this.imp = null;
    this.eye = null; this.wound = false; this.num = -1; this.glint = 0; this.title = -1; this.smear = null; this.dim = 0;
    const F = frame(0), a = this.anchor(F.hero);
    this.scarf = [0, 1].map(i => Array.from({ length: 11 }, (_, j) => ({ x: a[0] - j * 6, y: a[1] + j * 1.5 + i * 2, px: a[0] - j * 6, py: a[1] + j * 1.5 + i * 2 })));
    const r = rng(5); this.flecks = Array.from({ length: 26 }, () => ({ x: r() * W * 1.4 - W * .2, y: r() * H, s: 1.4 + r() * 2.4, v: .4 + r(), r: r() * 6 }));
  };
  Sim.prototype.anchor = function (J) { return add(J.neck, add(mul(J.fwd, -3 * J.s), mul(J.tv, -2 * J.s))); };
  Sim.prototype.to = function (f) { if (f < this.f) this.reset(); while (this.f < f) this.step(this.f + 1); return this; };
  Sim.prototype.step = function (f) {
    this.f = f; const F = frame(f), stop = inStop(f) && !SC.SHEET.stop.some(([a]) => a === f);
    this.flash *= .35; this.imp = null; this.smear = null; if (this.glint > 0) this.glint--; if (this.star && --this.star.n < 0) this.star = null;
    for (const cue of SC.CUES) if (cue[0] === f) this.cue(cue[1], F, ...cue.slice(2));
    if (stop) { this.trauma *= .9; return; }
    const dt = 1 / FPS; this.t += dt; this.trauma *= .78;
    // cloth: verlet chains pinned at the hero's neck, pushed by a steady wind toward the back
    const a = this.anchor(F.hero);
    for (let sub = 0; sub < 4; sub++) for (const [ci, ch] of this.scarf.entries()) {
      const h = dt / 4, wind = -900 - 260 * Math.sin(this.t * 7 + ci * 2);
      ch[0].x = a[0]; ch[0].y = a[1] + ci * 2;
      for (let i = 1; i < ch.length; i++) { const p = ch[i], vx = (p.x - p.px) * .93, vy = (p.y - p.py) * .93; p.px = p.x; p.py = p.y; p.x += vx + wind * h * h * (i / ch.length); p.y += vy + (220 + 140 * Math.sin(this.t * 11 + i + ci)) * h * h; }
      for (let it = 0; it < 3; it++) for (let i = 1; i < ch.length; i++) { const p = ch[i - 1], q = ch[i], dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1, k = (d - 6.2) / d; if (i === 1) { q.x -= dx * k; q.y -= dy * k; } else { p.x += dx * k * .5; p.y += dy * k * .5; q.x -= dx * k * .5; q.y -= dy * k * .5; } }
    }
    for (const p of this.parts) {
      p.life -= dt / p.dur; p.vx *= Math.exp(-p.drag * dt); p.vy = p.vy * Math.exp(-p.drag * dt) + p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      if (p.kind === 'dust') p.r += p.grow * dt;
      if (p.y > GY && p.g > 0 && p.kind !== 'dust') { if (p.stain) this.stains.push({ x: p.x, r: p.r * (1 + this.r()), col: p.col, a: 1 }); if (p.kind === 'chunk') { p.y = GY; p.vy *= -.3; p.vx *= .5; if (Math.abs(p.vy) < 30) p.g = 0, p.vy = 0, p.vx = 0; } else p.life = 0; }
    }
    this.parts = this.parts.filter(p => p.life > 0);
  };
  Sim.prototype.burst = function (x, y, n, o) {
    const r = this.r;
    for (let i = 0; i < n; i++) { const a = (o.ang || 0) * Math.PI / 180 + (r() - .5) * (o.spread || 6.3), sp = (o.speed || 300) * (.35 + r() * .9);
      this.parts.push({ x: x + (r() - .5) * (o.jx || 6), y: y + (r() - .5) * (o.jy || 6), vx: Math.cos(a) * sp, vy: -Math.sin(a) * sp, r: (o.size || 3) * (.5 + r()), life: 1, dur: (o.dur || 1) * (.6 + r() * .6), g: o.g != null ? o.g : 1200, drag: o.drag || 1.5, col: o.col || null, kind: o.kind || 'drop', stain: !!o.stain, rot: r() * 6, vr: (r() - .5) * 18, grow: o.grow || 0 }); }
  };
  Sim.prototype.cue = function (name, F, ...a) {
    const S = this, hero = F.hero, oni = F.oni;
    const bladeAt = t => add(hero.sword.guard, mul(hero.sword.u, hero.sword.blade * t));
    ({
      stomp: () => { S.burst(a[0], GY - 2, 8, { kind: 'dust', ang: 90, spread: 2.6, speed: 80, g: -20, drag: 3, size: 4, grow: 14, dur: .6 }); S.trauma = Math.max(S.trauma, .32); },
      koiguchi: () => { S.glint = 2; },
      draw: () => { S.smear = { c: hero.hB, r0: 40, r1: 112, a0: -10, a1: 72, who: 'hero' }; },
      heavySwing: () => { S.smear = { c: oni.hF, r0: 60, r1: 128, a0: 60, a1: -4, who: 'oni' }; },
      clash: () => { const p = bladeAt(.62); S.burst(p[0], p[1], 18, { kind: 'spark', ang: 60, spread: 4, speed: 520, g: 900, size: 1.6, dur: .45, col: GOLD });
        S.burst(p[0], p[1], 6, { kind: 'spark', ang: 120, spread: 2, speed: 380, g: 900, size: 1.3, dur: .35, col: '#fff6dc' });
        S.star = { p, n: 2 }; S.trauma = .6; for (const x of [266, 334]) S.cracks.push({ x, w: 30, seed: x }); S.burst(300, GY - 2, 8, { kind: 'dust', ang: 90, spread: 3, speed: 100, g: -10, drag: 3, size: 4, grow: 14, dur: .45 }); },
      smash: () => { const x = 362; S.burst(x, GY - 3, 14, { kind: 'chunk', ang: 90, spread: 2.2, speed: 380, g: 1500, size: 2.6, dur: 1.2, drag: .8 });
        S.burst(x, GY - 2, 10, { kind: 'dust', ang: 90, spread: 3, speed: 130, g: -18, drag: 2.6, size: 5, grow: 18, dur: .4 }); S.cracks.push({ x, w: 64, seed: 7 }); S.trauma = .8; },
      awaken: () => { S.eye = '#ff4b36'; },
      cutSmear: () => { S.smear = { c: hero.hB, r0: 50, r1: 116, a0: 162, a1: 20, who: 'hero', red: true }; },
      impact: () => { S.imp = 'A'; S.trauma = 1;
        // the wound is where the blade actually is on the contact frame, kept in the Oni's torso space so it rides with him
        const fN = mul(perp(oni.tv), -oni.dir), loc = p => { const d = sub(p, oni.hip); return [(d[0] * oni.tv[0] + d[1] * oni.tv[1]) / oni.s, (d[0] * fN[0] + d[1] * fN[1]) / oni.s]; };
        S.wound = [loc(bladeAt(.72)), loc(add(bladeAt(1), mul(hero.sword.u, 10)))];
        const p = bladeAt(.86); S.burst(p[0], p[1], 34, { ang: -20, spread: 1.4, speed: 640, g: 900, size: 2.6, dur: 1.4, col: RED, stain: true });
        S.burst(p[0], p[1], 14, { ang: 160, spread: 1.6, speed: 300, g: 900, size: 2, dur: 1.2, stain: true }); },
      number: () => { S.num = F.f; },
      clubThud: () => { S.burst(486, GY - 2, 6, { kind: 'dust', ang: 90, spread: 3, speed: 70, g: -10, drag: 3, size: 5, grow: 18, dur: .7 }); },
      bodyfall: () => { for (let x = 470; x <= 620; x += 30) S.burst(x, GY - 2, 3, { kind: 'dust', ang: 90, spread: 2.8, speed: 120, g: -14, drag: 2.8, size: 5, grow: 20, dur: .55 });
        S.trauma = .85; S.flash = .22; for (let i = 0; i < 7; i++) S.stains.push({ x: 490 + i * 14 + S.r() * 10, r: 4 + S.r() * 6, col: RED, a: 1 }); },
      chiburi: () => { const p = bladeAt(.95); S.burst(p[0], p[1], 12, { ang: -50, spread: .5, speed: 420, g: 1400, size: 2, dur: 1.2, col: RED, stain: true }); },
      click: () => { S.glint = 3; S.eye = null; },
      title: () => { S.title = F.f; },
    })[name]?.();
    if (name === 'impact') S.impF = F.f;
  };

  /* ---------- styled draw ---------- */
  const sim = new Sim();
  const arenaE = { cam: { x: 480, y: 330 }, post: { neg: 0, sun: 0 }, basePal: PAL.base, negPal: PAL.neg, t: 0, flecks: null };
  function drawStyled(c, f) {
    const S = sim.to(f), F = frame(f), cam = at(SC.CAM, f), look = at(SC.LOOK, f), neg = look[1], pal = neg ? PAL.neg : PAL.base;
    const tr = S.trauma * S.trauma, r = rng(f * 13 + 1), sh = [(r() - .5) * 22 * tr, (r() - .5) * 16 * tr];
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1;
    const imp = S.impF != null && f - S.impF < 2 ? (f - S.impF === 0 ? 'A' : 'B') : null;
    if (imp) return impactFrame(c, F, cam, imp);
    arenaE.cam.x = cam[1]; arenaE.cam.y = cam[2]; arenaE.post.neg = neg; arenaE.post.sun = look[2]; arenaE.t = S.t; arenaE.flecks = S.flecks;
    view(c, cam.slice(1), sh);
    root.FFArena.back(c, arenaE, pal, css, mixC);
    // the vermilion sun, painted in a wedge per frame as the hero takes the stance (tints the world behind the fighters)
    if (look[2] > 0) { c.globalCompositeOperation = neg ? 'screen' : 'multiply'; c.globalAlpha = look[2]; c.fillStyle = RED; c.beginPath(); c.arc(390, 300, 150 * (.8 + .2 * look[2]), 0, Math.PI * 2); c.fill(); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; }
    // ground marks: cracks and ink stains
    c.strokeStyle = css(pal.ink); c.lineCap = 'round';
    for (const k of S.cracks) { const q = rng(k.seed); for (let i = 0; i < 5; i++) { let x = k.x + (q() - .5) * k.w * .4, y = GY; c.lineWidth = 1.6; c.beginPath(); c.moveTo(x, y); for (let j = 0; j < 3; j++) { x += (q() - .5) * k.w * .7; y += 2 + q() * 5; c.lineTo(x, y); } c.stroke(); } }
    for (const st of S.stains) { c.fillStyle = st.col || css(pal.ink); c.globalAlpha = .85; c.beginPath(); c.ellipse(st.x, GY + 3, st.r * 1.9, st.r * .45, 0, 0, Math.PI * 2); c.fill(); }
    c.globalAlpha = 1;
    // shadows
    for (const J of [F.oni, F.hero]) { c.fillStyle = css(pal.ink, .2); c.beginPath(); c.ellipse(J.hip[0], GY + 4, J.kind === 'oni' ? 44 : 26, 5, 0, 0, Math.PI * 2); c.fill(); }
    // smear frames: one drawing of the swept arc, on the frame of the fastest motion only
    if (S.smear) smearArc(c, F, S.smear, pal);
    if (!F.oni.club && F.club) RIG.clubInk(c, F.club, RIG.cols(pal, css));
    RIG.oniInk(c, F.oni, pal, css, {});
    if (S.wound) wound(c, F.oni, S.wound, 3.2);
    RIG.heroInk(c, F.hero, pal, css, { scarf: S.scarf[0].map(p => [p.x, p.y]), eye: S.eye, bladeEdge: S.eye ? RED : null });
    c.fillStyle = RED; RIG.ribbon(c, S.scarf[1].map(p => [p.x, p.y]), 5, 1);
    if (S.glint) glint(c, F.hero.mouth, S.glint);
    if (S.star) { glint(c, S.star.p, 6 + S.star.n * 4); c.globalAlpha = .9; glint(c, S.star.p, 3); c.globalAlpha = 1; }
    for (const p of S.parts) {
      c.globalAlpha = Math.min(1, p.life * 2); c.fillStyle = p.col || css(p.kind === 'dust' ? mixC(pal.paper, pal.ink, .28) : pal.ink);
      if (p.kind === 'dust') { c.globalAlpha = .3 * Math.min(1, p.life * 1.5); c.beginPath(); c.arc(p.x, p.y, p.r, 0, Math.PI * 2); c.fill(); }
      else if (p.kind === 'spark') { c.strokeStyle = p.col; c.lineWidth = p.r; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * .022, p.y - p.vy * .022); c.stroke(); }
      else if (p.kind === 'chunk') { c.save(); c.translate(p.x, p.y); c.rotate(p.rot); c.fillRect(-p.r, -p.r * .7, p.r * 2, p.r * 1.4); c.restore(); }
      else { const sp = Math.hypot(p.vx, p.vy); c.save(); c.translate(p.x, p.y); c.rotate(Math.atan2(p.vy, p.vx)); c.beginPath(); c.ellipse(0, 0, p.r * (1 + sp / 500), p.r * .8, 0, 0, Math.PI * 2); c.fill(); c.restore(); }
    }
    c.globalAlpha = 1;
    root.FFArena.front(c, arenaE, pal, css, mixC);
    c.setTransform(1, 0, 0, 1, 0, 0);
    if (S.flash > .02) { c.fillStyle = `rgba(255,250,238,${S.flash})`; c.fillRect(0, 0, W, H); }
    // letterbox for the Mythic, in from the first stomp to the title
    const lb = f >= 6 && f < 73 ? 34 : 0; if (lb) { c.fillStyle = '#0d0b09'; c.fillRect(0, 0, W, lb); c.fillRect(0, H - lb, W, lb); }
    if (S.num >= 0 && f - S.num < 34) damage(c, toScreen(cam, [512, GY - 150 - Math.min(f - S.num, 3) * 3]), f - S.num);
    if (S.title >= 0) title(c, f - S.title);
    return F;
  }
  function smearArc(c, F, sm, pal) {
    const J = sm.who === 'hero' ? F.hero : F.oni, dir = J.dir, R = Math.PI / 180, n = 18;
    c.fillStyle = sm.red ? 'rgba(210,58,42,.85)' : css(sm.who === 'oni' ? mixC(pal.paper, pal.ink, .5) : pal.bone, sm.who === 'oni' ? .55 : .8);
    c.beginPath();
    for (let i = 0; i <= n; i++) { const a = (sm.a0 + (sm.a1 - sm.a0) * i / n) * R; c.lineTo(sm.c[0] + dir * Math.cos(a) * sm.r1, sm.c[1] - Math.sin(a) * sm.r1); }
    for (let i = n; i >= 0; i--) { const a = (sm.a0 + (sm.a1 - sm.a0) * i / n) * R, rr = sm.r0 + (sm.r1 - sm.r0) * (1 - i / n) * .7; c.lineTo(sm.c[0] + dir * Math.cos(a) * rr, sm.c[1] - Math.sin(a) * rr); }
    c.closePath(); c.fill();
  }
  function wound(c, J, wd, w) {   // the cut, drawn from torso-space points so it stays on the body as the Oni falls
    const fN = mul(perp(J.tv), -J.dir), P = q => add(J.hip, add(mul(J.tv, q[0] * J.s), mul(fN, q[1] * J.s)));
    c.strokeStyle = RED; c.lineCap = 'round'; c.lineWidth = w * J.s; c.beginPath(); c.moveTo(...P(wd[0])); c.lineTo(...P(wd[1])); c.stroke();
  }
  function glint(c, p, k) { c.fillStyle = '#fff8e0'; c.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, rr = i % 2 ? 1.5 : 7 + k * 2; c.lineTo(p[0] + Math.cos(a) * rr, p[1] + Math.sin(a) * rr); } c.closePath(); c.fill(); }
  // impact frames: two flat graphic drawings at the moment of contact (A: negative, B: paper), blade and cut in red
  function impactFrame(c, F, cam, kind) {
    const bg = kind === 'A' ? '#0d0b09' : '#f4ecdc', fg = kind === 'A' ? '#f4ecdc' : '#0d0b09';
    c.fillStyle = bg; c.fillRect(0, 0, W, H); view(c, cam.slice(1));
    c.fillStyle = fg; c.fillRect(-300, GY, 1600, 3);
    if (!F.oni.club && F.club) RIG.clubInk(c, F.club, RIG.cols(PAL.base, css, fg));
    RIG.oniInk(c, F.oni, PAL.base, css, { over: fg }); RIG.heroInk(c, F.hero, PAL.base, css, { over: fg });
    const sw = F.hero.sword; c.strokeStyle = RED; c.lineWidth = 3.4; c.lineCap = 'round'; c.beginPath(); c.moveTo(...sw.guard); c.lineTo(...add(sw.guard, mul(sw.u, sw.blade))); c.stroke();
    if (sim.wound) wound(c, F.oni, sim.wound, kind === 'A' ? 4.5 : 3.2);
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#0d0b09'; c.fillRect(0, 0, W, 34); c.fillRect(0, H - 34, W, 34);
    return F;
  }
  function damage(c, p, k) {
    const sc = k === 0 ? 1.35 : k === 1 ? 1.12 : 1, a = k > 26 ? 1 - (k - 26) / 8 : 1;
    c.save(); c.globalAlpha = a; c.translate(p[0], p[1]); c.scale(sc, sc); c.font = '52px "Dela Gothic One", system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineJoin = 'round'; c.lineWidth = 9; c.strokeStyle = '#0d0b09'; c.strokeText('200', 0, 0); c.fillStyle = '#f2c14e'; c.fillText('200', 0, 0); c.restore();
  }
  function title(c, k) {
    const sc = k === 0 ? 1.5 : k === 1 ? 1.15 : 1; c.save(); c.translate(W / 2, 78); c.scale(sc, sc);
    c.font = '34px "Dela Gothic One", system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const w = c.measureText('FINAL FORM').width + 40; c.fillStyle = RED; c.fillRect(-w / 2, -26, w, 52); c.fillStyle = '#f4ecdc'; c.fillText('FINAL FORM', 0, 2); c.restore();
  }

  /* ---------- fighters only, transparent, locked camera: reusable frames for browser playback ---------- */
  function drawFighters(c, f) {
    const S = sim.to(f), F = frame(f); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, H); view(c, LOCK.slice(1));
    if (!F.oni.club && F.club) RIG.clubInk(c, F.club, RIG.cols(PAL.base, css));
    RIG.oniInk(c, F.oni, PAL.base, css, {}); if (S.wound) wound(c, F.oni, S.wound, 3.2);
    RIG.heroInk(c, F.hero, PAL.base, css, { scarf: S.scarf[0].map(p => [p.x, p.y]), eye: S.eye });
    c.fillStyle = RED; RIG.ribbon(c, S.scarf[1].map(p => [p.x, p.y]), 5, 1);
    return F;
  }

  /* ---------- pose board: every drawing in the sheets, numbered, as flat silhouettes ---------- */
  function board(c, opt = {}) {
    const starts = [...new Set([...SC.SHEET.hero, ...SC.SHEET.oni, ...SC.SHEET.club].map(e => e[0]))].sort((a, b) => a - b);
    const cols = opt.cols || 6, tw = 320, th = 180, rows = Math.ceil(starts.length / cols);
    c.canvas.width = cols * tw; c.canvas.height = rows * th; c.fillStyle = '#fff'; c.fillRect(0, 0, c.canvas.width, c.canvas.height);
    starts.forEach((f, i) => {
      const F = frame(f), x = (i % cols) * tw, y = Math.floor(i / cols) * th, next = starts[i + 1] ?? N;
      c.save(); c.beginPath(); c.rect(x, y, tw, th); c.clip();
      const z = tw / 640; c.setTransform(z, 0, 0, z, x + tw / 2 - 450 * z, y + th * .62 - 380 * z);
      c.fillStyle = '#e6e6e6'; c.fillRect(100, GY, 760, 60);
      RIG.block(c, F.oni, { over: '#222' }); if (!F.oni.club && F.club) RIG.blockClub(c, F.club, '#222'); RIG.block(c, F.hero, { over: '#7a1f16' });
      c.restore(); c.setTransform(1, 0, 0, 1, 0, 0);
      c.fillStyle = '#000'; c.font = '600 13px system-ui'; c.fillText(`f${f} · ${next - f}f   ${F.hk} / ${F.ok}`, x + 8, y + 18);
      if (F.hero.warn.length || F.oni.warn.length) { c.fillStyle = '#c00'; c.fillText([...F.hero.warn.map(w => 'H ' + w), ...F.oni.warn.map(w => 'O ' + w)].join('; '), x + 8, y + th - 10); }
      c.strokeStyle = '#ccc'; c.strokeRect(x + .5, y + .5, tw - 1, th - 1);
    });
  }

  /* ---------- sound: synthesized cues, rendered live or offline into the same mix ---------- */
  function mixer(ac) {
    const nb = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = nb.getChannelData(0), r = rng(3); for (let i = 0; i < d.length; i++) d[i] = r() * 2 - 1;
    const comp = ac.createDynamicsCompressor(); comp.threshold.value = -12; comp.ratio.value = 4; comp.connect(ac.destination);
    const master = ac.createGain(); master.gain.value = .5; master.connect(comp);
    const verb = ac.createConvolver(), L = ac.sampleRate * 2.4, ir = ac.createBuffer(2, L, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const x = ir.getChannelData(ch); for (let i = 0; i < L; i++) x[i] = (r() * 2 - 1) * Math.pow(1 - i / L, 3); }
    verb.buffer = ir; const vg = ac.createGain(); vg.gain.value = .3; verb.connect(vg); vg.connect(master);
    const out = wet => { const g = ac.createGain(); g.connect(master); if (wet) { const s = ac.createGain(); s.gain.value = wet; g.connect(s); s.connect(verb); } return g; };
    const env = (g, t, a, p, dd) => { g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(p, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + dd); };
    const noise = (t, dur, type, f0, f1, q, p, wet, a = .006) => { const s = ac.createBufferSource(); s.buffer = nb; const fl = ac.createBiquadFilter(); fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(f1, t + dur); const g = out(wet); env(g, t, a, p, dur); s.connect(fl); fl.connect(g); s.start(t, r()); s.stop(t + a + dur + .05); };
    const tone = (t, type, f0, f1, dur, p, wet, a = .004) => { const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur); const g = out(wet); env(g, t, a, p, dur); o.connect(g); o.start(t); o.stop(t + a + dur + .05); };
    const S = {
      bed: (t, dur) => noise(t, dur, 'bandpass', 380, 260, .6, .05, .2, .4),
      stomp: t => { tone(t, 'sine', 70, 34, .35, .9, .2); noise(t, .12, 'lowpass', 900, 200, .7, .5); },
      koiguchi: t => { tone(t, 'square', 3200, 3000, .02, .05, .3); noise(t, .03, 'highpass', 5000, 4000, .7, .12); },
      growl: t => { tone(t, 'sawtooth', 62, 48, .7, .14, .3, .08); noise(t, .7, 'bandpass', 300, 180, 4, .18, .2, .08); },
      draw: t => { noise(t, .28, 'bandpass', 6500, 3500, 6, .28, .4); tone(t, 'sine', 2600, 3100, .3, .04, .5); },
      heavySwing: t => noise(t, .2, 'bandpass', 220, 900, 1.2, .55),
      clash: t => { for (const [f, g] of [[1320, .22], [2110, .14], [3010, .1], [4220, .06]]) tone(t, 'sine', f, f * .99, .9, g, .6, .002); noise(t, .06, 'highpass', 6000, 3000, .8, .5, .3); tone(t, 'sine', 110, 50, .3, .8); },
      smash: t => { tone(t, 'sine', 60, 26, 1.1, 1, .4); noise(t, .5, 'lowpass', 2400, 120, .6, .8, .4); noise(t + .05, .4, 'bandpass', 900, 400, 1, .2); },
      awaken: t => { for (let i = 0; i < 5; i++) tone(t + i * .05, 'sine', 880 * Math.pow(2, i * 5 / 12), 880 * Math.pow(2, i * 5 / 12), .5, .045, .7); noise(t, .9, 'bandpass', 200, 3800, 3, .12, .4, .3); },
      inhale: t => noise(t, .14, 'bandpass', 1800, 3200, 2, .14),
      cutSmear: t => { noise(t, .12, 'highpass', 7000, 2500, .8, .45, .3); },
      impact: t => { tone(t, 'sine', 64, 22, 1.6, 1, .5); noise(t, 1.2, 'lowpass', 4000, 80, .5, .8, .6); tone(t, 'square', 2400, 300, .03, .15); tone(t + .002, 'sawtooth', 2900, 1200, .12, .06, .5); },
      number: t => tone(t, 'triangle', 660, 660, .25, .06, .5),
      clubThud: t => { tone(t, 'sine', 120, 60, .2, .5); noise(t, .05, 'bandpass', 1500, 700, 1, .25); },
      bodyfall: t => { tone(t, 'sine', 52, 24, 1.2, 1, .4); noise(t, .6, 'lowpass', 1600, 90, .6, .75, .4); },
      chiburi: t => noise(t, .1, 'bandpass', 4000, 1400, 2, .3),
      click: t => { tone(t, 'square', 2600, 2500, .025, .12, .5); tone(t, 'sine', 4200, 4200, .4, .05, .7, .002); noise(t, .02, 'highpass', 6000, 5000, .7, .3); },
      title: t => { tone(t, 'sine', 98, 49, .5, .9, .3); for (const [i, n] of [0, 7, 12, 16].entries()) tone(t + .06 + i * .05, 'triangle', 220 * Math.pow(2, n / 12), 220 * Math.pow(2, n / 12), 1.1, .07, .6); },
    };
    return { S, schedule(t0, rate = 1, from = 0) { if (from === 0) S.bed(t0, N / FPS / rate); for (const [f, n] of SC.CUES) if (f >= from && S[n]) S[n](t0 + (f - from) / FPS / rate); } };
  }
  async function renderAudio() {
    const sr = 44100, dur = N / FPS + .6, ac = new OfflineAudioContext(2, Math.ceil(sr * dur), sr);
    mixer(ac).schedule(0); const buf = await ac.startRendering();
    // 16-bit PCM WAV
    const n = buf.length, out = new DataView(new ArrayBuffer(44 + n * 4)), str = (o, s) => [...s].forEach((ch, i) => out.setUint8(o + i, ch.charCodeAt(0)));
    str(0, 'RIFF'); out.setUint32(4, 36 + n * 4, true); str(8, 'WAVEfmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 2, true);
    out.setUint32(24, sr, true); out.setUint32(28, sr * 4, true); out.setUint16(32, 4, true); out.setUint16(34, 16, true); str(36, 'data'); out.setUint32(40, n * 4, true);
    const L = buf.getChannelData(0), Rr = buf.getChannelData(1); for (let i = 0; i < n; i++) { out.setInt16(44 + i * 4, Math.max(-1, Math.min(1, L[i])) * 32767, true); out.setInt16(46 + i * 4, Math.max(-1, Math.min(1, Rr[i])) * 32767, true); }
    let s = ''; const u8 = new Uint8Array(out.buffer); for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode(...u8.subarray(i, i + 32768)); return btoa(s);
  }

  root.FFCut = { W, H, N, FPS, frame, check, drawMotion, drawStyled, drawFighters, board, mixer, renderAudio, timing: () => {
    // per-frame record of which authored drawing is on screen (for reuse with the transparent frames)
    return Array.from({ length: N }, (_, f) => { const F = frame(f); return { f, hero: F.hk, oni: F.ok, stop: inStop(f) }; }); } };
})(window);
