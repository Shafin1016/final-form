// The answer pipeline (tools/xlsx.mjs, tools/bank-write.mjs, tools/answer-sheet.mjs): sheets read the way chat
// assistants and Excel write them, and adding answers never changes how a recorded player answer is judged.
import { test, expect } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { readXlsx, writeXlsx } from '../tools/xlsx.mjs';

const ROOT = path.resolve(import.meta.dir, '..');

test('reads a sheet written by a chat assistant (namespaced XML, deflated, t="str" cells)', () => {
  const w = readXlsx(fs.readFileSync(path.join(ROOT, 'tests/fixtures/chat-sheet.xlsx')));
  expect(Object.keys(w)).toEqual(['How to fill', 'Prompts', 'Answers']);
  expect(w.Answers[0].slice(0, 4)).toEqual(['prompt_id', 'question', 'tier', 'answer']);
  expect(w.Answers[1].slice(2, 5)).toEqual(['E', 'Goomba', 'Little Goomba']);
});

test('writes a workbook it (and Excel) can read back', () => {
  const rows = [['h1', 'h2'], ['x < y & "z"', 3], ['é ♯ ポケモン', ''], ['', 'b']];
  const w = readXlsx(writeXlsx([{ name: 'A & B', rows, widths: [10, 20] }, { name: 'Two', rows: [['only']] }]));
  expect(w['A & B']).toEqual([['h1', 'h2'], ['x < y & "z"', '3'], ['é ♯ ポケモン'], ['', 'b']]);
  expect(w.Two).toEqual([['only']]);
});

test('adding answers: exact entries for misreads, one Mythic, pools stay clean, recorded answers keep their meaning', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ff-bank-'));
  try {
    for (const f of ['ff-core.js', 'prompts.js', 'prompts2.js', 'prompts3.js', 'prompts-auto.js', 'tools/prompt-tags.json', 'tests/fixtures/panel_expected.json'])
      if (fs.existsSync(path.join(ROOT, f))) { fs.mkdirSync(path.dirname(path.join(tmp, f)), { recursive: true }); fs.copyFileSync(path.join(ROOT, f), path.join(tmp, f)); }
    fs.cpSync(path.join(ROOT, 'pools'), path.join(tmp, 'pools'), { recursive: true });
    const script = `
      import { openBank, addAnswers, save } from ${JSON.stringify(path.join(ROOT, 'tools/bank-write.mjs'))};
      import { loadBank } from ${JSON.stringify(path.join(ROOT, 'tools/lib.mjs'))};
      import { cleanPool } from ${JSON.stringify(path.join(ROOT, 'tools/build-pools.mjs'))};
      const B = openBank(), id = 'pkmn-151';
      const res = addAnswers(B, id, [
        { tier: 'C', name: 'Testamon', aliases: ['Testy', 'Testy'], verified: true },
        { tier: 'S', name: 'Testamon Two', aliases: ['Testy'], verified: true },
        { tier: 'C', name: 'Quuxling Unverified', aliases: [], verified: false },
        { tier: 'C', name: 'Pikachu', aliases: ['Pika Pika Test'] },
        { tier: 'C', name: 'Pikachuu', aliases: [], verified: false },
      ]);
      save(B);
      const after = loadBank(), p = after.prompts.find(x => x.id === id), pool = JSON.parse((await import('node:fs')).readFileSync('pools/' + id + '.json', 'utf8'));
      const panel = JSON.parse((await import('node:fs')).readFileSync('tests/fixtures/panel_expected.json', 'utf8'));
      const judge = x => { const m = after.core.match(p, x); return m.ans ? m.ans.key : m.ambiguous ? 'AMB' : 'NONE'; };
      const changed = Object.keys(panel).filter(k => k.startsWith(id + '\\t')).filter(k => judge(k.split('\\t')[1]) !== panel[k]);
      console.log(JSON.stringify({ res, names: p.answers.map(a => [a.tier, a.name, a.alts]), pool: pool.answers.map(a => a.name),
        clean: cleanPool(p, pool.answers).length === pool.answers.length, changed, pikachuu: judge('Pikachuu') }));`;
    const out = JSON.parse(execFileSync('node', ['--input-type=module', '-e', script], { cwd: tmp, env: { ...process.env, FF_ROOT: tmp }, encoding: 'utf8' }).trim().split('\n').pop()!);
    const byName = new Map(out.names.map((n: any) => [n[1], n]));
    expect(byName.get('Testamon')[2]).toEqual(['Testamon', 'Testy']);
    expect(byName.get('Testamon Two')[2]).toEqual(['Testamon Two']);                 // "Testy" already belongs to Testamon
    expect(byName.get('Testamon Two')[0]).toBe('A');                                // the list already has a Mythic pick
    expect(out.pool).toContain('Quuxling Unverified');
    expect(byName.get('Pikachu')[2]).toContain('Pika Pika Test');
    expect(out.pikachuu === 'pikachuu' || out.res.skipped.some((s: string) => s.startsWith('Pikachuu'))).toBe(true);
    expect(out.clean).toBe(true);
    expect(out.changed).toEqual([]);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}, 60000);
