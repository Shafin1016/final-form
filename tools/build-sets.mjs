#!/usr/bin/env node
// Plans the daily sets of 7 and writes daily-sets.js, which the game reads (days it doesn't cover fall back to the
// old per-level rotation). Days already in the file never change; the builder only appends.
//
// A set: one prompt per level 1→7; 3–4 video game prompts and never three of a kind in a row; no franchise twice;
// at most 4 "name a character" prompts; rounds 5–7 hold exactly one single-franchise prompt (rotating round 5, 6, 7)
// and two open ones; every prompt has at least MIN_ANSWERS answers. Within those rules the prompt that has gone
// longest without being dealt is picked first, and no set is ever repeated, so every prompt comes round as evenly as the bank allows.
//
//   node tools/build-sets.mjs              keep the file at least 365 days ahead of today
//   node tools/build-sets.mjs --days 400   ...or another horizon
//   node tools/build-sets.mjs --top-up 300 only extend once fewer than 300 days are planned (the nightly job runs this)
//   node tools/build-sets.mjs --check      fail if any stored set breaks the rules or names a missing prompt
//   node tools/build-sets.mjs --replan-cats-from 23   re-plan only the anime and games dailies from day 23 (Dec 10 2026) on
//
// It also plans the anime-only and games-only dailies (FF_SETS.cats) for the same days, after the main daily: each
// takes 7 prompts of its category on a level ramp (a round may borrow one level either side, never getting easier),
// and no prompt is ever in two dailies on the same day.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, loadBank } from './lib.mjs';
import { MIN_ANSWERS, family, shape, isGame, problems, CATS, inCat, catProblems } from './sets-lib.mjs';

const FILE = path.join(ROOT, 'daily-sets.js'), FIRST_DAY = 20;            // day 20 = Dec 7 2026, the first planned day
const EPOCH = new Date(2026, 10, 17), dateOf = d => { const t = new Date(EPOCH); t.setDate(t.getDate() + d); return t.toISOString().slice(0, 10); };
const args = process.argv.slice(2), arg = k => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : null; };
const today = Math.max(0, Math.round((new Date().setHours(0, 0, 0, 0) - EPOCH) / 864e5)), horizon = today + Number(arg('days') || 365);
const topUp = arg('top-up');   // --top-up N: do nothing while the plan still reaches N days ahead (keeps nightly commits rare)

const { prompts } = loadBank(), byId = new Map(prompts.map(p => [p.id, p]));
const pools = [1, 2, 3, 4, 5, 6, 7].map(l => prompts.filter(p => p.lvl === l && p.day == null && p.answers.length >= MIN_ANSWERS));
export function readSets() { if (!fs.existsSync(FILE)) return { from: FIRST_DAY, sets: [] }; const w = {}; new Function('window', fs.readFileSync(FILE, 'utf8'))(w); return w.FF_SETS; }
const S = readSets(), deepRoundOn = d => 5 + (d % 3);
S.cats = S.cats || {}; for (const c of CATS) S.cats[c] = S.cats[c] || { from: FIRST_DAY, sets: [] };
// --replan-cats-from D: drop the anime and games plans from day D on and plan them again (after new category prompts);
// days before D stay exactly as they were, so pick D past the day the change goes live
const replan = arg('replan-cats-from'); if (replan != null) for (const c of CATS) S.cats[c].sets = S.cats[c].sets.slice(0, Math.max(0, Number(replan) - S.cats[c].from));
const lastDay = x => x.from + x.sets.length - 1, setOn = (x, d) => x.sets[d - x.from] || [];
// ids a category daily may not use on day d: the main daily's, and for games also the anime daily's
const catBanned = (c, d) => { const b = new Set(setOn(S, d)); if (c === 'games') for (const id of setOn(S.cats.anime, d)) b.add(id); return b; };

if (args.includes('--check')) {
  let bad = 0; S.sets.forEach((ids, k) => { const d = S.from + k, set = ids.map(id => byId.get(id));
    const pr = set.includes(undefined) ? ['names a prompt that is not in the bank'] : problems(set, deepRoundOn(d));
    if (pr.length) { bad++; console.error(`${dateOf(d)}: ${pr.join('; ')}`); } });
  for (const c of CATS) S.cats[c].sets.forEach((ids, k) => { const d = S.cats[c].from + k, set = ids.map(id => byId.get(id));
    const pr = set.includes(undefined) ? ['names a prompt that is not in the bank'] : catProblems(set, c, catBanned(c, d), false);
    if (pr.length) { bad++; console.error(`${c} ${dateOf(d)}: ${pr.join('; ')}`); } });
  console.log(`${S.sets.length} sets, ${CATS.map(c => `${S.cats[c].sets.length} ${c}`).join(', ')}, ${bad} with problems`); process.exit(bad ? 1 : 0);
}

const hash = s => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const last = new Map(), seen = new Set(S.sets.map(ids => ids.join()));   // no exact set is ever dealt twice
S.sets.forEach((ids, k) => ids.forEach(id => last.set(id, S.from + k)));
// cost of dealing p on day d: 0 once it has rested a full cycle of its level, rising sharply the sooner it comes back
const cost = (p, d) => { const gap = d - (last.get(p.id) ?? -1e9), want = pools[p.lvl - 1].length; return gap >= want ? 0 : (want - gap) ** 2; };
function plan(d, strict) {
  const deep = deepRoundOn(d) - 1, pick = [], famUsed = new Set(), cands = pools.map(pl => pl.map(p => ({ p, c: cost(p, d) })).sort((a, b) => a.c - b.c || hash(a.p.id + d) - hash(b.p.id + d)));
  let best = null, bestC = Infinity, nodes = 0;
  const go = (i, c) => { if (c >= bestC || ++nodes > 400000) return;
    if (i === 7) { if (!problems(pick, strict ? deep + 1 : 0).length && !seen.has(pick.map(p => p.id).join())) { best = pick.slice(); bestC = c; } return; }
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
if (topUp && [S, ...CATS.map(c => S.cats[c])].every(x => lastDay(x) >= today + Number(topUp))) { console.log(`daily-sets.js already covers ${Math.min(...[S, ...CATS.map(c => S.cats[c])].map(lastDay)) - today} days ahead`); process.exit(0); }
let added = 0;
for (let d = S.from + S.sets.length; d <= horizon; d++) {
  const set = plan(d, true) || plan(d, false); if (!set) { console.error(`no valid set for ${dateOf(d)}; stopping`); break; }
  S.sets.push(set.map(p => p.id)); seen.add(set.map(p => p.id).join()); set.forEach(p => last.set(p.id, d)); added++;
}
// ---- category dailies ----
const catPools = Object.fromEntries(CATS.map(c => [c, prompts.filter(p => p.day == null && p.answers.length >= MIN_ANSWERS && inCat(p, c))]));
const catLast = Object.fromEntries(CATS.map(c => [c, new Map()])), catSeen = Object.fromEntries(CATS.map(c => [c, new Set(S.cats[c].sets.map(ids => ids.join()))]));
for (const c of CATS) S.cats[c].sets.forEach((ids, k) => ids.forEach(id => catLast[c].set(id, S.cats[c].from + k)));
function planCat(c, d, strict) {
  const pool = catPools[c], want = Math.max(1, Math.floor(pool.length / 7)), banned = catBanned(c, d), last = catLast[c];
  // resting matters most (a prompt should sit out a full cycle of its category); a borrowed level costs a little
  const cost = (p, i) => { const gap = d - (last.get(p.id) ?? -1e9); return (gap >= want ? 0 : 4 * (want - gap) ** 2) + Math.abs(p.lvl - (i + 1)); };
  const cands = Array.from({ length: 7 }, (_, i) => pool.filter(p => !banned.has(p.id) && Math.abs(p.lvl - (i + 1)) <= 1)
    .map(p => ({ p, c: cost(p, i) })).sort((a, b) => a.c - b.c || hash(a.p.id + c + d) - hash(b.p.id + c + d)));
  const pick = [], used = new Set(), fams = new Set(); let best = null, bestC = Infinity, nodes = 0;
  const go = (i, cs) => { if (cs >= bestC || ++nodes > 400000) return;
    if (i === 7) { if (!catProblems(pick, c, banned, strict).length && !catSeen[c].has(pick.map(p => p.id).join())) { best = pick.slice(); bestC = cs; } return; }
    for (const { p, c: pc } of cands[i]) { if (cs + pc >= bestC) break;
      if (used.has(p.id) || (i && p.lvl < pick[i - 1].lvl)) continue;
      const f = family(p); if (f && fams.has(f)) continue;
      if (strict && shape(p) === 'who' && pick.filter(x => shape(x) === 'who').length >= 4) continue;
      pick.push(p); used.add(p.id); if (f) fams.add(f); go(i + 1, cs + pc); pick.pop(); used.delete(p.id); if (f) fams.delete(f);
    } };
  go(0, 0); return best;
}
const catAdded = {};
for (const c of CATS) { const C = S.cats[c]; catAdded[c] = 0;
  // games is planned against the anime daily of the same day, so it never runs ahead of it
  const end = c === 'games' ? Math.min(lastDay(S), lastDay(S.cats.anime)) : lastDay(S);
  for (let d = C.from + C.sets.length; d <= end; d++) {
    const set = planCat(c, d, true) || planCat(c, d, false); if (!set) { console.error(`no valid ${c} set for ${dateOf(d)}; stopping`); break; }
    C.sets.push(set.map(p => p.id)); catSeen[c].add(set.map(p => p.id).join()); set.forEach(p => catLast[c].set(p.id, d)); catAdded[c]++; } }
const catLines = c => S.cats[c].sets.map((ids, k) => `    [${ids.map(id => `'${id}'`).join(', ')}],  // ${dateOf(S.cats[c].from + k)}`);
const lines = S.sets.map((ids, k) => `  [${ids.map(id => `'${id}'`).join(', ')}],  // ${dateOf(S.from + k)}`);
fs.writeFileSync(FILE, `// Daily sets of 7, planned by tools/build-sets.mjs (rules in tools/sets-lib.mjs). Generated: edit the builder, not this file.
// FF_SETS.sets[k] is the daily for day FF_SETS.from + k (day 0 = Nov 17 2026). Days not listed use the per-level rotation.
// FF_SETS.cats.anime / .games: the anime-only and games-only dailies, laid out the same way.
window.FF_SETS = { from: ${S.from}, sets: [
${lines.join('\n')}
], cats: {
${CATS.map(c => `  ${c}: { from: ${S.cats[c].from}, sets: [\n${catLines(c).join('\n')}\n  ] },`).join('\n')}
} };
`);
console.log(`daily-sets.js: ${S.sets.length} days (${dateOf(S.from)} to ${dateOf(S.from + S.sets.length - 1)}), ${added} new; ${CATS.map(c => `${c} ${S.cats[c].sets.length} (${catAdded[c]} new)`).join(', ')}`);
