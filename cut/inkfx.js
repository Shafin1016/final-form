/* Ink sound kit: the sound effects from the ink redesign (tag ink-sounds-saved, game/audio.js), shared by the cutscenes.
   Each page passes its own audio helpers, so these sounds go through the page's bus and reverb and are
   recorded offline into cut/snd/<id>.mp3 like the rest of its score.
   InkFX({ ac: () => AC, when, outp, gain }) -> sounds that each take (d = delay in seconds, v = volume, ...).
   Low end is kept above ~50 Hz and the sine bodies are moderate: the punch is the 100-300 Hz knock and the
   noise transient, not a sub rumble (which only booms on headphones and distorts on phone speakers). */
(function (root) {
  const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
  const hz = semi => 220 * Math.pow(2, semi / 12);
  const NOISE = new WeakMap(); // one noise buffer per audio context (the offline render gets its own)
  root.InkFX = h => {
    const A = () => h.ac();
    const nb = () => { const ac = A(); if (!NOISE.has(ac)) { const b = ac.createBuffer(1, ac.sampleRate * 1.5, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; NOISE.set(ac, b); } return NOISE.get(ac); };
    const out = (wet, pan) => { const g = A().createGain(), m = A().createGain(); m.gain.value = h.gain || 1; g.connect(m); h.outp(m, { wet: wet || 0, pan: pan || 0 }); return g; };
    const env = (g, t, a, peak, d) => { g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(peak, .0002), t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); };
    function noise(t, dur, type, f0, f1, q, peak, wet, pan) {
      const ac = A(), s = ac.createBufferSource(); s.buffer = nb(); const f = ac.createBiquadFilter(); f.type = type; f.Q.value = q;
      f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
      const g = out(wet, pan); env(g, t, .006, peak, dur); s.connect(f); f.connect(g); s.start(t, Math.random()); s.stop(t + dur + .05); }
    function tone(t, type, f0, f1, dur, peak, wet, a = .004, pan) {
      const o = A().createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
      const g = out(wet, pan); env(g, t, a, peak, dur); o.connect(g); o.start(t); o.stop(t + a + dur + .05); }
    const T = d => h.when(d);
    const K = {
      whoosh(d, v = 1, w = 1, pan = 0) { noise(T(d), .16 + .1 * w, 'bandpass', 500, 2600 * w, 1.2, .35 * w * v, .15, pan); },
      swish(d, v = 1, pan = 0) { noise(T(d), .12, 'bandpass', 3000, 900, 2, .3 * v, .1, pan); },
      // w: weight, 0 (jab) .. 3 (world-ending)
      hit(d, v = 1, w = 1) { const t = T(d);
        tone(t, 'sine', 150 + 30 * w, 64, .14 + .08 * w, .55 * v, w > 1.5 ? .35 : .1, .006);
        tone(t, 'triangle', 300 + 40 * w, 150, .08 + .03 * w, .14 * v, .2, .004);
        noise(t, .06 + .05 * w, 'lowpass', 5000, 700, .7, (.5 + .08 * w) * v, w > 1 ? .3 : .05);
        tone(t, 'triangle', 1600, 700, .025, .06 * v); },
      slash(d, v = 1, pan = 0) { const t = T(d); noise(t, .22, 'highpass', 6000, 2500, .9, .4 * v, .25, pan); tone(t, 'sawtooth', 2400, 900, .1, .05 * v, 0, .004, pan); },
      thud(d, v = 1) { const t = T(d); tone(t, 'sine', 110, 58, .2, .5 * v, .1, .006); noise(t, .08, 'lowpass', 1400, 350, .7, .4 * v); },
      taiko(d, v = 1) { const t = T(d); tone(t, 'sine', 130, 70, .3, .6 * v, .25, .006); tone(t, 'triangle', 260, 150, .12, .12 * v, .25); noise(t, .05, 'bandpass', 900, 400, 1, .35 * v); },
      // the rarity seal: a rising pentatonic chord, more voices for rarer tiers
      stamp(d, tier = 'E', v = 1) { const t = T(d), w = 'EDCBAS'.indexOf(tier);
        tone(t, 'sine', 110, 62, .16, .5 * v, 0, .006); noise(t, .05, 'lowpass', 2500, 400, .8, .45 * v);
        for (let i = 0; i <= w; i++) { const n = PENTA[i * 2 % PENTA.length] + (w >= 4 ? 12 : 0); tone(t + .05 + i * .055, 'triangle', hz(n), hz(n), .5 + w * .12, .1 * v, .5); tone(t + .05 + i * .055, 'sine', hz(n + 12), hz(n + 12), .3, .04 * v, .5); } },
      // a soft ringing chord, the same voicing as the seal without the knock: lets an impact fade instead of stopping
      ring(d, tier = 'E', v = 1) { const t = T(d), w = Math.max(1, 'EDCBAS'.indexOf(tier));
        for (let i = 0; i <= w; i++) { const n = PENTA[i * 2 % PENTA.length]; tone(t + i * .045, 'triangle', hz(n), hz(n), .7 + w * .15, .08 * v, .6); } },
      shimmer(d, v = 1, dur = 1.2) { const t = T(d); for (let i = 0; i < 9; i++) tone(t + i * dur / 9, 'sine', hz(PENTA[i] + 24), hz(PENTA[i] + 24), .45, .05 * v, .7); },
      riser(d, v = 1, dur = 1.5) { const t = T(d); noise(t, dur, 'bandpass', 200, 5000, 3, .25 * v, .4); tone(t, 'sawtooth', 55, 220, dur, .08 * v, .3, dur * .8); },
      boom(d, v = 1) { const t = T(d); tone(t, 'sine', 90, 48, .9, .55 * v, .5, .008); noise(t, 1.0, 'lowpass', 3000, 220, .5, .6 * v, .6); tone(t, 'triangle', 1800, 400, .03, .07 * v); },
      ko(d, v = 1) { const t = T(d); tone(t, 'sine', 90, 50, .8, .55 * v, .5, .008); for (const [i, n] of [0, 7, 12].entries()) tone(t + .15 + i * .09, 'triangle', hz(n - 12), hz(n - 12), 1, .12 * v, .6); },
      gong(d, v = 1) { const t = T(d); for (const [f, g] of [[98, .3], [196, .2], [293, .12], [415, .08]]) tone(t, 'sine', f, f * .98, 2.4, g * v, .6, .02); },
    };
    return K;
  };
})(window);
