// The joint daily scheduler (from JOINT_FROM on): every date gets a 7-prompt Mixed daily and 5-prompt Anime and Games
// dailies, planned together so the 17 prompts of a date are all different. Pure functions only: tools/build-sets.mjs
// is the CLI around them and tests/joint-plan.test.ts drives them with small made-up banks.
//
// Difficulty is the floor (share of players who give any valid answer in 30 s): E 90%+, M 65–90%, H under 65%.
// The labels live in tools/prompt-tags.json (exported from docs/prompt-bank-final.xlsx), not in the prompt files.
//
//   Mixed  E E E M M M H   default; E E E M M H H on double-Hard days; E E M M M H H when Easy is the squeeze.
//          Always one Hard, always last. Anime, games and at most one crossover ("both"); 4–3 split, alternating
//          the larger side, or 3–3 plus the crossover.
//   Anime  E E M M H, or E E M M M when no Hard fits. Anime-only prompts (a crossover never plays here).
//   Games  E E M M H, or E E M M M. Games-only prompts.
//
// Fixed rules: no prompt twice on a date, category scope, the Mixed Hard, no franchise twice inside one set.
// Everything else is a cost, so the plan bends instead of failing: a prompt should rest about GAP days after any
// appearance (and longer in the same mode), the slots with the fewest candidates are filled first, and a date that
// still can't be dealt is reported, never written.
import { family } from './sets-lib.mjs';

// the first date of the new format (day 29 = Dec 16 2026). Earlier dates keep their 7-prompt sets for good.
export const JOINT_FROM = 29;
export const MODES = ['mixed', 'anime', 'games'];
export const LEN = { mixed: 7, anime: 5, games: 5 };
export const MIN_ANSWERS = 10;
export const GAP = 14;                 // days a prompt should rest after any appearance, in any mode
export const SAME_GAP = 21;            // ...and after an appearance in the same mode
// a prompt with a deep answer list plays differently when it comes back (a rarer answer to chase), a short roster
// plays the same: deep prompts may return sooner, narrow ones wait longer (both gaps are scaled)
export const restScale = p => p.d === 'H' ? 1 : p.answers >= 100 ? 0.7 : p.answers >= 40 ? 1 : 1.4;   // Hards are scarce and mostly narrow: one rest for all
export const NEW_PER_DAY = 2;          // never-dealt prompts released per date, oldest in the bank first: a batch drips in
export const MIN_REST = 3;             // days: anything sooner costs W.tooSoon on top
export const DOUBLE_DAYS = [2, 5];     // day % 7: the days that try for a second Mixed Hard (two a week to start)
// costs; a prompt's cost is CROSS * (GAP - gap)² + SAME * (SAME_GAP - same-mode gap)² for the part of each gap that's short
export const W = {
  cross: 1, same: 1.5,
  tooSoon: 150,            // extra, for a prompt back within MIN_REST days of any appearance
  mediumFinale: 70,        // a category daily ends on a Medium instead of a Hard
  doubleOffDay: 90,        // a second Mixed Hard on a day that doesn't ask for one
  singleOnDouble: 45,      // a double-Hard day that settles for one Hard
  easyLight: 30,           // E E M M M H H instead of E E E M M H H
  split: 25,               // per prompt the Mixed split is off its target (4–3 alternating, or 3–3 + crossover)
  sameDayFamily: 40,       // the same franchise in two dailies on one date
  hardPairSide: 20,        // both Mixed Hards from the same medium
  hardPairRecall: 10,      // both Mixed Hards of the same recall type
  broadEarly: 15,          // per broad ("any series") prompt missing from rounds 1–4 (Mixed wants two, categories one)
};
export const MIXED_SHAPES = { one: 'EEEMMMH', two: 'EEEMMHH', twoLight: 'EEMMMHH' };
export const CAT_SHAPES = { hard: 'EEMMH', medium: 'EEMMM' };
const NODES = 40000;                   // search budget per shape combination (deterministic)

export const hash = s => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
export const baseId = id => String(id).split('@')[0];

// Join the bank with its tags. Dealable: tagged E/M/H (not off), not a one-day nightly prompt, enough answers.
export function joinTags(prompts, tags) {
  return prompts.map(p => { const t = tags[p.id] || {};
    return { id: p.id, src: p.src, open: !!p.open, q: p.q, answers: p.answers.length, d: t.d || null, dom: t.dom || null,
      recall: t.recall || null, next: t.next || null, broad: t.scope ? t.scope === 'broad' : !!p.open, v: t.v || 1, fam: family(p),
      dealable: !!t.d && t.d !== 'off' && p.day == null && p.answers.length >= MIN_ANSWERS }; });
}
export const eligible = (p, mode) => p.dealable && (mode === 'mixed' || p.dom === mode);

// history: when each prompt last appeared, in any mode and per mode. Seed it with every published day.
export function newHistory() { return { any: new Map(), mode: { mixed: new Map(), anime: new Map(), games: new Map() } }; }
export function record(H, day, sets) { for (const m of MODES) for (const id of sets[m] || []) { const b = baseId(id);
  if (!(H.any.get(b) >= day)) H.any.set(b, day); if (!(H.mode[m].get(b) >= day)) H.mode[m].set(b, day); } }

export function promptCost(H, p, mode, d) {
  const g = d - (H.any.get(p.id) ?? -1e9), s = d - (H.mode[mode].get(p.id) ?? -1e9);
  const k = restScale(p);
  // measured against the prompt's own target, so a narrow prompt at half its rest costs what a deep one at half its rest does
  return (W.cross * Math.max(0, GAP * k - g) ** 2 + W.same * Math.max(0, SAME_GAP * k - s) ** 2) / (k * k) + (g < MIN_REST ? W.tooSoon : 0);
}

// the shape combinations for a date, each with its base cost
function combos(d) {
  const dbl = DOUBLE_DAYS.includes(((d % 7) + 7) % 7), out = [];
  const mixed = dbl ? [['two', 0], ['twoLight', W.easyLight], ['one', W.singleOnDouble]] : [['one', 0], ['two', W.doubleOffDay], ['twoLight', W.doubleOffDay + W.easyLight]];
  for (const [m, mc] of mixed) for (const a of ['hard', 'medium']) for (const g of ['hard', 'medium'])
    out.push({ mixed: m, anime: a, games: g, base: mc + (a === 'medium' ? W.mediumFinale : 0) + (g === 'medium' ? W.mediumFinale : 0) });
  return out.sort((x, y) => x.base - y.base);
}
const shapeOf = (c, mode) => mode === 'mixed' ? MIXED_SHAPES[c.mixed] : CAT_SHAPES[c[mode]];

// soft penalties that depend on a whole set (evaluated once a set is complete)
function setPenalty(mode, picks, d) {
  let c = 0; const ps = picks.map(x => x.p);
  if (mode === 'mixed') {
    const na = ps.filter(p => p.dom === 'anime').length, ng = ps.filter(p => p.dom === 'games').length, nb = ps.length - na - ng;
    const wantA = nb ? 3 : (d % 2 ? 4 : 3), wantG = 7 - nb - wantA;
    c += W.split * (Math.abs(na - wantA) + Math.abs(ng - wantG)) / 2;
    const hs = ps.filter(p => p.d === 'H');
    if (hs.length === 2) { if (hs[0].dom === hs[1].dom && hs[0].dom !== 'both') c += W.hardPairSide; if (hs[0].recall && hs[0].recall === hs[1].recall) c += W.hardPairRecall; }
  }
  // broad prompts that can sit in rounds 1–4: every broad Easy, plus broad Mediums up to the Medium rounds inside 1–4
  const shape = picks.map(x => x.slot).join(''), early = shape.slice(0, 4), eN = (early.match(/E/g) || []).length, mN = 4 - eN;
  const bE = picks.filter(x => x.slot === 'E' && x.p.broad).length, bM = picks.filter(x => x.slot === 'M' && x.p.broad).length;
  c += W.broadEarly * Math.max(0, (mode === 'mixed' ? 2 : 1) - (Math.min(bE, eN) + Math.min(bM, mN)));
  return c;
}

// order a chosen set into rounds: difficulty bands in shape order; inside a band, broad prompts first, then whatever
// avoids three of a medium in a row in Mixed; ties go to a hash of the date, so the order is stable
function orderSet(mode, picks, shape, d) {
  const bands = [...new Set(shape)].map(k => picks.filter(x => x.slot === k).map(x => x.p));
  const perms = a => a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map(r => [x, ...r]));
  let best = null, bestC = Infinity;
  const go = (i, acc) => { if (i === bands.length) {
      let c = 0; for (let k = 2; k < acc.length; k++) if (acc[k].dom !== 'both' && acc[k].dom === acc[k - 1].dom && acc[k].dom === acc[k - 2].dom) c += 10;
      acc.slice(0, 4).forEach((p, k) => { if (!p.broad) c += 0.5 * (4 - k); });
      c += (hash(acc.map(p => p.id).join() + d) % 1000) / 1e5;
      if (c < bestC) { bestC = c; best = acc; } return; }
    for (const pm of perms(bands[i])) go(i + 1, [...acc, ...pm]); };
  go(0, []); return best;
}

// Plan one date. Returns { sets: {mixed, anime, games} (ordered ids), combo, cost } or { fail: [...reasons] }.
// First with MIN_REST as a rule (nothing back within MIN_REST days); only if that can't deal the date, as a cost.
export function planDay(bank, H, d) {
  const rested = bank.filter(p => !(d - (H.any.get(p.id) ?? -1e9) < MIN_REST)), r = planDayIn(rested, H, d);
  return r.fail ? planDayIn(bank, H, d) : r;
}
function planDayIn(bank, H, d) {
  const memo = new Map(), candsFor = (mode, k) => { const key = mode + k; if (!memo.has(key)) memo.set(key,
    bank.filter(p => eligible(p, mode) && p.d === k).map(p => ({ p, c: promptCost(H, p, mode, d) }))
      .sort((a, b) => a.c - b.c || hash(a.p.id + mode + d) - hash(b.p.id + mode + d))); return memo.get(key); };
  let best = null, bestC = Infinity;
  for (const combo of combos(d)) { if (combo.base >= bestC) break;
    const slots = MODES.flatMap(mode => [...shapeOf(combo, mode)].map(k => ({ mode, k, cands: candsFor(mode, k) })));
    // scarcest first: fewest candidates, then the Mixed Hard before a category slot of the same size
    slots.sort((a, b) => a.cands.length - b.cands.length || (a.mode === 'mixed' ? -1 : 0) - (b.mode === 'mixed' ? -1 : 0));
    const lb = slots.map(s => s.cands.length ? s.cands[0].c : Infinity); for (let i = lb.length - 2; i >= 0; i--) lb[i] += lb[i + 1];
    const used = new Set(), fams = { mixed: new Map(), anime: new Map(), games: new Map() }, picks = { mixed: [], anime: [], games: [] };
    let nodes = 0;
    const go = (i, cost) => { if (++nodes > NODES || cost + (lb[i] || 0) >= bestC) return;
      if (i === slots.length) {
        const tot = cost + MODES.reduce((s, m) => s + setPenalty(m, picks[m], d), 0);
        if (tot < bestC) { bestC = tot; best = { combo, picks: Object.fromEntries(MODES.map(m => [m, picks[m].slice()])), cost: tot }; } return; }
      const s = slots[i];
      for (const { p, c } of s.cands) { if (cost + c + (lb[i + 1] || 0) >= bestC) break;
        if (used.has(p.id)) continue;
        const f = p.fam; if (f && fams[s.mode].has(f)) continue;
        if (s.mode === 'mixed') {   // Mixed covers both media: at least two of each, at most one crossover
          const na = picks.mixed.filter(x => x.p.dom === 'anime').length + (p.dom === 'anime'), ng = picks.mixed.filter(x => x.p.dom === 'games').length + (p.dom === 'games'),
            nb = picks.mixed.length + 1 - na - ng; if (nb > 1 || 7 - (picks.mixed.length + 1) < Math.max(0, 2 - na) + Math.max(0, 2 - ng)) continue; }
        const clash = f ? MODES.filter(m => m !== s.mode && fams[m].has(f)).length * W.sameDayFamily : 0;
        used.add(p.id); if (f) fams[s.mode].set(f, 1); picks[s.mode].push({ p, slot: s.k });
        go(i + 1, cost + c + clash);
        picks[s.mode].pop(); if (f) fams[s.mode].delete(f); used.delete(p.id);
      } };
    go(0, combo.base);
  }
  if (!best) return { fail: diagnose(bank, d) };
  const sets = {}; for (const m of MODES) { const shape = shapeOf(best.combo, m);
    sets[m] = orderSet(m, best.picks[m], shape, d).map(p => p.v > 1 ? `${p.id}@${p.v}` : p.id); }
  return { sets, combo: best.combo, cost: best.cost };
}

// why a date can't be dealt: compare each slot's demand with its supply under the most forgiving shapes (one Mixed
// Hard, Medium category finales). Fixed rules only, so the answer is the slot that needs new reviewed prompts.
export function diagnose(bank, d) {
  const out = [], need = { mixed: 'EEEMMMH', anime: 'EEMMM', games: 'EEMMM' };
  for (const m of MODES) for (const k of 'EMH') { const n = (need[m].match(new RegExp(k, 'g')) || []).length; if (!n) continue;
    const have = bank.filter(p => eligible(p, m) && p.d === k);
    const fams = new Set(have.map(p => p.fam || p.id)).size;
    if (have.length < n || fams < n) out.push(`${m} ${k}: needs ${n} prompts from different franchises, has ${have.length} (${fams} franchises)`); }
  for (const k of 'EMH') { const n = MODES.reduce((s, m) => s + (need[m].match(new RegExp(k, 'g')) || []).length, 0), have = bank.filter(p => p.dealable && p.d === k).length;
    if (have < n) out.push(`${k} across all three dailies: needs ${n} different prompts, has ${have}`); }
  if (!out.length) out.push('no set fits the fixed rules within the search budget (franchise clashes or the Mixed media split)');
  return out.map(r => `${dateLabel(d)}: ${r}`);
}
export const EPOCH = Date.UTC(2026, 10, 17);   // day 0 = Nov 17 2026
export const dateLabel = d => new Date(EPOCH + d * 864e5).toISOString().slice(0, 10);

// Plan days from..to (inclusive) on top of a history. Stops at the first date that can't be dealt and reports it.
// Prompts never dealt wait in a queue (bank order, so the first written go first) and NEW_PER_DAY join each date, so
// a batch of new prompts spreads over days instead of all landing at once. A bank with no history at all starts open.
export function planRange(bank, H, from, to) {
  const days = [], info = [], queue = bank.filter(p => p.dealable && !H.any.has(p.id)), open = new Set(H.any.size ? [] : queue.map(p => p.id));
  for (let d = from; d <= to; d++) {
    let rel = 0; for (const p of queue) { if (rel >= NEW_PER_DAY) break; if (!open.has(p.id)) { open.add(p.id); rel++; } }
    const r = planDay(bank.filter(p => H.any.has(p.id) || open.has(p.id)), H, d);
    if (r.fail) return { days, info, failed: { day: d, reasons: r.fail } };
    days.push([r.sets.mixed, r.sets.anime, r.sets.games]); info.push({ day: d, combo: r.combo, cost: r.cost }); record(H, d, r.sets); }
  return { days, info, failed: null };
}

// the fixed rules for a stored joint date (used by --check and the tests)
export function jointProblems(byId, day3) {
  const out = [], all = day3.flat().map(baseId);
  if (new Set(all).size !== all.length) out.push('a prompt appears twice on the date');
  MODES.forEach((m, i) => { const ids = (day3[i] || []).map(baseId), ps = ids.map(id => byId.get(id));
    if (ids.length !== LEN[m]) out.push(`${m}: ${ids.length} prompts (want ${LEN[m]})`);
    if (ps.includes(undefined)) { out.push(`${m}: names a prompt that is not in the bank`); return; }
    ps.forEach(p => { if (!eligible(p, m)) out.push(`${m}: ${p.id} is not eligible (${p.dealable ? `domain ${p.dom}` : 'not dealable'})`); });
    const shape = ps.map(p => p.d).join('');
    if (m === 'mixed' ? !Object.values(MIXED_SHAPES).includes(shape) : !Object.values(CAT_SHAPES).includes(shape)) out.push(`${m}: difficulty order ${shape}`);
    const fams = ps.map(p => p.fam).filter(Boolean); if (new Set(fams).size !== fams.length) out.push(`${m}: a franchise appears twice`);
    if (m === 'mixed') { const na = ps.filter(p => p.dom === 'anime').length, ng = ps.filter(p => p.dom === 'games').length;
      if (na < 2 || ng < 2 || 7 - na - ng > 1) out.push(`mixed: media split ${na} anime / ${ng} games / ${7 - na - ng} crossover`); } });
  return out;
}
