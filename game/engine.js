/* Final Form — ink combat engine.
   One canvas, one loop. A scene is two rigged ink figures, particles and brush effects, filmed by a camera with
   shake, zoom and hit-stop, then post-processed (impact-frame inversion, screen split, flash, letterbox, grain).
   Moves are timelines of events (moves.js). Everything random is seeded, so any frame can be replayed exactly. */
(function (root) {
  const W = 960, H = 540, GY = 440, CY = 330, R = Math.PI / 180;   // CY: resting camera height, ground sits low in frame
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
  const EASE = {
    lin: t => t, out: t => 1 - (1 - t) ** 3, in: t => t * t * t, io: t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2,
    snap: t => 1 - (1 - t) ** 5, back: t => { const c = 1.7; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; },
  };
  const REDUCE = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } })();

  /* ---------- palettes: the world is paper and ink; Mythic flips it to a negative ---------- */
  const PAL = {
    base: { paper: [234, 226, 209], ground: [222, 212, 193], ink: [20, 17, 14], back: [70, 63, 55], wash: [150, 138, 120], fleck: [60, 52, 44], bone: [226, 214, 190], shade: [50, 44, 38], mid: [118, 108, 94] },
    neg: { paper: [16, 12, 11], ground: [26, 18, 16], ink: [243, 234, 214], back: [160, 146, 128], wash: [90, 32, 24], fleck: [214, 164, 60], bone: [52, 40, 34], shade: [190, 176, 156], mid: [96, 44, 34] },
  };
  const mixC = (a, b, t) => a.map((v, i) => Math.round(lerp(v, b[i], t)));
  const css = (c, a = 1) => a >= 1 ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));

  /* ---------- rigs ---------- */
  // angles in degrees; limbs: 0 = straight down, + = toward facing. elbows/knees are relative to the upper segment.
  const P = (lean, head, aF, eF, aB, eB, lF, kF, lB, kB, air = 0) => ({ lean, head, aF, eF, aB, eB, lF, kF, lB, kB, air });
  const POSE = {
    hero: {
      idle: P(8, -4, 28, 105, 12, 110, 22, -22, -24, -12),
      guard: P(4, -6, 35, 120, 20, 125, 18, -28, -26, -18),
      wind: P(-8, -8, -25, 135, 35, 95, 28, -38, -32, -22),
      punch: P(24, 4, 88, 2, -35, 100, 44, -12, -48, -4),
      follow: P(18, 2, 80, 20, -25, 100, 38, -18, -42, -8),
      chamber: P(-12, -6, 40, 90, -25, 70, 72, -125, -4, -6),
      kick: P(-34, -12, -40, 60, -70, 40, 118, -4, 4, -4),
      dash: P(42, 10, -70, 25, -82, 25, 78, -70, -52, -38),
      draw: P(18, 0, 48, 40, 22, 70, 52, -72, -44, -34),
      cut: P(32, 6, 122, 12, -55, 35, 62, -74, -64, -10),
      sweepA: P(-6, -6, -60, 40, 30, 90, 30, -30, -30, -15),
      sweepB: P(22, 4, 140, 10, -30, 60, 40, -20, -45, -8),
      crouch: P(28, 8, -55, 30, -65, 30, 60, -118, -34, -95),
      air: P(-12, -10, 165, 8, 150, 15, 72, -120, 42, -120, 1),
      dive: P(42, 10, 104, 0, 85, 0, 22, -40, -22, -50, 1),
      land: P(38, 14, 64, 0, -44, 30, 64, -118, -62, -62),
      hurt: P(-22, -18, -25, 45, -45, 55, 16, -42, -28, -12),
      down: P(34, 24, 30, 30, -20, 40, 78, -96, -14, -118),
      rise: P(-10, -22, 125, 15, 115, 15, 16, -6, -16, -4),
      tall: P(2, -4, 6, 12, -6, 14, 9, -2, -9, -2),
      hop: P(-20, -14, 150, 40, 140, 40, 80, -130, 60, -130, 1),
      sheath: P(6, 4, 40, 60, 30, 95, 20, -20, -24, -12),
      win: P(-2, -10, 20, 150, -10, 20, 14, -4, -16, -4),
      brace: P(-4, -2, 40, 125, 25, 130, 30, -40, -34, -24),
    },
    oni: {
      idle: P(14, 4, 30, 40, 16, 30, 20, -20, -20, -14),
      wind: P(-16, -14, 176, 12, 160, 20, 26, -36, -22, -20),
      strike: P(36, 10, 72, 4, 60, 6, 46, -52, -36, -10),
      hurt: P(-26, -22, -12, 60, -32, 60, 12, -30, -26, -10),
      kneel: P(36, 26, 22, 10, 10, 10, 80, -92, -10, -120),
      land: P(30, 12, 50, 20, 30, 20, 62, -110, -50, -70),
      roar: P(-14, -26, 120, 40, 110, 40, 26, -16, -26, -10),
      stalk: P(24, 10, 46, 30, 26, 30, 32, -34, -28, -20),
      hurtBig: P(-34, -30, -40, 70, -50, 70, 34, -70, -30, -14),
      step: P(18, 6, 36, 34, 20, 30, 46, -40, -34, -10),
      breathe: P(10, 0, 30, 44, 16, 32, 20, -20, -20, -14),
    },
  };
  const DIMS = {
    hero: { s: 1.12, torso: 38, neck: 5, head: 10.5, ua: 21, fa: 20, th: 26, sh: 27 },
    oni: { s: 1.36, torso: 40, neck: 3, head: 14, ua: 24, fa: 22, th: 21, sh: 22 },
  };
  const blend = (a, b, t) => { const o = {}; for (const k in a) o[k] = lerp(a[k], b[k], t); return o; };

  function makeActor(kind, x, dir) {
    const a = { kind, x, y: 0, dir, dims: DIMS[kind], alpha: 1, flash: 0, flashCol: '#fff', blade: 0, bladeCol: null, aura: 0, eye: null, jit: 0, show: 1, rise: 1, scarves: 1,
      cur: { ...POSE[kind].idle }, from: { ...POSE[kind].idle }, to: { ...POSE[kind].idle }, p0: 0, pd: 0, pe: EASE.out, name: 'idle' };
    const chain = n => Array.from({ length: n }, () => ({ x, y: GY - 120, px: x, py: GY - 120 }));
    if (kind === 'hero') { a.scarf = [0, 1, 2].map(() => chain(12)); a.tail = chain(7); }
    a.rot = 0;
    return a;
  }

  /* forward kinematics: joint positions in world space */
  function fk(a, pose) {
    const d = a.dims, s = d.s, dir = a.dir, p = pose;
    const v = (ang, len) => [Math.sin(ang * R) * dir * len * s, Math.cos(ang * R) * len * s];
    const add = (o, q) => [o[0] + q[0], o[1] + q[1]];
    const hip = [0, 0], tv = [Math.sin(p.lean * R) * dir, -Math.cos(p.lean * R)];
    const chest = [tv[0] * d.torso * s, tv[1] * d.torso * s], sh = [chest[0] - tv[0] * 4 * s, chest[1] - tv[1] * 4 * s];
    const hv = [Math.sin((p.lean + p.head) * R) * dir, -Math.cos((p.lean + p.head) * R)];
    const neck = [chest[0] + tv[0] * d.neck * s, chest[1] + tv[1] * d.neck * s], head = [neck[0] + hv[0] * d.head * s, neck[1] + hv[1] * d.head * s];
    const eF = add(sh, v(p.aF, d.ua)), hF = add(eF, v(p.aF + p.eF, d.fa)), eB = add(sh, v(p.aB, d.ua)), hB = add(eB, v(p.aB + p.eB, d.fa));
    const kF = add(hip, v(p.lF, d.th)), fF = add(kF, v(p.lF + p.kF, d.sh)), kB = add(hip, v(p.lB, d.th)), fB = add(kB, v(p.lB + p.kB, d.sh));
    const stand = (d.th + d.sh) * s * .97;
    let gy = a.kind === 'hollow' ? stand * .9 : Math.max(fF[1], fB[1]);
    gy = lerp(gy, stand, p.air || 0);
    const ox = a.x + (a.jit ? (Math.random() - .5) * a.jit : 0), oy = GY - gy + a.y;
    const J = { hip, chest, sh, neck, head, eF, hF, eB, hB, kF, fF, kB, fB, hv, tv };
    const ca = Math.cos(a.rot * R), sa = Math.sin(a.rot * R), lift = a.rot ? stand * .45 : 0;   // flips turn about the body's middle
    for (const k in J) { let [x, y] = J[k]; if (a.rot) { if (k === 'hv' || k === 'tv') { J[k] = [x * ca - y * sa, x * sa + y * ca]; continue; } y += lift; [x, y] = [x * ca - y * sa, x * sa + y * ca]; y -= lift; }
      if (k !== 'hv' && k !== 'tv') J[k] = [x + ox, y + oy]; else J[k] = [x, y]; }
    return J;
  }

  /* ---------- brush primitives ---------- */
  function seg(c, a, b, w1, w2) {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
    c.beginPath(); c.moveTo(a[0] + nx * w1 / 2, a[1] + ny * w1 / 2); c.lineTo(b[0] + nx * w2 / 2, b[1] + ny * w2 / 2);
    c.arc(b[0], b[1], w2 / 2, Math.atan2(ny, nx), Math.atan2(ny, nx) + Math.PI, true);
    c.lineTo(a[0] - nx * w1 / 2, a[1] - ny * w1 / 2); c.arc(a[0], a[1], w1 / 2, Math.atan2(-ny, -nx), Math.atan2(-ny, -nx) + Math.PI, true); c.fill();
  }
  // tapered ribbon through points, width w0 -> w1
  function ribbon(c, pts, w0, w1) {
    if (pts.length < 2) return; const L = [], Rr = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[Math.min(i + 1, pts.length - 1)], o = pts[Math.max(i - 1, 0)], dx = q.x - o.x, dy = q.y - o.y, l = Math.hypot(dx, dy) || 1, w = lerp(w0, w1, i / (pts.length - 1)) / 2;
      L.push([p.x - dy / l * w, p.y + dx / l * w]); Rr.push([p.x + dy / l * w, p.y - dx / l * w]);
    }
    c.beginPath(); c.moveTo(L[0][0], L[0][1]); for (const p of L) c.lineTo(p[0], p[1]); for (let i = Rr.length - 1; i >= 0; i--) c.lineTo(Rr[i][0], Rr[i][1]); c.closePath(); c.fill();
  }
  // brushed arc: a ring stroke whose width swells and thins, drawn up to progress pr
  function brushArc(c, x, y, r, a0, sweep, pr, w, ry = 1) {
    const n = 48, pts = [];
    for (let i = 0; i <= n * pr; i++) { const t = i / n, a = a0 + sweep * t; pts.push({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r * ry, w: w * Math.sin(Math.PI * clamp(t * 1.1)) ** .6 + 1 }); }
    if (pts.length < 2) return;
    for (let i = 1; i < pts.length; i++) { c.lineWidth = pts[i].w; c.beginPath(); c.moveTo(pts[i - 1].x, pts[i - 1].y); c.lineTo(pts[i].x, pts[i].y); c.stroke(); }
  }

  /* ---------- the engine ---------- */
  function Engine(canvas) {
    const E = this; E.cv = canvas; E.ctx = canvas.getContext('2d');
    E.buf = document.createElement('canvas'); E.bx = E.buf.getContext('2d');
    E.basePal = PAL.base; E.negPal = PAL.neg; E.speed = 1; E.step = 1 / 15; E.view = { top: 0, bot: 0, r: 0 }; E.reduce = REDUCE; E.listeners = {}; E.frameMs = 0;
    E.seed = 7; E.rand = mulberry(7);
    E.reset(); E.makeGrain(); E.resize();
    let last = performance.now();
    const loop = now => {
      const real = Math.min(.05, (now - last) / 1000); last = now; const t0 = performance.now();
      if (!E.paused) E.update(real * E.speed * (E.playRate || 1)); E.shakeT += real;
      E.render(); E.frameMs = lerp(E.frameMs, performance.now() - t0, .1);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    addEventListener('resize', () => E.resize());
  }
  function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const EP = Engine.prototype;
  EP.on = function (ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); };
  EP.emit = function (ev, d) { (this.listeners[ev] || []).forEach(f => f(d)); };
  EP.resize = function () {
    const r = this.cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    this.cv.width = this.buf.width = Math.max(2, Math.round(r.width * dpr)); this.cv.height = this.buf.height = Math.max(2, Math.round(r.height * dpr));
    this.vig = null;
  };
  EP.reset = function (foeKind) {
    const E = this; foeKind = foeKind || (E.foe && E.foe.kind) || 'oni';
    E.t = 0; E.hitstop = 0; E.paused = false; E.tl = null; E.tweens = []; E.fx = []; E.parts = []; E.stains = [];
    E.cam = { x: W / 2, y: CY, z: 1, r: 0, trauma: 0, kick: 0 }; E.shakeT = 0;
    E.post = { inv: 0, flash: 0, flashCol: [255, 250, 240], lb: 0, neg: 0, split: 0, splitY: 0, splitA: 0, dim: 0, lines: 0, linesMode: 'radial', lx: W / 2, ly: H / 2, linesCol: null, sun: 0, sunCol: '#e5382b', sunPr: 0, tint: 0, tintCol: [0, 0, 0] };
    E.hero = makeActor('hero', 300, 1); E.foe = makeActor(foeKind, 668, -1);
    E.flecks = Array.from({ length: 26 }, (_, i) => ({ x: Math.random() * W * 1.4 - W * .2, y: Math.random() * H, s: 1.4 + Math.random() * 2.4, v: .4 + Math.random(), r: Math.random() * 6 }));
  };
  EP.setFoe = function (kind) { this.foe = makeActor(kind, 668, -1); this.foe.show = 0; };
  EP.makeGrain = function () {
    const g = document.createElement('canvas'); g.width = g.height = 192; const x = g.getContext('2d'), im = x.createImageData(192, 192);
    for (let i = 0; i < im.data.length; i += 4) { const v = 128 + (Math.random() - .5) * 90; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; }
    x.putImageData(im, 0, 0); this.grain = g;
  };
  /* ---------- timeline ---------- */
  EP.play = function (script, opts = {}) {
    const E = this; E.seed = opts.seed || 7; E.rand = mulberry(E.seed);
    return new Promise(res => {
      const ev = [], api = { at: (t, fn) => ev.push({ t, fn }), end: t => api.dur = t, dur: 0 };
      script(E, api, opts); ev.sort((a, b) => a.t - b.t);
      E.playRate = opts.rate || 1;
      E.lastDur = api.dur || 0;
      E.tl = { t: 0, ev, i: 0, dur: api.dur || (ev.length ? ev[ev.length - 1].t + .3 : 0), res: () => { E.playRate = 1; res(); } };
    });
  };
  // replay a script from the top to time t with fixed steps, then hold (the lab's freeze/scrub)
  EP.freezeAt = function (script, t, opts = {}) {
    this.reset(opts.foe); this.paused = false; this.silent = true; if (opts.pre) opts.pre(this); this.play(script, { ...opts, rate: 1 });
    // step until the timeline itself reaches t (hit-stops don't eat into it), capped in case it ends first
    for (let n = 0; this.tl && this.tl.t < t && n < 2000; n++) this.update(1 / 60);
    this.silent = false; this.paused = true;
  };
  EP.tween = function (o, to, dur, ease = 'out', delay = 0) {
    const from = {}; for (const k in to) from[k] = o[k];
    this.tweens.push({ o, from, to, dur: Math.max(.0001, dur), t: -delay, e: EASE[ease] || ease, started: false });
  };
  EP.pose = function (a, name, dur = .12, ease = 'out') {
    const tgt = POSE[a.kind][name] || POSE[a.kind].idle;
    a.from = { ...a.cur }; a.to = { ...tgt }; a.p0 = this.t; a.pd = Math.max(.0001, dur); a.pe = EASE[ease] || EASE.out; a.name = name;
  };
  EP.stop = function (s) { this.hitstop = Math.max(this.hitstop, this.reduce ? s * .5 : s); };
  EP.shake = function (v) { if (!this.reduce) this.cam.trauma = clamp(this.cam.trauma + v); if (!this.reduce) this.cam.kick += v * .06; };
  EP.invert = function (s) { this.post.inv = this.reduce ? 0 : Math.max(this.post.inv, s); if (this.reduce) this.post.flash = Math.max(this.post.flash, .35); };
  EP.flash = function (a = .8, col) { this.post.flash = this.reduce ? a * .4 : a; if (col) this.post.flashCol = col; else this.post.flashCol = [255, 250, 240]; };
  EP.sfx = function (n, ...a) { if (!this.silent) root.FFAudio && root.FFAudio.play(n, ...a); };

  /* ---------- effects ---------- */
  // ink droplets: fly, fall, and leave a stain where they land
  EP.splash = function (x, y, n, o = {}) {
    const E = this, r = E.rand;
    for (let i = 0; i < n; i++) {
      const a = (o.ang != null ? o.ang : -90) * R + (r() - .5) * (o.spread || 2.4), sp = (o.speed || 420) * (.35 + r() * .9);
      E.parts.push({ x: x + (r() - .5) * 8, y: y + (r() - .5) * 8, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: (o.size || 3.2) * (.4 + r() * 1.1), life: 1.4 + r() * .6, col: o.col || null, g: o.g != null ? o.g : 1300, drag: o.drag || 1.6, stain: o.stain !== false, kind: o.kind || 'drop', rot: r() * 6, vr: (r() - .5) * 14 });
    }
  };
  EP.fxAdd = function (f) { f.t = 0; this.fx.push(f); return f; };
  EP.smear = function (x, y, r, a0, sweep, w, col, life = .22, ry = 1) { return this.fxAdd({ type: 'arc', x, y, r, a0, sweep, w, col, life, ry }); };
  EP.slash = function (x1, y1, x2, y2, w, col, o = {}) { return this.fxAdd({ type: 'slash', x1, y1, x2, y2, w, col, life: o.life || .5, draw: o.draw || .06, delay: o.delay || 0 }); };
  EP.ring = function (x, y, r1, col, o = {}) { return this.fxAdd({ type: 'ring', x, y, r0: o.r0 || 8, r1, col, w: o.w || 10, life: o.life || .45, ry: o.ry != null ? o.ry : .28 }); };
  EP.num = function (x, y, txt, col, big) { return this.fxAdd({ type: 'num', x, y, txt, col, big, life: big ? 1.6 : 1.15 }); };
  EP.ghost = function (a, col, life = .25) { return this.fxAdd({ type: 'ghost', snap: { ...a, cur: { ...a.cur } }, col, life }); };
  EP.spikes = function (x, n, h, col) { return this.fxAdd({ type: 'spikes', x, n, h, col, life: .7, seeds: Array.from({ length: n }, () => [this.rand(), this.rand()]) }); };
  EP.serpent = function (pts, col, dur, w) { return this.fxAdd({ type: 'serpent', pts, col, dur, w, life: dur + .5 }); };

  /* ---------- hits ---------- */
  // a hit lands: hit-stop, flash the victim, knock back, splash ink, number, and tell the game the HP changed
  EP.hit = function (victim, o = {}) {
    const E = this, J = fk(victim, victim.cur), ch = J.chest, col = o.col || null;
    E.stop(o.stop != null ? o.stop : .07); E.shake(o.shake != null ? o.shake : .35);
    victim.flash = o.flashT || .09; victim.flashCol = o.flashCol || (col || '#f3ead6'); victim.jit = o.jit != null ? o.jit : 7;
    if (o.pose !== false) E.pose(victim, o.pose || 'hurt', .05, 'snap');
    if (o.kb) { E.tween(victim, { x: victim.x - victim.dir * o.kb }, o.kbT || .35, 'out');
      if (o.kb > 20) E.splash(victim.x, GY - 2, 7, { ang: victim.dir > 0 ? -165 : -15, spread: .5, speed: 240, size: 2, g: 700, stain: false }); }   // feet dragged back raise dust
    const dx = -victim.dir;
    E.splash(ch[0] + victim.dir * -4, ch[1] + 14, o.drops || 16, { ang: dx > 0 ? -25 : -155, spread: 1.6, speed: o.dspd || 520, col: o.dropCol, size: o.dsize || 3.4 });
    if (o.dmg) { if (!o.noNum) E.num(ch[0] - victim.dir * 6, ch[1] - 40, (victim === E.hero ? '−' : '') + o.dmg, victim === E.hero ? '#d63a2c' : (col || null), o.big); E.emit('damage', { who: victim === E.hero ? 'hero' : 'foe', n: o.dmg }); }
    if (o.sfx !== false) E.sfx('hit', o.w != null ? o.w : 1);
    return J;
  };
  EP.joints = function (a) { return fk(a, a.cur); };

  /* ---------- update ---------- */
  EP.update = function (dt) {
    const E = this, cam = E.cam;
    // trauma and kick decay in real time so a hit-stop still shakes
    cam.trauma = Math.max(0, cam.trauma - dt * 1.6); cam.kick *= Math.pow(.0005, dt);
    E.post.inv = Math.max(0, E.post.inv - dt); E.post.flash = Math.max(0, E.post.flash - dt * 3.2);
    if (E.hitstop > 0) { E.hitstop -= dt; return; }
    E.hero.jit = Math.max(0, E.hero.jit - dt * 60); E.foe.jit = Math.max(0, E.foe.jit - dt * 60);
    E.t += dt;
    if (E.tl) { const tl = E.tl; tl.t += dt; while (tl.i < tl.ev.length && tl.ev[tl.i].t <= tl.t) { tl.ev[tl.i++].fn(); if (E.hitstop > 0) break; } if (tl.i >= tl.ev.length && tl.t >= tl.dur) { E.tl = null; tl.res(); } }
    for (const tw of E.tweens) { tw.t += dt; if (tw.t < 0) continue; if (!tw.started) { tw.started = true; for (const k in tw.to) tw.from[k] = tw.o[k]; } const k = tw.e(clamp(tw.t / tw.dur)); for (const p in tw.to) tw.o[p] = lerp(tw.from[p], tw.to[p], k); }
    E.tweens = E.tweens.filter(tw => tw.t < tw.dur);
    for (const a of [E.hero, E.foe]) {
      let k = (E.t - a.p0) / a.pd; if (E.step && k < 1) k = Math.floor((E.t - a.p0) / E.step) * E.step / a.pd;   // poses on 15s: key to key, like a cel
      a.cur = blend(a.from, a.to, a.pe(clamp(k)));
      a.flash = Math.max(0, a.flash - dt);
      if (a.scarf) E.scarfStep(a, dt);
    }
    if (E.foe.kind === 'oni' && E.foe.show && E.foe.alpha > .5 && (E.breath = (E.breath || 0) + dt) > 2.4) {
      E.breath = 0; const J = fk(E.foe, E.foe.cur), fw = [-J.hv[1] * E.foe.dir, J.hv[0] * E.foe.dir], r = E.foe.dims.head * E.foe.dims.s;
      for (let i = 0; i < 4; i++) E.parts.push({ x: J.head[0] + fw[0] * r * 1.1, y: J.head[1] - J.hv[1] * -r * .4, vx: fw[0] * (30 + i * 12), vy: -12 - i * 4, r: 3 + i, life: 1.2 + i * .15, col: E.post.neg > .5 ? null : 'rgba(255,250,240,1)', g: -10, drag: 1.5, kind: 'mist', rot: 0, vr: 0 });
    }
    for (const f of E.fx) f.t += dt; E.fx = E.fx.filter(f => f.t < f.life);
    for (const p of E.parts) {
      p.vx *= Math.pow(1 / (1 + p.drag), dt); p.vy = p.vy * Math.pow(1 / (1 + p.drag), dt) + p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; p.rot += p.vr * dt;
      if (p.kind === 'drop' && p.y > GY + 4 && p.vy > 0) { if (p.stain && E.stains.length < 140) E.stains.push({ x: p.x, y: GY + 3 + E.rand() * 10, r: p.r * (1.4 + E.rand()), col: p.col, a: .85 }); p.life = 0; }
    }
    E.parts = E.parts.filter(p => p.life > 0);
    for (const s of E.stains) s.a = Math.max(.18, s.a - dt * .05);
    for (const f of E.flecks) { f.x -= (10 + f.v * 12) * dt; f.y += (9 + f.v * 12) * dt; if (f.y > GY + 30) { f.y = -20; f.x = Math.random() * W * 1.4 - W * .2; } if (f.x < -W * .3) f.x = W * 1.3; }
  };
  // verlet cloth: scarf tails from the neck, ponytail from the crown; wind blows against the facing
  EP.scarfStep = function (a, dt) {
    const J = fk(a, a.cur), E = this, fw = [-J.hv[1] * a.dir, J.hv[0] * a.dir], r = a.dims.head * a.dims.s;
    const step = (ch, anchor, len, lift0, k) => {
      ch[0].x = ch[0].px = anchor[0]; ch[0].y = ch[0].py = anchor[1];
      for (let i = 1; i < ch.length; i++) {
        const p = ch[i], vx = (p.x - p.px) * .94, vy = (p.y - p.py) * .94; p.px = p.x; p.py = p.y;
        const wind = -a.dir * (480 + Math.sin(E.t * 2.6 + i * .3 + k) * 200) * dt * dt, lift = (lift0 + Math.sin(E.t * 3.4 - i * .35 + k * 2) * 220) * dt * dt;   // a slow travelling wave
        p.x += vx + wind; p.y += vy + 260 * dt * dt + lift;
      }
      for (let it = 0; it < 3; it++) for (let i = 1; i < ch.length; i++) { const q = ch[i - 1], p = ch[i], dx = p.x - q.x, dy = p.y - q.y, d = Math.hypot(dx, dy) || 1, m = (d - len) / d; p.x -= dx * m; p.y -= dy * m; }
      for (const p of ch) if (p.y > GY + 2) p.y = GY + 2;
    };
    a.scarf.forEach((ch, si) => step(ch, [J.neck[0] - a.dir * 3, J.neck[1] + 3], 7.5 + si * .8, -140 - si * 110, si));
    step(a.tail, [J.head[0] - fw[0] * r * .7 + J.hv[0] * r * .7, J.head[1] - fw[1] * r * .7 + J.hv[1] * r * .7], 5, -60, 5);
  };
  EP.seg = function (c, a, b, w1, w2) { seg(c, a, b, w1, w2); };
  EP.ribbonPts = function (c, pts, w0, w1) { ribbon(c, pts, w0, w1); };

  /* ---------- render ---------- */
  EP.render = function () {
    const E = this, c = E.bx, cw = E.cv.width, chh = E.cv.height, pp = E.post;
    const pal = {}; for (const k in PAL.base) pal[k] = mixC(PAL.base[k], PAL.neg[k], pp.neg);
    E.pal = pal;
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = css(pal.paper); c.fillRect(0, 0, cw, chh);
    // frame the part of the canvas the UI leaves visible (view.top / view.bot are fractions covered by HUD and panel)
    // portrait screens crop the empty flanks so both fighters stay large
    const vt = chh * E.view.top, vh = chh * (1 - E.view.top - E.view.bot), vw = cw * (1 - E.view.r), base = Math.min(vh / (H * .62), vw / (vw < vh ? 520 : 640)), cam = E.cam, tr = cam.trauma * cam.trauma, st = E.shakeT;
    const sx = tr * 26 * Math.sin(st * 61.3) * Math.cos(st * 17.1), sy = tr * 20 * Math.sin(st * 47.7 + 1.3), sr = tr * .035 * Math.sin(st * 33.1 + 2);
    const z = base * cam.z * (1 + cam.kick) * (1 + (E.tension || 0) * .06);   // the camera creeps in as the clock runs down
    c.setTransform(1, 0, 0, 1, 0, 0); c.translate(vw / 2, vt + vh * .56); c.scale(z, z); c.rotate(cam.r * R + sr); c.translate(-cam.x + sx, -cam.y + sy);
    E.drawWorld(c, pal);
    // post
    const m = E.ctx; m.setTransform(1, 0, 0, 1, 0, 0);
    if (pp.split > 0) E.drawSplit(m, cw, chh, z);
    else m.drawImage(E.buf, 0, 0);
    m.globalAlpha = .07 + pp.neg * .05; m.globalCompositeOperation = 'overlay'; m.fillStyle = m.createPattern(E.grain, 'repeat'); m.fillRect(0, 0, cw, chh); m.globalCompositeOperation = 'source-over'; m.globalAlpha = 1;
    if (pp.dim > 0) { m.fillStyle = `rgba(8,6,5,${pp.dim})`; m.fillRect(0, 0, cw, chh); }
    if (pp.inv > 0) { m.globalCompositeOperation = 'difference'; m.fillStyle = '#fff'; m.fillRect(0, 0, cw, chh); m.globalCompositeOperation = 'source-over'; }
    if (pp.flash > 0) { m.fillStyle = css(pp.flashCol, clamp(pp.flash)); m.fillRect(0, 0, cw, chh); }
    if (!E.vig) { const g = m.createRadialGradient(cw / 2, chh * .55, chh * .35, cw / 2, chh / 2, Math.hypot(cw, chh) * .62); g.addColorStop(0, 'rgba(30,20,10,0)'); g.addColorStop(1, 'rgba(30,20,10,.32)'); E.vig = g; }
    m.fillStyle = E.vig; m.fillRect(0, 0, cw, chh);
    if (E.tension > 0) { m.fillStyle = `rgba(120,20,10,${E.tension * .16})`; m.globalCompositeOperation = 'multiply'; m.fillRect(0, 0, cw, chh); m.globalCompositeOperation = 'source-over'; }
    if (pp.lb > 0) { const b = pp.lb * chh * .13; m.fillStyle = '#0b0908'; m.fillRect(0, 0, cw, b); m.fillRect(0, chh - b, cw, b); }
  };
  // the world cut in two along the final slash: top half slides one way, bottom the other, light in the gap
  EP.drawSplit = function (m, cw, chh, z) {
    const pp = this.post, d = pp.split * z, y = this.worldToScreenY(pp.splitY), a = pp.splitA * R, dx = Math.cos(a), dy = Math.sin(a);
    const line = (o) => { m.beginPath(); m.moveTo(-cw, y - cw * Math.tan(a) + o); m.lineTo(cw * 2, y + cw * 2 * Math.tan(a) + o); };
    m.drawImage(this.buf, 0, 0);   // the edges the halves slide away from show the unsplit world, not a blank strip
    m.save(); line(0); m.lineTo(cw * 2, -chh); m.lineTo(-cw, -chh); m.closePath(); m.clip(); m.drawImage(this.buf, -d * dx * 1.4, -d * .5 - d * dy); m.restore();
    m.save(); line(0); m.lineTo(cw * 2, chh * 2); m.lineTo(-cw, chh * 2); m.closePath(); m.clip(); m.drawImage(this.buf, d * dx * 1.4, d * .5 + d * dy); m.restore();
    m.globalCompositeOperation = 'lighter'; const g = m.createLinearGradient(0, y - d * 2, 0, y + d * 2); g.addColorStop(0, 'rgba(255,180,60,0)'); g.addColorStop(.5, 'rgba(255,220,150,.9)'); g.addColorStop(1, 'rgba(255,180,60,0)');
    m.fillStyle = g; m.fillRect(0, y - d * 2, cw, d * 4); m.globalCompositeOperation = 'source-over';
  };
  EP.worldToScreenY = function (wy) { const cw = this.cv.width, chh = this.cv.height, vt = chh * this.view.top, vh = chh * (1 - this.view.top - this.view.bot), vw = cw * (1 - this.view.r), base = Math.min(vh / (H * .62), vw / (vw < vh ? 520 : 640)); return vt + vh * .56 + (wy - this.cam.y) * base * this.cam.z * (1 + this.cam.kick); };

  EP.drawWorld = function (c, pal) {
    const E = this, pp = E.post, cam = E.cam;
    if (pp.sun > 0) {
      c.save(); c.translate((cam.x - W / 2) * .75, 0);
      c.globalAlpha = pp.sun; c.fillStyle = pp.sunCol; c.beginPath(); c.arc(W * .4, 290, 150, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#f0c05a'; c.lineCap = 'round'; brushArc(c, W * .4, 290, 178, -1.9, Math.PI * 1.86, pp.sunPr, 16); c.restore(); c.globalAlpha = 1;
    }
    root.FFArena.back(c, E, pal, css, mixC);
    for (const s of E.stains) { c.fillStyle = s.col ? s.col : css(pal.ink); c.globalAlpha = s.a * .8; c.beginPath(); c.ellipse(s.x, s.y, s.r * 1.8, s.r * .5, 0, 0, Math.PI * 2); c.fill(); }
    c.globalAlpha = 1;
    // shadows
    for (const a of [E.hero, E.foe]) if (a.show) { const h = clamp(1 + a.y / 300, .2, 1); c.fillStyle = css(pal.ink, .22 * h * a.alpha); c.beginPath(); c.ellipse(a.x, GY + 5, (a.kind === 'oni' ? 46 : 30) * h, 6 * h, 0, 0, Math.PI * 2); c.fill(); }
    // speed lines behind actors
    if (pp.lines > 0) E.drawLines(c, pal, false);
    for (const f of E.fx) if (f.type === 'ghost') E.drawFx(c, f, pal);
    E.drawActor(c, E.foe, pal); E.drawActor(c, E.hero, pal);
    for (const f of E.fx) if (f.type !== 'ghost') E.drawFx(c, f, pal);
    for (const p of E.parts) {
      c.fillStyle = p.col || css(pal.ink); c.globalAlpha = clamp(p.life * 2);
      if (p.kind === 'mist') { c.globalAlpha = .22 * clamp(p.life); c.beginPath(); c.arc(p.x, p.y, p.r * (2.4 - p.life), 0, Math.PI * 2); c.fill(); }
      else if (p.kind === 'leaf') { c.save(); c.translate(p.x, p.y); c.rotate(p.rot); c.scale(1, Math.sin(p.rot * 1.7)); c.fillRect(-p.r, -p.r * .6, p.r * 2, p.r * 1.2); c.restore(); }
      else { const sp = Math.hypot(p.vx, p.vy); if (sp > 260) { c.save(); c.translate(p.x, p.y); c.rotate(Math.atan2(p.vy, p.vx)); c.beginPath(); c.ellipse(0, 0, p.r * (1 + sp / 400), p.r * .8, 0, 0, Math.PI * 2); c.fill(); c.restore(); } else { c.beginPath(); c.arc(p.x, p.y, p.r, 0, Math.PI * 2); c.fill(); } }
    }
    c.globalAlpha = 1;
    if (pp.lines > 0) E.drawLines(c, pal, true);
    root.FFArena.front(c, E, pal, css, mixC);
  };
  // anime focus lines: radial streaks toward a point, or horizontal speed lines; re-dealt every 1/15 s
  EP.drawLines = function (c, pal, front) {
    const pp = this.post, r = mulberry(Math.floor(this.t * 15) + (front ? 99 : 0)), n = front ? 26 : 40;
    c.fillStyle = pp.linesCol || css(pal.ink, front ? .5 * pp.lines : .28 * pp.lines);
    for (let i = 0; i < n; i++) {
      if (pp.linesMode === 'radial') {
        const a = r() * Math.PI * 2, r0 = (front ? 300 : 220) + r() * 140, r1 = 620 + r() * 200;
        const p0 = [pp.lx + Math.cos(a) * r0, pp.ly + Math.sin(a) * r0], p1 = [pp.lx + Math.cos(a) * r1, pp.ly + Math.sin(a) * r1]; seg(c, p0, p1, .5, 3 + r() * 7);
      } else { const y = 40 + r() * 480, x = -200 + r() * 1300, L = 120 + r() * 260; seg(c, [x, y], [x + L, y], 0.5, 1.5 + r() * 3.5); }
    }
  };
  EP.drawFx = function (c, f, pal) {
    const k = f.t / f.life, ink = css(pal.ink);
    c.save();
    if (f.type === 'arc') { c.strokeStyle = f.col || ink; c.lineCap = 'round'; c.globalAlpha = 1 - k * k; brushArc(c, f.x, f.y, f.r, f.a0, f.sweep, clamp(f.t / .06), f.w * (1 - k * .6), f.ry); }
    else if (f.type === 'slash') {
      const t = f.t - f.delay; if (t > 0) { const pr = clamp(t / f.draw), fade = clamp(1 - (t - f.draw) / (f.life - f.draw - f.delay)), x2 = lerp(f.x1, f.x2, pr), y2 = lerp(f.y1, f.y2, pr);
        c.fillStyle = f.col || ink; c.globalAlpha = fade; seg(c, [f.x1, f.y1], [lerp(f.x1, x2, .5), lerp(f.y1, y2, .5)], .5, f.w * (1 + (1 - fade))); seg(c, [lerp(f.x1, x2, .5), lerp(f.y1, y2, .5)], [x2, y2], f.w * (1 + (1 - fade)), .5); }
    }
    else if (f.type === 'ring') { const e = EASE.out(k), r = lerp(f.r0, f.r1, e); c.strokeStyle = f.col || ink; c.globalAlpha = 1 - k; c.lineWidth = f.w * (1 - k) + 1; c.beginPath(); c.ellipse(f.x, f.y, r, r * f.ry, 0, 0, Math.PI * 2); c.stroke(); }
    else if (f.type === 'num') {
      const pop = f.t < .12 ? lerp(1.9, 1, EASE.out(f.t / .12)) : 1, y = f.y - Math.max(0, f.t - .5) * 50;
      c.globalAlpha = clamp((f.life - f.t) / .3); c.translate(f.x, y); c.scale(pop, pop); c.rotate(-.06);
      c.font = `400 ${f.big ? 60 : 38}px "Dela Gothic One", Impact, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.lineWidth = 7; c.strokeStyle = css(pal.paper); c.lineJoin = 'round'; c.strokeText(f.txt, 0, 0); c.fillStyle = f.col || ink; c.fillText(f.txt, 0, 0);
    }
    else if (f.type === 'enso') { c.strokeStyle = f.col; c.lineCap = 'round'; c.globalAlpha = clamp((f.life - f.t) / .4); brushArc(c, f.x, f.y, f.r, f.a0 || -1.7, Math.PI * 1.85, clamp(f.t / (f.draw || .3)), f.w); }
    else if (f.type === 'ghost') { c.globalAlpha = .55 * (1 - k); this.drawActor(c, f.snap, pal, f.col); }
    else if (f.type === 'spikes') {
      c.fillStyle = f.col || ink; const grow = k < .25 ? EASE.snap(k / .25) : k > .7 ? 1 - (k - .7) / .3 : 1;
      f.seeds.forEach(([a, b], i) => { const x = f.x + (i - f.n / 2) * 13 + a * 8, h = f.h * (.5 + b * .6) * grow, lean = (a - .5) * .5; c.beginPath(); c.moveTo(x - 7, GY + 2); c.quadraticCurveTo(x + lean * h * .3, GY - h * .6, x + lean * h, GY - h); c.quadraticCurveTo(x + 2, GY - h * .4, x + 7, GY + 2); c.fill(); });
    }
    else if (f.type === 'serpent') {
      // a ribbon of ink travelling a path: head leads, body thins out behind it
      const pr = clamp(f.t / f.dur), n = 34, pts = [], P = f.pts, at = u => { const s = clamp(u) * (P.length - 1), i = Math.min(P.length - 2, Math.floor(s)), t = s - i; return { x: lerp(P[i][0], P[i + 1][0], t) + Math.sin(u * 22 + this.t * 10) * 16, y: lerp(P[i][1], P[i + 1][1], t) + Math.cos(u * 22 + this.t * 10) * 24 }; };
      for (let i = 0; i < n; i++) pts.push(at(pr - (1 - i / (n - 1)) * .38));
      c.globalAlpha = f.t > f.dur ? 1 - (f.t - f.dur) / .5 : 1; c.fillStyle = f.col || ink; ribbon(c, pts, 1, f.w);
      // the head: a brushed wedge with a paper eye, pointing where it travels
      const h = pts[n - 1], g = pts[n - 3], ang = Math.atan2(h.y - g.y, h.x - g.x), w = f.w;
      c.save(); c.translate(h.x, h.y); c.rotate(ang); c.beginPath(); c.moveTo(w * 1.5, 0); c.quadraticCurveTo(w * .4, -w * .9, -w * .5, -w * .55); c.lineTo(-w * .5, w * .55); c.quadraticCurveTo(w * .4, w * .9, w * 1.5, 0); c.fill();
      c.beginPath(); c.moveTo(-w * .2, -w * .5); c.lineTo(-w * 1.3, -w * 1.1); c.lineTo(-w * .5, -w * .1); c.fill();
      c.fillStyle = css(pal.paper); c.beginPath(); c.ellipse(w * .45, -w * .22, w * .2, w * .08, -.2, 0, Math.PI * 2); c.fill(); c.restore();
    }
    c.restore();
  };

  EP.drawActor = function (c, a, pal, over) {
    if (!a.show || a.alpha <= 0) return;
    const J = fk(a, a.cur);
    c.save(); c.globalAlpha *= a.alpha; c.lineCap = 'round'; c.lineJoin = 'round';
    if (a.rise < 1) { c.beginPath(); c.rect(a.x - 260, GY - 600, 520, 606); c.clip(); }   // rising out of the ground
    if (a.aura > 0 && !over) this.drawAura(c, a, J);
    root.FFFighters[a.kind](c, a, J, pal, over || (a.flash > 0 ? a.flashCol : null), this, css);
    c.restore();
  };
  EP.drawAura = function (c, a, J) {
    const r = mulberry(Math.floor(this.t * 15)), ch = J.chest;
    c.save(); c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 14; i++) { const ang = -Math.PI / 2 + (r() - .5) * 2.4, L = 60 + r() * 90, x = ch[0] + (r() - .5) * 50, y = ch[1] + 40 + r() * 30; c.fillStyle = i % 3 ? `rgba(229,56,43,${.35 * a.aura})` : `rgba(240,192,90,${.4 * a.aura})`; seg(c, [x, y], [x + Math.cos(ang) * L * .3, y + Math.sin(ang) * L], 9 * r() + 3, .5); }
    c.restore();
  };

  root.FFEngine = { Engine, W, H, GY, CY, EASE, hex, POSE, fk, REDUCE };
})(window);
