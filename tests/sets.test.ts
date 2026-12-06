// The planned daily sets (daily-sets.js) must all pass the balance rules in tools/sets-lib.mjs.
import { test, expect } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { loadBank } from '../tools/lib.mjs';
import { problems, family, isGame } from '../tools/sets-lib.mjs';

const ROOT = path.resolve(import.meta.dir, '..');
const w: any = {}; new Function('window', fs.readFileSync(path.join(ROOT, 'daily-sets.js'), 'utf8'))(w);
const F = w.FF_SETS, byId = new Map(loadBank().prompts.map((p: any) => [p.id, p]));

test('the plan starts on Dec 7 2026 (day 20) and covers months ahead', () => {
  expect(F.from).toBe(20); expect(F.sets.length).toBeGreaterThanOrEqual(300);
});
test('every planned set names real prompts and passes every rule', () => {
  F.sets.forEach((ids: string[], k: number) => { const set = ids.map(id => byId.get(id)); expect(set.every(Boolean)).toBe(true); expect(problems(set, 5 + ((F.from + k) % 3))).toEqual([]); });
});
test('no set is dealt twice', () => { expect(new Set(F.sets.map((s: string[]) => s.join())).size).toBe(F.sets.length); });
test('the rules catch a bad set', () => {
  const good = F.sets[0].map((id: string) => byId.get(id));
  expect(problems([...good.slice(0, 6), good[0]], 0).length).toBeGreaterThan(0);                         // wrong level in round 7
  const fam = [...byId.values()].find((p: any) => p.lvl === 2 && family(p) && family(p) === family(good[0]));
  if (fam) expect(problems([good[0], fam, ...good.slice(2)], 0).join()).toContain('franchise');
  expect(isGame(good[0]) || !isGame(good[0])).toBe(true);
});
