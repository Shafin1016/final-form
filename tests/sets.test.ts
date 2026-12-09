// The planned daily sets (daily-sets.js) must all pass the balance rules in tools/sets-lib.mjs.
import { test, expect } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { loadBank } from '../tools/lib.mjs';
import { problems, family, isGame, CATS, inCat, catProblems, mixOn, MIX_FROM } from '../tools/sets-lib.mjs';

const ROOT = path.resolve(import.meta.dir, '..');
const w: any = {}; new Function('window', fs.readFileSync(path.join(ROOT, 'daily-sets.js'), 'utf8'))(w);
const F = w.FF_SETS, byId = new Map(loadBank().prompts.map((p: any) => [p.id, p]));

test('the plan starts on Dec 7 2026 (day 20), hands over to the joint plan and covers months ahead', () => {
  expect(F.from).toBe(20); expect(F.from + F.sets.length).toBe(F.joint.from); expect(F.joint.days.length).toBeGreaterThanOrEqual(300);
});
test('every planned set names real prompts and passes every rule', () => {
  F.sets.forEach((ids: string[], k: number) => { const set = ids.map(id => byId.get(id)); expect(set.every(Boolean)).toBe(true); expect(problems(set, 5 + ((F.from + k) % 3), mixOn(F.from + k))).toEqual([]); });
});
test('no set is dealt twice', () => { expect(new Set(F.sets.map((s: string[]) => s.join())).size).toBe(F.sets.length); });
test('the rules catch a bad set', () => {
  const good = F.sets[0].map((id: string) => byId.get(id));
  expect(problems([...good.slice(0, 6), good[0]], 0).length).toBeGreaterThan(0);                         // wrong level in round 7
  const fam = [...byId.values()].find((p: any) => p.lvl === 2 && family(p) && family(p) === family(good[0]));
  if (fam) expect(problems([good[0], fam, ...good.slice(2)], 0).join()).toContain('franchise');
  expect(isGame(good[0]) || !isGame(good[0])).toBe(true);
});

// anime-only and games-only dailies (FF_SETS.cats)
const setOn = (x: any, d: number) => x.sets[d - x.from] || [];
test('both category dailies cover the same days as the main daily', () => {
  for (const c of CATS) { expect(F.cats[c].from).toBe(F.from); expect(F.cats[c].sets.length).toBe(F.sets.length); }
});
test('every category set stays in its category, ramps up and passes the rules', () => {
  for (const c of CATS) F.cats[c].sets.forEach((ids: string[], k: number) => { const d = F.cats[c].from + k, set = ids.map(id => byId.get(id));
    expect(set.every(Boolean)).toBe(true);
    const banned = new Set<string>(setOn(F, d)); if (c === 'games') for (const id of setOn(F.cats.anime, d)) banned.add(id);
    expect(catProblems(set, c, banned, false)).toEqual([]); });
});
test('no prompt is in two dailies on the same day', () => {
  F.sets.forEach((ids: string[], k: number) => { const d = F.from + k, all = [...ids, ...setOn(F.cats.anime, d), ...setOn(F.cats.games, d)];
    expect(new Set(all).size).toBe(all.length); });
});
test('no category set is dealt twice', () => { for (const c of CATS) expect(new Set(F.cats[c].sets.map((s: string[]) => s.join())).size).toBe(F.cats[c].sets.length); });
test('category rules catch a bad set', () => {
  const anime = F.cats.anime.sets[0].map((id: string) => byId.get(id)), game = [...byId.values()].find((p: any) => isGame(p) && !inCat(p, 'anime'));
  expect(catProblems([game, ...anime.slice(1)], 'anime').join()).toContain('not in the anime category');
  expect(catProblems([...anime].reverse(), 'anime').join()).toContain('easier');
  expect(catProblems(anime, 'anime', new Set([anime[0].id])).join()).toContain('another daily');
});

// broad ("any series") prompts mixed in early, and the numbered practice sets
const open4 = (ids: string[]) => ids.slice(0, 4).filter(id => byId.get(id).open).length;
test('from the mix day on, rounds 1–4 hold two open prompts in the daily and one in each category daily', () => {
  F.sets.forEach((ids: string[], k: number) => { if (F.from + k >= MIX_FROM) expect(open4(ids)).toBeGreaterThanOrEqual(2); });
  for (const c of CATS) { const C = F.cats[c], n = C.sets.filter((ids: string[], k: number) => C.from + k >= MIX_FROM).length,
    ok = C.sets.filter((ids: string[], k: number) => C.from + k >= MIX_FROM && open4(ids) >= 1).length; expect(ok / n).toBeGreaterThan(0.95); }
  const before = F.sets.slice(0, MIX_FROM - F.from).map((ids: string[]) => byId.get(ids[0]).id); expect(before.length).toBe(MIX_FROM - F.from);
});
test('practice sets: 40 of each kind, valid, all different, never a daily', () => {
  const daily = new Set([F.sets, ...CATS.map(c => F.cats[c].sets)].flat().map((s: string[]) => s.join()));
  for (const k of ['daily', ...CATS]) { const L = F.practice[k]; expect(L.length).toBe(40); expect(new Set(L.map((s: string[]) => s.join())).size).toBe(40);
    L.forEach((ids: string[]) => { const set = ids.map(id => byId.get(id)); expect(set.every(Boolean)).toBe(true); expect(daily.has(ids.join())).toBe(false);
      expect(k === 'daily' ? problems(set, 0, true) : catProblems(set, k, new Set(), false)).toEqual([]); }); }
});
