#!/usr/bin/env node
// Plans the daily sets of 7 and writes daily-sets.js, which the game reads (days it doesn't cover fall back to the
// old per-level rotation). Days already in the file never change; the builder only appends.
//
// A set: one prompt per level 1→7; 3–4 video game prompts and never three of a kind in a row; no franchise twice;
// at most 4 "name a character" prompts; rounds 5–7 hold exactly one single-franchise prompt (rotating round 5, 6, 7)
// and two open ones; from MIX_FROM on, rounds 1–4 also hold two open prompts; every prompt has at least MIN_ANSWERS
// answers. Within those rules the prompt that has gone longest without being dealt is picked first, and no set is
// ever repeated, so every prompt comes round as evenly as the bank allows.
//
//   node tools/build-sets.mjs                  keep the file at least 365 days ahead of today
//   node tools/build-sets.mjs --days 400       ...or another horizon
//   node tools/build-sets.mjs --top-up 300     only extend once fewer than 300 days are planned (the nightly job runs this)
//   node tools/build-sets.mjs --check          fail if any stored set breaks the rules or names a missing prompt
//   node tools/build-sets.mjs --replan-from 23 drop all three daily plans from day 23 (Dec 10 2026) on and plan them
//                                              again, after new prompts or rules; earlier days stay exactly as they were,
//                                              so pick a day past the one the change goes live
//
// It also plans the anime-only and games-only dailies (FF_SETS.cats) for the same days, after the main daily: each
// takes 7 prompts of its category on a level ramp (a round may borrow one level either side, never getting easier),
// and no prompt is ever in two dailies on the same day.
//
// From the joint cutover (FF_SETS.joint.from, JOINT_FROM in tools/joint-plan.mjs) every date is planned by the joint
// scheduler instead: a 7-prompt Mixed daily and 5-prompt Anime and Games dailies, chosen together (FF_SETS.joint.days[k]
// = [mixed, anime, games] for day joint.from + k). The 7-prompt plans above stop the day before. A date the joint
// scheduler can't deal stops the build with the missing slot named, and nothing is written.
//   --joint-from 30   first joint day when FF_SETS.joint doesn't exist yet (must be after today)
//   --report 14       write the schedule report (docs/daily-plan-report.md) for the next 14 joint days and exit
// And it keeps PRACTICE_N numbered practice sets of each kind (FF_SETS.practice.daily / .anime / .games), built by the
// same rules, never identical to any daily, and append-only too, so "Anime set 5" always means the same seven prompts.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, loadBank } from './lib.mjs';
import { MIN_ANSWERS, family, shape, isGame, problems, CATS, inCat, catProblems, mixOn } from './sets-lib.mjs';
import { JOINT_FROM, MODES, joinTags, newHistory, record, planRange, jointProblems, baseId } from './joint-plan.mjs';
import { writeReport } from './plan-report.mjs';

const FILE = path.join(ROOT, 'daily-sets.js'), FIRST_DAY = 20;            // day 20 = Dec 7 2026, the first planned day
const PRACTICE_N = 40, KINDS = ['daily', ...CATS];
const EPOCH = new Date(2026, 10, 17), dateOf = d => { const t = new Date(EPOCH); t.setDate(t.getDate() + d); return t.toISOString().slice(0, 10); };
const args = process.argv.slice(2), arg = k => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : null; };
const today = Math.max(0, Math.round((new Date().setHours(0, 0, 0, 0) - EPOCH) / 864e5)), horizon = today + Number(arg('days') || 365);
const topUp = arg('top-up');   // --top-up N: do nothing while the plan still reaches N days ahead (keeps nightly commits rare)

const { prompts } = loadBank(), byId = new Map(prompts.map(p => [p.id, p]));
const TAGS = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/prompt-tags.json'), 'utf8')), bank = joinTags(prompts, TAGS), jById = new Map(bank.map(p => [p.id, p]));
let usable = p => p.day == null && p.answers.length >= MIN_ANSWERS;
let pools = [1, 2, 3, 4, 5, 6, 7].map(l => prompts.filter(p => p.lvl === l && usable(p)));
let catPools = Object.fromEntries(CATS.map(c => [c, prompts.filter(p => usable(p) && inCat(p, c))]));
export function readSets() { if (!fs.existsSync(FILE)) return { from: FIRST_DAY, sets: [] }; const w = {}; new Function('window', fs.readFileSync(FILE, 'utf8'))(w); return w.FF_SETS; }
const S = readSets(), deepRoundOn = d => 5 + (d % 3);
S.cats = S.cats || {}; for (const c of CATS) S.cats[c] = S.cats[c] || { from: FIRST_DAY, sets: [] };
S.practice = S.practice || {}; for (const k of KINDS) S.practice[k] = S.practice[k] || [];
const fail = msg => { console.error(msg); process.exit(1); };
if (!S.joint) { const from = Number(arg('joint-from') || JOINT_FROM);
  if (!args.includes('--check') && from <= today) fail(`the joint cutover (day ${from}, ${dateOf(from)}) is not after today: pick a later one with --joint-from`);
  S.joint = { from, days: [] }; }
const J = S.joint;
// the 7-prompt plans end the day before the cutover
for (const x of [S, ...CATS.map(c => S.cats[c])]) x.sets = x.sets.slice(0, Math.max(0, J.from - x.from));
const replan = arg('replan-from');
if (replan != null) { const r = Number(replan); if (!(r > today)) fail(`--replan-from ${r} would change a published day (today is day ${today})`);
  for (const x of [S, ...CATS.map(c => S.cats[c])]) x.sets = x.sets.slice(0, Math.max(0, r - x.from));
  J.days = J.days.slice(0, Math.max(0, r - J.from)); }
// every published or planned day so far, in all three modes, as joint-scheduler history
const history = () => { const H = newHistory();
  S.sets.forEach((idl, k) => record(H, S.from + k, { mixed: idl }));
  for (const c of CATS) S.cats[c].sets.forEach((idl, k) => record(H, S.cats[c].from + k, { [c]: idl }));
  J.days.forEach((d3, k) => record(H, J.from + k, { mixed: d3[0], anime: d3[1], games: d3[2] }));
  return H; };
if (arg('report') != null) { const out = arg('out') || path.join(ROOT, 'docs/daily-plan-report.md');
  writeReport(out, { bank, S, J, today, n: Number(arg('report')), history: newHistory }); console.log(`wrote ${path.relative(ROOT, out)}`); process.exit(0); }
const lastDay = x => x.from + x.sets.length - 1, setOn = (x, d) => x.sets[d - x.from] || [];
// ids a category daily may not use on day d: the main daily's, and for games also the anime daily's
const catBanned = (c, d) => { const b = new Set(setOn(S, d)); if (c === 'games') for (const id of setOn(S.cats.anime, d)) b.add(id); return b; };
const ids = set => set.map(p => p.id);

if (args.includes('--check')) {
  let bad = 0; const report = (label, set, pr) => { if (pr.length) { bad++; console.error(`${label}: ${pr.join('; ')}`); } };
  const get = idl => { const set = idl.map(id => byId.get(id)); return set.includes(undefined) ? null : set; };
  S.sets.forEach((idl, k) => { const d = S.from + k, set = get(idl); report(dateOf(d), set, set ? problems(set, deepRoundOn(d), mixOn(d)) : ['names a prompt that is not in the bank']); });
  for (const c of CATS) S.cats[c].sets.forEach((idl, k) => { const d = S.cats[c].from + k, set = get(idl);
    report(`${c} ${dateOf(d)}`, set, set ? catProblems(set, c, catBanned(c, d), false) : ['names a prompt that is not in the bank']); });
  J.days.forEach((d3, k) => report(`joint ${dateOf(J.from + k)}`, d3, jointProblems(jById, d3)));
  for (const x of [S, ...CATS.map(c => S.cats[c])]) if (x.sets.length && lastDay(x) >= J.from) report('7-prompt plan', [], ['runs past the joint cutover']);
  for (const k of KINDS) S.practice[k].forEach((idl, i) => { const set = get(idl);
    report(`practice ${k} ${i + 1}`, set, set ? (k === 'daily' ? problems(set, 0, true) : catProblems(set, k, new Set(), false)) : ['names a prompt that is not in the bank']); });
  console.log(`${S.sets.length} sets, ${CATS.map(c => `${S.cats[c].sets.length} ${c}`).join(', ')}, ${J.days.length} joint days from ${dateOf(J.from)}, practice ${KINDS.map(k => `${S.practice[k].length} ${k}`).join(' / ')}, ${bad} with problems`);
  process.exit(bad ? 1 : 0);
}

const hash = s => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
// a rotation: when each prompt was last dealt, and every set dealt so far (no exact set is ever dealt twice)
const rotation = (sets, from = 0) => { const last = new Map(), seen = new Set(); sets.forEach((idl, k) => { seen.add(idl.join()); idl.forEach(id => last.set(id, from + k)); }); return { last, seen }; };
const deal = (R, set, d) => { R.seen.add(ids(set).join()); set.forEach(p => R.last.set(p.id, d)); };

// main daily: cost of dealing p on day d is 0 once it has rested a full cycle of its level, rising sharply the sooner it comes back
function planMain(d, strict, R, mix) {
  const deep = deepRoundOn(d) - 1, pick = [], famUsed = new Set();
  const cost = p => { const gap = d - (R.last.get(p.id) ?? -1e9), want = pools[p.lvl - 1].length; return gap >= want ? 0 : (want - gap) ** 2; };
  const cands = pools.map(pl => pl.map(p => ({ p, c: cost(p) })).sort((a, b) => a.c - b.c || hash(a.p.id + d) - hash(b.p.id + d)));
  let best = null, bestC = Infinity, nodes = 0;
  const go = (i, c) => { if (c >= bestC || ++nodes > 400000) return;
    if (i === 4 && mix && pick.filter(p => p.open).length < 2) return;
    if (i === 7) { if (!problems(pick, strict ? deep + 1 : 0, mix).length && !R.seen.has(ids(pick).join())) { best = pick.slice(); bestC = c; } return; }
    for (const { p, c: pc } of cands[i]) { if (c + pc >= bestC) break;
      const f = family(p); if (f && famUsed.has(f)) continue;
      if (i >= 4 && strict && (i === deep) === !!p.open) continue;
      const g = isGame(p); if (i >= 2 && isGame(pick[i - 1]) === g && isGame(pick[i - 2]) === g) continue;
      const games = pick.filter(isGame).length + (g ? 1 : 0), anime = i + 1 - games; if (games > 4 || anime > 4) continue;
      if (shape(p) === 'who' && pick.filter(x => shape(x) === 'who').length >= 4) continue;
      pick.push(p); if (f) famUsed.add(f); go(i + 1, c + pc); pick.pop(); if (f) famUsed.delete(f);
    } };
  go(0, 0); return best;
}
// category daily: resting matters most (a prompt should sit out a full cycle of its category); a borrowed level costs a little
function planCat(c, d, strict, R, banned, mix) {
  const pool = catPools[c], want = Math.max(1, Math.floor(pool.length / 7));
  const cost = (p, i) => { const gap = d - (R.last.get(p.id) ?? -1e9); return (gap >= want ? 0 : 4 * (want - gap) ** 2) + Math.abs(p.lvl - (i + 1)); };
  const cands = Array.from({ length: 7 }, (_, i) => pool.filter(p => !banned.has(p.id) && Math.abs(p.lvl - (i + 1)) <= 1)
    .map(p => ({ p, c: cost(p, i) })).sort((a, b) => a.c - b.c || hash(a.p.id + c + d) - hash(b.p.id + c + d)));
  const pick = [], used = new Set(), fams = new Set(); let best = null, bestC = Infinity, nodes = 0;
  const go = (i, cs) => { if (cs >= bestC || ++nodes > 400000) return;
    if (i === 4 && strict && mix && !pick.some(p => p.open)) return;
    if (i === 7) { if (!catProblems(pick, c, banned, strict, mix).length && !R.seen.has(ids(pick).join())) { best = pick.slice(); bestC = cs; } return; }
    for (const { p, c: pc } of cands[i]) { if (cs + pc >= bestC) break;
      if (used.has(p.id) || (i && p.lvl < pick[i - 1].lvl)) continue;
      const f = family(p); if (f && fams.has(f)) continue;
      if (strict && shape(p) === 'who' && pick.filter(x => shape(x) === 'who').length >= 4) continue;
      pick.push(p); used.add(p.id); if (f) fams.add(f); go(i + 1, cs + pc); pick.pop(); used.delete(p.id); if (f) fams.delete(f);
    } };
  go(0, 0); return best;
}

const jLast = J.from + J.days.length - 1;
if (topUp && jLast >= today + Number(topUp) && KINDS.every(k => S.practice[k].length >= PRACTICE_N)) {
  console.log(`daily-sets.js already covers ${jLast - today} days ahead; nothing to do`); process.exit(0); }

// ---- main daily ----
const main = rotation(S.sets, S.from); let added = 0;
for (let d = S.from + S.sets.length; d <= Math.min(horizon, J.from - 1); d++) {
  const set = planMain(d, true, main, mixOn(d)) || planMain(d, false, main, mixOn(d)); if (!set) { console.error(`no valid set for ${dateOf(d)}; stopping`); break; }
  S.sets.push(ids(set)); deal(main, set, d); added++;
}
// ---- category dailies ----
const catAdded = {};
for (const c of CATS) { const C = S.cats[c], R = rotation(C.sets, C.from); catAdded[c] = 0;
  // games is planned against the anime daily of the same day, so it never runs ahead of it
  const end = Math.min(J.from - 1, c === 'games' ? Math.min(lastDay(S), lastDay(S.cats.anime)) : lastDay(S));
  for (let d = C.from + C.sets.length; d <= end; d++) {
    const set = planCat(c, d, true, R, catBanned(c, d), mixOn(d)) || planCat(c, d, false, R, catBanned(c, d), false); if (!set) { console.error(`no valid ${c} set for ${dateOf(d)}; stopping`); break; }
    C.sets.push(ids(set)); deal(R, set, d); catAdded[c]++; } }
// ---- joint days: Mixed 7 + Anime 5 + Games 5, planned together ----
const jPlan = planRange(bank, history(), J.from + J.days.length, horizon);
if (jPlan.failed) fail(`can't deal ${dateOf(jPlan.failed.day)}; nothing written. Add reviewed prompts for:\n  ${jPlan.failed.reasons.join('\n  ')}`);
J.days.push(...jPlan.days);
// ---- practice sets: their own rotation, never a set any daily deals, and only prompts a daily has already released ----
const released = new Set(); for (const x of [S, ...CATS.map(c => S.cats[c])]) x.sets.forEach((idl, k) => { if (x.from + k <= today) idl.forEach(id => released.add(id)); });
J.days.forEach((d3, k) => { if (J.from + k <= today) d3.flat().forEach(id => released.add(baseId(id))); });
usable = p => p.day == null && p.answers.length >= MIN_ANSWERS && released.has(p.id) && (TAGS[p.id] || {}).d !== 'off';
pools = [1, 2, 3, 4, 5, 6, 7].map(l => prompts.filter(p => p.lvl === l && usable(p)));
catPools = Object.fromEntries(CATS.map(c => [c, prompts.filter(p => usable(p) && inCat(p, c))]));
const pracAdded = {};
for (const k of KINDS) { const L = S.practice[k], R = rotation(L); pracAdded[k] = 0;
  for (const idl of k === 'daily' ? S.sets : S.cats[k].sets) R.seen.add(idl.join());
  for (let i = L.length; i < PRACTICE_N; i++) {
    const set = k === 'daily' ? planMain(i, true, R, true) || planMain(i, false, R, true) : planCat(k, i, true, R, new Set(), true) || planCat(k, i, false, R, new Set(), false);
    if (!set) { console.error(`no valid ${k} practice set ${i + 1}; stopping`); break; }
    L.push(ids(set)); deal(R, set, i); pracAdded[k]++; } }

const row = (idl, note, pad) => `${pad}[${idl.map(id => `'${id}'`).join(', ')}],  // ${note}`;
fs.writeFileSync(FILE, `// Daily sets of 7, planned by tools/build-sets.mjs (rules in tools/sets-lib.mjs). Generated: edit the builder, not this file.
// FF_SETS.sets[k] is the daily for day FF_SETS.from + k (day 0 = Nov 17 2026). Days not listed use the per-level rotation.
// FF_SETS.cats.anime / .games: the anime-only and games-only dailies, laid out the same way.
// FF_SETS.joint: from joint.from on, days[k] = [Mixed 7, Anime 5, Games 5] for day joint.from + k (the old plans stop the day before).
// FF_SETS.practice.daily / .anime / .games: numbered practice sets (index 0 is set 1).
window.FF_SETS = { from: ${S.from}, sets: [
${S.sets.map((idl, k) => row(idl, dateOf(S.from + k), '  ')).join('\n')}
], cats: {
${CATS.map(c => `  ${c}: { from: ${S.cats[c].from}, sets: [\n${S.cats[c].sets.map((idl, k) => row(idl, dateOf(S.cats[c].from + k), '    ')).join('\n')}\n  ] },`).join('\n')}
}, joint: { from: ${J.from}, days: [
${J.days.map((d3, k) => `  [${d3.map(s => `[${s.map(id => `'${id}'`).join(', ')}]`).join(', ')}],  // ${dateOf(J.from + k)}`).join('\n')}
] }, practice: {
${KINDS.map(k => `  ${k}: [\n${S.practice[k].map((idl, i) => row(idl, `set ${i + 1}`, '    ')).join('\n')}\n  ],`).join('\n')}
} };
`);
console.log(`joint: ${J.days.length} days (${dateOf(J.from)} to ${dateOf(J.from + J.days.length - 1)}), ${jPlan.days.length} new`);
console.log(`daily-sets.js: ${S.sets.length} days (${dateOf(S.from)} to ${dateOf(S.from + S.sets.length - 1)}), ${added} new; ${CATS.map(c => `${c} ${S.cats[c].sets.length} (${catAdded[c]} new)`).join(', ')}; practice ${KINDS.map(k => `${k} ${S.practice[k].length} (${pracAdded[k]} new)`).join(', ')}`);
