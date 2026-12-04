/* Final Form — synthesized sound. Every effect is built in Web Audio at the moment its frame fires,
   so impacts land exactly on the hit (no files to load, nothing to time by hand). */
(function (root) {
  let ac = null, master = null, verb = null, on = true;
  const noiseBuf = () => { const b = ac.createBuffer(1, ac.sampleRate * 1.5, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; };
  let NB = null;
  function unlock() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    ac = new C(); if (ac.state === 'suspended') ac.resume(); NB = noiseBuf();
    const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(ac.destination);
    master = ac.createGain(); master.gain.value = .8; master.connect(comp);
    // short generated room for the big moments
    verb = ac.createConvolver(); const len = ac.sampleRate * 2.2, ir = ac.createBuffer(2, len, ac.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
    verb.buffer = ir; const vg = ac.createGain(); vg.gain.value = .35; verb.connect(vg); vg.connect(master);
  }
  const ok = () => on && ac && ac.state === 'running';
  const out = (wet) => { const g = ac.createGain(); g.connect(master); if (wet) { const s = ac.createGain(); s.gain.value = wet; g.connect(s); s.connect(verb); } return g; };
  function env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  function noise(t, dur, type, f0, f1, q, peak, wet) {
    const s = ac.createBufferSource(); s.buffer = NB; const f = ac.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = out(wet); env(g, t, .006, peak, dur); s.connect(f); f.connect(g); s.start(t, Math.random()); s.stop(t + dur + .05);
  }
  function tone(t, type, f0, f1, dur, peak, wet, a = .004) {
    const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = out(wet); env(g, t, a, peak, dur); o.connect(g); o.start(t); o.stop(t + a + dur + .05);
  }
  const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
  const hz = semi => 220 * Math.pow(2, semi / 12);
  const S = {
    whoosh(w = 1) { const t = ac.currentTime; noise(t, .16 + .1 * w, 'bandpass', 500, 2600 * w, 1.2, .35 * w); },
    swish() { const t = ac.currentTime; noise(t, .12, 'bandpass', 3000, 900, 2, .3); },
    // weight 0..3: jab .. world-ending
    hit(w = 1) { const t = ac.currentTime;
      tone(t, 'sine', 140 + 30 * w, 38, .18 + .12 * w, .9, w > 1.5 ? .4 : 0);
      noise(t, .06 + .05 * w, 'lowpass', 5000, 600, .7, .55 + .1 * w, w > 1 ? .3 : 0);
      tone(t, 'square', 1800, 600, .02, .12); },
    slash() { const t = ac.currentTime; noise(t, .22, 'highpass', 6000, 2500, .9, .4, .25); tone(t, 'sawtooth', 2400, 900, .1, .05); },
    thud() { const t = ac.currentTime; tone(t, 'sine', 90, 40, .25, .8); noise(t, .08, 'lowpass', 1200, 300, .7, .4); },
    taiko() { const t = ac.currentTime; tone(t, 'sine', 110, 55, .35, 1, .2); noise(t, .05, 'bandpass', 900, 400, 1, .35); },
    stamp(tier) { const t = ac.currentTime, w = 'EDCBAS'.indexOf(tier);
      tone(t, 'sine', 75, 45, .2, .9); noise(t, .05, 'lowpass', 2500, 400, .8, .5);
      // rarer seals ring: a rising pentatonic chord, more voices per tier
      for (let i = 0; i <= w; i++) { const n = PENTA[i * 2 % PENTA.length] + (w >= 4 ? 12 : 0); tone(t + .05 + i * .055, 'triangle', hz(n), hz(n), .5 + w * .12, .1, .5); tone(t + .05 + i * .055, 'sine', hz(n + 12), hz(n + 12), .3, .04, .5); } },
    shimmer(d = 1.2) { const t = ac.currentTime; for (let i = 0; i < 9; i++) tone(t + i * d / 9, 'sine', hz(PENTA[i] + 24), hz(PENTA[i] + 24), .45, .05, .7); },
    riser(d = 1.5) { const t = ac.currentTime; noise(t, d, 'bandpass', 200, 5000, 3, .25, .4); tone(t, 'sawtooth', 55, 220, d, .08, .3, d * .8); },
    boom() { const t = ac.currentTime; tone(t, 'sine', 70, 24, 1.6, 1, .5); noise(t, 1.1, 'lowpass', 3000, 80, .5, .7, .6); tone(t, 'square', 2200, 300, .03, .15); },
    silence() { if (!master) return; const t = ac.currentTime; master.gain.cancelScheduledValues(t); master.gain.setValueAtTime(.8, t); },
    tick(hi) { const t = ac.currentTime; tone(t, 'square', hi ? 1500 : 1100, hi ? 1500 : 1100, .02, .05); },
    key() { const t = ac.currentTime; noise(t, .015, 'highpass', 4000, 4000, .7, .06); },
    wrong() { const t = ac.currentTime; tone(t, 'sawtooth', 160, 110, .18, .12); tone(t, 'sine', 80, 60, .2, .4); },
    ko() { const t = ac.currentTime; tone(t, 'sine', 60, 30, 1.2, 1, .5); for (const [i, n] of [0, 7, 12].entries()) tone(t + .15 + i * .09, 'triangle', hz(n - 12), hz(n - 12), 1, .12, .6); },
    gong() { const t = ac.currentTime; for (const [f, g] of [[98, .5], [196, .2], [293, .12], [415, .08]]) tone(t, 'sine', f, f * .98, 2.4, g, .6, .01); },
  };
  const api = { unlock, get on() { return on; }, set on(v) { on = v; }, play(name, ...a) { if (ok() && S[name]) try { S[name](...a); } catch (e) { console.warn('sound', name, e); } } };
  root.FFAudio = api;
})(window);
