// Final Form cutscene engine: the parts every cutscene page shares (limb rig and tube shading, fighters,
// rivals, scarf ribbons, audio synth, captions, the frame loop). Edit it HERE, then run
// `node tools/build-cuts.mjs`, which copies it into every page in cut/ between the <engine> markers.
// It runs inside each page's private scope, so these functions read that page's own constants and state.

function track(t, keys) { if (t <= keys[0][0]) return keys[0][1]; for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) { const [t0, v0] = keys[i - 1], [t1, v1, e] = keys[i]; const k = E[e || 'io'](clamp((t - t0) / (t1 - t0 || 1))); return typeof v0 === 'object' ? mix(v0, v1, k) : lerp(v0, v1, k); } return keys[keys.length - 1][1]; }

function solve(p, x, s, f, air = 0) {
  const th = 30 * s, sh = 29 * s, to = 40 * s, ua = 24 * s, fa = 23 * s;
  const v = (a, L) => [Math.sin(a) * L * f, Math.cos(a) * L], add = (a, b) => [a[0] + b[0], a[1] + b[1]];
  const kF = v(p.lF, th), ftF = add(kF, v(p.sF, sh)), kB = v(p.lB, th), ftB = add(kB, v(p.sB, sh));
  const drop = Math.max(ftF[1], ftB[1]); const hip = [x, G - drop - air];
  const P = o => [hip[0] + o[0], hip[1] + o[1]];
  const shp = [Math.sin(p.lean) * to * f, -Math.cos(p.lean) * to], hd = p.lean + p.head;
  const neck = add(shp, [Math.sin(hd) * 5 * s * f, -Math.cos(hd) * 5 * s]);
  const head = add(shp, [Math.sin(hd) * 15.5 * s * f, -Math.cos(hd) * 15.5 * s]);
  const eF = add(shp, v(p.aF, ua)), hF = add(eF, v(p.fF, fa)), eB = add(shp, v(p.aB, ua)), hB = add(eB, v(p.fB, fa));
  return { hip, sh: P(shp), neck: P(neck), head: P(head), eF: P(eF), hF: P(hF), eB: P(eB), hB: P(hB), kF: P(kF), ftF: P(ftF), kB: P(kB), ftB: P(ftB), s, f, hd };
}

function line(g, pts) { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.stroke(); }

// smooth limb: quadratic through the joint so knees/elbows read as gentle curves
function limb(g, a, b, c) { g.beginPath(); g.moveTo(a[0], a[1]); const m1 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], m2 = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2]; g.lineTo(m1[0], m1[1]); g.quadraticCurveTo(b[0], b[1], m2[0], m2[1]); g.lineTo(c[0], c[1]); g.stroke(); }

function drawFigure(g, J, o) {
  const w = o.w * J.s; g.lineCap = 'round'; g.lineJoin = 'round';
  if (o.rim) { g.strokeStyle = o.rim; g.lineWidth = w * 1.12 + 2.6; limb(g, J.hip, J.kB, J.ftB); limb(g, J.sh, J.eB, J.hB); line(g, [J.hip, J.neck]); limb(g, J.hip, J.kF, J.ftF); limb(g, J.sh, J.eF, J.hF); g.fillStyle = o.rim; g.beginPath(); g.arc(J.head[0], J.head[1], 11 * J.s + 1.3, 0, 7); g.fill(); }
  g.strokeStyle = o.back || o.col; g.lineWidth = w * .9; limb(g, J.hip, J.kB, J.ftB); limb(g, J.sh, J.eB, J.hB);
  if (o.fists) { g.fillStyle = o.back || o.col; g.beginPath(); g.arc(J.hB[0], J.hB[1], w * .78, 0, 7); g.fill(); }
  g.strokeStyle = o.col; g.lineWidth = w * 1.12; line(g, [J.hip, J.neck]);
  g.lineWidth = w; limb(g, J.hip, J.kF, J.ftF); limb(g, J.sh, J.eF, J.hF);
  g.fillStyle = o.col; if (o.fists) { g.beginPath(); g.arc(J.hF[0], J.hF[1], w * .85, 0, 7); g.fill(); }
  g.beginPath(); g.arc(J.head[0], J.head[1], 11 * J.s, 0, 7); g.fill();
  if (false && o.eye) { const ex = J.head[0] + 3.5 * J.s * J.f, ey = J.head[1] - 1.2 * J.s; g.strokeStyle = o.eye; g.lineWidth = 2.2 * J.s * .8; g.beginPath(); g.moveTo(ex - 2.5 * J.s * J.f, ey + .6 * J.s); g.lineTo(ex + 4.5 * J.s * J.f, ey - .4 * J.s); g.stroke(); }
}

function centerline(a, b, c, n = 7) { const m1 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], m2 = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2], P = [a];
  for (let i = 1; i <= 2; i++) P.push([lerp(a[0], m1[0], i / 2), lerp(a[1], m1[1], i / 2)]);
  for (let i = 1; i <= n; i++) { const u = i / n, v = 1 - u; P.push([v * v * m1[0] + 2 * v * u * b[0] + u * u * m2[0], v * v * m1[1] + 2 * v * u * b[1] + u * u * m2[1]]); }
  for (let i = 1; i <= 2; i++) P.push([lerp(m2[0], c[0], i / 2), lerp(m2[1], c[1], i / 2)]); return P; }

function profAt(pr, u) { for (let i = 1; i < pr.length; i++) if (u <= pr[i][0]) { const [u0, w0] = pr[i - 1], [u1, w1] = pr[i]; return lerp(w0, w1, E.s((u - u0) / (u1 - u0 || 1))); } return pr[pr.length - 1][1]; }

// builds a smooth limb shape along a polyline; returns {L,R,P,U,N,W}
function tube(P, prof, s, ex = 0, warp = null) {
  const n = P.length, cum = [0]; for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const tot = cum[n - 1] || 1, L = [], Rr = [], U = [], N = [], Wd = [];
  for (let i = 0; i < n; i++) { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)]; let dx = b[0] - a[0], dy = b[1] - a[1]; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
    const u = cum[i] / tot, w = profAt(prof, u) * s / 2 + ex, nx = -dy, ny = dx; U.push(u); N.push([nx, ny]); Wd.push(w);
    let l = [P[i][0] + nx * w, P[i][1] + ny * w], r = [P[i][0] - nx * w, P[i][1] - ny * w]; if (warp) { [l, r] = warp(l, r, u, [nx, ny]); } L.push(l); Rr.push(r); }
  return { L, R: Rr, P, U, N, W: Wd };
}

function capPts(c, from, to, r, steps = 6) { const a0 = Math.atan2(from[1] - c[1], from[0] - c[0]); let a1 = Math.atan2(to[1] - c[1], to[0] - c[0]); const out = []; let da = a1 - a0; if (da > 0) da -= Math.PI * 2; for (let i = 1; i < steps; i++) { const a = a0 + da * i / steps; out.push([c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r]); } return out; }

function tubePath(g, T, caps = true) { const n = T.P.length; g.beginPath(); g.moveTo(T.L[0][0], T.L[0][1]); for (let i = 1; i < n; i++) g.lineTo(T.L[i][0], T.L[i][1]);
  if (caps) for (const p of capPts(T.P[n - 1], T.L[n - 1], T.R[n - 1], T.W[n - 1])) g.lineTo(p[0], p[1]);
  for (let i = n - 1; i >= 0; i--) g.lineTo(T.R[i][0], T.R[i][1]);
  if (caps) for (const p of capPts(T.P[0], T.R[0], T.L[0], T.W[0])) g.lineTo(p[0], p[1]); g.closePath(); }

// shadow band on the side facing away from the light
function tubeShade(g, T, col, from = 0, to = 1) { const n = T.P.length; let sgn = 0; for (const nn of T.N) sgn += nn[0] * LIGHT[0] + nn[1] * LIGHT[1]; const away = sgn > 0 ? T.R : T.L, side = sgn > 0 ? -1 : 1;
  const idx = []; for (let i = 0; i < n; i++) if (T.U[i] >= from - .001 && T.U[i] <= to + .001) idx.push(i); if (idx.length < 2) return;
  g.fillStyle = col; g.beginPath(); idx.forEach((i, k) => k ? g.lineTo(away[i][0], away[i][1]) : g.moveTo(away[i][0], away[i][1]));
  for (let k = idx.length - 1; k >= 0; k--) { const i = idx[k], w = T.W[i] * .12 * -side; g.lineTo(T.P[i][0] + T.N[i][0] * w, T.P[i][1] + T.N[i][1] * w); } g.closePath(); g.fill(); }

function tubeLight(g, T, col) { const n = T.P.length; let sgn = 0; for (const nn of T.N) sgn += nn[0] * LIGHT[0] + nn[1] * LIGHT[1]; const lit = sgn > 0 ? T.L : T.R, side = sgn > 0 ? 1 : -1;
  g.fillStyle = col; g.beginPath(); lit.forEach((p, i) => { const w = T.W[i] * .78 * side; const x = T.P[i][0] + T.N[i][0] * w, y = T.P[i][1] + T.N[i][1] * w; i ? g.lineTo(x, y) : g.moveTo(x, y); });
  for (let i = n - 1; i >= 0; i--) { const w = T.W[i] * .42 * side; g.lineTo(T.P[i][0] + T.N[i][0] * w, T.P[i][1] + T.N[i][1] * w); } g.closePath(); g.fill(); }

function part(g, T, fill, shade, o, caps = true, light = null) { tubePath(g, T, caps); if (o.flat) { g.fillStyle = o.flat; g.fill(); return; } g.fillStyle = fill; g.fill(); if (shade) { g.save(); tubePath(g, T, caps); g.clip(); tubeShade(g, T, shade); if (light) tubeLight(g, T, light); g.restore(); } tubePath(g, T, caps); g.strokeStyle = INK; g.lineWidth = o.ink; g.stroke(); }

function headShape(g, J, rx, ry, fill, shade, o) { const [x, y] = J.head; g.save(); g.translate(x, y); g.rotate(J.hd * .9 * (J.f > 0 ? 1 : 1)); const e = o.ex || 0;
  g.beginPath(); g.ellipse(0, 0, rx * J.s + e, ry * J.s + e, 0, 0, 7);
  if (o.flat) { g.fillStyle = o.flat; g.fill(); g.restore(); return; }
  g.fillStyle = fill; g.fill(); g.save(); g.clip(); g.fillStyle = shade; g.beginPath(); g.ellipse(-LIGHT[0] * rx * J.s * .55 + J.f * rx * J.s * .15, -LIGHT[1] * ry * J.s * .35, rx * J.s, ry * J.s * 1.05, 0, 0, 7); g.fill(); g.restore();
  g.beginPath(); g.ellipse(0, 0, rx * J.s, ry * J.s, 0, 0, 7); g.strokeStyle = INK; g.lineWidth = o.ink; g.stroke(); g.restore(); }

// warp for baggy pants: trailing edge flutters in the wind
function pantWarp(J, ph) { return (l, r, u, n) => { const f = J.f, k = Math.max(0, u - .15) * (u > .9 ? (1 - u) * 10 : 1); const fl = (Math.sin(now * 11 + u * 7 + ph) * 2.2 + 2.5) * J.s * k; const back = n[0] * -f > 0;
  if (back) l = [l[0] - f * fl, l[1] + Math.sin(now * 9 + u * 5 + ph) * .8 * J.s * k]; else r = [r[0] - f * fl, r[1] + Math.sin(now * 9 + u * 5 + ph) * .8 * J.s * k]; return [l, r]; }; }

// crisp outline-only figure (afterimages)
function drawGhost(g, J, col, a, w) { g.save(); g.globalAlpha = a; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = col; g.lineWidth = w * J.s; for (const [p, q] of SEGS(J)) line(g, [p, q]); g.beginPath(); g.arc(J.head[0], J.head[1], 11 * J.s, 0, 7); g.lineWidth = 2; g.stroke(); g.restore(); }

function auraOutline(J, a, full) {
  const g = ctx; g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
  const pass = (col, alpha, extra) => { g.globalAlpha = alpha; drawHero(g, J, { flat: col, ex: extra / 2 }); };
  const fl = .9 + .1 * Math.sin(now * 23);
  if (full) pass('#a9b2ff', .16 * a * fl, 15);
  pass('#eef2ff', (full ? .5 : .45) * a * fl, 6);
  g.restore();
}

function drawCharge(J) {
  if (t < T.wind || t > T.fire + .05) return; const k = prog(t, T.wind + .1, T.fire), r = 3 + 13 * E.o(k), x = J.hF[0], y = J.hF[1], g = ctx; g.save();
  if (rnd() < .8) spawn(1, () => { const a = rand(0, 6.283), d = rand(40, 90), life = rand(.25, .4); return { x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, vx: -Math.cos(a) * d / life, vy: -Math.sin(a) * d / life, life, s: rand(.7, 1.4), c: pick(['#ffffff', '#9fc0ff']), streak: false }; });
  g.fillStyle = 'rgba(70,120,255,.28)'; g.beginPath(); g.arc(x, y, r * 1.9, 0, 7); g.fill();
  g.fillStyle = '#6f9bff'; g.beginPath(); g.arc(x, y, r * 1.25, 0, 7); g.fill();
  g.fillStyle = '#ffffff'; g.beginPath(); g.arc(x, y, r * .8, 0, 7); g.fill();
  g.strokeStyle = 'rgba(200,220,255,.8)'; g.lineWidth = 1.2; for (let i = 0; i < 2; i++) { g.beginPath(); g.ellipse(x, y, r * 2.4, r * .7, now * (i ? -3 : 4) + i, 0, 7); g.stroke(); }
  g.restore();
}

// the shadow side of a tube as a path (for hatching)
function shadePath(g, T, k = .1) { const n = T.P.length; let sgn = 0; for (const nn of T.N) sgn += nn[0] * LIGHT[0] + nn[1] * LIGHT[1]; const away = sgn > 0 ? T.R : T.L, side = sgn > 0 ? -1 : 1;
  g.beginPath(); away.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); for (let i = n - 1; i >= 0; i--) { const w = T.W[i] * k * -side; g.lineTo(T.P[i][0] + T.N[i][0] * w, T.P[i][1] + T.N[i][1] * w); } g.closePath(); }

// hand-inked hatching in the shadows
function hatch(g, T, col = 'rgba(0,0,0,.42)', gap = 3.4, ang = .8, caps = true, k = .1) { g.save(); tubePath(g, T, caps); g.clip(); shadePath(g, T, k); g.clip();
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; T.P.forEach((p, i) => { const w = T.W[i] + 4; x0 = Math.min(x0, p[0] - w); y0 = Math.min(y0, p[1] - w); x1 = Math.max(x1, p[0] + w); y1 = Math.max(y1, p[1] + w); });
  const dx = Math.cos(ang), dy = Math.sin(ang), L = Math.hypot(x1 - x0, y1 - y0); g.strokeStyle = col; g.lineWidth = .9; g.beginPath();
  for (let d = -L; d < L; d += gap) { const cx = (x0 + x1) / 2 - dy * d, cy = (y0 + y1) / 2 + dx * d; g.moveTo(cx - dx * L, cy - dy * L); g.lineTo(cx + dx * L, cy + dy * L); } g.stroke(); g.restore(); }

function shadedTube(g, T, fill, shade, light, ink, caps = true, hatchCol) { part(g, T, fill, shade, { ink }, caps, light); if (hatchCol) { hatch(g, T, hatchCol, 3.2, .85, caps); tubePath(g, T, caps); g.strokeStyle = INK; g.lineWidth = ink; g.stroke(); } }

function drawOni(g, J) { const S = ONI, s = J.s, f = J.f, ink = 2.7;
  const arm = (e, h) => tube(centerline(J.sh, e, h), S.arm, s), leg = (k, ft) => tube(centerline(J.hip, k, ft), S.leg, s, 0, (l, r, u, n) => { const fl = Math.sin(now * 3 + u * 5) * 1.5 * s * u; return [[l[0] + fl, l[1]], [r[0] + fl, r[1]]]; });
  const hand = (h, e, c, cs) => { const a = Math.atan2(h[1] - e[1], h[0] - e[0]), r = 10 * s; g.save(); g.translate(h[0], h[1]); g.rotate(a);
    for (const k of [-.6, 0, .6]) { g.beginPath(); g.moveTo(r * .8, r * k - 2.6 * s); g.quadraticCurveTo(r * 1.65, r * k - 1 * s, r * 1.55, r * k + 4.5 * s); g.quadraticCurveTo(r * 1.25, r * k + 1.5 * s, r * .8, r * k + 2.4 * s); g.closePath(); fillStroke(g, '#2a2724', 1.6); }
    g.beginPath(); g.arc(0, 0, r, 0, 7); g.fillStyle = c; g.fill(); g.save(); g.clip(); g.rotate(-a); g.fillStyle = cs; g.beginPath(); g.arc(-LIGHT[0] * r * .75, -LIGHT[1] * r * .75, r * 1.05, 0, 7); g.fill(); g.restore();
    g.beginPath(); g.arc(0, 0, r, 0, 7); g.strokeStyle = INK; g.lineWidth = ink; g.stroke(); g.lineWidth = 1.2; g.strokeStyle = 'rgba(0,0,0,.45)'; for (const k of [-.35, .2]) { g.beginPath(); g.moveTo(r * .35, r * k); g.lineTo(r * .9, r * k + r * .05); g.stroke(); } g.restore(); };
  const wraps = T => { for (const u of [.6, .68, .76, .84]) band(g, T, u, S.wrap, 3.4 * s, 1.03); for (const u of [.6, .68, .76, .84]) band(g, T, u + .035, 'rgba(0,0,0,.25)', 1, 1.03); };
  const hem = (T, c) => { const n = T.P.length, p = T.P[n - 1], nn = T.N[n - 1], w = T.W[n - 1] + 1; const pts = [[p[0] + nn[0] * w, p[1] + nn[1] * w]]; for (let i = 1; i < 7; i++) { const k = i / 7, x = lerp(p[0] + nn[0] * w, p[0] - nn[0] * w, k), y = lerp(p[1] + nn[1] * w, p[1] - nn[1] * w, k); pts.push([x, y + (i % 2 ? 9 : 2) * s * .5]); } pts.push([p[0] - nn[0] * w, p[1] - nn[1] * w]); pts.push([p[0] - nn[0] * w, p[1] - 14]); pts.push([p[0] + nn[0] * w, p[1] - 14]); pathPoly(g, pts); g.fillStyle = c; g.fill(); g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); pts.slice(0, 8).forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.stroke(); };
  const foot = (ft, c) => { g.beginPath(); g.moveTo(ft[0] - 6 * s * f, ft[1] - 2); g.quadraticCurveTo(ft[0] + 6 * s * f, ft[1] - 7 * s, ft[0] + 14 * s * f, ft[1] + 2); g.lineTo(ft[0] - 7 * s * f, ft[1] + 3); g.closePath(); fillStroke(g, c, 2.2); };
  // back limbs
  const lB = leg(J.kB, J.ftB); shadedTube(g, lB, '#1d1b17', S.clothS, null, ink, false, 'rgba(0,0,0,.4)'); hem(lB, '#1d1b17'); foot(J.ftB, S.backS);
  const aB = arm(J.eB, J.hB); shadedTube(g, aB, S.back, S.backS, null, ink, true, 'rgba(0,0,0,.35)'); wraps(aB); hand(J.hB, J.eB, S.back, S.backS);
  // torso, scars, rope belt
  const tor = tube(torsoPts(J), S.torso, s); shadedTube(g, tor, S.skin, S.skinS, S.skinL, ink, true, 'rgba(0,0,0,.38)');
  g.strokeStyle = 'rgba(30,26,22,.8)'; g.lineWidth = 1.3; const m1 = along(tor, .72, .2), m2 = along(tor, .6, -.1), m3 = along(tor, .78, -.7); g.beginPath(); g.moveTo(m1[0], m1[1]); g.quadraticCurveTo(m2[0], m2[1], m3[0], m3[1]); g.stroke();
  for (const [u0, o0, u1, o1] of [[.45, .6, .62, -.2], [.66, .7, .74, .15]]) { const a = along(tor, u0, o0), b = along(tor, u1, o1); g.strokeStyle = S.scar; g.lineWidth = 1.6; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
  // mane: falls from the back of the head, following its tilt
  const H = J.head; g.save(); g.translate(H[0], H[1]); g.rotate(J.hd * .8 * f); { const r0 = 12 * s, pts = [[f * r0 * .2, -r0 * 1.05]]; for (let i = 0; i <= 9; i++) { const k = i / 9, sw = Math.sin(now * 3.2 + i * .9) * 2.5 * s * k; pts.push([-f * (r0 * .55 + k * 26 * s) + sw, -r0 * .9 + k * 30 * s + (i % 2 ? 7 * s : 0)]); } pts.push([-f * r0 * .2, r0 * .6]); pathPoly(g, pts); fillStroke(g, '#dcd7cd', 2.2); g.save(); pathPoly(g, pts); g.clip(); g.strokeStyle = 'rgba(0,0,0,.22)'; g.lineWidth = 1; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(-f * (r0 * .3 + i * 4 * s), -r0 * .9 + i * 2 * s); g.quadraticCurveTo(-f * (r0 * .9 + i * 5 * s), r0 * .2, -f * (r0 + i * 6 * s), r0 * 1.4 + i * 3 * s); g.stroke(); } g.restore(); } g.restore();
  const nk = tube([J.sh, J.neck, J.head], [[0, S.neck], [1, S.neck * .6]], s); part(g, nk, S.skin, S.skinS, { ink }, false);
  const lF = leg(J.kF, J.ftF); shadedTube(g, lF, S.cloth, S.clothS, S.clothL, ink, false, 'rgba(0,0,0,.4)'); hem(lF, S.cloth); foot(J.ftF, S.skinS);
  g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 1.2; for (const [a, b, off] of [[.2, .6, .3], [.45, .95, -.35]]) { g.beginPath(); for (let u = a; u <= b; u += .05) { const p = along(lF, u, off); u === a ? g.moveTo(p[0], p[1]) : g.lineTo(p[0], p[1]); } g.stroke(); }
  band(g, tor, .07, S.rope, 9 * s, 1.08); band(g, tor, .07, 'rgba(0,0,0,.25)', 2, 1.08); const kn = along(tor, .05, .6); g.fillStyle = S.rope; g.beginPath(); g.ellipse(kn[0], kn[1], 6 * s, 5 * s, 0, 0, 7); g.fill(); g.strokeStyle = INK; g.lineWidth = 2; g.stroke();
  g.strokeStyle = S.rope; g.lineWidth = 3.5 * s; g.beginPath(); g.moveTo(kn[0], kn[1]); g.quadraticCurveTo(kn[0] - 6 * s * f, kn[1] + 18 * s, kn[0] - 2 * s * f + Math.sin(now * 3) * 2, kn[1] + 30 * s); g.stroke();
  // the oni mask
  g.save(); g.translate(J.head[0], J.head[1]); g.rotate(J.hd * .8 * f); const r = 12 * s;
  for (const sd of [-1, 1]) { g.beginPath(); const bx = sd * r * .5 + f * r * .12; g.moveTo(bx - sd * 5 * s, -r * .72); g.quadraticCurveTo(bx + sd * r * 1.1, -r * 1.1, bx + sd * r * .95, -r * 2.2); g.quadraticCurveTo(bx + sd * r * .4, -r * 1.35, bx + sd * 6 * s, -r * .55); g.closePath(); fillStroke(g, sd === -f ? S.boneS : S.bone, 2); }
  g.beginPath(); g.moveTo(-r * .85, -r * .6); g.quadraticCurveTo(0, -r * 1.05, r * .85, -r * .6); g.lineTo(r * .95, r * .2); g.quadraticCurveTo(r * .7, r * 1.05, 0, r * 1.15); g.quadraticCurveTo(-r * .7, r * 1.05, -r * .95, r * .2); g.closePath(); fillStroke(g, S.bone, 2.4);
  g.save(); g.clip(); g.fillStyle = S.boneS; g.beginPath(); g.ellipse(-f * r * .7, r * .2, r * .6, r * 1.2, 0, 0, 7); g.fill(); g.fillStyle = S.red; g.fillRect(-r, -r * .15, r * .3, r * .08); g.fillRect(r * .7, -r * .15, r * .3, r * .08); g.restore();
  const ex = f * r * .12; g.fillStyle = '#0b0807'; for (const sd of [-1, 1]) { g.beginPath(); g.moveTo(ex + sd * r * .12, -r * .22); g.lineTo(ex + sd * r * .62, -r * .38); g.lineTo(ex + sd * r * .5, -r * .02); g.closePath(); g.fill(); }
  g.strokeStyle = INK; g.lineWidth = 2.6; g.beginPath(); g.moveTo(ex - r * .66, -r * .46); g.lineTo(ex - r * .1, -r * .3); g.moveTo(ex + r * .66, -r * .46); g.lineTo(ex + r * .1, -r * .3); g.stroke();
  g.fillStyle = '#120c0a'; g.beginPath(); g.moveTo(ex - r * .55, r * .45); g.quadraticCurveTo(ex, r * .3, ex + r * .55, r * .45); g.quadraticCurveTo(ex, r * .9, ex - r * .55, r * .45); g.fill();
  g.fillStyle = S.bone; for (const sd of [-1, 1]) { g.beginPath(); g.moveTo(ex + sd * r * .38, r * .42); g.lineTo(ex + sd * r * .3, r * .72); g.lineTo(ex + sd * r * .2, r * .4); g.fill(); }
  g.restore();
  // front arm
  const aF = arm(J.eF, J.hF); shadedTube(g, aF, S.skin, S.skinS, S.skinL, ink, true, 'rgba(0,0,0,.35)'); wraps(aF);
  g.strokeStyle = 'rgba(30,26,22,.75)'; g.lineWidth = 1.2; const b1 = along(aF, .15, .6), b2 = along(aF, .22, 0), b3 = along(aF, .16, -.6); g.beginPath(); g.moveTo(b1[0], b1[1]); g.quadraticCurveTo(b2[0], b2[1], b3[0], b3[1]); g.stroke();
  hand(J.hF, J.eF, S.skin, S.skinS); }

function drawWarden(g, J) { const S = WAR, s = J.s, f = J.f, ink = 2.6;
  const arm = (e, h) => tube(centerline(J.sh, e, h), S.arm, s), leg = (k, ft) => tube(centerline(J.hip, k, ft), S.leg, s);
  // cape: pinned at both shoulders, falls by its own weight, flares slightly at the hem
  { const sway = Math.sin(now * 1.4) * 5 * s, a = [J.sh[0] + 9 * s * f, J.sh[1] - 3 * s], b = [J.sh[0] - 15 * s * f, J.sh[1] + 1 * s], hemY = Math.max(J.ftF[1], J.ftB[1]) - 22 * s;
    const outer = [b[0] - 24 * s * f + sway, hemY], inner = [a[0] - 2 * s * f + sway * .4, hemY - 6 * s]; const pts = [a, [J.sh[0] - 3 * s * f, J.sh[1] - 6 * s], b];
    pts.push([b[0] - 12 * s * f + sway * .3, lerp(b[1], hemY, .45)]); pts.push(outer); for (let i = 1; i < 8; i++) { const k = i / 8; pts.push([lerp(outer[0], inner[0], k), lerp(outer[1], inner[1], k) + (i % 2 ? 7 : 0) * s + Math.sin(now * 2.4 + i) * 1.5 * s]); } pts.push(inner);
    pathPoly(g, pts); fillStroke(g, S.cloak, 2.4); g.save(); pathPoly(g, pts); g.clip(); g.fillStyle = S.cloakS; g.beginPath(); g.moveTo(b[0], b[1]); g.lineTo(outer[0], outer[1]); g.lineTo(outer[0] + 14 * s * f, hemY + 10 * s); g.lineTo(b[0] + 10 * s * f, b[1] + 20 * s); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 1.2; for (let i = 1; i < 5; i++) { const k = i / 5, x0 = lerp(b[0], a[0], k), x1 = lerp(outer[0], inner[0], k); g.beginPath(); g.moveTo(x0, J.sh[1] + 6 * s); g.quadraticCurveTo(lerp(x0, x1, .5) - f * 3 * s, (J.sh[1] + hemY) / 2, x1, hemY); g.stroke(); } g.restore(); }
  const plate = (T, u0, u1, c, cs, cl) => { const pts = []; for (let i = 0; i < T.P.length; i++) if (T.U[i] >= u0 && T.U[i] <= u1) pts.push([T.L[i][0] + T.N[i][0] * 2, T.L[i][1] + T.N[i][1] * 2]); for (let i = T.P.length - 1; i >= 0; i--) if (T.U[i] >= u0 && T.U[i] <= u1) pts.push([T.R[i][0] - T.N[i][0] * 2, T.R[i][1] - T.N[i][1] * 2]); pathPoly(g, pts); fillStroke(g, c, 2.2); g.save(); pathPoly(g, pts); g.clip(); shadePath(g, T, .1); g.fillStyle = cs; g.fill(); g.restore(); band(g, T, u0 + .01, S.brass, 2.2 * s, 1.08); };
  const gaunt = (h, e) => { const a = Math.atan2(h[1] - e[1], h[0] - e[0]), r = 9.5 * s; g.save(); g.translate(h[0], h[1]); g.rotate(a); g.beginPath(); g.roundRect(-r * .6, -r * .9, r * 1.8, r * 1.8, r * .35); fillStroke(g, S.iron, 2.4); g.save(); g.clip(); g.fillStyle = S.ironS; g.fillRect(-r, r * .2, r * 3, r); g.restore(); g.strokeStyle = INK; g.lineWidth = 1.3; for (const k of [-.3, .25]) { g.beginPath(); g.moveTo(r * .5, r * k); g.lineTo(r * 1.15, r * k); g.stroke(); } g.restore(); };
  const sabaton = (ft) => { g.beginPath(); g.moveTo(ft[0] - 8 * s * f, ft[1] - 9 * s); g.lineTo(ft[0] + 8 * s * f, ft[1] - 8 * s); g.quadraticCurveTo(ft[0] + 17 * s * f, ft[1] - 4 * s, ft[0] + 18 * s * f, ft[1] + 2); g.lineTo(ft[0] - 10 * s * f, ft[1] + 2); g.closePath(); fillStroke(g, S.iron, 2.4); };
  const pauldron = (sh, e) => { const a = Math.atan2(e[1] - sh[1], e[0] - sh[0]); g.save(); g.translate(sh[0], sh[1]); g.rotate(a - Math.PI / 2); for (let i = 2; i >= 0; i--) { const y = i * 4.5 * s, w = (12 - i * 1.2) * s; g.beginPath(); g.moveTo(-w, y + 4 * s); g.quadraticCurveTo(-w * 1.05, y - 9 * s, 0, y - 10 * s); g.quadraticCurveTo(w * 1.05, y - 9 * s, w, y + 4 * s); g.quadraticCurveTo(0, y + 8 * s, -w, y + 4 * s); g.closePath(); fillStroke(g, i === 0 ? S.iron : S.ironS, 2.4); g.strokeStyle = S.brass; g.lineWidth = 1.6 * s; g.beginPath(); g.moveTo(-w * .9, y + 6 * s); g.quadraticCurveTo(0, y + 11.5 * s, w * .9, y + 6 * s); g.stroke(); } g.fillStyle = S.brass; g.beginPath(); g.arc(0, -6 * s, 2.2 * s, 0, 7); g.fill(); g.restore(); };
  // back limbs
  const lB = leg(J.kB, J.ftB); shadedTube(g, lB, S.dark, S.darkS, null, ink); plate(lB, .56, .95, S.ironS, '#1d1f24'); sabaton(J.ftB);
  const aB = arm(J.eB, J.hB); shadedTube(g, aB, S.dark, S.darkS, null, ink); plate(aB, .55, .92, S.ironS, '#1d1f24'); gaunt(J.hB, J.eB); pauldron(J.sh, J.eB);
  // cuirass
  const tor = tube(torsoPts(J), S.torso, s); shadedTube(g, tor, S.iron, S.ironS, S.ironL, ink, true, 'rgba(0,0,0,.3)');
  g.save(); tubePath(g, tor); g.clip(); for (let u = .34; u < .9; u += .14) band(g, tor, u, 'rgba(10,10,12,.45)', 1, 1.1); g.restore(); band(g, tor, .97, S.brass, 2.5 * s, 1); band(g, tor, .24, S.brass, 2.5 * s, 1.02);
  // tassets over the thighs
  const lF = leg(J.kF, J.ftF); shadedTube(g, lF, S.dark, S.darkS, null, ink); plate(lF, .56, .95, S.iron, S.ironS); sabaton(J.ftF);
  for (const [T, c] of [[lB, S.ironS], [lF, S.iron]]) { const a = along(T, .04), b = along(T, .34); const n = a[3], w = a[2] * 1.12; pathPoly(g, [[a[0] + n[0] * w, a[1] + n[1] * w], [a[0] - n[0] * w, a[1] - n[1] * w], [b[0] - n[0] * w * 1.1, b[1] - n[1] * w * 1.1], [b[0] + n[0] * w * 1.1, b[1] + n[1] * w * 1.1]]); fillStroke(g, c, 2.2); g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 1.2; for (const k of [.33, .66]) { const p = along(T, .02 + .34 * k); g.beginPath(); g.moveTo(p[0] + n[0] * w, p[1] + n[1] * w); g.lineTo(p[0] - n[0] * w, p[1] - n[1] * w); g.stroke(); } }
  // helm: dome, flared neck guard, crescent crest, black faceplate with a slit
  const H = J.head; g.save(); g.translate(H[0], H[1]); g.rotate(J.hd * .7 * f); const r = 9.4 * s;
  for (let i = 1; i >= 0; i--) { const y = r * (.25 + i * .3), w = r * (1.15 + i * .18); g.beginPath(); g.moveTo(-w - f * r * .2, y + r * .35); g.quadraticCurveTo(-w, y - r * .25, 0, y - r * .35); g.quadraticCurveTo(w, y - r * .25, w - f * r * .2, y + r * .35); g.quadraticCurveTo(0, y + r * .1, -w - f * r * .2, y + r * .35); fillStroke(g, i ? S.ironS : S.iron, 2.2); }
  g.beginPath(); g.ellipse(0, -r * .1, r * 1.05, r * 1.0, 0, Math.PI, 0); g.lineTo(r * 1.05, r * .2); g.lineTo(-r * 1.05, r * .2); g.closePath(); fillStroke(g, S.iron, 2.4);
  g.save(); g.clip(); g.fillStyle = S.ironS; g.beginPath(); g.ellipse(-f * r * .6, r * .2, r * .7, r * 1.4, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.18)'; g.beginPath(); g.ellipse(f * r * .25, -r * .75, r * .5, r * .16, -.3 * f, 0, 7); g.fill(); g.restore();
  g.beginPath(); g.roundRect(-r * .55 + f * r * .3, -r * .15, r * 1.1, r * 1.05, r * .25); fillStroke(g, '#0e0f12', 2.2); g.fillStyle = '#5e646e'; g.fillRect(-r * .45 + f * r * .3, r * .12, r * .9, r * .09);
  g.beginPath(); g.moveTo(-r * .15, -r * .95); g.quadraticCurveTo(-r * 1.05, -r * 1.3, -r * .95, -r * 1.9); g.quadraticCurveTo(-r * .65, -r * 1.35, 0, -r * 1.15); g.quadraticCurveTo(r * .65, -r * 1.35, r * .95, -r * 1.9); g.quadraticCurveTo(r * 1.05, -r * 1.3, r * .15, -r * .95); g.closePath(); fillStroke(g, S.brass, 2); g.restore();
  // front arm
  const aF = arm(J.eF, J.hF); shadedTube(g, aF, S.dark, S.darkS, null, ink); plate(aF, .55, .92, S.iron, S.ironS); gaunt(J.hF, J.eF); pauldron(J.sh, J.eF); }

function drawHollow(g, J) { const S = HOL, s = J.s, f = J.f, ink = 2.2;
  const arm = (e, h) => tube(centerline(J.sh, e, h), S.arm, s), leg = (k, ft) => tube(centerline(J.hip, k, ft), S.leg, s);
  const shreds = (x, y, n, len, ph, w0) => { for (let i = 0; i < n; i++) { const L = len * (.7 + .5 * ((i * 37) % 10) / 10), pts = [], pts2 = []; for (let k = 0; k <= 10; k++) { const u = k / 10, sw = Math.sin(now * 3.2 + u * 4 + i * 1.7 + ph) * 9 * u + wind * -f * 10 * u * u; const cx = x + (i - n / 2) * 8 * s * (.4 + u) - f * u * 14 * s + sw, cy = y + u * L; const w = w0 * (1 - u * .9) * s; pts.push([cx - w, cy]); pts2.unshift([cx + w, cy]); } pathPoly(g, pts.concat(pts2)); g.fillStyle = i % 2 ? '#0c0c0f' : '#16161b'; g.fill(); } };
  const claws = (h, e) => { const a = Math.atan2(h[1] - e[1], h[0] - e[0]); g.save(); g.translate(h[0], h[1]); g.rotate(a); g.fillStyle = S.body; g.beginPath(); g.ellipse(2 * s, 0, 6 * s, 4.5 * s, 0, 0, 7); g.fill(); g.strokeStyle = INK; g.lineWidth = 1.8; g.stroke();
    const cs = f; for (const k of [-1, -.35, .3, .9]) { g.beginPath(); g.moveTo(5 * s, k * 3 * s); g.quadraticCurveTo(16 * s, k * 5 * s - cs * 1 * s, 19 * s, k * 5.5 * s + cs * 8 * s); g.lineWidth = 1.7 * s; g.strokeStyle = '#0b0b0e'; g.stroke(); g.lineWidth = .8; g.strokeStyle = S.rim; g.stroke(); } g.restore(); };
  const smoke = (ft, ph) => { for (let i = 0; i < 6; i++) { const k = ((now * .5 + i / 6 + ph) % 1), x = ft[0] + Math.sin(i * 2.3 + now) * 10 * s - f * k * 30, y = ft[1] - k * 40 * s, r = (6 + k * 10) * s; const sg = g.createRadialGradient(x, y, 0, x, y, r); sg.addColorStop(0, `rgba(10,10,13,${.6 * (1 - k)})`); sg.addColorStop(1, 'rgba(10,10,13,0)'); g.fillStyle = sg; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } };
  // shredded cloak behind
  g.save(); g.beginPath(); g.rect(-200, -200, W + 400, G - 2 + 200); g.clip(); shreds(J.sh[0] - 6 * s * f, J.sh[1] - 4 * s, 7, 72 * s, 0, 3.4); g.restore();
  const lB = leg(J.kB, J.ftB); part(g, lB, S.bodyS, null, { ink }); smoke(J.ftB, .3);
  const aB = arm(J.eB, J.hB); part(g, aB, S.bodyS, null, { ink }); claws(J.hB, J.eB);
  const tor = tube(torsoPts(J), S.torso, s); part(g, tor, S.body, S.bodyS, { ink }, true, null);
  g.strokeStyle = S.rim; g.lineWidth = 1; for (const u of [.55, .64, .73, .82]) { const a = along(tor, u, .75), b = along(tor, u + .03, 0), c = along(tor, u, -.75); g.beginPath(); g.moveTo(a[0], a[1]); g.quadraticCurveTo(b[0], b[1], c[0], c[1]); g.stroke(); }
  const lF = leg(J.kF, J.ftF); part(g, lF, S.body, S.bodyS, { ink }); smoke(J.ftF, .7);
  // rim light on the lit edge of each limb
  for (const T of [tor, lF]) { let sgn = 0; for (const nn of T.N) sgn += nn[0] * LIGHT[0] + nn[1] * LIGHT[1]; const lit = sgn > 0 ? T.L : T.R; g.strokeStyle = S.rim; g.lineWidth = 1.6; g.beginPath(); lit.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke(); }
  // hood + mask
  const H = J.head, r = 10 * s; g.save(); g.translate(H[0], H[1]); g.rotate(J.hd * .8 * f);
  g.beginPath(); g.moveTo(-f * r * 1.5, r * 1.4); g.quadraticCurveTo(-f * r * 1.9, -r * 1.2, f * r * .2, -r * 1.55); g.quadraticCurveTo(f * r * 1.3, -r * 1.2, f * r * 1.05, r * .9); g.closePath(); fillStroke(g, '#0d0d10', 2.2);
  g.beginPath(); g.ellipse(f * r * .25, r * .1, r * .72, r * 1.05, -.12 * f, 0, 7); fillStroke(g, S.mask, 2.2); g.save(); g.clip(); g.fillStyle = S.maskS; g.beginPath(); g.ellipse(-f * r * .3, r * .5, r * .7, r * 1.3, 0, 0, 7); g.fill(); g.restore();
  g.fillStyle = '#060607'; for (const sd of [-1, 1]) { g.beginPath(); const x = f * r * .25 + sd * r * .3; g.moveTo(x - r * .14, -r * .15); g.quadraticCurveTo(x + sd * r * .1, -r * .3, x + r * .14, -r * .1); g.quadraticCurveTo(x + sd * .02 * r, r * .45, x - r * .14, -r * .15); g.fill(); }
  g.strokeStyle = 'rgba(40,38,34,.8)'; g.lineWidth = 1.1; g.beginPath(); g.moveTo(f * r * .45, -r * .95); g.lineTo(f * r * .3, -r * .55); g.lineTo(f * r * .48, -r * .38); g.lineTo(f * r * .36, r * .05); g.moveTo(f * r * .3, -r * .55); g.lineTo(f * r * .1, -r * .5); g.stroke(); g.restore();
  shreds(J.sh[0] + 4 * s * f, J.sh[1], 3, 40 * s, 2, 2.4);
  const aF = arm(J.eF, J.hF); part(g, aF, S.body, S.bodyS, { ink }); claws(J.hF, J.eF);
  let sgn = 0; for (const nn of aF.N) sgn += nn[0] * LIGHT[0] + nn[1] * LIGHT[1]; const lit = sgn > 0 ? aF.L : aF.R; g.strokeStyle = S.rim; g.lineWidth = 1.4; g.beginPath(); lit.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke(); }

function drawBrawler(g, J) { const S = BRW, s = J.s, f = J.f, ink = 2.5;
  const arm = (e, h) => tube(centerline(J.sh, e, h), S.arm, s), leg = (k, ft) => tube(centerline(J.hip, k, ft), S.leg, s);
  const fist = (h, e, c, cs) => { const a = Math.atan2(h[1] - e[1], h[0] - e[0]), r = 8.6 * s; g.save(); g.translate(h[0], h[1]); g.rotate(a); const box = () => { g.beginPath(); g.roundRect(-r * .5, -r * .85, r * 1.55, r * 1.7, r * .35); }; box(); fillStroke(g, S.tape, 2.3); g.save(); box(); g.clip(); g.fillStyle = S.tapeS; g.fillRect(-r, r * .25, r * 3, r); g.restore(); g.strokeStyle = 'rgba(90,80,70,.6)'; g.lineWidth = 1; for (const k of [-.45, 0, .45]) { g.beginPath(); g.moveTo(-r * .45, r * k); g.lineTo(r * 1, r * k + r * .15); g.stroke(); } g.restore(); };
  const veins = T => { g.strokeStyle = 'rgba(80,45,28,.55)'; g.lineWidth = 1; const a = along(T, .62, .2), b = along(T, .72, -.1), c = along(T, .84, .15); g.beginPath(); g.moveTo(a[0], a[1]); g.quadraticCurveTo(b[0], b[1], c[0], c[1]); g.stroke(); const d = along(T, .2, .65), e2 = along(T, .26, .05), f2 = along(T, .2, -.55); g.strokeStyle = 'rgba(60,32,18,.7)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(d[0], d[1]); g.quadraticCurveTo(e2[0], e2[1], f2[0], f2[1]); g.stroke(); };
  const bootF = (T, ft, c) => { const lw = T.W[T.P.length - 1]; g.beginPath(); g.moveTo(ft[0] - lw * f, ft[1] - lw * 1.4); g.lineTo(ft[0] - (lw + 2) * f, ft[1] + lw + 1); g.lineTo(ft[0] + (lw * 2.4) * f, ft[1] + lw + 1); g.quadraticCurveTo(ft[0] + lw * 2.6 * f, ft[1], ft[0] + lw * .8 * f, ft[1] - lw * .6); g.lineTo(ft[0] + lw * f, ft[1] - lw * 1.4); g.closePath(); fillStroke(g, c, 2.3); g.fillStyle = '#3a3734'; g.fillRect(ft[0] - (lw + 2) * (f > 0 ? 1 : -1) * (f > 0 ? 1 : 0) - (f < 0 ? lw * 2.4 : 0), ft[1] + lw - 2, lw * 4.4, 3); };
  const lB = leg(J.kB, J.ftB); shadedTube(g, lB, '#3c3f2b', S.cargoS, null, ink, true, 'rgba(0,0,0,.3)'); bootF(lB, J.ftB, S.bootS); band(g, lB, .82, '#141412', 3 * s);
  const aB = arm(J.eB, J.hB); shadedTube(g, aB, S.back, S.backS, null, ink, true, 'rgba(40,20,10,.35)'); fist(J.hB, J.eB);
  // torso: skin, then the tank top over it
  const tor = tube(torsoPts(J), S.torso, s); shadedTube(g, tor, S.skin, S.skinS, S.skinL, ink, true, 'rgba(40,20,10,.3)');
  g.save(); tubePath(g, tor); g.clip(); const t0 = along(tor, .0), t1 = along(tor, .86); const n = t0[3]; pathPoly(g, [[t0[0] + n[0] * 60, t0[1] + n[1] * 60], [t0[0] - n[0] * 60, t0[1] - n[1] * 60], [t1[0] - n[0] * t1[2] * .55, t1[1] - n[1] * t1[2] * .55], [t1[0] - f * 2, t1[1] + 8 * s], [t1[0] + n[0] * t1[2] * .55, t1[1] + n[1] * t1[2] * .55]]); g.fillStyle = S.top; g.fill(); shadePath(g, tor, .1); g.fillStyle = S.topS; g.fill(); g.restore();
  hatch(g, tor, 'rgba(0,0,0,.35)'); tubePath(g, tor); g.strokeStyle = INK; g.lineWidth = ink; g.stroke();
  band(g, tor, .05, '#2d2f22', 7 * s, 1.06);
  const nk = tube([J.sh, J.neck, J.head], [[0, S.neck], [1, S.neck * .78]], s); part(g, nk, S.skin, S.skinS, { ink }, false);
  const lF = leg(J.kF, J.ftF); shadedTube(g, lF, S.cargo, S.cargoS, S.cargoL, ink, true, 'rgba(0,0,0,.3)'); bootF(lF, J.ftF, S.boot); band(g, lF, .82, '#141412', 3 * s);
  const pk = along(lF, .38, .05); g.save(); g.translate(pk[0], pk[1]); g.rotate(Math.atan2(pk[3][1], pk[3][0]) + Math.PI / 2); g.beginPath(); g.roundRect(-7 * s, -8 * s, 14 * s, 16 * s, 2 * s); fillStroke(g, S.cargoL, 1.6); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(-7 * s, -8 * s, 14 * s, 4 * s); g.restore();
  // head: shaved, heavy brow shadow, beard, scar
  const H = J.head, r = 9.6 * s; g.save(); g.translate(H[0], H[1]); g.rotate(J.hd * .9);
  g.beginPath(); g.ellipse(0, 0, r, r * 1.12, 0, 0, 7); g.fillStyle = S.skin; g.fill(); g.save(); g.clip(); g.fillStyle = S.skinS; g.beginPath(); g.ellipse(-f * r * .6, r * .35, r * .8, r * 1.3, 0, 0, 7); g.fill();
  g.fillStyle = 'rgba(30,16,10,.65)'; g.fillRect(-r * 1.2 + f * r * .25, -r * .2, r * 2.4, r * .32);
  g.fillStyle = S.beard; g.beginPath(); g.moveTo(-r * 1.1, r * .25); g.quadraticCurveTo(f * r * .2, r * .45, r * 1.1, r * .2); g.lineTo(r * 1.1, r * 1.3); g.lineTo(-r * 1.1, r * 1.3); g.closePath(); g.fill();
  g.fillStyle = 'rgba(255,240,225,.22)'; g.beginPath(); g.ellipse(f * r * .3, -r * .62, r * .45, r * .2, -.3 * f, 0, 7); g.fill(); g.restore();
  g.beginPath(); g.ellipse(0, 0, r, r * 1.12, 0, 0, 7); g.strokeStyle = INK; g.lineWidth = ink; g.stroke();
  g.fillStyle = S.skinS; g.beginPath(); g.ellipse(-f * r * .35, r * .05, r * .22, r * .3, 0, 0, 7); g.fill(); g.stroke();
  g.strokeStyle = 'rgba(240,215,195,.7)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(f * r * .2, -r * .95); g.lineTo(f * r * .55, -r * .35); g.stroke(); g.restore();
  const aF = arm(J.eF, J.hF); shadedTube(g, aF, S.skin, S.skinS, S.skinL, ink, true, 'rgba(40,20,10,.3)'); veins(aF); fist(J.hF, J.eF); }

function drawRivalKind(g, J, o = {}) {
  if (RIVAL_KIND === 'none') return; const fn = RIVALS[RIVAL_KIND]; if (!fn) return drawRivalOld(g, J, o);
  if (!o.flat && !o.lit) { g.save(); g.lineJoin = 'round'; g.lineCap = 'round'; fn(g, J); g.restore(); return; }
  // silhouettes and flashes: render once offscreen, then tint
  const cv = g.canvas, T0 = g.getTransform(); if (!_rvOff || _rvOff.width !== cv.width || _rvOff.height !== cv.height) { _rvOff = document.createElement('canvas'); _rvOff.width = cv.width; _rvOff.height = cv.height; }
  const oc = _rvOff.getContext('2d'); oc.setTransform(1, 0, 0, 1, 0, 0); oc.globalCompositeOperation = 'source-over'; oc.globalAlpha = 1; oc.clearRect(0, 0, cv.width, cv.height);
  oc.setTransform(T0); oc.lineJoin = 'round'; oc.lineCap = 'round'; fn(oc, J); oc.setTransform(1, 0, 0, 1, 0, 0);
  oc.globalCompositeOperation = o.flat ? 'source-in' : 'source-atop'; oc.fillStyle = o.flat || 'rgba(236,242,255,.82)'; oc.fillRect(0, 0, cv.width, cv.height); oc.globalCompositeOperation = 'source-over';
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); if (o.ex) { const d = o.ex * Math.hypot(T0.a, T0.b); for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; g.drawImage(_rvOff, Math.cos(a) * d, Math.sin(a) * d); } } g.drawImage(_rvOff, 0, 0); g.restore(); }

function drawRival(g, J, o = {}) { return drawRivalKind(g, J, o); }

function Ribbon(n, len, w0, w1) { return { n, len, w0, w1, p: [], o: [], ok: false }; }

function ribbonPoly(R) { const L = [], Rr = []; for (let i = 0; i < R.n; i++) { const a = R.p[Math.max(0, i - 1)], b = R.p[Math.min(R.n - 1, i + 1)]; let dx = b[0] - a[0], dy = b[1] - a[1]; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d; const w = lerp(R.w0, R.w1, i / (R.n - 1)) / 2 * (i === R.n - 1 ? .4 : 1); L.push([R.p[i][0] - dy * w, R.p[i][1] + dx * w]); Rr.push([R.p[i][0] + dy * w, R.p[i][1] - dx * w]); } return L.concat(Rr.reverse()); }

function drawScarfTails(g, col, dark) {
  for (const [R, c] of [[tails[1], dark], [tails[0], col]]) { if (!R.ok) continue; const poly = ribbonPoly(R); g.fillStyle = c; g.beginPath(); poly.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill(); }
}

// the wrap sits over the neck and up to the chin, with a knot at the back where the tails leave
function drawScarfWrap(g, J, col, dark) {
  const s = J.s, f = J.f; g.save(); g.translate(J.neck[0], J.neck[1] + 1.5 * s); g.rotate(J.hd * .8); g.lineCap = 'round';
  g.fillStyle = dark; g.beginPath(); g.ellipse(0, 3.2 * s, 10.5 * s, 5 * s, 0, 0, 7); g.fill();
  g.fillStyle = col; g.beginPath(); g.ellipse(.5 * s * f, -1.2 * s, 10 * s, 4.6 * s, -.1 * f, 0, 7); g.fill();
  g.strokeStyle = dark; g.lineWidth = 1.3 * s; g.beginPath(); g.moveTo(-8 * s, 1.4 * s); g.quadraticCurveTo(0, 3.6 * s, 8 * s * f, .8 * s); g.stroke();
  g.fillStyle = dark; g.beginPath(); g.ellipse(-8.5 * s * f, 1.5 * s, 3.4 * s, 3 * s, 0, 0, 7); g.fill();
  g.restore();
}

function ac() { try { if (!AC) { AC = new (window.AudioContext || window.webkitAudioContext)(); buildBus(); } if (AC.state === 'suspended') AC.resume(); } catch (e) { } return AC; }

function makeIR(sec) { const sr = AC.sampleRate, n = sr * sec | 0, b = AC.createBuffer(2, n, sr); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let lp = 0; for (let i = 0; i < n; i++) { const k = i / n; lp += (Math.random() * 2 - 1 - lp) * (.5 - .42 * k); d[i] = lp * Math.pow(1 - k, 2.6) * Math.min(1, i / (sr * .015)); } } return b; }

function makeNoise(sec, brown) { const sr = AC.sampleRate, n = sr * sec | 0, b = AC.createBuffer(1, n, sr), d = b.getChannelData(0); let l = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; if (brown) { l = (l + .02 * w) / 1.02; d[i] = l * 3.5; } else d[i] = w; } return b; }

function outp(node, o = {}) { const { dry = 1, wet = .3, clean = false, pan = 0 } = o; let n = node; if (pan) { const p = AC.createStereoPanner(); p.pan.value = pan; n.connect(p); n = p; } if (dry) { const g = AC.createGain(); g.gain.value = dry; n.connect(g).connect(clean ? CLEAN : BUS); } if (wet) { const g = AC.createGain(); g.gain.value = wet; n.connect(g).connect(VERB); } }

function amp(t0, a, peak, hold, rel) { const g = AC.createGain(); g.gain.setValueAtTime(.0001, t0); g.gain.exponentialRampToValueAtTime(Math.max(peak, .0002), t0 + a); g.gain.setValueAtTime(Math.max(peak, .0002), t0 + a + hold); g.gain.exponentialRampToValueAtTime(.0001, t0 + a + hold + rel); return g; }

function shaper(drive) { const s = AC.createWaveShaper(), n = 1024, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(x * drive) / Math.tanh(drive); } s.curve = c; s.oversample = '2x'; return s; }

function filt(type, f, q = .7) { const b = AC.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }

function osc(type, f, t0, t1) { const o = AC.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t0); o.start(t0); o.stop(t1 + .05); return keep(o); }

function nz(t0, t1, brown) { const s = AC.createBufferSource(); s.buffer = brown ? BROWN : NOISE; s.loop = true; s.start(t0, Math.random() * 2); s.stop(t1 + .05); return keep(s); }

function ramp(g, t0, t1, v) { g.gain.setValueAtTime(.0001, t0); g.gain.exponentialRampToValueAtTime(v, t1 - .012); g.gain.linearRampToValueAtTime(0, t1); }

// unlock audio: iPhones mute Web Audio when the ringer switch is on silent unless a media element is playing
function silentWav() { const n = 4000, b = new Uint8Array(44 + n), v = new DataView(b.buffer), w = (o, str) => [...str].forEach((c, i) => b[o + i] = c.charCodeAt(0)); w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true); b.fill(128, 44); let bin = ''; b.forEach(x => bin += String.fromCharCode(x)); return 'data:audio/wav;base64,' + btoa(bin); }

function unlock() { ac(); if (!AC) return;
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { }
  try { const bf = AC.createBuffer(1, 1, 22050), src = AC.createBufferSource(); src.buffer = bf; src.connect(AC.destination); src.start(0); } catch (e) { }
  try { if (!window.__sil) { const a = new Audio(silentWav()); a.loop = true; a.setAttribute('playsinline', ''); a.play().catch(() => { }); window.__sil = a; } else window.__sil.play().catch(() => { }); } catch (e) { }
  try { AC.resume().then(sndLabel); } catch (e) { } setTimeout(sndLabel, 400); }

function sndLabel() { const b = document.getElementById('snd'); if (!b) return; b.textContent = !soundOn ? 'Sound off' : !audReady ? 'Loading sound…' : 'Sound on'; b.classList.toggle('on', soundOn); }

function spaced(str, x, y, font, sp, col) { ctx.font = font; ctx.fillStyle = col; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; const ws = [...str].map(c => ctx.measureText(c).width), tot = ws.reduce((a, b) => a + b, 0) + sp * (str.length - 1); let cx = x - tot / 2; [...str].forEach((c, i) => { ctx.fillText(c, cx, y); cx += ws[i] + sp; }); return tot; }

function lowerThird(a, title, rank, accent, titleCol, rankCol, lbPx) {
  // the attack's name as a broadcast caption: a black skewed bar, a tier-coloured tab, condensed title, mono rank line
  const L = String(rank).trim()[0], col = BC.tier[L] || BC.paper;
  ctx.save(); ctx.globalAlpha = Math.min(1, a * 1.2); ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  ctx.font = '900 30px "Big Shoulders Display", Impact, sans-serif'; const tw = ctx.measureText(title).width;
  ctx.font = '700 12px "Chivo Mono", ui-monospace, monospace'; const rk = String(rank).replace(/ {2,}/g, '  '), rw = ctx.measureText(rk).width;
  const bw = 34 + Math.max(tw, rw) + 26, bh = 62, x = 36, y = H - lbPx - 18 - bh, slide = (1 - Math.min(1, a * 1.5)) * -40;
  ctx.translate(slide, 0);
  ctx.save(); ctx.translate(x, y); ctx.transform(1, 0, -.18, 1, 0, 0); ctx.fillStyle = BC.black; ctx.fillRect(0, 0, bw, bh); ctx.fillStyle = col; ctx.fillRect(0, 0, 10, bh); ctx.restore();
  ctx.fillStyle = BC.paper; ctx.font = '900 30px "Big Shoulders Display", Impact, sans-serif'; ctx.fillText(title, x + 24, y + 33);
  ctx.fillStyle = col; ctx.font = '700 12px "Chivo Mono", ui-monospace, monospace'; ctx.fillText(rk, x + 22, y + 51);
  ctx.restore(); }

function frame(ms) { const tt = ms / 1000, dt = Math.min(.05, Math.max(0, tt - last || 0)); last = tt; if (!window.__freeze) { let sdt = step(dt); if (playing && soundOn && audReady && !AUD.paused) { let g = 0; while (realT < AUD.currentTime - .03 && playing && g++ < 30) sdt = step(1 / 120); } if (__rm) shake = 0; flash = Math.min(flash, __rm ? .2 : .32); /* full-screen flashes stay well short of white (photosensitivity) */ render(sdt); if (__q && __q.skipped) finalStinger(t - __q.skipped); } requestAnimationFrame(frame); }
// ---- pacing: the game can ask for just part of an attack, faster ("quick"), or trim its end card ----
// play message: { ff: 'play', pace: { from, fromOff, to, toOff, speed, minSp } }, names are keys of the page's T.
// from/to are timeline marks; speed scales playback. In speedAt, values under .2 are the hit-stop freeze and .2–1 is
// slow motion: minSp sets how hard the freeze holds (higher = shorter), noSlow skips the slow motion entirely.
let __q = null;
// reduced motion (the viewer's system setting): no screen shake, flashes capped, see frame()
const __rm = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } })();
function __qsp(v) { if (!__q) return v; if (v < .2) return Math.max(__q.minSp, v); return __q.noSlow ? 1 : v; }
function __paceStart(k) {
  __q = null; speedMul = 1;
  if (!k) return;
  const from = k.from ? (T[k.from] ?? 0) + (k.fromOff || 0) : 0, to = k.to ? (T[k.to] ?? T.end) + (k.toOff || 0) : T.end + 1;
  if (from > 0 && window.__at) window.__at(from);
  __q = { to, minSp: k.minSp ?? 0, noSlow: !!k.noSlow, skip: k.skip || null }; speedMul = k.speed || 1;
}

// ---- Fight Broadcast look: the shared arena backdrop and the closing card every attack ends on ----
// Colours match the game's interface: cobalt and signal yellow, a black stage floor, hot pink only for Mythic.
const BC = { cobalt: '#1f3cff', sig: '#ffd400', hot: '#ff4f7a', paper: '#f3f1ea', black: '#0b0b0d',
  tier: { S: '#ff4f7a', A: '#ffd400', B: '#a77bff', C: '#18c3b5', D: '#6f86ff', E: '#b9b6ad', '✕': '#ff4f4f' } };
try { for (const f of ['900 40px "Big Shoulders Display"', '700 14px "Chivo Mono"']) document.fonts.load(f); } catch (e) { }
// the arena: cobalt left, a yellow slab on the right with halftone, a black floor with a yellow lip and stage lines
function broadcastBg() {
  const c = document.createElement('canvas'); c.width = (W + 160) * DPR; c.height = (H + 160) * DPR;
  const g = c.getContext('2d'); g.setTransform(DPR, 0, 0, DPR, 80 * DPR, 80 * DPR);
  g.fillStyle = BC.cobalt; g.fillRect(-80, -80, W + 160, G + 80);
  const slab = () => { g.beginPath(); g.moveTo(600, -80); g.lineTo(W + 80, -80); g.lineTo(W + 80, G); g.lineTo(430, G); g.closePath(); };
  g.fillStyle = BC.sig; slab(); g.fill();
  // halftone: dots grow toward the right edge, clipped to the slab (print-broadcast texture, not a gradient)
  g.save(); slab(); g.clip(); g.fillStyle = 'rgba(0,0,0,.16)';
  for (let y = -70, row = 0; y < G; y += 13, row++) for (let x = 420 + (row % 2) * 6.5; x < W + 80; x += 13) { const r = .7 + 3 * Math.max(0, (x - 430) / (W - 430)); g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
  g.restore();
  // a faint cobalt-side scanline band, the "studio" wall
  g.fillStyle = 'rgba(255,255,255,.06)'; for (let y = -60; y < G - 40; y += 6) g.fillRect(-80, y, 520, 2);
  // stage floor
  g.fillStyle = BC.black; g.fillRect(-80, G, W + 160, H - G + 80);
  g.fillStyle = BC.sig; g.fillRect(-80, G, W + 160, 3);
  g.strokeStyle = 'rgba(243,241,234,.07)'; g.lineWidth = 1;
  for (let i = -12; i <= 12; i++) { g.beginPath(); g.moveTo(W / 2 + i * 34, G + 3); g.lineTo(W / 2 + i * 150, H + 80); g.stroke(); }
  for (const y of [G + 24, G + 58, G + 104]) { g.beginPath(); g.moveTo(-80, y); g.lineTo(W + 80, y); g.stroke(); }
  return c;
}
// "2 0   D E A L T" → "20 DEALT"; text that isn't letter-spaced ("SPARK FIST") is left alone
function unspace(s) { s = String(s); const words = s.split(/ {3}/); if (!words.every(w => w.split(' ').every(ch => [...ch].length <= 1))) return s;
  return words.map(w => w.replace(/ /g, '')).join(' '); }
// The closing card: a broadcast lower-third that slams in, not a big letter on a glow.
// s = seconds since the card started; L = tier letter (or ✕ for a miss).
function broadcastCard(s, L, rarity, name, dmg) {
  const col = BC.tier[L] || BC.paper, mythic = L === 'S', E3 = x => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
  const k = E3(s / .22), k2 = E3((s - .08) / .25);
  ctx.save(); ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.globalAlpha = .16 * k; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
  const y = H - 168, bw = 640, x0 = -bw + (bw + 40) * k;
  if (mythic) { ctx.fillStyle = BC.hot; ctx.fillRect(0, y - 40, W * k, 30); ctx.fillStyle = BC.black; ctx.font = '700 15px "Chivo Mono", ui-monospace, monospace'; ctx.textBaseline = 'middle'; ctx.fillText('MYTHIC ANSWER  ·  BREAKING', 24 + (1 - k) * -200, y - 25); }
  // black band, skewed
  ctx.save(); ctx.translate(x0, y); ctx.transform(1, 0, -.2, 1, 0, 0); ctx.fillStyle = BC.black; ctx.fillRect(0, 0, bw, 112); ctx.fillStyle = col; ctx.fillRect(bw - 8, 0, 8, 112); ctx.restore();
  // tier tile
  ctx.save(); ctx.translate(x0 + 18, y - 14); ctx.transform(1, 0, -.14, 1, 0, 0); ctx.fillStyle = col; ctx.fillRect(0, 0, 120, 140); ctx.restore();
  ctx.fillStyle = BC.black; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '900 118px "Big Shoulders Display", Impact, sans-serif'; ctx.fillText(L, x0 + 70, y + 62);
  // text block
  ctx.textAlign = 'left'; ctx.globalAlpha = k2; const tx = x0 + 160;
  ctx.font = '700 15px "Chivo Mono", ui-monospace, monospace'; ctx.fillStyle = col; ctx.textBaseline = 'alphabetic'; ctx.fillText(unspace(rarity), tx, y + 30);
  ctx.font = '900 50px "Big Shoulders Display", Impact, sans-serif'; ctx.fillStyle = BC.paper; ctx.fillText(unspace(name), tx, y + 76);
  ctx.font = '700 14px "Chivo Mono", ui-monospace, monospace'; ctx.fillStyle = 'rgba(243,241,234,.8)'; ctx.fillText(unspace(dmg), tx, y + 100);
  // points box
  if (window.__pts != null && s > .15) { const n = Math.round(window.__pts * E3((s - .15) / .35)), bx = Math.min(W - 150, x0 + bw - 40);
    ctx.globalAlpha = E3((s - .15) / .15); ctx.fillStyle = BC.sig; ctx.fillRect(bx, y + 14, 120, 84); ctx.fillStyle = BC.black; ctx.textAlign = 'center';
    ctx.font = '900 52px "Big Shoulders Display", Impact, sans-serif'; ctx.fillText('+' + n, bx + 60, y + 66); ctx.font = '700 12px "Chivo Mono", ui-monospace, monospace'; ctx.fillText('POINTS', bx + 60, y + 88); }
  ctx.restore();
}

// ---- pacing: optional skip, to drop a stretch of an attack (pace.skip = [fromMark, fromOff, toMark, toOff]) ----
// Called by each page's step loop right after time advances. Events inside the skipped stretch still fire once,
// so the state they set (who is where, what is gone) stays consistent; their particles are cleared.
function __paceSkip() {
  if (!__q || !__q.skip || __q.skipped) return;
  const [fm, fo, tm, to] = __q.skip, a = (T[fm] ?? 0) + (fo || 0), b = (T[tm] ?? 0) + (to || 0);
  if (t < a) return;
  __q.skipped = b; const jump = b - t; t = b; realT += jump;
  try { parts.length = 0; ghosts.length = 0; streaks.length = 0; ripples.length = 0; } catch (e) { }
}
// The Mythic's broadcast stinger over the cut: a hot-pink slam, FINAL FORM and K.O., for ~0.9 s after a skip lands.
function finalStinger(k) { if (k < 0 || k > .9) return;
  const a = k < .12 ? k / .12 : k > .7 ? 1 - (k - .7) / .2 : 1, sl = 1 - Math.pow(1 - Math.min(1, k / .18), 3);
  ctx.save(); ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.globalAlpha = a;
  ctx.fillStyle = BC.hot; ctx.fillRect(0, H / 2 - 92, W * sl, 184); ctx.fillStyle = BC.black; ctx.fillRect(W - W * sl, H / 2 + 60, W, 26);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = BC.black; ctx.font = '900 132px "Big Shoulders Display", Impact, sans-serif'; ctx.fillText('FINAL FORM', W / 2 + (1 - sl) * -300, H / 2 - 12);
  ctx.fillStyle = BC.sig; ctx.font = '700 16px "Chivo Mono", ui-monospace, monospace'; ctx.fillText('MYTHIC  ·  K.O.  ·  SIGNAL LOST', W / 2, H / 2 + 73);
  ctx.restore(); }
