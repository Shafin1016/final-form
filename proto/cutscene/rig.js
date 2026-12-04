/* Final Form cutscene: the authored rig.
   A key is one hand-placed drawing: hip position, torso lean, head tilt, both feet in world space (a planted foot keeps
   its exact x between keys, so it cannot slide), both hands relative to the hip, and the weapon as its own channel.
   Limbs are solved with two-bone IK; nothing is interpolated between keys. Two renderers read the same solved joints:
   `block` (flat shapes for the motion-only pass) and `ink` (the art). World units match proto/engine.js (ground y 440). */
(function (root) {
  const GY = 440, R = Math.PI / 180;
  // proportions copied from proto/engine.js DIMS so fighter scale matches the game
  const DIMS = {
    hero: { s: 1.12, torso: 38, neck: 5, head: 10.5, ua: 21, fa: 20, th: 26, sh: 27, sword: 80, hilt: 24 },
    oni: { s: 1.36, torso: 40, neck: 3, head: 14, ua: 24, fa: 22, th: 21, sh: 22, club: 88 },
  };
  const add = (p, q) => [p[0] + q[0], p[1] + q[1]], sub = (p, q) => [p[0] - q[0], p[1] - q[1]], mul = (p, k) => [p[0] * k, p[1] * k];
  const mix = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], len = v => Math.hypot(v[0], v[1]);
  const unit = v => { const l = len(v) || 1; return [v[0] / l, v[1] / l]; }, perp = v => [-v[1], v[0]];
  const ang = a => [Math.cos(a * R), Math.sin(a * R)];
  // the saya's mouth sits on the near hip; the sheathed sword lies along AX (local degrees, forward and slightly up)
  const MOUTH = [9, 3], AX = 20;

  // two-bone IK in local (forward, up) space. bend +1 puts the joint forward (knees), -1 back/down (elbows).
  function ik(a, t, l1, l2, bend) {
    const d0 = len(sub(t, a)) || .001, reach = l1 + l2 - .01, d = Math.min(Math.max(d0, Math.abs(l1 - l2) + .01), reach);
    const th = Math.atan2(t[1] - a[1], t[0] - a[0]), al = Math.acos((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d));
    return { j: add(a, [l1 * Math.cos(th + bend * al), l1 * Math.sin(th + bend * al)]), e: add(a, [d * Math.cos(th), d * Math.sin(th)]), miss: d0 - reach };
  }

  // a key → joints in world (screen-down) coordinates, plus reach warnings for the authoring check
  function solve(kind, k) {
    const D = DIMS[kind], s = D.s, dir = kind === 'hero' ? 1 : -1;
    const W = p => [k.x + dir * p[0], GY - k.h - p[1]], L = f => [(f[0] - k.x) * dir, f[1] - k.h];
    const tv = ang(90 - k.ln), hv = ang(90 - k.ln - (k.hd || 0));
    const T = D.torso * s, shL = mul(tv, T - 4 * s), neckL = mul(tv, T + D.neck * s), headL = add(neckL, mul(hv, D.head * s));
    const lF = ik([0, 0], L(k.F), D.th * s, D.sh * s, 1), lB = ik([0, 0], L(k.B), D.th * s, D.sh * s, 1);
    const aF = ik(shL, k.hF, D.ua * s, D.fa * s, -1), aB = ik(shL, k.hB, D.ua * s, D.fa * s, -1);
    const warn = [];
    for (const [n, r, tol] of [['F', lF, 1], ['B', lB, 1], ['hF', aF, 2], ['hB', aB, 2]]) if (r.miss > tol) warn.push(`${n} short by ${r.miss.toFixed(1)}`);
    const J = { kind, dir, s, k, warn, hip: W([0, 0]), sh: W(shL), chest: W(mul(tv, T)), neck: W(neckL), head: W(headL),
      kF: W(lF.j), fF: W(lF.e), kB: W(lB.j), fB: W(lB.e), eF: W(aF.j), hF: W(aF.e), eB: W(aB.j), hB: W(aB.e),
      tv: [dir * tv[0], -tv[1]], hv: [dir * hv[0], -hv[1]], fwd: [dir, 0] };
    J.dirOf = a => { const v = ang(a); return [dir * v[0], -v[1]]; };   // local weapon angle → world unit vector
    if (kind === 'hero') {
      const axis = J.dirOf(AX), mouth = W(MOUTH);
      J.mouth = mouth; J.sayaDir = mul(axis, -1);
      if (k.w == null) J.sword = { guard: mouth, u: axis, blade: 0, sheathed: true };
      else if (k.w === 'noto') J.sword = { guard: add(mouth, mul(axis, k.sd * s)), u: mul(axis, -1), blade: k.sd * s, noto: true };
      else { const u = J.dirOf(k.w); J.sword = { guard: add(J.hB, mul(u, 9 * s)), u, blade: D.sword * s }; }
    } else if (k.w != null) { const u = J.dirOf(k.w); J.club = { grip: J.hF, u }; }
    return J;
  }
  // a club lying free in the world: grip end and world angle (degrees, x right, y up)
  const freeClub = c => ({ grip: [c[0], GY - c[1]], u: [Math.cos(c[2] * R), -Math.sin(c[2] * R)] });

  /* ---------- shared shape helpers ---------- */
  function blob(c, pts) {
    const n = pts.length, m = i => mix(pts[i % n], pts[(i + 1) % n], .5);
    c.beginPath(); c.moveTo(...m(n - 1)); for (let i = 0; i < n; i++) c.quadraticCurveTo(pts[i][0], pts[i][1], ...m(i)); c.closePath();
  }
  function cap(c, a, b, wa, wb) {   // capsule from a to b, widths wa→wb
    const u = unit(sub(b, a)), n = perp(u), A = Math.atan2(n[1], n[0]);
    c.beginPath(); c.moveTo(...add(a, mul(n, wa / 2))); c.lineTo(...add(b, mul(n, wb / 2)));
    c.arc(b[0], b[1], wb / 2, A, A + Math.PI, true); c.lineTo(...add(a, mul(n, -wa / 2))); c.arc(a[0], a[1], wa / 2, A + Math.PI, A, true); c.closePath();
  }
  function clubShape(c, cl, s) {   // kanabo: short handle, long head thickening to a blunt end
    const { grip: g, u } = cl, n = perp(u), Lh = 20 * s, L = DIMS.oni.club * s;
    const P = (d, w) => add(add(g, mul(u, d)), mul(n, w));
    c.beginPath(); c.moveTo(...P(0, 3 * s)); c.lineTo(...P(Lh, 3 * s)); c.lineTo(...P(Lh + 4, 5 * s)); c.lineTo(...P(L, 8 * s)); c.lineTo(...P(L + 3, 6 * s));
    c.lineTo(...P(L + 3, -6 * s)); c.lineTo(...P(L, -8 * s)); c.lineTo(...P(Lh + 4, -5 * s)); c.lineTo(...P(Lh, -3 * s)); c.lineTo(...P(0, -3 * s)); c.closePath();
    return { P, L, Lh, n };
  }

  /* ---------- motion-only: flat value shapes, no detail ---------- */
  function block(c, J, o = {}) {
    const s = J.s, hero = J.kind === 'hero', near = o.over || (hero ? '#5d5d5d' : '#262626'), far = o.over || (hero ? '#9d9d9d' : '#6e6e6e');
    const limbW = hero ? 7.5 * s : 11 * s, D = DIMS[J.kind];
    const limb = (a, b, w0, w1, col) => { c.fillStyle = col; cap(c, a, b, w0, w1); c.fill(); };
    limb(J.hip, J.kB, limbW * 1.2, limbW, far); limb(J.kB, J.fB, limbW, limbW * .8, far);
    limb(J.sh, J.eB, limbW * .9, limbW * .8, far); limb(J.eB, J.hB, limbW * .8, limbW * .7, far);
    limb(J.hip, J.chest, (hero ? 17 : 30) * s, (hero ? 19 : 34) * s, near);
    c.beginPath(); c.arc(J.head[0], J.head[1], (hero ? 8.5 : 12) * s, 0, Math.PI * 2); c.fill();
    if (!hero) { c.fillStyle = near; for (const sd of [1, -1]) { const b = add(J.head, add(mul(J.hv, 9 * s), mul(perp(J.hv), sd * 7 * s))); cap(c, b, add(b, add(mul(J.hv, 9 * s), mul(perp(J.hv), sd * 3 * s))), 4 * s, 1.5 * s); c.fill(); } }
    limb(J.hip, J.kF, limbW * 1.2, limbW, near); limb(J.kF, J.fF, limbW, limbW * .8, near);
    if (hero) { c.strokeStyle = o.over || '#3a3a3a'; c.lineWidth = 3 * s; c.lineCap = 'round'; const a = J.mouth, b = add(a, mul(J.sayaDir, 74 * s)); c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.stroke(); }
    limb(J.sh, J.eF, limbW * .9, limbW * .8, near); limb(J.eF, J.hF, limbW * .8, limbW * .7, near);
    if (hero) {
      const w = J.sword; c.strokeStyle = o.over || '#000'; c.lineCap = 'round';
      c.lineWidth = 3.2 * s; c.beginPath(); c.moveTo(...w.guard); c.lineTo(...add(w.guard, mul(w.u, w.sheathed || w.noto ? (w.noto ? -1 : 1) * D.hilt * s : -D.hilt * s))); c.stroke();
      if (w.blade) { c.lineWidth = 1.8 * s; c.beginPath(); c.moveTo(...w.guard); c.lineTo(...add(w.guard, mul(w.u, w.blade))); c.stroke(); }
    }
    if (J.club) { c.fillStyle = o.over || '#111'; clubShape(c, J.club, s); c.fill(); }
  }
  function blockClub(c, cl, over) { c.fillStyle = over || '#111'; clubShape(c, cl, DIMS.oni.s); c.fill(); }

  /* ---------- the art: ink on paper, two values per figure plus the hero's vermilion ---------- */
  function cols(pal, css, over) {
    if (over) return { K: over, G: over, L: over, Ln: over, Rd: over, over: true };
    return { K: css(pal.ink), G: css(pal.back), L: css(pal.bone), Ln: css(pal.ink), Rd: '#d23a2a', gold: '#d6a01e' };
  }
  function line(c, a, b, w) { c.lineWidth = w; c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.stroke(); }

  function hakama(c, hip, k, f, s, col, dir) {   // wide pleated trousers flaring to the ankle
    const u1 = unit(sub(k, hip)), u2 = unit(sub(f, k)), n1 = perp(u1), n2 = perp(u2), ank = add(f, mul(u2, -4 * s));
    c.fillStyle = col;
    blob(c, [add(hip, mul(n1, 8 * s)), add(k, mul(n1, 8.5 * s)), add(ank, mul(n2, 12 * s)), add(ank, mul(n2, -10 * s)), add(k, mul(n1, -8 * s)), add(hip, mul(n1, -9 * s))]); c.fill();
    // foot: a dark tabi wedge pointing forward along the ground
    cap(c, add(f, [-dir * 3 * s, -1.5 * s]), add(f, [dir * 7 * s, -1 * s]), 4 * s, 3 * s); c.fill();
  }
  function sleeveArm(c, sh, e, h, s, fill, line_, wrap) {
    // wide haori sleeve: a box hanging from the upper arm, then a wrapped forearm and a hand
    const u = unit(sub(e, sh)), n = perp(u), down = [0, 1];
    c.fillStyle = wrap; cap(c, e, h, 5.4 * s, 4.6 * s); c.fill();
    c.fillStyle = fill; blob(c, [add(sh, mul(n, 5.5 * s)), add(add(e, mul(u, 2 * s)), mul(n, 6 * s)), add(add(e, mul(u, 2 * s)), add(mul(n, -6 * s), mul(down, 7 * s))), add(mix(sh, e, .4), add(mul(n, -6 * s), mul(down, 9 * s))), add(sh, mul(n, -5 * s))]); c.fill();
    if (line_) { c.strokeStyle = line_; c.lineWidth = 1.3 * s; c.stroke(); }
  }
  function swordInk(c, J, C, o) {
    const w = J.sword, s = J.s, D = DIMS.hero; if (!w) return;
    const hiltDir = w.sheathed ? w.u : mul(w.u, -1), hilt0 = w.guard, hilt1 = add(hilt0, mul(hiltDir, D.hilt * s));
    if (w.blade) {
      const n = perp(w.u), b1 = add(w.guard, mul(w.u, w.blade)), bm = add(mix(w.guard, b1, .55), mul(n, -2.2 * s * J.dir * (w.noto ? 0 : 1)));
      c.fillStyle = o.bladeFill || C.L; c.strokeStyle = o.bladeEdge || C.K; c.lineWidth = 1.2 * s;
      c.beginPath(); c.moveTo(...add(w.guard, mul(n, 1.6 * s))); c.quadraticCurveTo(...add(bm, mul(n, 1.4 * s)), ...b1); c.quadraticCurveTo(...add(bm, mul(n, -1.4 * s)), ...add(w.guard, mul(n, -1.6 * s))); c.closePath(); c.fill(); c.stroke();
    }
    c.fillStyle = C.K; cap(c, hilt0, hilt1, 3.6 * s, 3.4 * s); c.fill();
    if (!C.over) { c.strokeStyle = C.L; c.lineWidth = .9 * s; for (let i = 1; i < 5; i++) { const p = mix(hilt0, hilt1, i / 5.5), n = perp(hiltDir); line(c, add(p, mul(n, 1.4 * s)), add(p, mul(n, -1.4 * s)), .9 * s); } }
    c.fillStyle = C.over ? C.K : C.gold; const g = perp(hiltDir); cap(c, add(hilt0, mul(g, 3.6 * s)), add(hilt0, mul(g, -3.6 * s)), 2.4 * s, 2.4 * s); c.fill();
  }

  function heroInk(c, J, pal, css, o = {}) {
    const s = J.s, dir = J.dir, C = cols(pal, css, o.over), fN = mul(perp(J.tv), -dir), hip = J.hip;   // fN: toward the front of the chest
    // scarf (simulated cloth, passed in as world points)
    if (o.scarf && !C.over) { c.fillStyle = C.Rd; ribbon(c, o.scarf, 7 * s, 1.2 * s); }
    hakama(c, hip, J.kB, J.fB, s, C.G, dir);
    sleeveArm(c, J.sh, J.eB, J.hB, s, C.G, null, C.G);
    // torso: bone haori over an ink hakama waist
    const top = J.sh, w0 = 10.5 * s, w1 = 11.5 * s, hem = add(hip, mul(J.tv, -9 * s));
    c.fillStyle = C.L; blob(c, [add(hem, mul(fN, w0 + 2 * s)), add(top, mul(fN, w1 * .8)), add(J.neck, mul(fN, 3 * s)), add(J.neck, mul(fN, -5 * s)), add(top, mul(fN, -w1)), add(hem, mul(fN, -w0 - 3 * s))]); c.fill();
    if (!C.over) { c.strokeStyle = C.Ln; c.lineWidth = 1.4 * s; c.stroke();
      // collar: a dark band from the neck down the front
      c.strokeStyle = C.K; c.lineWidth = 2.6 * s; c.beginPath(); c.moveTo(...add(J.neck, mul(fN, 1 * s))); c.quadraticCurveTo(...add(mix(top, hip, .3), mul(fN, 6 * s)), ...add(mix(top, hip, .78), mul(fN, 9 * s))); c.stroke(); }
    c.fillStyle = C.K; blob(c, [add(add(hip, mul(J.tv, 7 * s)), mul(fN, 10 * s)), add(add(hip, mul(J.tv, 7 * s)), mul(fN, -10 * s)), add(add(hip, mul(J.tv, -6 * s)), mul(fN, -11 * s)), add(add(hip, mul(J.tv, -6 * s)), mul(fN, 11 * s))]); c.fill();
    if (!C.over) { c.fillStyle = C.L; cap(c, add(add(hip, mul(J.tv, 6 * s)), mul(fN, 10 * s)), add(add(hip, mul(J.tv, 6 * s)), mul(fN, -9 * s)), 1.6 * s, 1.6 * s); c.fill(); }   // obi cord
    hakama(c, hip, J.kF, J.fF, s, C.K, dir);
    // saya on the near hip
    const sa = J.mouth, sb = add(sa, mul(J.sayaDir, 76 * s)); c.fillStyle = C.K; cap(c, sa, sb, 4.4 * s, 3.6 * s); c.fill();
    if (!C.over) { c.fillStyle = C.L; cap(c, add(sa, mul(J.sayaDir, 4 * s)), add(sa, mul(J.sayaDir, 7 * s)), 4.6 * s, 4.6 * s); c.fill(); }
    // head: bone face, ink hair swept back with a topknot, one eye
    const H = J.head, hv = J.hv, hf = mul(perp(hv), -dir), r = 8.2 * s;
    c.fillStyle = C.L; c.beginPath(); c.arc(H[0], H[1], r, 0, Math.PI * 2); c.fill(); if (!C.over) { c.strokeStyle = C.Ln; c.lineWidth = 1.3 * s; c.stroke(); }
    c.fillStyle = C.K; blob(c, [add(H, add(mul(hv, r * 1.15), mul(hf, 2 * s))), add(H, add(mul(hv, r * .7), mul(hf, r * .9))), add(H, add(mul(hv, r * .25), mul(hf, -r * .2))), add(H, add(mul(hv, -r * .9), mul(hf, -r * .5))), add(H, add(mul(hv, -r * .2), mul(hf, -r * 1.25))), add(H, add(mul(hv, r * .8), mul(hf, -r * .95)))]); c.fill();
    const knot = add(H, add(mul(hv, r * 1.2), mul(hf, -r * .55))); cap(c, knot, add(knot, add(mul(hv, 3 * s), mul(hf, -6 * s))), 4.5 * s, 2.4 * s); c.fill();
    const eye = add(H, add(mul(hf, r * .55), mul(hv, r * .12)));
    if (o.eye && !C.over) { c.strokeStyle = o.eye; c.lineWidth = 2.6 * s; line(c, add(eye, mul(hf, -2.4 * s)), add(eye, add(mul(hf, 3.4 * s), mul(hv, .8 * s))), 2.6 * s); }
    else if (!C.over) { c.strokeStyle = C.K; c.lineWidth = 1.7 * s; line(c, add(eye, mul(hf, -2 * s)), add(eye, mul(hf, 2.6 * s)), 1.7 * s); }
    sleeveArm(c, J.sh, J.eF, J.hF, s, C.L, C.over ? null : C.Ln, C.K);
    swordInk(c, J, C, o);
    // hands over the hilt and saya
    c.fillStyle = C.over ? C.K : C.L; for (const h of [J.hB, J.hF]) { c.beginPath(); c.arc(h[0], h[1], 3.1 * s, 0, Math.PI * 2); c.fill(); if (!C.over) { c.strokeStyle = C.Ln; c.lineWidth = 1 * s; c.stroke(); } }
  }

  function oniInk(c, J, pal, css, o = {}) {
    const s = J.s, dir = J.dir, C = cols(pal, css, o.over), fN = mul(perp(J.tv), -dir), hip = J.hip, top = J.sh;
    const leg = (k, f, col) => { c.fillStyle = col; cap(c, hip, k, 15 * s, 12.5 * s); c.fill(); cap(c, k, f, 12 * s, 9 * s); c.fill();
      if (!C.over) { c.fillStyle = C.L; const u = unit(sub(f, k)); cap(c, add(f, mul(u, -7 * s)), add(f, mul(u, -3 * s)), 9.6 * s, 9.6 * s); c.fill(); }
      c.fillStyle = col; cap(c, add(f, [-dir * 5 * s, -2 * s]), add(f, [dir * 8 * s, -1.5 * s]), 6 * s, 4 * s); c.fill(); };
    const arm = (e, h, col) => { c.fillStyle = col; cap(c, top, e, 13 * s, 11 * s); c.fill(); cap(c, e, h, 11 * s, 9 * s); c.fill();
      if (!C.over) { c.fillStyle = C.L; const u = unit(sub(h, e)); cap(c, add(e, mul(u, 8 * s)), add(e, mul(u, 15 * s)), 11.4 * s, 10.4 * s); c.fill(); }
      c.fillStyle = col; c.beginPath(); c.arc(h[0], h[1], 6 * s, 0, Math.PI * 2); c.fill(); };
    leg(J.kB, J.fB, C.G); arm(J.eB, J.hB, C.G);
    // torso: a heavy barrel, belly forward
    c.fillStyle = C.K; blob(c, [add(hip, mul(fN, 15 * s)), add(mix(hip, top, .5), mul(fN, 20 * s)), add(top, mul(fN, 15 * s)), add(J.neck, mul(J.tv, 3 * s)), add(top, mul(fN, -17 * s)), add(mix(hip, top, .45), mul(fN, -15 * s)), add(hip, mul(fN, -14 * s))]); c.fill();
    // tiger pelt: a bone skirt with ink stripes
    if (!C.over) {
      const p0 = add(hip, mul(J.tv, 7 * s)), down = mul(J.tv, -1);
      c.fillStyle = C.L; blob(c, [add(p0, mul(fN, 17 * s)), add(add(p0, mul(down, 22 * s)), mul(fN, 14 * s)), add(add(p0, mul(down, 26 * s)), mul(fN, 2 * s)), add(add(p0, mul(down, 21 * s)), mul(fN, -12 * s)), add(p0, mul(fN, -16 * s))]); c.fill();
      c.strokeStyle = C.K; c.lineCap = 'round'; for (let i = -2; i <= 2; i++) { const a = add(add(p0, mul(fN, i * 6.5 * s)), mul(down, 4 * s)); line(c, a, add(a, add(mul(down, 12 * s), mul(fN, 2.5 * s))), 2.2 * s); }
    }
    leg(J.kF, J.fF, C.K);
    // head: horns and a wild bone mane, ink face, bone eye and fangs
    const H = J.head, hv = J.hv, hf = mul(perp(hv), -dir), r = 11 * s;
    if (!C.over) { c.fillStyle = C.L; const pts = []; for (let i = 0; i < 14; i++) { const a = -2.3 + i * (4.2 / 13), rr = (i % 2 ? 1.05 : 1.6) * r; pts.push(add(H, add(mul(hf, Math.cos(a) * rr * -.9 - r * .25), mul(hv, Math.sin(a) * rr * -.95 + r * .05)))); } pts.push(add(top, mul(fN, -10 * s))); blob(c, pts); c.fill(); }
    for (const sd of [1, -1]) { const b = add(H, add(mul(hv, r * .72), mul(hf, sd * r * .45 + r * .1))); c.fillStyle = C.over ? C.K : C.L; c.beginPath(); c.moveTo(...add(b, mul(hf, -3.5 * s))); c.quadraticCurveTo(...add(b, add(mul(hv, 9 * s), mul(hf, sd * 4 * s))), ...add(b, add(mul(hv, 13 * s), mul(hf, sd * 9 * s - 3 * s)))); c.lineTo(...add(b, mul(hf, 3.5 * s))); c.closePath(); c.fill(); }
    c.fillStyle = C.K; blob(c, [add(H, mul(hv, r * .85)), add(H, add(mul(hf, r * 1.05), mul(hv, r * .2))), add(H, add(mul(hf, r * .95), mul(hv, -r * .75))), add(H, mul(hv, -r * 1.05)), add(H, add(mul(hf, -r * .7), mul(hv, -r * .4))), add(H, add(mul(hf, -r * .6), mul(hv, r * .55)))]); c.fill();
    if (!C.over) { const e = add(H, add(mul(hf, r * .55), mul(hv, r * .18))); c.fillStyle = o.eye || C.L; blob(c, [add(e, mul(hf, -3.4 * s)), add(e, add(mul(hf, 3 * s), mul(hv, 2 * s))), add(e, add(mul(hf, 2 * s), mul(hv, -1.6 * s)))]); c.fill();
      c.fillStyle = C.L; const m = add(H, add(mul(hf, r * .8), mul(hv, -r * .55))); for (const d of [0, -4]) { const b = add(m, mul(hf, d * s)); c.beginPath(); c.moveTo(...b); c.lineTo(...add(b, add(mul(hv, -4.5 * s), mul(hf, 1 * s)))); c.lineTo(...add(b, mul(hf, 2.2 * s))); c.closePath(); c.fill(); } }
    if (J.club) clubInk(c, J.club, C);
    arm(J.eF, J.hF, C.K);
  }
  function clubInk(c, cl, C) {
    const s = DIMS.oni.s, { P, L, Lh } = clubShape(c, cl, s); c.fillStyle = C.K; c.fill();
    if (C.over) return;
    c.fillStyle = C.L; for (let d = Lh + 10; d < L; d += 9) for (const w of [-4.2, 0, 4.2]) { const p = P(d + (w ? 4.5 : 0), w * s * (.6 + .4 * d / L)); c.beginPath(); c.arc(p[0], p[1], 1.5 * s, 0, Math.PI * 2); c.fill(); }
    c.strokeStyle = C.L; for (let d = 3; d < Lh; d += 4) line(c, P(d, 3 * s), P(d + 2, -3 * s), 1 * s);
  }
  // tapered ribbon through points (cloth)
  function ribbon(c, pts, w0, w1) {
    if (pts.length < 2) return; const A = [], B = [];
    pts.forEach((p, i) => { const q = pts[Math.min(i + 1, pts.length - 1)], o = pts[Math.max(i - 1, 0)], n = unit(perp(sub(q, o))), w = (w0 + (w1 - w0) * i / (pts.length - 1)) / 2; A.push(add(p, mul(n, w))); B.push(add(p, mul(n, -w))); });
    c.beginPath(); c.moveTo(...A[0]); A.forEach(p => c.lineTo(...p)); B.reverse().forEach(p => c.lineTo(...p)); c.closePath(); c.fill();
  }

  root.FFRig = { GY, DIMS, solve, freeClub, block, blockClub, heroInk, oniInk, clubInk, cols, ribbon, add, sub, mul, mix, unit, perp, len, MOUTH, AX };
})(window);
