// Wide answer pools (pools/<id>.json): adding them must never change how a listed answer is judged,
// pool answers must stay out of the rarity pyramid and score at most B, and the server must ship the same pools.
import { test, expect } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(import.meta.dir, '..'), DIR = path.join(ROOT, 'pools');
const load = () => { const ctx: any = { window: {} }; vm.createContext(ctx);
  for (const f of ['ff-core.js', 'prompts.js', 'prompts2.js', 'prompts3.js', 'prompts-auto.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx);
  return { C: ctx.window.FFCore, PROMPTS: ctx.window.FF_PROMPTS.map((p: any) => ({ ...p, ...ctx.window.FFCore.parseAnswers(p.a) })) }; };
const files = fs.existsSync(DIR) ? fs.readdirSync(DIR).filter(f => f.endsWith('.json') && f !== 'index.json') : [];
const pools: Record<string, any[]> = Object.fromEntries(files.map(f => { const j = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')); return [j.id, j.answers]; }));
// a stand-in pool so the rules are tested even before any pool is built
pools['consoles'] = [...(pools['consoles'] || []), { key: 'testpoolconsole', name: 'Test Pool Console', aliases: ['tpc'], tier: 'E', status: 'pool' }];

test('every pool belongs to a prompt, holds valid entries and nothing its list already accepts', () => {
  const { C, PROMPTS } = load();
  for (const f of files) {
    const j = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')), p = PROMPTS.find((x: any) => x.id === j.id);
    expect(f).toBe(j.id + '.json'); expect(p).toBeTruthy();
    for (const e of j.answers) {
      expect(e.status).toBe('pool'); expect(e.key).toBe(C.norm(e.name)); expect('EDCB').toContain(e.tier);
      for (const x of [e.name, ...e.aliases]) expect(C.match(p, x).none).toBe(true);
    }
  }
});

test('the 5,000+ panel answers judge exactly the same with every pool loaded', () => {
  const { C, PROMPTS } = load();
  for (const p of PROMPTS) if (pools[p.id]) C.addExtra(p, pools[p.id]);
  const exp = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/panel_expected.json'), 'utf8')), diffs: string[] = [];
  for (const [k, want] of Object.entries(exp)) {
    const [id, raw] = k.split('\t'), p = PROMPTS.find((x: any) => x.id === id), m = C.match(p, raw);
    if (want === 'NONE' || want === 'AMB') continue;        // a guess the list didn't know may now be a pool answer: that's the point
    if (!m.ans || m.ans.key !== want) diffs.push(`${k}: ${want} -> ${m.ans ? m.ans.key : 'none'}`);
  }
  expect(diffs).toEqual([]);
});

test('pool answers are unreviewed: out of the rarity pyramid and capped at B', () => {
  const { C, PROMPTS } = load(), p = PROMPTS.find((x: any) => x.id === 'consoles');
  C.addExtra(p, pools['consoles']);
  const m = C.match(p, 'tpc'); expect(m.ans.name).toBe('Test Pool Console'); expect(m.extra).toBe(true);
  expect(m.ans.ai).toBe(true); expect(C.capTier(m.ans, 'S')).toBe('B');
  // the game builds the pyramid from answers with !ai only (tierTable in index.html)
  expect(p.answers.filter((a: any) => !a.ai).some((a: any) => a.status === 'pool')).toBe(false);
  expect(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')).toContain('rankTiers(p.answers.filter(a => !a.ai)');
});

test('the server ships the same pools and the game knows which prompts have one', () => {
  const s = fs.readFileSync(path.join(ROOT, 'supabase/functions/_shared/pools.js'), 'utf8');
  const server = JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1));
  expect(Object.keys(server).sort()).toEqual(files.map(f => f.replace(/\.json$/, '')).sort());
  if (files.length) expect(JSON.parse(fs.readFileSync(path.join(DIR, 'index.json'), 'utf8')).ids.sort()).toEqual(Object.keys(server).sort());
});

test('the server accepts a pool answer with no model configured, marked as unreviewed', async () => {
  const { makeApp } = await import('../supabase/functions/ff/handler.ts');
  const { memoryStore } = await import('./memory-store.ts');
  const pools = { consoles: [{ key: 'zzpoolconsole', name: 'Zz Pool Console', aliases: ['zzpc'], tier: 'E' }] };
  const app = makeApp(memoryStore(), null, { allowedOrigins: ['*'], cacheTtlMs: 0 }, { pools });
  const v = async (raw: string) => (await (await app(new Request('http://f/ff/validate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ p: 'consoles', raw, player: 'pl' }) }))).json()) as any;
  const a = await v('zzpc'); expect(a.status).toBe('valid'); expect(a.answer.key).toBe('zzpoolconsole');
  expect(a.answer.status).toBe('pool');
});
