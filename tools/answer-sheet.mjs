#!/usr/bin/env node
// The answer sheet: a small .xlsx of the prompts that most need answers, filled outside (by hand or in a chat), then
// imported in one step. Also promotes reviewed pool answers into the lists (run nightly) and checks lists against wikis.
//
//   node tools/answer-sheet.mjs --export [--ids a,b] [--n 12] [--out FILE] [--desktop]
//   node tools/answer-sheet.mjs --import FILE.xlsx [--dry] [--pr]   --pr: commit on a branch and open a PR if tests pass
//   node tools/answer-sheet.mjs --promote [--cap 250]          reviewed pool answers -> lists (nightly; skips prompts the tests name)
//   node tools/answer-sheet.mjs --check-titles a,b              list answers that are not a page on the prompt's wiki
//
// Import: new prompts (Prompts tab rows with an id the bank doesn't have) are created and tagged; answers are added
// through tools/bank-write.mjs. An answer goes into the list when its name is a page on the prompt's wiki (tag `wiki`,
// else the series' Fandom wiki, else Wikipedia), up to LIST_CAP; anything unconfirmed, and answers to broad or trait
// prompts that already have 40 listed, go to the prompt's pool for the weekly review. A row with "delete" in the change
// column removes that answer. A new prompt with "replaces" retires that prompt once it has 10 listed answers.
// Afterwards the server data is rebuilt and, if a prompt became dealable or was retired, the daily plan is re-planned
// from a week ahead, and the tests run. A report is written next to the imported file.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT, loadBank } from './lib.mjs';
import { readXlsx, writeXlsx } from './xlsx.mjs';
import { openBank, addAnswers, removeAnswers, createPrompt, setTag, save, titleCheck, wikiApi, LIST_CAP, clean } from './bank-write.mjs';
import { joinTags, MIN_ANSWERS } from './joint-plan.mjs';
import { dayIndex } from './nightly.mjs';

const args = process.argv.slice(2), opt = k => { const i = args.indexOf('--' + k); return i < 0 ? null : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true); };
const SLOT = { E: 'Easy', M: 'Medium', H: 'Hard' }, SLOT_IN = { easy: 'E', e: 'E', medium: 'M', m: 'M', hard: 'H', h: 'H' };
const BROAD_LIST = 40;   // broad and trait prompts take sheet answers straight into the list only up to this many
const node = (...a) => execFileSync(process.execPath, a.map(x => String(x)), { cwd: ROOT, stdio: 'inherit' });

const RULES = [
  'Final Form answer sheet. Fill it in (by hand or in a chat), then give the file back to be imported.',
  '',
  'WHAT TO DO',
  '1. Answers tab: add one row per answer for the prompts listed. Fill prompt_id, tier, answer and aliases; the question column is only for reading. The answers already in the game are listed so you do not repeat them.',
  '2. You may fix a name or alias in place, or write "delete" in the change column to remove an answer.',
  '3. Prompts tab: to add a NEW prompt, add a row with a new prompt_id (lowercase-with-dashes), question, slot (Easy/Medium/Hard), domain (anime/games/both), scope (franchise = one series, broad = any series), series (e.g. "One Piece", or "Any series"). If it widens an old prompt, put that prompt_id under "replaces".',
  '',
  'RULES',
  'Tier = how rare you expect the answer to be: E Common, D Uncommon, C Rare, B Epic, A Legendary, S Mythic. Real play data re-ranks it later; your letter only sets the starting order. Roughly E 25-30%, D 25%, C 20%, B 15%, A ~8%.',
  'At most one S per prompt: its rarest valid answer.',
  'aliases: other spellings, short forms and nicknames, separated by " | ". English only: do not add other-language names (they cause wrong matches). Do not repeat the answer itself, and never give the same alias to two answers of one prompt.',
  'Only real answers that fit the question. When unsure, leave it out.',
  'Use each thing\'s usual wiki name as the answer (it is checked against the series wiki): e.g. "Roronoa Zoro", not "Zoro the swordsman".',
  'Easy prompts should reach 60+ answers, others 40+. Do not change prompt_id or the question of existing prompts.',
];

function exportSheet() {
  const { prompts } = loadBank(), tags = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/prompt-tags.json'), 'utf8'));
  const bank = joinTags(prompts, tags), slotN = new Map();
  for (const p of bank.filter(p => p.dealable)) slotN.set(p.d + p.dom, (slotN.get(p.d + p.dom) || 0) + 1);
  let pick;
  if (opt('ids')) pick = String(opt('ids')).split(',').map(id => bank.find(p => p.id === id) || (() => { throw new Error('unknown prompt ' + id); })());
  else pick = bank.filter(p => p.dealable && !(tags[p.id] || {}).closed && p.answers < 80)
    .sort((a, b) => (slotN.get(a.d + a.dom) || 0) - (slotN.get(b.d + b.dom) || 0) || a.answers - b.answers).slice(0, Number(opt('n') || 12));
  const byId = new Map(prompts.map(p => [p.id, p]));
  const P = [['prompt_id', 'question', 'slot', 'domain', 'scope', 'series', 'replaces', 'answers now']], A = [['prompt_id', 'question', 'tier', 'answer', 'aliases (separate with |)', 'change', 'note']];
  for (const b of pick) {
    const p = byId.get(b.id), t = tags[b.id] || {};
    P.push([b.id, p.q, SLOT[t.d] || '', t.dom || '', t.scope || '', p.src, '', p.answers.length]);
    for (const a of p.answers) A.push([b.id, p.q, a.tier, a.name, a.alts.filter(x => x !== a.name).join(' | '), '', '']);
    for (let i = 0; i < 3; i++) A.push([b.id, p.q, '', '', '', '', '']);
  }
  for (let i = 0; i < 3; i++) P.push(['', '', '', '', '', '', '', '']);
  const buf = writeXlsx([
    { name: 'How to fill', rows: RULES.map(r => [r]), widths: [140], plain: true, wrap: true },
    { name: 'Prompts', rows: P, widths: [22, 60, 9, 9, 10, 26, 18, 12] },
    { name: 'Answers', rows: A, widths: [22, 48, 6, 38, 70, 9, 30] },
  ]);
  const out = path.resolve(String(opt('out') || path.join(ROOT, 'docs/answer-sheet.xlsx')));
  fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, buf);
  console.log(`wrote ${out}: ${pick.length} prompts (${pick.map(p => p.id).join(', ')}), ${A.length - 1} answer rows`);
  if (opt('desktop')) { const d = path.join(os.homedir(), 'Desktop', 'answer-sheet.xlsx'); fs.copyFileSync(out, d); console.log('copied to ' + d); }
}

const col = (head, ...names) => head.findIndex(h => names.some(n => String(h).toLowerCase().trim().startsWith(n)));

async function importSheet(file) {
  const wb = readXlsx(fs.readFileSync(file)), B = openBank(), rep = [], dry = !!opt('dry');
  const T0 = new Map(joinTags(loadBank().prompts, B.tags).map(p => [p.id, p.dealable]));
  // new prompts
  const P = wb.Prompts || [], ph = P[0] || [], replaces = new Map();
  const ci = { id: col(ph, 'prompt_id', 'id'), q: col(ph, 'question'), slot: col(ph, 'slot'), dom: col(ph, 'domain'), scope: col(ph, 'scope'), src: col(ph, 'series', 'src'), rep: col(ph, 'replaces') };
  for (const r of P.slice(1)) {
    const id = clean(r[ci.id]).toLowerCase(); if (!id || B.raw.some(p => p.id === id)) continue;
    const q = clean(r[ci.q]), d = SLOT_IN[String(r[ci.slot] || '').toLowerCase().trim()], dom = String(r[ci.dom] || '').toLowerCase().trim(), scope = /broad|any/i.test(r[ci.scope] || '') ? 'broad' : 'franchise';
    let src = ci.src >= 0 ? clean(r[ci.src]) : ''; if (!src && scope === 'broad') src = 'Any series';
    if (!/^[a-z0-9-]{3,40}$/.test(id) || !q || !d || !['anime', 'games', 'both'].includes(dom) || !src) { rep.push(`- skipped new prompt row "${id}": needs id, question, slot, domain and series`); continue; }
    createPrompt(B, { id, q, src, lvl: { E: 1, M: 3, H: 6 }[d], cat: { anime: 'Anime', games: 'Video games', both: 'Anime + games' }[dom], open: scope === 'broad' });
    setTag(B, id, { d, dom, recall: 'catalog', scope });
    const old = ci.rep >= 0 ? clean(r[ci.rep]) : ''; if (old && B.raw.some(p => p.id === old)) replaces.set(id, old);
    rep.push(`- new prompt \`${id}\`: ${q} (${SLOT[d]} ${dom}, ${scope})`);
  }
  // answers, grouped by prompt
  const A = wb.Answers || [], ah = A[0] || [];
  const ai = { id: col(ah, 'prompt_id', 'id'), tier: col(ah, 'tier'), name: col(ah, 'answer'), al: col(ah, 'aliases'), ch: col(ah, 'change'), src: col(ah, 'source') };
  const rows = new Map();
  for (const r of A.slice(1)) {
    const id = clean(r[ai.id]), name = clean(r[ai.name]); if (!id || !name) continue;
    if (!B.raw.some(p => p.id === id)) { rep.push(`- unknown prompt id "${id}" (row "${name}")`); continue; }
    if (ai.src >= 0 && String(r[ai.src]).trim() === 'pool') continue;   // old sheets listed pool rows too
    if (!rows.has(id)) rows.set(id, []);
    rows.get(id).push({ tier: String(r[ai.tier] || '').trim().toUpperCase()[0] || 'C', name, aliases: String(r[ai.al] || '').split('|').map(clean).filter(Boolean), del: /delete/i.test(r[ai.ch] || '') });
  }
  for (const [id, list] of rows) {
    const p = B.prompt(id), tag = B.tags[id] || {}, del = list.filter(x => x.del).map(x => x.name);
    if (del.length) { const gone = removeAnswers(B, id, del); if (gone.length) rep.push(`- \`${id}\`: removed ${gone.join(', ')}`); }
    const cands = list.filter(x => !x.del && !p.keys.has(B.core.norm(x.name)) || (!x.del && x.aliases.length));
    const pooled = new Set(B.pool(id).answers.flatMap(e => [e.key, ...e.aliases.map(B.core.norm)]));
    const fresh = cands.filter(x => !p.keys.has(B.core.norm(x.name)) && !pooled.has(B.core.norm(x.name))).map(x => x.name);   // pool entries were checked when pooled
    const sib = Object.entries(B.tags).find(([k, t]) => t.wiki && k !== id && (B.raw.find(r => r.id === k) || {}).src === p.src);
    const api = wikiApi(p, tag.wiki || !sib ? tag : { wiki: sib[1].wiki }), { ok, failed } = fresh.length ? await titleCheck(api, fresh) : { ok: new Set(), failed: [] };
    const broad = tag.scope === 'broad' || tag.recall === 'trait';
    const isNew = !!B.raw.find(r => r.id === id).__new;   // a new prompt's sheet rows are its hand-written list
    let room = broad ? Math.max(0, BROAD_LIST - p.answers.length) : Infinity;
    const res = addAnswers(B, id, cands.map(x => { const v = isNew || (ok.has(x.name) && room > 0); if (v && broad && !p.keys.has(B.core.norm(x.name))) room--; return { ...x, verified: v }; }), { source: 'answer sheet' });
    const unver = fresh.filter(n => !ok.has(n));
    rep.push(`- \`${id}\` (${[].concat(api).map(a => a.replace(/^https:\/\/|\/w?\/?api\.php$/g, '')).join(', ')}): ${res.list.length} to the list, ${res.pool.length} to the pool, ${res.aliases.length} new aliases` +
      (res.skipped.length ? `; skipped ${res.skipped.length}: ${res.skipped.slice(0, 15).join('; ')}` : '') +
      (unver.length ? `\n  - not a wiki page (${isNew ? 'listed anyway: new prompt, check these by hand' : 'pool, for review'})${failed.length ? `, ${failed.length} not checked: wiki unreachable` : ''}: ${unver.slice(0, 40).join('; ')}${unver.length > 40 ? ` … +${unver.length - 40}` : ''}` : ''));
  }
  for (const r of B.raw.filter(r => r.__new)) if (!B.prompt(r.id).answers.length) {
    B.raw.splice(B.raw.indexOf(r), 1); B.touched.delete(r.id); B.pools.delete(r.id); delete B.tags[r.id]; replaces.delete(r.id);
    rep.push(`- new prompt \`${r.id}\` not added: no answers`); }
  for (const [id, old] of replaces) if ((B.prompt(id).answers.length) >= MIN_ANSWERS) { setTag(B, old, { d: 'off', note: `replaced by ${id}` }); rep.push(`- retired \`${old}\` (replaced by \`${id}\`)`); }
  const report = `# Answer sheet import: ${path.basename(file)}\n\n${rep.join('\n')}\n`;
  if (dry) { console.log(report + '\n(dry run: nothing written)'); return; }
  const written = save(B);
  node(path.join(ROOT, 'tools/build-server-data.mjs'));
  const T1 = joinTags(loadBank().prompts, JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/prompt-tags.json'), 'utf8')));
  const changed = T1.filter(p => p.dealable !== (T0.get(p.id) ?? false));
  let plan = '';
  if (changed.length) { const from = dayIndex() + 7; node(path.join(ROOT, 'tools/build-sets.mjs'), '--replan-from', from); node(path.join(ROOT, 'tools/build-server-data.mjs'));
    plan = `\nDealable changed for ${changed.map(p => p.id).join(', ')}: daily plan re-planned from day ${from} (a week ahead).\n`; }
  let tests = 'passed';
  try { execFileSync('bun', ['test', 'tests/'], { cwd: ROOT, stdio: 'pipe', encoding: 'utf8' }); }
  catch (e) { tests = e.code === 'ENOENT' ? 'not run (bun is not installed)' : 'FAILED\n\n\`\`\`\n' + String((e.stdout || '') + (e.stderr || '')).split('\n').filter(l => /fail|error|expect/i.test(l)).slice(0, 30).join('\n') + '\n\`\`\`'; }
  const full = report + plan + `\nTests: ${tests}\n\nFiles written: ${written.join(', ')}\n`;
  const out = file.replace(/\.xlsx$/i, '') + '-report.md'; fs.writeFileSync(out, full);
  console.log(full + `\nreport: ${out}`);
  if (opt('pr')) openPr(written, full, tests === 'passed');
}

// --pr: commit the import on its own branch and open a pull request (only when the tests passed)
function openPr(written, body, ok) {
  if (!ok) { console.log('tests did not pass: no pull request opened'); return; }
  const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' }).trim(), day = new Date().toISOString().slice(0, 10);
  if (['main', 'master'].includes(git('rev-parse', '--abbrev-ref', 'HEAD'))) git('checkout', '-b', `claude/answers-${day}-${Date.now() % 1e4}`);
  git('add', '--', ...written, 'daily-sets.js', 'docs/daily-plan-report.md', 'supabase/functions/_shared');
  git('commit', '-m', `Import the answer sheet (${day})`);
  git('push', '-u', 'origin', 'HEAD');
  console.log(execFileSync('gh', ['pr', 'create', '--title', `Answer sheet import ${day}`, '--body', body], { cwd: ROOT, encoding: 'utf8' }).trim());
}

function promote() {
  const B = openBank(), cap = Number(opt('cap') || LIST_CAP), out = [];
  const ixf = path.join(ROOT, 'pools/index.json'), ids = fs.existsSync(ixf) ? JSON.parse(fs.readFileSync(ixf, 'utf8')).ids : [];
  // prompts the tests name are pinned: their expectations (e.g. "this guess is unknown") assume today's list
  const testText = fs.readdirSync(path.join(ROOT, 'tests')).filter(f => /\.(ts|py|sh)$/.test(f)).map(f => fs.readFileSync(path.join(ROOT, 'tests', f), 'utf8')).join('\n');
  const pinned = id => new RegExp(`['"\`]${id}['"\`]`).test(testText);
  for (const id of ids) {
    if (!B.prompt(id) || pinned(id)) continue;
    const pool = B.pool(id), rev = pool.answers.filter(a => a.reviewed);
    if (!rev.length || B.prompt(id).answers.length >= cap) continue;
    const res = addAnswers(B, id, rev.map(a => ({ tier: a.tier, name: a.name, aliases: a.aliases, verified: true, reviewed: true })), { cap, source: 'pool' });
    if (res.list.length) out.push(`${id}: ${res.list.length} reviewed pool answers moved into the list`);
  }
  const written = save(B); console.log(out.join('\n') || 'nothing to promote'); if (!written.length) return;
  console.log('wrote ' + written.join(', '));
  // longer lists change how the planner weighs prompts: re-plan from a week ahead (published days never change)
  if (written.some(f => /^prompts\d?\.js$/.test(f))) { node(path.join(ROOT, 'tools/build-sets.mjs'), '--replan-from', dayIndex() + 7); }
  node(path.join(ROOT, 'tools/build-server-data.mjs'));
}

async function checkTitles(ids) {
  const B = openBank();
  for (const id of ids) {
    const p = B.prompt(id); if (!p) { console.log(id + ': unknown'); continue; }
    const api = wikiApi(p, B.tags[id] || {}), names = p.answers.map(a => a.name), { ok, failed } = await titleCheck(api, names);
    const miss = names.filter(n => !ok.has(n) && !failed.includes(n));
    console.log(`${id} (${api}): ${names.length - miss.length - failed.length}/${names.length} are wiki pages${failed.length ? `, ${failed.length} not checked` : ''}${miss.length ? '\n  not pages: ' + miss.join('; ') : ''}`);
  }
}

if (opt('export')) exportSheet();
else if (opt('import')) await importSheet(path.resolve(String(opt('import'))));
else if (opt('promote')) promote();
else if (opt('check-titles')) await checkTitles(String(opt('check-titles')).split(','));
else { console.error('usage: --export [--ids a,b] [--n 12] [--desktop]  |  --import FILE.xlsx [--dry]  |  --promote  |  --check-titles a,b'); process.exit(2); }
