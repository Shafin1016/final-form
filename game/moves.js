/* Final Form — choreography. Each move is a timeline: (E, tl, o) where tl.at(seconds, fn) schedules a beat.
   Rhythm per move: anticipation (a held wind-up), a fast travel, the contact frame with hit-stop, follow-through, settle.
   Common/Uncommon stay ~1 s; each tier up earns more cinema and more colour. o: { dmg, ink, foe, rate } */
(function (root) {
  const { GY, CY } = root.FFEngine;
  const HOME = 300, FOE_X = 668;
  const handOf = (E, a) => E.joints(a).hF, chestOf = (E, a) => E.joints(a).chest;
  // getting home is always a readable move, never a slide: a back-hop, or a backflip from far away
  function settle(E, tl, t, dur = .36, flip = false) {
    const H = E.hero;
    // vaulting back over the rival has to clear its horns; the camera lifts a little to keep the flip in frame
    tl.at(t, () => { const over = flip && H.x > E.foe.x; E.pose(H, 'hop', .06, 'out'); E.tween(H, { x: HOME }, dur, 'io'); E.tween(H, { y: over ? -172 : flip ? -95 : -38 }, dur * .45, 'out'); E.tween(H, { y: 0 }, dur * .55, 'in', dur * .45);
      if (over) { E.tween(E.cam, { y: CY - 50 }, dur * .45, 'out'); E.tween(E.cam, { y: CY }, dur * .6, 'io', dur * .45); }
      if (flip) E.tween(H, { rot: -360 * H.dir }, dur * .9, 'io'); E.sfx('whoosh', .5); });
    tl.at(t + dur, () => { H.rot = 0; E.pose(H, 'brace', .05, 'snap'); E.splash(HOME, GY - 2, 5, { speed: 160, size: 2, g: 500, stain: false }); E.sfx('thud'); });
    tl.at(t + dur + .14, () => E.pose(H, 'idle', .3, 'io'));
  }
  const GOLD = '#d6a01e', RED = '#e5382b';
  function dust(E, x, n) { for (const s of [-1, 1]) E.splash(x + s * 10, GY - 3, n / 2, { ang: s > 0 ? -12 : -168, spread: .5, speed: 300, size: 2.4, g: 420, drag: 2.4, stain: false }); }

  const M = {};

  // Common — Jab. Plain ink, one clean punch.
  M.E = (E, tl, o) => {
    const H = E.hero, F = E.foe;
    tl.at(0, () => { E.pose(H, 'wind', .1, 'out'); });
    tl.at(.13, () => { E.pose(H, 'dash', .05); E.tween(H, { x: F.x - 112 }, .12, 'in'); E.sfx('whoosh', .8); });
    tl.at(.25, () => { E.pose(H, 'punch', .03, 'snap'); const h = handOf(E, H); E.post.linesMode = 'horz'; E.post.lines = .7; E.tween(E.post, { lines: 0 }, .25);
      E.fxAdd({ type: 'slash', x1: h[0] - 90, y1: h[1], x2: h[0] + 10, y2: h[1], w: 7, col: null, life: .18, draw: .03, delay: 0 }); });
    tl.at(.28, () => { const h = handOf(E, H); E.hit(F, { dmg: o.dmg, kb: 22, stop: .075, shake: .28, w: .8, drops: 14 }); E.splash(h[0] + 14, h[1], 8, { ang: 0, spread: 2.2, speed: 380, size: 2.4, stain: false }); });
    tl.at(.31, () => E.pose(H, 'follow', .1));
    tl.at(.62, () => E.pose(F, 'idle', .25, 'io'));
    settle(E, tl, .48, .32); tl.end(.98);
  };

  // Uncommon — Crescent Kick. A spinning arc of indigo.
  M.D = (E, tl, o) => {
    const H = E.hero, F = E.foe;
    tl.at(0, () => { E.pose(H, 'chamber', .14, 'out'); E.tween(H, { x: F.x - 128 }, .22, 'io'); E.sfx('whoosh', .6); });
    tl.at(.22, () => { E.pose(H, 'kick', .04, 'snap'); const j = E.joints(H); E.smear(j.hip[0], j.hip[1], 74, 1.35, -2.6, 20, o.ink, .26); E.sfx('whoosh', 1.2); });
    tl.at(.25, () => { E.hit(F, { dmg: o.dmg, kb: 34, stop: .09, shake: .36, w: 1, col: o.ink, dropCol: o.ink, drops: 16 }); const c = chestOf(E, F); E.splash(c[0], c[1] - 20, 12, { ang: -20, spread: 2.6, speed: 460, size: 2.8, col: o.ink, stain: false }); });
    tl.at(.36, () => E.pose(H, 'follow', .14));
    tl.at(.68, () => E.pose(F, 'idle', .25, 'io'));
    settle(E, tl, .55, .34); tl.end(1.06);
  };

  // Rare — Ink Rush. Draw, a held breath, a blink through the rival... then the cuts arrive.
  M.C = (E, tl, o) => {
    const H = E.hero, F = E.foe;
    tl.at(0, () => { E.pose(H, 'draw', .16, 'out'); H.bladeCol = o.ink; E.tween(H, { blade: 1 }, .18); E.sfx('swish'); E.tween(E.cam, { z: 1.07, x: 520 }, .45, 'io'); });
    tl.at(.42, () => { E.ghost(H, o.ink, .3); E.post.linesMode = 'horz'; E.post.lines = 1; E.sfx('whoosh', 1.4); });
    tl.at(.44, () => { const y = chestOf(E, H)[1]; H.x = F.x + 150; E.pose(H, 'cut', .03, 'snap'); E.slash(HOME - 20, y + 6, H.x + 30, y - 4, 9, o.ink, { draw: .05, life: .7 });
      E.ghost({ ...H, x: 460 }, o.ink, .28); E.ghost({ ...H, x: 590 }, o.ink, .24); E.tween(E.post, { lines: 0 }, .3); });
    // a held still moment: the rival hasn't realised yet
    tl.at(1.0, () => { const c = chestOf(E, F); E.sfx('slash');
      [[-46, -50, 46, 40], [-50, 20, 50, -30], [-30, -70, 30, 60]].forEach(([a, b, d, e], i) => E.slash(c[0] + a, c[1] + b, c[0] + d, c[1] + e, 7, o.ink, { delay: i * .05, draw: .05, life: .55 })); });
    tl.at(1.16, () => { E.hit(F, { pose: 'hurtBig', dmg: o.dmg, kb: 40, stop: .13, shake: .5, w: 1.4, col: o.ink, dropCol: o.ink, drops: 26 }); E.invert(.04); });
    tl.at(1.3, () => { E.pose(H, 'sheath', .12); E.tween(H, { blade: 0 }, .14, 'in'); E.sfx('swish'); E.tween(E.cam, { z: 1, x: 480 }, .5, 'io'); });
    tl.at(1.46, () => { E.pose(F, 'idle', .35, 'io'); });
    settle(E, tl, 1.46, .5, true); tl.end(2.1);
  };

  // Epic — Serpent Stroke. One sweep of the brush becomes a serpent that coils through the rival.
  M.B = (E, tl, o) => {
    const H = E.hero, F = E.foe, hits = [.12, .12, .12, .64].map(k => Math.round(o.dmg * k)), fx = F.x;
    tl.at(0, () => { E.pose(H, 'sweepA', .2, 'out'); H.bladeCol = o.ink; E.tween(H, { blade: 1.2 }, .2); E.tween(E.post, { lb: .55 }, .3); E.sfx('riser', .5); });
    tl.at(.34, () => { E.pose(H, 'sweepB', .05, 'snap'); const j = E.joints(H); E.smear(j.sh[0], j.sh[1], 90, 2.2, 3.2, 22, o.ink, .4); E.sfx('whoosh', 1.5);
      E.serpent([[j.hF[0], j.hF[1]], [430, 230], [560, 170], [fx + 40, 250], [fx - 10, 330], [fx - 60, 280], [fx + 10, 220], [fx + 120, 160]], o.ink, 1.05, 26);
      E.tween(E.cam, { x: 560, z: 1.12, y: CY - 20 }, .7, 'io'); });
    [.9, 1.0, 1.1].forEach((t, i) => tl.at(t, () => E.hit(F, { dmg: hits[i], kb: 8, stop: .045, shake: .18, w: .6, col: o.ink, dropCol: o.ink, drops: 8, sfx: true })));
    tl.at(1.28, () => { E.hit(F, { pose: 'hurtBig', dmg: hits[3], kb: 50, stop: .15, shake: .6, w: 1.8, col: o.ink, dropCol: o.ink, drops: 34, big: true }); E.invert(.05); const c = chestOf(E, F); E.ring(c[0], c[1], 140, o.ink, { w: 16, ry: 1, life: .4 }); });
    tl.at(1.5, () => { E.tween(H, { blade: 0 }, .25); E.pose(H, 'idle', .3); E.tween(E.cam, { x: 480, y: CY, z: 1 }, .5, 'io'); E.tween(E.post, { lb: 0 }, .5); });
    tl.at(1.9, () => E.pose(F, 'idle', .3, 'io'));
    tl.end(2.25);
  };

  // Legendary — Heaven Split. Leap, a gold ensō at the apex, and a dive that cracks the ground.
  M.A = (E, tl, o) => {
    const H = E.hero, F = E.foe;
    tl.at(0, () => { E.tween(E.post, { lb: 1 }, .3); E.pose(H, 'crouch', .2, 'out'); E.sfx('riser', 1.1); E.splash(H.x, GY, 10, { col: GOLD, speed: 160, g: -200, drag: 1, stain: false }); });
    tl.at(.36, () => { E.pose(H, 'air', .08, 'snap'); E.tween(H, { y: -230, x: 430 }, .42, 'out'); E.tween(E.cam, { y: CY - 150, z: .9, r: -2 }, .5, 'out'); E.sfx('whoosh', 1.6); E.ghost(H, GOLD, .3); });
    tl.at(.78, () => { const c = chestOf(E, H); E.fxAdd({ type: 'enso', x: c[0], y: c[1] + 10, r: 92, w: 18, col: GOLD, life: 1.2, draw: .32 }); E.sfx('shimmer', .8); H.bladeCol = GOLD; E.tween(H, { blade: 1.5 }, .2); E.pose(H, 'rise', .12); });
    tl.at(1.12, () => { E.pose(H, 'dive', .04, 'snap'); E.tween(H, { y: 0, x: F.x - 70 }, .15, 'in'); E.tween(E.cam, { y: CY, z: 1.08, r: 0 }, .18, 'in'); E.post.linesMode = 'radial'; E.post.lx = F.x; E.post.ly = GY - 80; E.post.lines = 1; });
    tl.at(1.27, () => { E.pose(H, 'land', .03, 'snap'); E.invert(.07); E.flash(.45, [255, 214, 120]); E.post.lines = 0;
      E.hit(F, { pose: 'hurtBig', dmg: o.dmg, kb: 70, stop: .18, shake: .85, w: 2.2, col: GOLD, dropCol: GOLD, drops: 40, big: true, dspd: 700 });
      E.ring(F.x - 30, GY, 260, GOLD, { w: 22, life: .6 }); E.ring(F.x - 30, GY, 160, null, { w: 12, life: .45 }); E.spikes(F.x - 40, 9, 46, null);
      E.splash(F.x - 30, GY - 6, 18, { kind: 'leaf', col: GOLD, speed: 500, g: 120, drag: 2.4, size: 4 }); });
    tl.at(1.95, () => { E.tween(E.cam, { y: CY, z: 1 }, .5, 'io'); E.tween(E.post, { lb: 0 }, .5); E.tween(H, { blade: 0 }, .3); });
    settle(E, tl, 2.1, .5, true); tl.at(2.3, () => E.pose(F, 'idle', .35, 'io'));
    tl.end(2.8);
  };

  // Mythic — Final Form. The eye opens, the world turns to negative, the sun is painted, one cut splits the screen.
  M.S = (E, tl, o) => {
    const H = E.hero, F = E.foe;
    tl.at(0, () => { E.tween(E.post, { lb: 1 }, .35); E.sfx('gong'); });
    tl.at(.15, () => { const h = E.joints(H).head; E.tween(E.cam, { x: h[0] + 10, y: h[1], z: 3.4 }, .55, 'io'); E.tween(E.post, { dim: .25 }, .5); });
    tl.at(.8, () => { H.eye = '#ff4b36'; E.sfx('shimmer', .6); E.flash(.25, [255, 80, 50]); });
    tl.at(1.2, () => { E.invert(.05); E.tween(E.post, { neg: 1, dim: 0 }, .22, 'out'); E.sfx('hit', 2); E.shake(.5); H.scarves = 3; E.tween(H, { aura: 1 }, .3); E.pose(H, 'rise', .2, 'out');
      const c = chestOf(E, H); E.splash(c[0], c[1], 44, { ang: 0, spread: 6.3, speed: 700, g: 300, size: 3 }); });
    tl.at(1.35, () => { E.tween(E.cam, { x: 480, y: CY, z: 1 }, .5, 'out'); E.post.sunCol = RED; E.tween(E.post, { sun: 1 }, .5); E.tween(E.post, { sunPr: 1 }, .9, 'io'); E.sfx('riser', 1.3);
      E.splash(480, GY, 30, { kind: 'leaf', col: GOLD, speed: 140, g: -90, drag: .8, stain: false, size: 3 }); });
    tl.at(2.35, () => { E.pose(H, 'crouch', .14); E.post.linesMode = 'radial'; E.post.lx = H.x; E.post.ly = GY - 70; E.tween(E.post, { lines: 1 }, .2); });
    // the vanish: three impact frames, each a cut through the rival
    tl.at(2.68, () => { E.ghost(H, RED, .35); H.show = 0; E.post.lines = 0; });
    [2.7, 2.8, 2.9].forEach((t, i) => tl.at(t, () => { const c = chestOf(E, F); E.invert(.045); E.sfx('slash'); E.shake(.4);
      E.slash(c[0] - 90, c[1] - 70 + i * 40, c[0] + 90, c[1] + 50 - i * 30, 6, i % 2 ? GOLD : RED, { draw: .03, life: .4 }); E.hit(F, { stop: .04, kb: 0, shake: .2, sfx: false, drops: 10, col: RED, dropCol: RED }); }));
    tl.at(3.02, () => { E.tween(E.cam, { x: 600 }, .5, 'out'); H.show = 1; H.x = F.x + 150; H.bladeCol = RED; H.blade = 1.5; E.pose(H, 'cut', .02, 'snap'); E.cam.trauma = 0; });
    // stillness, then one hairline across the whole world
    tl.at(3.5, () => { E.slash(-200, 300, 1160, 268, 3, RED, { draw: .14, life: 1.2 }); E.sfx('slash'); });
    // the split snaps open inside the hit-stop, so it is set directly rather than tweened
    tl.at(3.72, () => { E.post.splitY = 284; E.post.splitA = -1.9; E.post.split = E.reduce ? 8 : 22; E.sfx('boom'); E.shake(1);
      E.hit(F, { dmg: o.dmg, noNum: true, kb: 30, stop: .22, shake: 1, w: 3, col: RED, flashCol: RED, dropCol: RED, drops: 70, dspd: 900, big: true, sfx: false });
      const c = chestOf(E, F); E.splash(c[0], c[1], 40, { kind: 'leaf', col: GOLD, speed: 650, g: 60, drag: 1.4, size: 4.5, spread: 6.3 }); });
    tl.at(4.15, () => E.tween(E.post, { split: 0 }, .35, 'io'));
    tl.at(4.52, () => { const c = chestOf(E, F); E.num(c[0], c[1] - 46, o.dmg, RED, true); });
    tl.at(4.5, () => { E.tween(E.cam, { x: 480 }, .8, 'io'); E.flash(.95); E.tween(E.post, { neg: 0, sun: 0 }, .45, 'out'); E.tween(H, { aura: 0, blade: 0 }, .4); H.eye = null; E.emit('title', { text: 'Final Form' }); });
    tl.at(4.7, () => { H.scarves = 1; E.tween(E.post, { lb: 0 }, .6); });
    tl.end(5.2);
  };

  // the rival strikes back (a miss, or the counter after a weak hit)
  M.foe = (E, tl, o) => {
    const H = E.hero, F = E.foe;
    tl.at(0, () => { E.pose(F, 'step', .16, 'out'); E.sfx('thud'); E.pose(H, 'guard', .2); });
    tl.at(.18, () => { E.pose(F, 'wind', .26, 'out'); E.tween(F, { x: H.x + 178 }, .34, 'io'); E.sfx('whoosh', .6); });
    tl.at(.52, () => { F.jit = 2; });                                                  // the club hangs at the top, trembling
    tl.at(.62, () => { E.pose(F, 'strike', .04, 'snap'); const j = E.joints(F); E.smear(j.sh[0], j.sh[1], 120, -1.4, -1.9, 26, null, .2); E.sfx('whoosh', 1.4); });
    tl.at(.66, () => { E.hit(H, { dmg: o.dmg, kb: 46, stop: .1, shake: .6, w: 1.6, flashCol: '#d63a2c', drops: 16 }); E.sfx('taiko'); dust(E, H.x + 50, 16); E.spikes(H.x + 60, 6, 22, null); });
    tl.at(.9, () => E.pose(H, 'brace', .16, 'out'));
    tl.at(1.0, () => { E.pose(F, 'idle', .35, 'io'); E.tween(F, { x: FOE_X, y: 0 }, .4, 'io'); E.pose(H, 'idle', .35, 'io'); E.tween(H, { x: HOME }, .3, 'io'); });
    tl.end(1.4);
  };

  // K.O.: a held beat, the rival folds to its knees with a thud, "K.O." lands on the quiet, then it blows away as brushed ink
  // o.quiet: after Final Form the rival is already cut in two; skip the fall and the K.O. card so its title stands
  M.ko = (E, tl, o = {}) => {
    const F = E.foe, H = E.hero, q = o.quiet, t = q ? -.75 : 0;   // quiet starts straight at the dissolve
    if (!q) {
      tl.at(0, () => { E.stop(.16); E.pose(F, 'hurtBig', .06, 'snap'); });
      tl.at(.22, () => { E.pose(F, 'kneel', .2, 'in'); E.tween(F, { x: F.x + 18 }, .2, 'out'); });
      tl.at(.42, () => { E.sfx('thud'); E.shake(.35); E.splash(F.x - 20, GY - 3, 9, { ang: -168, spread: .5, speed: 280, size: 2.4, g: 420, drag: 2.4, stain: false }); E.splash(F.x + 20, GY - 3, 9, { ang: -12, spread: .5, speed: 280, size: 2.4, g: 420, drag: 2.4, stain: false }); });
      tl.at(.75, () => { E.sfx('ko'); E.emit('title', { text: 'K.O.' }); });
    }
    if (Math.abs(H.x - HOME) > 40) settle(E, tl, t + .55, .5, true);
    else tl.at(t + .8, () => E.pose(H, 'sheath', .25, 'io'));
    // the dissolve: streaks of ink lift off the body, upper half first, as the figure fades
    for (let i = 0; i < 14; i++) tl.at(t + 1.05 + i * .055, () => { const J = E.joints(F), ks = ['head', 'chest', 'eF', 'hF', 'hip', 'kF', 'kB']; for (const k2 of ks.slice(0, 2 + (i % 5))) { const p = J[k2]; E.splash(p[0], p[1], 2, { ang: -55, spread: .5, speed: 340, g: -260, drag: .9, stain: false, size: 2.6, col: E.post.neg > .5 ? null : 'rgba(22,19,15,.85)' }); } });
    tl.at(t + 1.05, () => E.tween(F, { alpha: 0 }, .8, 'in'));
    tl.at(t + 1.45, () => E.pose(H, 'tall', .4, 'io'));
    tl.at(t + 2.0, () => E.pose(H, 'idle', .4, 'io'));
    tl.end(t + 2.1);
  };

  // the next rival steps in, each in their own way
  M.enter = (E, tl) => {
    const F = E.foe; F.alpha = 1; F.show = 1; F.x = FOE_X; F.y = -640; E.pose(F, 'land', .01);
    tl.at(.05, () => E.tween(F, { y: 0 }, .32, 'in'));
    tl.at(.37, () => { E.sfx('thud'); E.shake(.6); dust(E, F.x, 22); E.splash(F.x, GY - 4, 14, { speed: 380, spread: 2 }); E.pose(E.hero, 'brace', .1); });
    tl.at(.75, () => { E.pose(F, 'roar', .12, 'snap'); E.sfx('taiko'); E.shake(.25); });
    tl.at(1.25, () => { E.pose(F, 'idle', .3, 'io'); E.pose(E.hero, 'idle', .3, 'io'); });
    tl.end(1.6);
  };

  root.FFMoves = M;
})(window);
