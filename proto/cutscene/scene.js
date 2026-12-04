/* Final Form cutscene: "Ukenagashi", the Mythic (S-tier) move. Every number here is an authored pose or an exposure.
   x, h: hip in world x and height above the ground. ln: torso lean (+ toward the opponent). hd: head tilt.
   F, B: near and far foot as [world x, height] (same x on consecutive keys = planted). hF, hB: near and far hand,
   [forward, up] from the hip. w: weapon angle (degrees, 0 = forward, 90 = up); null = sheathed (hero) or let go (Oni);
   'noto' with sd = how far the blade is still out while it goes back into the saya.
   SHEET entries are [frame, key] at 24 fps: a key holds until the next entry (no easing, no in-betweens). */
(function (root) {
  const { MOUTH, AX, DIMS } = root.FFRig, s = DIMS.hero.s, R = Math.PI / 180;
  const onHilt = d => [+(MOUTH[0] + Math.cos(AX * R) * (d + 11) * s).toFixed(1), +(MOUTH[1] + Math.sin(AX * R) * (d + 11) * s).toFixed(1)];   // far hand on the hilt while the blade is d into... out of the saya

  const HERO = {
    ready:   { x: 300, h: 46, ln: 16, hd: -6, F: [334, 0], B: [266, 0], hF: [3, 1], hB: onHilt(0), w: null },
    grip:    { x: 300, h: 44, ln: 20, hd: -12, F: [334, 0], B: [266, 0], hF: [3, 1], hB: onHilt(0), w: null },
    sink:    { x: 298, h: 40, ln: 26, hd: -16, F: [334, 0], B: [266, 0], hF: [1, 0], hB: onHilt(1), w: null },
    drawUp:  { x: 300, h: 46, ln: 8, hd: -18, F: [334, 0], B: [266, 0], hF: [-8, 2], hB: [22, 46], w: 72 },
    guard:   { x: 300, h: 48, ln: 2, hd: -22, F: [334, 0], B: [266, 0], hF: [28, 74], hB: [-4, 82], w: -16 },
    clash:   { x: 300, h: 40, ln: 6, hd: -12, F: [334, 0], B: [266, 0], hF: [30, 70], hB: [-4, 75], w: -20 },
    deflect: { x: 300, h: 40, ln: 10, hd: -6, F: [334, 0], B: [266, 0], hF: [34, 58], hB: [0, 72], w: -40 },
    shed:    { x: 302, h: 42, ln: 12, hd: 0, F: [334, 0], B: [266, 0], hF: [30, 52], hB: [6, 68], w: -52 },
    raise:   { x: 322, h: 48, ln: -4, hd: -4, F: [334, 0], B: [318, 6], hF: [-6, 78], hB: [-12, 82], w: 140 },
    peak:    { x: 344, h: 48, ln: 0, hd: 0, F: [388, 22], B: [318, 0], hF: [-4, 80], hB: [-10, 82], w: 162 },
    cutA:    { x: 356, h: 38, ln: 20, hd: 4, F: [403, 22], B: [318, 0], hF: [38, 72], hB: [30, 76], w: 24 },
    contact: { x: 360, h: 34, ln: 30, hd: 6, F: [403, 22], B: [318, 0], hF: [52, 62], hB: [46, 66], w: -14 },
    through: { x: 362, h: 30, ln: 38, hd: 8, F: [403, 22], B: [318, 0], hF: [52, 26], hB: [46, 28], w: -46 },
    back:    { x: 336, h: 44, ln: 22, hd: 2, F: [370, 16], B: [318, 0], hF: [44, 30], hB: [38, 32], w: -48 },
    zanshin: { x: 332, h: 46, ln: 14, hd: 6, F: [358, 0], B: [318, 0], hF: [40, 36], hB: [34, 38], w: -30 },
    chiburi: { x: 334, h: 44, ln: 16, hd: 8, F: [358, 0], B: [318, 0], hF: [0, 4], hB: [46, 24], w: -42 },
    noto1:   { x: 336, h: 48, ln: 10, hd: 12, F: [358, 0], B: [318, 0], hF: [3, 1], hB: onHilt(28), w: 'noto', sd: 28 },
    noto2:   { x: 338, h: 50, ln: 8, hd: 12, F: [358, 0], B: [318, 0], hF: [3, 1], hB: onHilt(12), w: 'noto', sd: 12 },
    click:   { x: 339, h: 51, ln: 5, hd: 10, F: [358, 0], B: [318, 0], hF: [3, 1], hB: onHilt(0), w: null },
    stand:   { x: 340, h: 52, ln: 2, hd: 6, F: [358, 0], B: [318, 0], hF: [4, 2], hB: onHilt(0), w: null },
    turn:    { x: 339, h: 53, ln: 0, hd: -6, F: [358, 0], B: [318, 0], hF: [4, 2], hB: onHilt(0), w: null },
  };
  const ONI = {
    guard:   { x: 668, h: 44, ln: 10, hd: 4, F: [636, 0], B: [700, 0], hF: [30, 40], hB: [22, 44], w: 115 },
    lift1:   { x: 676, h: 48, ln: 0, hd: 2, F: [628, 18], B: [700, 0], hF: [24, 52], hB: [16, 56], w: 105 },
    plant1:  { x: 652, h: 30, ln: 14, hd: 6, F: [604, 0], B: [700, 0], hF: [30, 46], hB: [22, 50], w: 110 },
    push1:   { x: 625, h: 40, ln: 16, hd: 4, F: [604, 0], B: [676, 18], hF: [26, 56], hB: [18, 60], w: 122 },
    pass:    { x: 600, h: 44, ln: 14, hd: 2, F: [604, 0], B: [600, 26], hF: [20, 66], hB: [12, 70], w: 135 },
    plant2:  { x: 580, h: 34, ln: 16, hd: 6, F: [604, 0], B: [556, 0], hF: [18, 74], hB: [10, 78], w: 150 },
    wind:    { x: 585, h: 40, ln: -10, hd: -14, F: [604, 0], B: [556, 0], hF: [-4, 90], hB: [-12, 92], w: 130 },
    hangA:   { x: 588, h: 42, ln: -14, hd: -16, F: [604, 0], B: [556, 0], hF: [-10, 92], hB: [-18, 94], w: 136 },
    hangB:   { x: 588, h: 41, ln: -15, hd: -17, F: [604, 0], B: [556, 0], hF: [-11, 91], hB: [-19, 93], w: 139 },
    swing:   { x: 566, h: 44, ln: 14, hd: 4, F: [560, 20], B: [556, 0], hF: [50, 94], hB: [42, 96], w: 60 },
    smear:   { x: 540, h: 36, ln: 26, hd: 6, F: [500, 6], B: [556, 0], hF: [64, 82], hB: [56, 84], w: 14 },
    clash:   { x: 536, h: 40, ln: 30, hd: 8, F: [500, 0], B: [556, 0], hF: [70, 80], hB: [62, 82], w: -4 },
    slide:   { x: 537, h: 36, ln: 42, hd: 10, F: [500, 0], B: [556, 0], hF: [68, 46], hB: [60, 48], w: -22 },
    smash:   { x: 538, h: 34, ln: 54, hd: 12, F: [500, 0], B: [556, 0], hF: [64, 4], hB: [56, 6], w: -17 },
    realize: { x: 538, h: 36, ln: 30, hd: -18, F: [500, 0], B: [556, 0], hF: [60, 10], hB: [52, 12], w: -19 },
    hit:     { x: 538, h: 35, ln: 34, hd: -4, F: [500, 0], B: [556, 0], hF: [58, 8], hB: [50, 14], w: -19 },
    driven:  { x: 540, h: 26, ln: 64, hd: 14, F: [500, 0], B: [556, 0], hF: [44, -12], hB: [30, 26], w: null },
    fall:    { x: 546, h: 18, ln: 78, hd: 8, F: [540, 4], B: [570, 6], hF: [66, -12], hB: [52, 6], w: null },
    land:    { x: 552, h: 11, ln: 88, hd: 0, F: [592, 3], B: [606, 5], hF: [76, -11], hB: [66, -8], w: null },
    bounce:  { x: 554, h: 17, ln: 84, hd: -6, F: [594, 8], B: [610, 9], hF: [78, -6], hB: [68, -3], w: null },
    settle:  { x: 555, h: 11, ln: 89, hd: 0, F: [594, 3], B: [608, 4], hF: [80, -11], hB: [69, -9], w: null },
    still:   { x: 555, h: 10, ln: 90, hd: 2, F: [594, 2], B: [610, 3], hF: [81, -10], hB: [70, -8], w: null },
  };

  const SHEET = {
    len: 94,
    hero: [[0, 'ready'], [16, 'grip'], [23, 'sink'], [27, 'drawUp'], [28, 'guard'], [29, 'clash'], [32, 'deflect'], [33, 'shed'],
      [36, 'raise'], [38, 'peak'], [40, 'cutA'], [41, 'contact'], [47, 'through'], [49, 'back'], [51, 'zanshin'], [57, 'chiburi'],
      [63, 'noto1'], [67, 'noto2'], [69, 'click'], [70, 'stand'], [80, 'turn']],
    // the Oni's charge: two stomps, each planted and held for its weight, then the club hangs at the top before it falls
    oni: [[0, 'guard'], [6, 'lift1'], [9, 'plant1'], [12, 'push1'], [14, 'pass'], [16, 'plant2'], [19, 'wind'], [21, 'hangA'], [23, 'hangB'],
      [25, 'hangA'], [27, 'swing'], [28, 'smear'], [29, 'clash'], [32, 'slide'], [33, 'smash'], [36, 'realize'], [41, 'hit'],
      [47, 'driven'], [51, 'fall'], [53, 'land'], [54, 'bounce'], [56, 'settle'], [59, 'still']],
    // the club after the Oni lets go: [grip x, grip height, world angle]; its head stays pinned under the hero's foot
    club: [[47, [484, 26, 190]], [49, [486, 12, 184]], [51, [487, 8, 182]]],
    // hit-stops: frames where the world holds (cloth and particles freeze too)
    stop: [[29, 3], [41, 6]],
  };

  // styled pass only. Camera cuts (held, not moved): [frame, x, y, zoom]
  const CAM = [[0, 480, 330, 1], [27, 420, 350, 1.25], [36, 450, 357, 1.35], [41, 445, 368, 1.6], [47, 470, 338, 1.1], [69, 460, 340, 1.15]];
  // [frame, cue, ...args]: effects and sound, fired on the frame they belong to
  const CUES = [
    [9, 'stomp', 604], [16, 'stomp', 556], [16, 'koiguchi'], [19, 'growl'], [27, 'draw'], [28, 'heavySwing'],
    [29, 'clash'], [33, 'smash'], [36, 'awaken'], [38, 'inhale'], [40, 'cutSmear'], [41, 'impact'], [43, 'number'],
    [49, 'clubThud'], [53, 'bodyfall'], [57, 'chiburi'], [69, 'click'], [71, 'title'],
  ];
  // world look by frame: [frame, negative on, sun painted 0..1]
  const LOOK = [[0, 0, 0], [36, 0, .25], [37, 0, .45], [38, 0, .65], [39, 0, .85], [40, 0, 1], [41, 1, 1], [53, 0, .6], [69, 0, 0]];

  root.FFScene = { HERO, ONI, SHEET, CAM, CUES, LOOK, fps: 24 };
})(window);
