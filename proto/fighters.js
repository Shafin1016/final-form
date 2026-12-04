/* Final Form — the fighters, drawn as layered ink cutouts over the rig's joints (engine.js fk).
   Three values per figure: ink (near side), charcoal (far side), bone (cloth, wraps, horns), plus one accent: the
   hero's vermilion. `over` paints the whole figure one colour (hit flash, after-images) and skips the detail. */
(function (root) {
  const R = Math.PI / 180;
  const add = (p, q) => [p[0] + q[0], p[1] + q[1]], sub = (p, q) => [p[0] - q[0], p[1] - q[1]], mul = (p, k) => [p[0] * k, p[1] * k];
  const mix = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  const unit = v => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; }, perp = v => [-v[1], v[0]];
  const at = (o, ...terms) => terms.reduce((p, [v, k]) => add(p, mul(v, k)), o);
  // a closed shape through points, corners softened with quadratic curves (cloth and muscle, not polygons)
  function blob(c, pts) {
    const n = pts.length, m = i => mix(pts[i % n], pts[(i + 1) % n], .5);
    c.beginPath(); c.moveTo(...m(n - 1)); for (let i = 0; i < n; i++) c.quadraticCurveTo(pts[i][0], pts[i][1], ...m(i)); c.closePath(); c.fill();
  }
  function poly(c, pts) { c.beginPath(); c.moveTo(...pts[0]); for (let i = 1; i < pts.length; i++) c.lineTo(...pts[i]); c.closePath(); c.fill(); }
  function line(c, a, b, w) { c.lineWidth = w; c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.stroke(); }
  // a limb with rounded ends and a belly in the middle
  function limb(c, a, b, wa, wb, belly = 0) {
    const u = unit(sub(b, a)), n = perp(u), m = mix(a, b, .45), wm = (wa + wb) / 2 + belly;
    blob(c, [at(a, [u, -wa * .45]), at(a, [n, wa / 2]), at(m, [n, wm / 2]), at(b, [n, wb / 2]), at(b, [u, wb * .45]), at(b, [n, -wb / 2]), at(m, [n, -wm / 2]), at(a, [n, -wa / 2])]);
  }
  function colors(pal, over, css) {
    if (over) return { K: over, G: over, L: over, D: over, Rd: over, over: true };
    return { K: css(pal.ink), G: css(pal.back), L: css(pal.bone), D: css(pal.shade), Rd: '#d4372a' };
  }

  /* ---------------- the hero: a swordsman in haori and hakama, long red scarf ---------------- */
  function hero(c, a, J, pal, over, E, css) {
    const s = a.dims.s, dir = a.dir, C = colors(pal, over, css), t = E.t;
    const tv = J.tv, fN = mul(perp(tv), dir), hip = J.hip, top = J.sh;   // fN: forward, square to the spine
    const hv = J.hv, fw = mul(perp(hv), dir);
    // far side: arm, leg (charcoal)
    c.fillStyle = C.G; arm(J.sh, J.eB, J.hB, false); leg(J.kB, J.fB, false);
    // scarf streams behind the body
    if (a.scarf && !over) { c.fillStyle = C.Rd; a.scarf.slice(0, a.scarves).forEach((ch, i) => { c.globalAlpha = (i ? .75 : 1) * a.alpha; E.ribbonPts(c, ch, 9 - i * 1.5, 1.5); }); c.globalAlpha = a.alpha; }
    // scabbard at the hip, angled back
    c.fillStyle = C.K; const sa = at(hip, [fN, -2], [tv, 4]), sb = at(hip, [fN, -36 * s], [tv, -16 * s]); E.seg(c, sa, sb, 5 * s, 4 * s);
    if (!C.over) { c.strokeStyle = C.Rd; line(c, at(sa, [fN, -5]), at(sa, [fN, -8], [tv, -3]), 2); }
    // near leg under the jacket hem
    c.fillStyle = C.K; leg(J.kF, J.fF, true);
    // jacket (haori): broad shoulders, flared hem
    const mid = mix(hip, top, .55);
    c.fillStyle = C.K;
    blob(c, [at(top, [fN, 9 * s], [tv, 3 * s]), at(mid, [fN, 11 * s]), at(hip, [fN, 10 * s]), at(hip, [tv, -15 * s], [fN, 14 * s]), at(hip, [tv, -17 * s], [fN, -15 * s]), at(hip, [fN, -10 * s]), at(mid, [fN, -11 * s]), at(top, [fN, -12 * s], [tv, 4 * s])]);
    if (!C.over) {
      // inner kimono at the collar, the obi with its red cord
      c.fillStyle = C.L; poly(c, [at(J.neck, [fN, -2 * s]), at(J.neck, [fN, 5 * s], [tv, -1]), at(mix(top, hip, .42), [fN, 9 * s])]);
      c.fillStyle = C.D; poly(c, [at(hip, [tv, 6 * s], [fN, 11 * s]), at(hip, [tv, 6 * s], [fN, -11 * s]), at(hip, [tv, -2 * s], [fN, -11 * s]), at(hip, [tv, -2 * s], [fN, 11 * s])]);
      c.strokeStyle = C.Rd; line(c, at(hip, [tv, 2 * s], [fN, -11 * s]), at(hip, [tv, 2 * s], [fN, 11 * s]), 1.6);
      c.strokeStyle = C.G; c.lineCap = 'round'; line(c, at(mid, [fN, 2 * s]), at(hip, [tv, 7 * s], [fN, 6 * s]), 1.2);   // haori front edge
    }
    // the sword's handle rides at the hip until it is drawn
    if (a.blade <= 0) { c.fillStyle = C.L; const h0 = at(hip, [fN, 5 * s], [tv, 4 * s]), h1 = at(hip, [fN, 17 * s], [tv, 9 * s]); E.seg(c, h0, h1, 4.5 * s, 4 * s); if (!C.over) { c.strokeStyle = C.K; for (let i = 1; i < 4; i++) line(c, mix(h0, h1, i / 4), at(mix(h0, h1, i / 4), [tv, 2]), 1.4); } c.fillStyle = C.K; E.seg(c, at(h0, [fN, -1]), at(h0, [fN, -1], [tv, 1]), 7 * s, 7 * s); }
    // head
    c.fillStyle = C.K; E.seg(c, top, J.neck, 7 * s, 6 * s);
    if (a.tail && !over) E.ribbonPts(c, a.tail, 7 * s, 1);
    head();
    // near arm on top, with the sword if drawn
    c.fillStyle = C.K; arm(J.sh, J.eF, J.hF, true);
    if (a.blade > 0) sword();

    function leg(k, f, near) {
      // hakama: wide pleated trousers that flare to the ankle
      const th = unit(sub(k, hip)), sh = unit(sub(f, k)), n1 = perp(th), n2 = perp(sh), w0 = 9 * s, w1 = 9.5 * s, w2 = 12.5 * s;
      blob(c, [at(hip, [n1, w0]), at(k, [n1, w1]), at(f, [n2, w2], [sh, -3 * s]), at(f, [sh, 1 * s]), at(f, [n2, -w2], [sh, -3 * s]), at(k, [n1, -w1]), at(hip, [n1, -w0])]);
      if (near && !C.over) { c.strokeStyle = C.G; c.lineCap = 'round'; for (const o of [-4, 3]) line(c, at(k, [n1, o * s]), at(f, [n2, o * 1.6 * s], [sh, -5 * s]), 1); }
      // foot: a dark sandal wedge under the hem
      c.save(); c.fillStyle = near ? C.K : C.G; poly(c, [at(f, [sh, -2 * s], [[dir, 0], -4 * s]), at(f, [[dir, 0], 11 * s], [[0, 1], 3 * s]), at(f, [[dir, 0], -6 * s], [[0, 1], 3.5 * s])]); c.restore();
    }
    function arm(shp, e, h, near) {
      const u1 = unit(sub(e, shp)), u2 = unit(sub(h, e)), n1 = perp(u1);
      // wide haori sleeve: it wraps the upper arm and hangs from the forearm
      const bag = add(mix(e, h, .3), [0, 15 * s]);
      blob(c, [at(shp, [n1, 8 * s]), at(e, [n1, 8.5 * s]), mix(e, h, .42), bag, at(e, [n1, -9 * s], [[0, 1], 6 * s]), at(shp, [n1, -8 * s])]);
      // forearm in bone-white wraps, then the fist
      const keep = c.fillStyle; if (!C.over) limb(c, mix(e, h, .22), h, 8.4 * s, 7.8 * s); c.fillStyle = C.over ? keep : (near ? C.L : C.D); limb(c, mix(e, h, .25), h, 6 * s, 5.5 * s);
      if (!C.over && near) { c.strokeStyle = C.K; const n2 = perp(u2); for (let i = 0; i < 3; i++) { const p = mix(e, h, .42 + i * .18); line(c, at(p, [n2, 3 * s]), at(p, [n2, -3 * s], [u2, 2.5 * s]), 1.1); } }
      c.fillStyle = keep; c.beginPath(); c.arc(h[0] + u2[0] * 2 * s, h[1] + u2[1] * 2 * s, 4.6 * s, 0, Math.PI * 2); c.fill();
    }
    function head() {
      const h = J.head, r = a.dims.head * s, P = (u, v) => at(h, [fw, u * r], [hv, v * r]);
      // swept-back hair: blades streaming behind, alive in the wind
      for (let i = 0; i < 4; i++) { const w = Math.sin(t * 6 + i * 1.3) * .08; poly(c, [P(.1 - i * .15, 1 - i * .2), P(-1.9 - i * .2 + w, 1.05 - i * .45), P(-.4 - i * .1, .55 - i * .3)]); }
      blob(c, [P(0, 1.02), P(-.85, .7), P(-.95, -.15), P(-.55, -.85), P(.45, -.95), P(.85, -.5), P(1.12, -.05), P(.88, .45), P(.45, .95)]);
      poly(c, [P(.3, 1.02), P(1.15, .5), P(.75, .62)]);   // fringe falling over the brow
      if (C.over) return;
      // the eye: a paper slit; in Final Form it burns vermilion
      const e = P(.5, .12), ang = Math.atan2(fw[1], fw[0]);
      c.save(); c.translate(e[0], e[1]); c.rotate(ang - .1 * dir); c.fillStyle = a.eye || C.L; c.beginPath(); c.ellipse(0, 0, r * (a.eye ? .4 : .3), r * (a.eye ? .09 : .1), 0, 0, Math.PI * 2); c.fill(); c.restore();
      if (a.eye) { c.strokeStyle = a.eye; c.lineCap = 'round'; line(c, P(.85, .14), P(1.25, .42), r * .07); }
    }
    function sword() {
      const u = unit(sub(J.hF, J.eF)), n = perp(u), h = J.hF, L = 80 * a.blade * s;
      c.fillStyle = C.over ? C.K : C.L; E.seg(c, at(h, [u, -6 * s]), at(h, [u, 9 * s]), 4.6 * s, 4.2 * s);
      c.fillStyle = C.K; E.seg(c, at(h, [u, 9 * s], [n, -4 * s]), at(h, [u, 9 * s], [n, 4 * s]), 3 * s, 3 * s);
      // a slightly curved blade, paper-pale with a coloured edge
      const b0 = at(h, [u, 11 * s]), b1 = at(h, [u, 11 * s + L], [n, -5 * s * a.blade * dir]), bm = at(mix(b0, b1, .5), [n, -3 * s * dir]);
      c.fillStyle = C.over ? C.K : C.L; c.beginPath(); c.moveTo(...at(b0, [n, 2.2 * s])); c.quadraticCurveTo(...at(bm, [n, 2 * s]), ...b1); c.quadraticCurveTo(...at(bm, [n, -1.6 * s]), ...at(b0, [n, -2.2 * s])); c.closePath(); c.fill();
      if (!C.over) { c.strokeStyle = a.bladeCol || C.K; c.lineWidth = 1.6; c.beginPath(); c.moveTo(...at(b0, [n, 2.2 * s])); c.quadraticCurveTo(...at(bm, [n, 2 * s]), ...b1); c.stroke(); }
    }
  }

  /* ---------------- the Oni Brute: a mountain of a demon in a tiger pelt, iron club in hand ---------------- */
  function oni(c, a, J, pal, over, E, css) {
    const s = a.dims.s, dir = a.dir, C = colors(pal, over, css), t = E.t;
    const tv = J.tv, fN = mul(perp(tv), dir), hip = J.hip, top = J.sh, hv = J.hv, fw = mul(perp(hv), dir);
    // mane behind the head: heavy brush strands that sway
    c.fillStyle = C.K; const h = J.head, r = a.dims.head * s;
    for (let i = 0; i < 8; i++) { const sw = Math.sin(t * 2.4 + i * .8) * 3 * s, base = at(h, [fw, -.3 * r + i * -.06 * r], [hv, .7 * r - i * .22 * r]); poly(c, [at(base, [hv, 6 * s]), at(base, [fw, -30 * s - i * 2 * s], [hv, -14 * s - i * 3 * s], [[1, 0], sw]), at(base, [hv, -6 * s])]); }
    c.fillStyle = C.G; arm(J.sh, J.eB, J.hB, false); leg(J.kB, J.fB, false);
    c.fillStyle = C.K; leg(J.kF, J.fF, true);
    // torso: barrel chest, heavy traps, a gut over the belt
    const mid = mix(hip, top, .5);
    blob(c, [at(top, [fN, 20 * s], [tv, 4 * s]), at(mid, [fN, 25 * s]), at(hip, [tv, 12 * s], [fN, 22 * s]), at(hip, [fN, 15 * s]), at(hip, [fN, -16 * s]), at(mid, [fN, -21 * s]), at(top, [fN, -18 * s], [tv, 9 * s]), at(J.neck, [tv, 4 * s])]);
    if (!C.over) {
      // muscle and war-paint in charcoal and bone
      c.strokeStyle = C.G; c.lineCap = 'round';
      c.lineWidth = 1.6; c.beginPath(); c.moveTo(...at(top, [fN, 4 * s], [tv, -6 * s])); c.quadraticCurveTo(...at(mid, [fN, 22 * s], [tv, 4 * s]), ...at(mid, [fN, 14 * s], [tv, -6 * s])); c.stroke();
      c.strokeStyle = C.L; c.lineWidth = 2.2; for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(...at(mid, [fN, (6 - i * 7) * s], [tv, 8 * s])); c.quadraticCurveTo(...at(mid, [fN, (2 - i * 7) * s], [tv, 0]), ...at(mid, [fN, (5 - i * 7) * s], [tv, -9 * s])); c.stroke(); }
      // tiger-pelt loincloth: bone cloth, ink stripes, ragged hem
      c.fillStyle = C.L; const p0 = at(hip, [tv, 3 * s], [fN, 17 * s]), p1 = at(hip, [tv, 3 * s], [fN, -17 * s]);
      const hem = []; for (let i = 0; i <= 6; i++) { const k = i / 6; hem.push(at(mix(p0, p1, k), [tv, -(19 + (i % 2) * 7 + Math.sin(t * 2 + i) * 1.5) * s])); }
      poly(c, [p0, ...hem, p1]); c.strokeStyle = C.K; c.lineWidth = 1.6; c.stroke();
      c.strokeStyle = C.K; c.lineWidth = 3.2 * s; for (let i = 0; i < 4; i++) { const q = mix(p0, p1, .15 + i * .23); c.beginPath(); c.moveTo(...at(q, [tv, -2 * s])); c.quadraticCurveTo(...at(q, [fN, 4 * s], [tv, -9 * s]), ...at(q, [fN, -1 * s], [tv, -17 * s])); c.stroke(); }
      // rope belt and hanging paper charms
      c.fillStyle = C.D; for (let i = 0; i < 7; i++) { const q = mix(p0, p1, i / 6); c.beginPath(); c.ellipse(q[0], q[1], 4.4 * s, 3.2 * s, Math.atan2(tv[1], tv[0]) + .6, 0, Math.PI * 2); c.fill(); }
      c.fillStyle = C.L; for (const k of [.2, .62]) { const q = mix(p0, p1, k), sw = Math.sin(t * 3 + k * 9) * 2 * s; poly(c, [q, at(q, [fN, 5 * s]), at(q, [fN, 1 * s + sw], [tv, -8 * s]), at(q, [fN, 6 * s + sw], [tv, -10 * s]), at(q, [fN, 2 * s + sw], [tv, -18 * s]), at(q, [fN, -2 * s + sw], [tv, -11 * s]), at(q, [fN, 1 * s + sw], [tv, -8 * s])]); }
    }
    head();
    c.fillStyle = C.K; arm(J.sh, J.eF, J.hF, true);
    club();

    function leg(k, f, near) {
      limb(c, hip, k, 21 * s, 16 * s, 3 * s); limb(c, k, f, 15 * s, 11 * s, 2 * s);
      // bare clawed foot with a bone anklet
      poly(c, [at(f, [[0, 1], -4 * s], [[dir, 0], -7 * s]), at(f, [[dir, 0], 15 * s], [[0, 1], 3 * s]), at(f, [[dir, 0], -8 * s], [[0, 1], 4 * s])]);
      if (!C.over && near) { c.fillStyle = C.L; for (let i = 0; i < 3; i++) poly(c, [at(f, [[dir, 0], (9 + i * 2.5) * s], [[0, 1], 2 * s]), at(f, [[dir, 0], (13 + i * 2.5) * s], [[0, 1], 4.5 * s]), at(f, [[dir, 0], (10 + i * 2.5) * s], [[0, 1], 4 * s])]); const ku = unit(sub(f, k)), kn = perp(ku); c.strokeStyle = C.L; line(c, at(f, [ku, -7 * s], [kn, 6 * s]), at(f, [ku, -7 * s], [kn, -6 * s]), 2.4 * s); c.fillStyle = C.K; }
    }
    function arm(shp, e, hd, near) {
      limb(c, shp, e, 19 * s, 15 * s, 4 * s); limb(c, e, hd, 15 * s, 12 * s, 2 * s);
      c.beginPath(); c.arc(hd[0], hd[1], 9 * s, 0, Math.PI * 2); c.fill();
      if (!C.over) { const u = unit(sub(hd, e)), n = perp(u), b = mix(e, hd, .55), keep = c.fillStyle; c.fillStyle = near ? C.L : C.D;
        poly(c, [at(b, [n, 8 * s], [u, -5 * s]), at(b, [n, 8 * s], [u, 5 * s]), at(b, [n, -8 * s], [u, 5 * s]), at(b, [n, -8 * s], [u, -5 * s])]);
        if (near) { c.fillStyle = C.K; for (let i = -1; i <= 1; i++) poly(c, [at(b, [n, 8 * s], [u, i * 3.5 * s - 1.5 * s]), at(b, [n, 13 * s], [u, i * 3.5 * s]), at(b, [n, 8 * s], [u, i * 3.5 * s + 1.5 * s])]); }
        c.fillStyle = keep; }
    }
    function head() {
      const P = (u, v) => at(h, [fw, u * r], [hv, v * r]);
      // horns first, bone-white and curving forward
      c.fillStyle = C.L; for (const [u0, k] of [[-.15, .9], [.45, 1]]) { c.beginPath(); c.moveTo(...P(u0 - .25, .7)); c.quadraticCurveTo(...P(u0 - .1, 1.8 * k), ...P(u0 + .55, 2.05 * k)); c.quadraticCurveTo(...P(u0 + .15, 1.45 * k), ...P(u0 + .25, .72)); c.closePath(); c.fill(); if (!C.over) { c.strokeStyle = C.K; c.lineWidth = 1.6; c.stroke(); } }
      c.fillStyle = C.K; blob(c, [P(-.2, 1), P(-.95, .55), P(-.95, -.45), P(-.4, -1.05), P(.65, -1.08), P(1.08, -.55), P(1.18, .05), P(1.0, .55), P(.45, .95)]);
      if (C.over) return;
      // heavy brow, burning eye, tusks, a grim mouth
      c.fillStyle = C.L; const e = P(.58, .14), ang = Math.atan2(fw[1], fw[0]);
      c.save(); c.translate(e[0], e[1]); c.rotate(ang + .35 * dir); c.beginPath(); c.ellipse(0, 0, r * .3, r * .15, 0, 0, Math.PI * 2); c.fill(); c.fillStyle = '#e04a2a'; c.beginPath(); c.arc(r * .08 * dir, 0, r * .09, 0, Math.PI * 2); c.fill(); c.restore();
      c.fillStyle = C.K; poly(c, [P(.15, .42), P(1.05, .3), P(.95, .12), P(.2, .26)]);
      c.fillStyle = C.L; for (const u of [.55, .92]) poly(c, [P(u - .09, -.5), P(u + .02, -.05), P(u + .09, -.5)]);
      c.strokeStyle = C.G; c.lineWidth = 1.6; c.beginPath(); c.moveTo(...P(.4, -.55)); c.lineTo(...P(1.12, -.48)); c.stroke();
    }
    function club() {
      // kanabo: an iron-studded club, thickening to its head
      const u = unit(sub(J.hF, J.eF)), n = perp(u), h0 = at(J.hF, [u, -10 * s]), L = 90 * s, h1 = at(J.hF, [u, L]);
      c.fillStyle = C.K; poly(c, [at(h0, [n, 3.4 * s]), at(J.hF, [u, 14 * s], [n, 4 * s]), at(h1, [n, 10 * s]), at(h1, [u, 4 * s], [n, 7 * s]), at(h1, [u, 4 * s], [n, -7 * s]), at(h1, [n, -10 * s]), at(J.hF, [u, 14 * s], [n, -4 * s]), at(h0, [n, -3.4 * s])]);
      if (C.over) return;
      c.fillStyle = C.L; for (let i = 0; i < 5; i++) for (const side of [-1, 0, 1]) { const q = at(J.hF, [u, (34 + i * 12) * s], [n, side * (4.5 + i * 1.1) * s]); c.beginPath(); c.arc(q[0], q[1], 1.9 * s, 0, Math.PI * 2); c.fill(); }
      c.strokeStyle = C.L; line(c, at(J.hF, [u, 18 * s], [n, 5 * s]), at(J.hF, [u, 18 * s], [n, -5 * s]), 2 * s);
      c.beginPath(); c.arc(...at(h0, [u, -3 * s]), 3.4 * s, 0, Math.PI * 2); c.lineWidth = 1.8; c.stroke();
    }
  }

  root.FFFighters = { hero, oni };
})(window);
