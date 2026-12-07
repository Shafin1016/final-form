#!/usr/bin/env node
// Measures the answer autocorrect on the real bank:
//   recall  how often a realistic misspelling (or a partial name) of a listed answer is matched or suggested correctly
//   wrong   how often it is matched or suggested as a DIFFERENT answer
//   auto    how often it counts straight away (a listed or near-listed spelling, or a sure misspelling), no question asked
//   false+  how often an answer from another prompt, or junk, gets any suggestion at all
// node tools/suggest-bench.mjs [--json]
import { loadBank } from './lib.mjs';
const { core, prompts } = loadBank();
let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const V = { a: 'e', e: 'a', i: 'y', y: 'i', o: 'u', u: 'o' };
const letters = s => [...s].map((c, i) => [c, i]).filter(([c]) => /[a-z]/.test(c)).map(([, i]) => i);
const at = (s, i, r) => s.slice(0, i) + r + s.slice(i + 1);
const mid = s => { const L = letters(s); return L[1 + Math.floor(rnd() * Math.max(1, L.length - 2))] ?? 0; };
const variants = name => { const s = name.toLowerCase(), out = [], words = s.split(/\s+/).filter(w => /[a-z]{4,}/.test(w));
  const i = mid(s); out.push(['drop', at(s, i, '')]);
  const j = mid(s); if (/[a-z]/.test(s[j + 1] || '')) out.push(['swap', s.slice(0, j) + s[j + 1] + s[j] + s.slice(j + 2)]);
  const vi = letters(s).filter(k => V[s[k]]); if (vi.length) { const k = vi[Math.floor(rnd() * vi.length)]; out.push(['vowel', at(s, k, V[s[k]])]); }
  out.push(['sound', s.replace(/ph/g, 'f').replace(/ck/g, 'k').replace(/c(?=[aou])/g, 'k').replace(/ee/g, 'i').replace(/y\b/g, 'ie').replace(/(.)\1/g, '$1')]);
  const i2 = mid(s), v2 = letters(s).filter(k => V[s[k]] && k !== i2); if (v2.length && s.length >= 9) { const k = v2[0]; out.push(['two slips', at(at(s, k, V[s[k]]), i2 > k ? i2 : i2, '')]); }
  if (words.length >= 2) { out.push(['first word', words[0]]); out.push(['last word', words[words.length - 1]]); }
  if (s.length >= 11) { let h = s; for (let n = 0; n < 3; n++) { const k = mid(h); h = n === 1 && V[h[k]] ? at(h, k, V[h[k]]) : at(h, k, ''); } out.push(['3 slips', h]); }
  if (words.length >= 2) { const w = words[words.length - 1], k = 1 + Math.floor(rnd() * (w.length - 2)); out.push(['word + slip', at(w, k, '')]); }
  if (words.length >= 2) out.push(['word order', words.slice().reverse().join(' ')]);
  return out.filter(([, v]) => v && v !== s && v.replace(/[^a-z0-9]/g, '').length >= 3); };
const judge = (p, raw) => { const m = core.match(p, raw); if (m.ans) return m.ans; if (m.none) return core.suggest(p, raw); return null; };
const stats = {}; const bump = (k, r, au) => { const x = stats[k] = stats[k] || { n: 0, ok: 0, wrong: 0, auto: 0 }; x.n++; if (r === 1) x.ok++; if (r === -1) x.wrong++; if (au) x.auto++; };
let autoWrong = 0; const auto = (p, raw, a) => { const m = core.match(p, raw); const got = m.ans || (m.none && (r => r && r.sure ? r.ans : null)(core.suggestInfo(p, raw))); if (got && got.key !== a.key) autoWrong++; return !!(got && got.key === a.key); };
for (const p of prompts) for (const a of p.answers) for (const [kind, v] of variants(a.name)) {
  if (core.match(p, v).ans === a && !core.match(p, v).fuzzy) continue;           // the variant is itself a listed spelling
  // a partial name shared by several answers ("Uchiha") is right when it lands on any answer holding that word
  const got = judge(p, v), holds = x => (x.alts || [x.name]).some(al => al.toLowerCase().split(/[^a-z0-9]+/).includes(v));
  const r = got ? (got.key === a.key || (/word$/.test(kind) && holds(got)) ? 1 : -1) : 0; const au = auto(p, v, a); bump(kind, r, au); bump('ALL', r, au); }
// false positives: names from other prompts that are not valid here, and junk
const all = prompts.flatMap(p => p.answers.map(a => [p.id, a.name])); let fpN = 0, fp = 0, jN = 0, jF = 0;
const junk = ['asdf', 'qwerty', 'hello world', 'idk', 'banana', 'pizza', 'something', 'nothing', 'the man', 'blue', 'dragon', 'sword', 'game', 'anime', 'xyz', 'ok', 'lol'];
for (const p of prompts) { for (let t = 0; t < 40; t++) { const [pid, name] = all[Math.floor(rnd() * all.length)]; if (pid === p.id || !core.match(p, name).none) continue; fpN++; if (core.suggest(p, name)) fp++; }
  for (const j of junk) { if (!core.match(p, j).none) continue; jN++; if (core.suggest(p, j)) jF++; } }
const pct = (a, b) => (100 * a / Math.max(1, b)).toFixed(1) + '%';
const rows = Object.entries(stats).map(([k, x]) => `${k.padEnd(11)} ${String(x.n).padStart(5)}  right ${pct(x.ok, x.n).padStart(6)}  wrong ${pct(x.wrong, x.n).padStart(5)}  counted at once ${pct(x.auto, x.n).padStart(6)}`);
console.log(rows.join('\n')); console.log(`other prompts' answers given a suggestion: ${pct(fp, fpN)} of ${fpN}`); console.log(`counted at once as a DIFFERENT answer: ${pct(autoWrong, stats.ALL.n)}`); console.log(`junk given a suggestion: ${pct(jF, jN)} of ${jN}`);
if (process.argv.includes('--json')) console.log(JSON.stringify({ recall: stats.ALL.ok / stats.ALL.n, wrong: stats.ALL.wrong / stats.ALL.n, fp: fp / fpN, junk: jF / jN }));
