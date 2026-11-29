// The cutscene pages share one engine (cut/engine.js), copied into each page by tools/build-cuts.mjs.
import { test, expect } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
// @ts-ignore
import { buildPage, run } from '../tools/build-cuts.mjs';

const CUT = path.resolve(import.meta.dir, '../cut');

test('every cutscene page carries the current engine', () => {
  const logs: string[] = [];
  expect(run({ check: true, log: (m: string) => logs.push(m) })).toBe(0);
  const pages = fs.readdirSync(CUT).filter(f => f.endsWith('.html'));
  const engine = fs.readFileSync(path.join(CUT, 'engine.js'), 'utf8');
  for (const f of pages) expect(fs.readFileSync(path.join(CUT, f), 'utf8')).toContain(engine);
  expect(pages.length).toBe(13);
});

test('engine functions are not also defined in a page (one copy each)', () => {
  const engine = fs.readFileSync(path.join(CUT, 'engine.js'), 'utf8');
  const names = [...engine.matchAll(/^function\s+([A-Za-z0-9_$]+)\s*\(/gm)].map(m => m[1]);
  expect(names.length).toBeGreaterThan(40);
  for (const f of fs.readdirSync(CUT).filter(n => n.endsWith('.html'))) {
    const html = fs.readFileSync(path.join(CUT, f), 'utf8'), outside = html.replace(/\/\/ <engine>\n[\s\S]*?\/\/ <\/engine>\n/, '');
    for (const n of names) expect(outside.includes(`\nfunction ${n}(`)).toBe(false);
  }
});

test('buildPage replaces only what is between the markers, and leaves other pages alone', () => {
  const page = 'a\n// <engine>\nold\n// </engine>\nb\n';
  expect(buildPage(page, 'new')).toBe('a\n// <engine>\nnew\n// </engine>\nb\n');
  expect(buildPage('no markers here', 'x')).toBe(null);
});
