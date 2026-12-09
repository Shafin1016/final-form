// On-demand hand review of answer pools. The nightly job adds pool answers nobody has looked at (about 3% were wrong in
// the first batch; a pool answer never scores above B). Dropped answers never come back on a rebuild.
//   node tools/pool-review.mjs --drop anime-cats:"Salamon"[,id:"Name"...]   drop answers by prompt id and name (or alias)
//   node tools/pool-review.mjs --md [--max N]     print a checklist of unreviewed answers (Markdown), nothing if none
//   node tools/pool-review.mjs --apply FILE|-     apply a ticked checklist: ticked are dropped, the rest marked reviewed
// Then run node tools/build-server-data.mjs and redeploy the function (the nightly job does on its next change).
import fs from 'node:fs';
import path from 'node:path';
import { POOL_DIR } from './build-pools.mjs';
import { loadBank } from './lib.mjs';

const args = process.argv.slice(2), opt = k => { const i = args.indexOf('--' + k); return i < 0 ? null : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true); };
const { core, prompts } = loadBank(), norm = s => core.norm(String(s));
const files = () => fs.existsSync(POOL_DIR) ? fs.readdirSync(POOL_DIR).filter(f => f.endsWith('.json') && f !== 'index.json') : [];
const read = f => JSON.parse(fs.readFileSync(path.join(POOL_DIR, f), 'utf8'));
const MARK = /<!--\s*pool:([a-z0-9-]+):([^\s>]+)\s*-->/;

// shortest lists first (their pool answers are promoted soonest), at most `per` answers from one prompt
export function checklist(max = 400, per = 25) {
  const out = []; let n = 0, left = 0;
  const size = f => { const p = prompts.find(x => x.id === f.replace(/\.json$/, '')); return p ? p.answers.length : 1e9; };
  for (const f of files().sort((a, b) => size(a) - size(b))) {
    const j = read(f), todo = j.answers.filter(a => !a.reviewed); if (!todo.length) continue;
    const p = prompts.find(x => x.id === j.id), take = todo.slice(0, Math.max(0, Math.min(per, max - n))); left += todo.length - take.length;
    if (!take.length) continue;
    out.push(`\n### ${p ? p.q : j.id}  (\`${j.id}\`, ${take.length})`);
    for (const a of take) out.push(`- [ ] **${a.name}**${a.meta && a.meta.series && a.meta.series !== a.name ? ' · ' + a.meta.series : ''}${a.aliases.length ? ' — also ' + a.aliases.slice(0, 3).join(', ') : ''} <!-- pool:${j.id}:${a.key} -->`);
    n += take.length;
  }
  if (!n) return '';
  return `Tick every answer that is **wrong** for its prompt, then close this issue. Ticked answers are removed for good; the rest are marked as reviewed.\n\nNot sure? Leave it unticked: a pool answer never scores above B.${left ? `\n\n${left} more wait for next week's list.` : ''}\n` + out.join('\n') + '\n';
}

export function apply(body) {
  const ticks = new Map();   // "id:key" -> ticked
  for (const line of String(body).split('\n')) { const m = line.match(MARK), t = line.match(/^\s*[-*]\s+\[([ xX])\]/); if (m && t) ticks.set(m[1] + ':' + m[2], t[1] !== ' '); }
  const changes = [];
  for (const f of files()) {
    const j = read(f); let dirty = false; const dropped = new Set(j.dropped || []);
    j.answers = j.answers.filter(a => {
      const t = ticks.get(j.id + ':' + a.key); if (t === undefined) return true;
      if (t) { dropped.add(a.key); changes.push(`dropped ${j.id}: ${a.name}`); dirty = true; return false; }
      if (!a.reviewed) { a.reviewed = true; dirty = true; } return true;
    });
    if (!dirty) continue;
    if (dropped.size) j.dropped = [...dropped];
    fs.writeFileSync(path.join(POOL_DIR, f), JSON.stringify(j, null, 1) + '\n');
  }
  const ok = [...ticks.values()].filter(v => !v).length;
  changes.push(`${ok} marked reviewed, ${ticks.size - ok} dropped`);
  return changes;
}

export function drop(list) {
  const out = [];
  for (const item of String(list).split(',').map(x => x.trim()).filter(Boolean)) {
    const i = item.indexOf(':'), id = item.slice(0, i), name = item.slice(i + 1).replace(/^["']|["']$/g, ''), k = norm(name);
    const f = id + '.json'; if (i < 1 || !files().includes(f)) { out.push(`no pool for "${id}"`); continue; }
    const j = read(f), a = j.answers.find(x => x.key === k || x.aliases.some(y => norm(y) === k));
    if (!a) { out.push(`${id}: "${name}" is not in the pool`); continue; }
    j.answers = j.answers.filter(x => x !== a); j.dropped = [...new Set([...(j.dropped || []), a.key])];
    fs.writeFileSync(path.join(POOL_DIR, f), JSON.stringify(j, null, 1) + '\n'); out.push(`dropped ${id}: ${a.name}`);
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (opt('drop')) console.log(drop(opt('drop')).join('\n'));
  else if (opt('md')) process.stdout.write(checklist(Number(opt('max')) || 400));
  else if (opt('apply')) { const src = opt('apply'); console.log(apply(fs.readFileSync(src === true || src === '-' ? 0 : src, 'utf8')).join('\n')); }
  else { console.error('usage: --drop id:"Name"  |  --md [--max N]  |  --apply FILE|-'); process.exit(2); }
}
