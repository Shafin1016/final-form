// The joint scheduler (tools/joint-plan.mjs): the stored plan in daily-sets.js, then small made-up banks for the
// edge cases (thin inventory, too few Hards, a prompt moving between modes, gaps bending, an undealable date).
import { test, expect } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { loadBank } from '../tools/lib.mjs';
import * as J from '../tools/joint-plan.mjs';

const ROOT = path.resolve(import.meta.dir, '..');
const w: any = {}; new Function('window', fs.readFileSync(path.join(ROOT, 'daily-sets.js'), 'utf8'))(w);
const F = w.FF_SETS, TAGS = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/prompt-tags.json'), 'utf8'));
const prompts = loadBank().prompts, bank = J.joinTags(prompts, TAGS), byId = new Map(bank.map((p: any) => [p.id, p]));

// ---- the real bank and the stored plan ----
test('every prompt in the bank has a difficulty tag', () => {
  for (const p of prompts) { const t = TAGS[p.id]; expect(t).toBeDefined(); expect(['E', 'M', 'H', 'off']).toContain(t.d); expect(['anime', 'games', 'both']).toContain(t.dom); }
}, 60000);
test('tag domains agree with the prompt categories', () => {
  for (const p of prompts) expect(TAGS[p.id].dom === 'both').toBe(/\+/.test(p.cat));
}, 60000);
test('every stored joint date passes the fixed rules: 7 + 5 + 5, 17 different prompts, the Mixed Hard last', () => {
  expect(F.joint.days.length).toBeGreaterThan(0);
  F.joint.days.forEach((d3: string[][]) => { expect(J.jointProblems(byId, d3)).toEqual([]);
    const m = d3[0].map(id => byId.get(J.baseId(id)).d); expect(m[6]).toBe('H'); if (m[5] === 'H') expect(m.filter(x => x === 'H').length).toBe(2);
    for (const i of [1, 2]) { const c = d3[i].map(id => byId.get(J.baseId(id))); expect(c.every((p: any) => p.dom !== 'both')).toBe(true); } });
}, 60000);
test('re-planning the same dates from the same history gives the same sets', () => {
  const hist = () => { const H = J.newHistory(); F.sets.forEach((s: string[], k: number) => J.record(H, F.from + k, { mixed: s }));
    for (const c of ['anime', 'games']) F.cats[c].sets.forEach((s: string[], k: number) => J.record(H, F.cats[c].from + k, { [c]: s })); return H; };
  const a = J.planRange(bank, hist(), F.joint.from, F.joint.from + 6), b = J.planRange(bank, hist(), F.joint.from, F.joint.from + 6);
  // deterministic only: the stored days were planned from the bank as it was then (the nightly job grows lists and
  // re-plans a week ahead), so they are checked against the rules below, not against a re-plan from today's bank
  expect(a.days).toEqual(b.days);
}, 60000);
test('the stored plan never brings a prompt back within MIN_REST days', () => {
  const last = new Map<string, number>();
  F.joint.days.forEach((d3: string[][], k: number) => { const d = F.joint.from + k;
    for (const id of d3.flat().map(J.baseId)) { if (last.has(id)) expect(d - last.get(id)!).toBeGreaterThanOrEqual(J.MIN_REST); last.set(id, d); } });
}, 60000);

// ---- made-up banks ----
const L = (i: number) => { let s = ''; do { s = String.fromCharCode(97 + (i % 26)) + s; i = Math.floor(i / 26); } while (i); return s; };
// counts: { 'anime E': 5, ... } -> a bank where every prompt is its own franchise with 20 answers
function fake(counts: Record<string, number>) {
  const ps: any[] = [], tags: any = {}; let n = 0;
  for (const [k, c] of Object.entries(counts)) { const [dom, d] = k.split(' ');
    for (let i = 0; i < c; i++) { const id = `${dom}-${d}-${i}`, src = 'fr' + L(n++);
      ps.push({ id, src, q: `Name a thing from ${src}`, answers: new Array(20).fill(0), cat: dom === 'games' ? 'Video games' : dom === 'both' ? 'Anime + games' : 'Anime' });
      tags[id] = { d, dom, recall: i % 2 ? 'catalog' : 'trait', scope: 'franchise' }; } }
  return J.joinTags(ps, tags);
}
const run = (b: any[], from: number, n: number) => J.planRange(b, J.newHistory(), from, from + n - 1);
function gaps(days: string[][][], from: number) {
  const any = new Map<string, number>(), mode = new Map<string, number>(); let cross = Infinity, same = Infinity;
  days.forEach((d3, k) => J.MODES.forEach((m: string, i: number) => d3[i].forEach(id => { const d = from + k;
    if (any.has(id)) cross = Math.min(cross, d - any.get(id)!); if (mode.has(m + id)) same = Math.min(same, d - mode.get(m + id)!);
    any.set(id, d); mode.set(m + id, d); })));
  return { cross, same };
}
const big = fake({ 'anime E': 60, 'anime M': 60, 'anime H': 30, 'games E': 60, 'games M': 60, 'games H': 30, 'both M': 4 });

test('a deep bank keeps every prompt resting at least the full 14 days', () => {
  const r = run(big, 100, 20); expect(r.failed).toBeNull(); expect(r.days.length).toBe(20);
  const byB = new Map(big.map((p: any) => [p.id, p])); r.days.forEach(d3 => expect(J.jointProblems(byB, d3)).toEqual([]));
  expect(gaps(r.days, 100).cross).toBeGreaterThanOrEqual(J.GAP);
}, 60000);
test('a deep bank gives about two double-Hard Mixed days a week and Hard category finales', () => {
  const r = run(big, 100, 14), dbl = r.info.filter((x: any) => x.combo.mixed !== 'one').length;
  expect(dbl).toBeGreaterThanOrEqual(3); expect(dbl).toBeLessThanOrEqual(5); expect(r.info.every((x: any) => x.combo.anime === 'hard' && x.combo.games === 'hard')).toBe(true);
}, 60000);
test('a thin bank still deals every date: gaps shrink instead', () => {
  // just enough for one date: Mixed needs 3 E, 3 M, 1 H; each category 2 E, 2 M (+ a Hard if it can)
  const thin = fake({ 'anime E': 4, 'anime M': 4, 'anime H': 1, 'games E': 4, 'games M': 4, 'games H': 1 });
  const r = run(thin, 200, 10); expect(r.failed).toBeNull(); expect(r.days.length).toBe(10);
  const g = gaps(r.days, 200); expect(g.cross).toBeLessThan(J.GAP); expect(g.cross).toBeGreaterThanOrEqual(1);
  const byT = new Map(thin.map((p: any) => [p.id, p])); r.days.forEach(d3 => expect(J.jointProblems(byT, d3)).toEqual([]));
}, 60000);
test('a Hard shortage keeps the Mixed Hard and gives the categories a Medium finale', () => {
  const b = fake({ 'anime E': 20, 'anime M': 20, 'anime H': 1, 'games E': 20, 'games M': 20 });
  const r = run(b, 300, 7); expect(r.failed).toBeNull();
  for (const [i, d3] of r.days.entries()) { expect(d3[0][6]).toBe('anime-H-0'); expect(r.info[i].combo.mixed).toBe('one');
    expect(r.info[i].combo.anime).toBe('medium'); expect(r.info[i].combo.games).toBe('medium'); expect(d3[1][4]).toMatch(/-M-/); }
}, 60000);
test('a prompt moves from Mixed to its category daily and back', () => {
  const b = fake({ 'anime E': 6, 'anime M': 8, 'anime H': 3, 'games E': 6, 'games M': 8, 'games H': 3 });
  const r = run(b, 400, 30); expect(r.failed).toBeNull();
  const where = new Map<string, string[]>(); r.days.forEach(d3 => J.MODES.forEach((m: string, i: number) => d3[i].forEach(id => where.set(id, [...(where.get(id) || []), m]))));
  const moved = [...where.values()].filter(ms => { const a = ms.indexOf('mixed'), c = ms.findIndex((m, k) => k > a && m !== 'mixed'); return a >= 0 && c > a && ms.slice(c + 1).includes('mixed'); });
  expect(moved.length).toBeGreaterThan(0);
}, 60000);
test('an undealable date is reported with the missing slot, and nothing after it is planned', () => {
  const noHard = fake({ 'anime E': 20, 'anime M': 20, 'games E': 20, 'games M': 20 });
  const r = run(noHard, 500, 5); expect(r.days.length).toBe(0); expect(r.failed!.day).toBe(500);
  expect(r.failed!.reasons.join()).toContain('mixed H');
  const fewGames = fake({ 'anime E': 20, 'anime M': 20, 'anime H': 5, 'games E': 1, 'games M': 20, 'games H': 5 });
  const r2 = run(fewGames, 500, 5); expect(r2.failed!.reasons.join()).toContain('games E');
}, 60000);
test('the same inputs give the same plan', () => {
  const b = fake({ 'anime E': 10, 'anime M': 12, 'anime H': 4, 'games E': 10, 'games M': 12, 'games H': 4, 'both E': 1, 'both H': 1 });
  expect(run(b, 600, 15)).toEqual(run(b, 600, 15));
}, 60000);
test('a batch of new prompts drips in at NEW_PER_DAY a date instead of all at once', () => {
  const b = fake({ 'anime E': 8, 'anime M': 8, 'anime H': 3, 'games E': 8, 'games M': 8, 'games H': 3 });
  const H = J.newHistory();
  const first = J.planRange(b, H, 700, 709); expect(first.failed).toBeNull();
  const extra = fake({ 'anime E': 14, 'anime M': 14, 'anime H': 3, 'games E': 14, 'games M': 14, 'games H': 3 }).filter((p: any) => +p.id.split('-')[2] >= 8);
  const r = J.planRange([...b, ...extra], H, 710, 719); expect(r.failed).toBeNull();
  const seen = new Set(first.days.flat(2)); let total = 0;
  r.days.forEach(d3 => { const fresh = d3.flat().filter(id => !seen.has(id)); expect(fresh.length).toBeLessThanOrEqual(J.NEW_PER_DAY); fresh.forEach(id => seen.add(id)); total += fresh.length; });
  expect(total).toBeGreaterThan(10);
}, 60000);
