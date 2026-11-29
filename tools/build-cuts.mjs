#!/usr/bin/env node
// Copies the shared cutscene engine (cut/engine.js) into every cutscene page in cut/, between the
// `// <engine>` and `// </engine>` markers inside each page's private scope. The pages stay self-contained
// (each still opens on its own as a preview), while the engine is edited in one place.
//   node tools/build-cuts.mjs           rebuild the pages
//   node tools/build-cuts.mjs --check   exit 1 if any page is out of date (run by `npm test` and CI)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'cut');
const OPEN = '// <engine>\n', CLOSE = '// </engine>\n';

export function buildPage(html, engine) {
  const a = html.indexOf(OPEN), b = html.indexOf(CLOSE);
  if (a < 0 || b < a) return null;                       // not an engine page
  const body = engine.endsWith('\n') ? engine : engine + '\n';
  return html.slice(0, a + OPEN.length) + body + html.slice(b);
}

export function run({ check = false, dir = CUT, log = console.log } = {}) {
  const engine = fs.readFileSync(path.join(dir, 'engine.js'), 'utf8');
  const stale = [];
  let pages = 0;
  for (const f of fs.readdirSync(dir).filter(n => n.endsWith('.html')).sort()) {
    const file = path.join(dir, f), html = fs.readFileSync(file, 'utf8'), next = buildPage(html, engine);
    if (next === null) continue;
    pages++;
    if (next === html) continue;
    stale.push(f);
    if (!check) fs.writeFileSync(file, next);
  }
  if (check && stale.length) { log(`cutscene pages out of date with cut/engine.js: ${stale.join(', ')}\nrun: node tools/build-cuts.mjs`); return 1; }
  log(check ? `cutscene engine up to date in ${pages} pages` : `engine copied into ${stale.length} of ${pages} pages`);
  return 0;
}

if (import.meta.url === `file://${process.argv[1]}`) process.exit(run({ check: process.argv.includes('--check') }));
