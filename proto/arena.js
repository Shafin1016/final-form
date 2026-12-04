/* Final Form — the arena: a mountain shrine at dusk, in ink.
   Depth by value: pale sky and misty ridges far back (pre-rendered once per palette), the torii and lanterns in mid
   grey, the fighters in full ink, a dark foreground at the edges. Live pieces: lantern glow, mist, falling petals. */
(function (root) {
  const { W, H, GY } = root.FFEngine;
  const X0 = -480, Y0 = -160, SW = 1920, SH = 660, K = .6;   // soft-layer canvas: world rect and resolution
  const cache = {};
  const rnd = (() => { let a = 9; return () => { a = a * 16807 % 2147483647; return a / 2147483647; }; })();
  const RIDGES = [0, 1].map(i => { const pts = []; let y = 0; for (let x = X0; x <= X0 + SW; x += 40) { y = y * .6 + (rnd() - .5) * (i ? 70 : 110); pts.push([x, (i ? 330 : 270) + y + Math.sin(x / (i ? 170 : 260)) * (i ? 30 : 50)]); } return pts; });
  const CLOUDS = Array.from({ length: 6 }, () => [rnd() * 1500 - 300, 60 + rnd() * 170, 120 + rnd() * 220, 6 + rnd() * 8]);

  function soft(key, pal, css, mixC) {
    if (cache[key]) return cache[key];
    const mk = () => { const cv = document.createElement('canvas'); cv.width = SW * K; cv.height = SH * K; const c = cv.getContext('2d'); c.scale(K, K); c.translate(-X0, -Y0); return [cv, c]; };
    const [sky, s] = mk(), [far, f] = mk();
    // sky: cooler at the top, warm light low on the horizon; a large moon with a halo; thin cloud
    const g = s.createLinearGradient(0, Y0, 0, 420); g.addColorStop(0, css(mixC(pal.paper, pal.mid, .2))); g.addColorStop(.75, css(mixC(pal.paper, [255, 250, 238], .35))); g.addColorStop(1, css(pal.paper));
    s.fillStyle = g; s.fillRect(X0, Y0, SW, SH);
    const halo = s.createRadialGradient(760, 150, 50, 760, 150, 200); halo.addColorStop(0, css(mixC(pal.paper, [255, 252, 244], .7), .7)); halo.addColorStop(1, css(pal.paper, 0));
    s.fillStyle = halo; s.fillRect(500, -60, 520, 420);
    s.fillStyle = css(mixC(pal.paper, [255, 253, 247], .75)); s.beginPath(); s.arc(760, 150, 54, 0, Math.PI * 2); s.fill();
    s.fillStyle = css(pal.wash, .16); for (const [x, y, w, h] of CLOUDS) { s.beginPath(); s.ellipse(x, y, w, h, 0, 0, Math.PI * 2); s.fill(); }
    // far ridges fading into mist, a pagoda on the far ridge, pines on the near one
    RIDGES.forEach((r, i) => {
      const top = i ? 270 : 200, bot = i ? 430 : 380, gr = f.createLinearGradient(0, top, 0, bot);
      gr.addColorStop(0, css(pal.wash, i ? .5 : .3)); gr.addColorStop(1, css(pal.wash, 0));
      f.fillStyle = gr; f.beginPath(); f.moveTo(X0, bot + 40); for (const p of r) f.lineTo(...p); f.lineTo(X0 + SW, bot + 40); f.closePath(); f.fill();
      if (i) { f.fillStyle = css(pal.wash, .55); for (let k = 2; k < r.length - 2; k += 3) { const [x, y] = r[k]; for (let j = 0; j < 3; j++) { const h = 14 + j * 5, xx = x + j * 9 - 9; f.beginPath(); f.moveTo(xx, y - h); f.lineTo(xx + 5, y + 2); f.lineTo(xx - 5, y + 2); f.fill(); } } }
    });
    f.fillStyle = css(pal.wash, .45); const px = 150, py = RIDGES[0][Math.round((px - X0) / 40)][1] + 6;
    for (let i = 0; i < 5; i++) { const y = py - 12 - i * 13, w = 30 - i * 4; f.beginPath(); f.moveTo(px - w, y + 3); f.quadraticCurveTo(px, y - 4, px + w, y + 3); f.lineTo(px + w * .6, y + 8); f.lineTo(px - w * .6, y + 8); f.fill(); f.fillRect(px - w * .45, y + 8, w * .9, 6); }
    f.fillRect(px - 1, py - 86, 2, 14);
    return (cache[key] = { sky, far });
  }
  let mistSprite = null, glowSprite = null;
  function sprites() {
    if (mistSprite) return; const mk = (w, h, stops) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d'), g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); stops.forEach(([o, col]) => g.addColorStop(o, col)); c.setTransform(1, 0, 0, h / w, 0, 0); c.fillStyle = g; c.fillRect(0, 0, w, w); return cv; };
    mistSprite = mk(256, 48, [[0, 'rgba(255,250,240,.9)'], [1, 'rgba(255,250,240,0)']]);
    glowSprite = mk(128, 128, [[0, 'rgba(255,190,110,.55)'], [.4, 'rgba(255,170,90,.18)'], [1, 'rgba(255,160,80,0)']]);
  }
  const par = (E, k) => [(E.cam.x - W / 2) * (1 - k), (E.cam.y - root.FFEngine.CY) * (1 - k)];   // parallax offset for depth k (1 = with the fighters)

  function back(c, E, pal, css, mixC) {
    sprites();
    const neg = E.post.neg, drawSoft = (L, k) => { const [ox, oy] = par(E, k); c.drawImage(L, X0 + ox, Y0 + oy, SW, SH); };
    const A = soft('base', E.basePal, css, mixC);
    c.globalAlpha = 1 - neg * .999; drawSoft(A.sky, .08); c.globalAlpha = 1;
    if (neg > 0) { const B = soft('neg', E.negPal, css, mixC); c.globalAlpha = neg; drawSoft(B.sky, .08); c.globalAlpha = 1; }
    c.globalAlpha = 1 - E.post.sun * .7; drawSoft((neg > .5 ? soft('neg', E.negPal, css, mixC) : A).far, .2); c.globalAlpha = 1;
    // the torii frames the duel, in mid grey so the fighters stay the darkest thing on screen
    const [tx, ty] = par(E, .9), mid = css(mixC(pal.ink, pal.paper, .42)), dark = css(mixC(pal.ink, pal.paper, .3));
    c.save(); c.translate(tx, ty);
    c.fillStyle = mid;
    for (const x of [200, 768]) { c.beginPath(); c.moveTo(x - 9, 150); c.lineTo(x + 9, 150); c.lineTo(x + 11, GY + 2); c.lineTo(x - 11, GY + 2); c.fill(); c.fillStyle = dark; c.fillRect(x - 13, GY - 26, 26, 28); c.fillStyle = mid; }
    c.fillRect(170, 194, 628, 13);                                                // nuki
    c.fillRect(472, 152, 24, 44); c.fillStyle = dark; c.fillRect(476, 158, 16, 30); c.fillStyle = mid;   // plaque
    c.beginPath(); c.moveTo(140, 128); c.quadraticCurveTo(484, 150, 828, 128); c.lineTo(820, 142); c.quadraticCurveTo(484, 162, 148, 142); c.fill();   // kasagi, upturned
    c.fillRect(160, 146, 648, 8);
    // paper lanterns hanging from the beam, each with a slow sway and warm light
    for (const [x, ph] of [[236, 0], [732, 2]]) {
      const sw = Math.sin(E.t * 1.3 + ph) * 3, lx = x + sw, ly = 238;
      c.strokeStyle = mid; c.lineWidth = 1.4; c.beginPath(); c.moveTo(x, 207); c.lineTo(lx, ly - 18); c.stroke();
      c.globalCompositeOperation = 'lighter'; c.globalAlpha = (.75 + Math.sin(E.t * 9 + ph) * .08 + Math.sin(E.t * 23 + ph) * .05) * (1 - neg); c.drawImage(glowSprite, lx - 64, ly - 64); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
      c.fillStyle = css(mixC(pal.paper, [255, 236, 200], .5)); c.beginPath(); c.ellipse(lx, ly, 12, 17, 0, 0, Math.PI * 2); c.fill();
      c.strokeStyle = css(pal.ink, .35); c.lineWidth = .8; for (const dy of [-9, -3, 3, 9]) { const w = 12 * Math.sqrt(1 - (dy / 17) ** 2); c.beginPath(); c.moveTo(lx - w, ly + dy); c.lineTo(lx + w, ly + dy); c.stroke(); }
      c.fillStyle = dark; c.fillRect(lx - 7, ly - 19, 14, 4); c.fillRect(lx - 7, ly + 15, 14, 4);
    }
    c.restore();
    // mist drifting at the fighters' feet
    for (let i = 0; i < 5; i++) { const x = ((E.t * (8 + i * 3) + i * 260) % 1400) - 300; c.globalAlpha = .28 * (1 - neg); c.drawImage(mistSprite, x, GY - 46 + (i % 2) * 14, 420, 70); }
    c.globalAlpha = 1;
    // the stone dais: a lit top surface in perspective, a dark front face with block seams
    const vx = 484 + par(E, .9)[0] * 0, vy = 250, top = GY + 22;
    c.fillStyle = css(pal.ground); c.fillRect(-W, GY, W * 3, 22);
    c.strokeStyle = css(mixC(pal.ground, pal.ink, .16)); c.lineWidth = .9;
    for (let x = -360; x <= 1320; x += 92) { const xb = vx + (x - vx) * (top - vy) / (GY - vy); c.beginPath(); c.moveTo(x, GY); c.lineTo(xb, top); c.stroke(); }
    c.beginPath(); c.moveTo(-W, GY + 10); c.lineTo(W * 2, GY + 10); c.stroke();
    c.fillStyle = css(mixC(pal.ground, pal.ink, .42)); c.fillRect(-W, top, W * 3, H);
    c.fillStyle = css(mixC(pal.ground, pal.ink, .25)); c.fillRect(-W, top, W * 3, 3);
    c.strokeStyle = css(mixC(pal.ground, pal.ink, .55)); for (let row = 0; row < 3; row++) for (let x = -400 + row * 46; x < 1400; x += 92) { c.beginPath(); c.moveTo(x, top + 4 + row * 26); c.lineTo(x, top + 28 + row * 26); c.stroke(); }
    c.fillStyle = css(pal.ink); c.fillRect(-W, GY - .5, W * 3, 1.6);
  }

  function front(c, E, pal, css, mixC) {
    // falling petals, then dark foreground framing at the edges (grass low left, a pine bough high right)
    c.fillStyle = css(mixC(pal.paper, pal.ink, .35));
    for (const f of E.flecks) { c.save(); c.translate(f.x, f.y); c.rotate(E.t * f.v + f.r); c.scale(1, .45 + .4 * Math.sin(E.t * 2 * f.v + f.r)); c.beginPath(); c.ellipse(0, 0, f.s * 1.6, f.s * .8, 0, 0, Math.PI * 2); c.fill(); c.restore(); }
    const [ox, oy] = par(E, 1.18), ink = css(pal.ink);
    c.save(); c.translate(ox, oy); c.fillStyle = ink;
    for (let i = 0; i < 16; i++) { const x = -60 + i * 9, h = 40 + (i * 37 % 50), sw = Math.sin(E.t * 1.6 + i) * 4; c.beginPath(); c.moveTo(x - 4, H); c.quadraticCurveTo(x, GY + 40 - h * .4, x + 10 + sw, GY + 50 - h); c.quadraticCurveTo(x + 2, GY + 50 - h * .3, x + 4, H); c.fill(); }
    c.strokeStyle = ink; c.lineCap = 'round'; c.lineWidth = 7; c.beginPath(); c.moveTo(1080, 40); c.quadraticCurveTo(960, 70, 860, 112); c.stroke();
    for (let i = 0; i < 7; i++) { const bx = 1060 - i * 30, by = 48 + i * 10 + Math.sin(E.t * 1.2 + i) * 1.5; for (let j = -5; j <= 5; j++) { const a = Math.PI / 2 + j * .16; c.lineWidth = 2; c.beginPath(); c.moveTo(bx, by); c.lineTo(bx + Math.cos(a) * 26 - 6, by + Math.sin(a) * 22); c.stroke(); } }
    c.restore();
  }

  root.FFArena = { back, front };
})(window);
