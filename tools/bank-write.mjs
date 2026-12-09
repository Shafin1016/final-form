// Writes answers into the bank for tools/answer-sheet.mjs (spreadsheet import, nightly promotion of reviewed pool
// answers). tools/apply-expansion.mjs (model proposals) still has its own writer.
//
// Rules it enforces for every answer it adds:
//  - one line per answer: "TIER Name | alias | alias", aliases unique inside the prompt, at most one Mythic (S);
//  - a recorded player answer (tests/fixtures/panel_expected.json) never changes meaning: an answer that would make
//    one ambiguous or point it elsewhere is skipped; one that newly accepts a recorded guess updates the fixture;
//  - an answer the list would read as a *different* answer (fuzzy match, e.g. "Thundurus" -> Jolteon via "Thunders")
//    always becomes its own exact list entry, so players get credit for what they typed;
//  - the list holds the verified answers up to a cap; the rest go to pools/<id>.json (unreviewed, capped at B in play);
//  - a pool never holds anything the list already accepts (tests/pools.test.ts).
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, PROMPT_FILES, loadBank, fandomSlug } from './lib.mjs';

export const LIST_CAP = 250;
const TIERS = 'EDCBAS';
export const clean = s => String(s ?? '').replace(/[|`\n\r\\]/g, ' ').replace(/\$\{/g, '$ {').replace(/\s+/g, ' ').trim().slice(0, 90);
const TAGS_FILE = path.join(ROOT, 'tools/prompt-tags.json'), POOL_DIR = path.join(ROOT, 'pools'), PANEL = path.join(ROOT, 'tests/fixtures/panel_expected.json');

export function openBank() {
  const { core, raw } = loadBank();
  const texts = Object.fromEntries(PROMPT_FILES.map(f => [f, fs.readFileSync(path.join(ROOT, f), 'utf8')]));
  const tags = JSON.parse(fs.readFileSync(TAGS_FILE, 'utf8'));
  const panel = fs.existsSync(PANEL) ? JSON.parse(fs.readFileSync(PANEL, 'utf8')) : {};
  const byPrompt = new Map(); for (const k of Object.keys(panel)) { const [id, x] = k.split('\t'); if (!byPrompt.has(id)) byPrompt.set(id, []); byPrompt.get(id).push(x); }
  const B = { core, raw, texts, tags, panel, panelBy: byPrompt, pools: new Map(), poolN0: new Map(), touched: new Set(), panelDirty: false, log: [] };
  B.prompt = id => {   // a live, editable parsed prompt
    const r = raw.find(p => p.id === id); if (!r) return null;
    if (!r._p) r._p = Object.assign({}, r, core.parseAnswers(r.a));
    return r._p;
  };
  B.pool = id => {
    if (!B.pools.has(id)) { const f = path.join(POOL_DIR, id + '.json'); const j = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : { id, built: today(), answers: [] }; B.pools.set(id, j); B.poolN0.set(id, JSON.stringify(j.answers)); }
    return B.pools.get(id);
  };
  return B;
}
const today = () => new Date().toISOString().slice(0, 10);
const judge = (core, p, x) => { const m = core.match(p, x); return m.ans ? m.ans.key : m.ambiguous ? 'AMB' : 'NONE'; };

// ---- list edits on the parsed prompt (kept in step with the text written at save) ----
function pushAnswer(p, a) {
  const ans = { tier: a.tier, name: a.name, key: p.__norm(a.name), alts: [a.name, ...a.aliases] }; p.answers.push(ans);
  const added = []; for (const al of ans.alts) { const k = p.__norm(al); if (k && !p.keys.has(k)) { p.keys.set(k, ans); added.push(k); } }
  delete p._sug; return () => { p.answers.pop(); for (const k of added) p.keys.delete(k); delete p._sug; };
}

/** Add candidate answers to a prompt. cands: [{ tier, name, aliases: [], verified: bool }].
 *  opts.cap: list size limit for verified answers; opts.listOnly: never pool; opts.source: pool meta label. */
export function addAnswers(B, id, cands, opts = {}) {
  const { core } = B, p = B.prompt(id); if (!p) throw new Error('unknown prompt ' + id);
  p.__norm = s => core.norm(String(s));
  const cap = opts.cap ?? LIST_CAP, raws = B.panelBy.get(id) || [], res = { list: [], aliases: [], pool: [], skipped: [] };
  let hasS = p.answers.some(a => a.tier === 'S'); const lines = [], aliasAdds = [];
  const pool = B.pool(id), poolKeys = new Set(pool.answers.flatMap(a => [a.key, ...a.aliases.map(p.__norm)]));
  const dropped = new Set(pool.dropped || []);
  const tryList = a => {          // add to the list unless it changes a recorded player answer
    const undo = pushAnswer(p, a), gains = [];
    for (const x of raws) { const want = B.panel[id + '\t' + x], got = judge(core, p, x);
      if (got === want) continue; if (want === 'NONE' && got !== 'AMB') { gains.push([x, got]); continue; } undo(); return false; }
    for (const [x, got] of gains) { B.panel[id + '\t' + x] = got; B.panelDirty = true; }
    lines.push(a); return true;
  };
  const queue = cands.map(c => ({ ...c }));
  while (queue.length) {
    const c = queue.shift(), name = clean(c.name), key = p.__norm(name);
    if (!name || key.length < 1 || dropped.has(key)) { if (name) res.skipped.push(name + ' (dropped before)'); continue; }
    let aliases = [...new Map((c.aliases || []).map(clean).filter(Boolean).map(a => [p.__norm(a), a])).entries()];
    const bare = name.replace(/\s*\([^)]*\)\s*$/, ''); if (bare !== name && bare) aliases.push([p.__norm(bare), bare]);
    const own = p.keys.get(key);
    if (own) {                    // already listed: only new spellings that belong to nobody else
      for (const [k, a] of aliases) {
        if (!k || p.keys.has(k)) continue;
        p.keys.set(k, own); own.alts.push(a); delete p._sug;
        // a new spelling must not take over a recorded player answer or a pool answer (localized names often would)
        const bad = raws.some(x => { const want = B.panel[id + '\t' + x], got = judge(core, p, x); return got !== want && !(want === 'NONE' && got === own.key); })
          || pool.answers.some(e => [e.name, ...e.aliases].some(x => !core.match(p, x).none));
        if (bad) { p.keys.delete(k); own.alts.pop(); delete p._sug; res.skipped.push(`alias "${a}" of ${own.name} (would change another answer)`); continue; }
        for (const x of raws) if (B.panel[id + '\t' + x] === 'NONE' && judge(core, p, x) === own.key) { B.panel[id + '\t' + x] = own.key; B.panelDirty = true; }
        aliasAdds.push([own.name, a]); res.aliases.push(`${own.name} += ${a}`);
      }
      continue;
    }
    aliases = aliases.filter(([k]) => k && k !== key && !p.keys.has(k)).map(([, a]) => a);
    let tier = TIERS.includes(c.tier) ? c.tier : 'C'; if (tier === 'S' && hasS) tier = 'A';
    const misread = !core.match(p, name).none, listed = p.answers.length;
    if (opts.listOnly || misread || (c.verified && listed < cap)) {
      if (tryList({ tier, name, aliases })) { if (tier === 'S') hasS = true; res.list.push(name); continue; }
      if (misread) { res.skipped.push(`${name} (would change a recorded answer)`); continue; }
    }
    if (opts.listOnly) { res.skipped.push(`${name} (would change a recorded answer)`); continue; }
    if (poolKeys.has(key)) continue;
    const pa = aliases.filter(a => core.match(p, a).none && !poolKeys.has(p.__norm(a)));
    pool.answers.push({ key, name, aliases: pa, tier: 'EDCB'.includes(tier) ? tier : 'B', status: 'pool', meta: { source: opts.source || 'import' }, ...(c.reviewed ? { reviewed: true } : {}) });
    for (const k of [key, ...pa.map(p.__norm)]) poolKeys.add(k); res.pool.push(name);
  }
  // the grown list may now read pool entries as something: exact ones are already listed, misread ones join the list
  for (let round = 0; round < 8; round++) {
    const before = pool.answers.length, keep = [];
    for (const e of pool.answers) {
      const hits = [e.name, ...e.aliases].filter(x => !core.match(p, x).none);
      if (!hits.length) { keep.push(e); continue; }
      if (p.keys.has(e.key)) continue;                                            // listed now
      if (!core.match(p, e.name).none && tryList({ tier: e.tier === 'B' ? 'B' : e.tier, name: e.name, aliases: e.aliases.filter(a => !p.keys.has(p.__norm(a))) })) { res.list.push(e.name); continue; }
      const pa = e.aliases.filter(a => core.match(p, a).none);                    // only an alias collides: drop that alias
      if (core.match(p, e.name).none) keep.push({ ...e, aliases: pa }); else res.skipped.push(`${e.name} (pool entry the list misreads)`);
    }
    pool.answers = keep; if (keep.length === before) break;
  }
  if (lines.length || aliasAdds.length) { B.touched.add(id); p.__lines = (p.__lines || []).concat(lines); p.__aliasAdds = (p.__aliasAdds || []).concat(aliasAdds); }
  if (JSON.stringify(pool.answers) !== B.poolN0.get(id)) B.touched.add(id);
  return res;
}

/** Remove answers (by display name) from a prompt's list. */
export function removeAnswers(B, id, names) {
  const p = B.prompt(id); if (!p) return [];
  const gone = []; for (const n of names) { const i = p.answers.findIndex(a => a.name === clean(n)); if (i >= 0) { gone.push(p.answers[i].name); p.answers.splice(i, 1); } }
  if (gone.length) { p.__remove = (p.__remove || []).concat(gone); B.touched.add(id); }
  return gone;
}

/** Create a prompt (appended to the last prompts file). meta: { id, q, src, cat, lvl, open } */
export function createPrompt(B, meta) {
  if (B.raw.some(p => p.id === meta.id)) throw new Error('prompt exists: ' + meta.id);
  const r = { id: meta.id, lvl: meta.lvl, ...(meta.open ? { open: true } : {}), cat: meta.cat, src: meta.src, q: meta.q, a: '', __new: true };
  B.raw.push(r); B.touched.add(meta.id); return r;
}

export function setTag(B, id, tag) { B.tags[id] = { ...(B.tags[id] || {}), ...tag }; B.tagsDirty = true; }

const lineOf = a => `${a.tier} ${[a.name, ...a.aliases].join(' | ')}`;
/** Write every change: prompt files, pools, tags, the panel fixture. Returns the files written. */
export function save(B) {
  const written = new Set(), last = PROMPT_FILES[PROMPT_FILES.length - 1];
  for (const id of B.touched) {
    const r = B.raw.find(p => p.id === id), p = r._p;
    if (r.__new) {
      const body = (p ? p.__lines || [] : []).map(lineOf).join('\n');
      const obj = `{ id: '${r.id}', lvl: ${r.lvl},${r.open ? ' open: true,' : ''} cat: ${JSON.stringify(r.cat)}, src: ${JSON.stringify(r.src)}, q: ${JSON.stringify(r.q)}, a: \`\n${body}\` },\n`;
      const t = B.texts[last], i = t.lastIndexOf(');'); B.texts[last] = t.slice(0, i).replace(/\s*$/, '\n') + '\n' + obj + t.slice(i); written.add(last);
    } else if (p && (p.__lines || p.__aliasAdds || p.__remove)) {
      const f = PROMPT_FILES.find(x => B.texts[x].includes(`id: '${id}'`)), t = B.texts[f];
      const at = t.indexOf(`id: '${id}'`), s = t.indexOf('a: `', at) + 4, e = t.indexOf('`', s);
      let ls = t.slice(s, e).split('\n');
      const nameOf = l => l.trim().slice(1).split('|')[0].trim();
      if (p.__remove) ls = ls.filter(l => !p.__remove.includes(nameOf(l)));
      for (const [n, a] of p.__aliasAdds || []) { const i = ls.findIndex(l => nameOf(l) === n); if (i >= 0) ls[i] = ls[i].replace(/\s+$/, '') + ' | ' + a; }
      const body = ls.join('\n').replace(/\s*$/, '') + ((p.__lines || []).length ? '\n' + p.__lines.map(lineOf).join('\n') : '');
      B.texts[f] = t.slice(0, s) + body + t.slice(e); written.add(f);
    }
    if (B.pools.has(id)) {
      const j = B.pools.get(id), f = path.join(POOL_DIR, id + '.json'), had = fs.existsSync(f);
      if (j.answers.length || had) { fs.mkdirSync(POOL_DIR, { recursive: true }); fs.writeFileSync(f, JSON.stringify(j, null, 1) + '\n'); written.add('pools/' + id + '.json');
        const ixf = path.join(POOL_DIR, 'index.json'), ix = fs.existsSync(ixf) ? JSON.parse(fs.readFileSync(ixf, 'utf8')) : { ids: [] };
        if (!ix.ids.includes(id)) { ix.ids.push(id); ix.ids.sort(); fs.writeFileSync(ixf, JSON.stringify(ix)); } }
    }
  }
  for (const f of written) if (PROMPT_FILES.includes(f)) fs.writeFileSync(path.join(ROOT, f), B.texts[f]);
  if (B.tagsDirty) { fs.writeFileSync(TAGS_FILE, '{\n' + Object.entries(B.tags).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n') + '\n}\n'); written.add('tools/prompt-tags.json'); }
  if (B.panelDirty) { fs.writeFileSync(PANEL, JSON.stringify(B.panel)); written.add('tests/fixtures/panel_expected.json'); }
  return [...written];
}

// ---- source checks: is each name a page on the prompt's wiki? (batched title lookups, redirects followed) ----
// tag.wiki: one API URL or a list (a name counts when any of them has the page); else the series' Fandom wiki, else Wikipedia
export const wikiApi = (p, tag = {}) => tag.wiki || (p.open || /^any\b/i.test(p.src) || !fandomSlug(p.src) ? 'https://en.wikipedia.org/w/api.php' : `https://${fandomSlug(p.src)}.fandom.com/api.php`);
const sleep = ms => new Promise(r => setTimeout(r, ms));
export async function titleCheck(api, names, fetchFn = fetch) {
  const strip = n => String(n).replace(/[’‘]/g, "'").replace(/\s*\([^)]*\)\s*$/, '').trim(), ok = new Set();
  let left = [...names], failed = [];
  for (const a of [].concat(api)) {
    failed = []; const miss = [];
    for (let i = 0; i < left.length; i += 50) {
      const batch = left.slice(i, i + 50), url = `${a}?action=query&format=json&redirects=1&titles=${encodeURIComponent(batch.map(strip).join('|'))}`;
      let j = null;
      for (let t = 0; t < 5 && !j; t++) {
        try { const r = await fetchFn(url, { headers: { 'User-Agent': 'FinalForm-bank/1.0 (github.com/Shafin1016/final-form)' } });
          if (r.ok) j = await r.json(); else if (r.status === 404) break; else await sleep(1000 * (Number(r.headers.get('retry-after')) || 5 * (t + 1))); }
        catch { await sleep(2000); }
      }
      if (!j || !j.query) { failed.push(...batch); continue; }
      const norm = new Map((j.query.normalized || []).map(x => [x.from, x.to])), missing = new Set(Object.values(j.query.pages || {}).filter(pg => 'missing' in pg || 'invalid' in pg).map(pg => pg.title));
      for (const n of batch) { const t = norm.get(strip(n)) || strip(n); if (missing.has(t)) miss.push(n); else ok.add(n); }
      await sleep(300);
    }
    left = [...miss, ...failed];
  }
  return { ok, failed };
}
