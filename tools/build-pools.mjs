#!/usr/bin/env node
// Wide answer pools: for each prompt, every valid answer a player might type, not just the 30–60 on its list.
// Gemma lists candidates in rounds (each round sees what it already gave), anything the bank already accepts is dropped,
// and an entry is kept only when the model is sure (c >= MIN_C) AND a wiki page title matches its name exactly
// (the series' Fandom wiki, or Wikipedia for "any series" prompts). Writes pools/<id>.json; the game loads a prompt's
// pool when a run starts and counts a pool answer at once, without asking the server.
// Pool answers never join the rarity pyramid (rankTiers) and score at most B, like any answer no person has reviewed.
//
//   EXPAND_API_KEY=... node tools/build-pools.mjs --open            every open-ended prompt
//   EXPAND_API_KEY=... node tools/build-pools.mjs --ids consoles,isekai --per 120 --rounds 3
//   EXPAND_API_KEY=... node tools/build-pools.mjs --auto --limit 6   nightly: open prompts with no pool, unfinished pools, then
//     dealable prompts with short lists and no pool (scarcest daily slot first, shortest list first), then pools older than 30 days
// Options: --per N (answers asked per round) --rounds N --min-c X --stale DAYS --limit N --minutes N (start no new round after N minutes) --dry (print, write nothing) --check (verify files only)
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, loadBank, env, modelConfig, askModel } from './lib.mjs';
import { joinTags } from './joint-plan.mjs';

const args = process.argv.slice(2), opt = k => { const i = args.indexOf('--' + k); return i >= 0 ? (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true) : null; };
export const POOL_DIR = path.join(ROOT, 'pools');
const UA = 'FinalForm-pools/1.0';
const THIN = 60;   // --auto also builds pools for dealable prompts with fewer listed answers than this
const { core, prompts } = loadBank();

// fame 1..5 from the model -> a starting tier (pool answers are capped at B in play anyway)
export const fameTier = f => ({ 5: 'E', 4: 'D', 3: 'C' })[Math.round(Number(f))] || 'B';

// an entry the bank already accepts (by name or any alias) is not a pool answer
export function cleanPool(p, entries) {
  const out = [], seen = new Set(p.keys.keys());
  for (const e of entries || []) {
    const name = String(e.name || '').trim().slice(0, 80), key = core.norm(name);
    if (!name || key.length < 2 || seen.has(key)) continue;
    if ([name, ...(e.aliases || [])].some(x => !core.match(p, String(x)).none)) continue;
    const aliases = [...new Set((e.aliases || []).map(a => String(a).trim().slice(0, 80)).filter(a => { const k = core.norm(a); return k && k.length >= 2 && k !== key && !seen.has(k); }))];
    seen.add(key); for (const a of aliases) seen.add(core.norm(a));
    out.push({ key, name, aliases, tier: e.tier || 'B', status: 'pool', ...(e.meta ? { meta: e.meta } : {}), ...(e.reviewed ? { reviewed: true } : {}) });   // reviewed: a person checked it (tools/pool-review.mjs)
  }
  return out;
}

const strip = t => core.norm(String(t).replace(/\s*\(.*\)$/, ''));
async function search(site, q) {
  const r = await fetch(`https://${site}/api.php?action=query&list=search&srlimit=5&format=json&srsearch=${encodeURIComponent(q)}`, { headers: { 'User-Agent': UA } });
  if (!r.ok) return [];
  return ((await r.json()).query?.search || []).map(h => h.title);
}
// strict: a page title equal to the name (or one of its aliases), ignoring a "(disambiguation)" style suffix
export async function verify(p, c) {
  const names = new Set([c.name, ...(c.aliases || [])].map(core.norm).filter(Boolean));
  const slug = /^any\b/i.test(p.src) ? (/^[a-z0-9-]{2,40}$/.test(c.wiki || '') ? c.wiki : null) : p.src.toLowerCase().replace(/pok[eé]mon/, 'pokemon').replace(/[^a-z0-9]/g, '');
  const sites = [slug && `${slug}.fandom.com`, 'en.wikipedia.org'].filter(Boolean);
  for (const site of sites) {
    try { const hit = (await search(site.endsWith('fandom.com') ? site : 'en.wikipedia.org/w', c.name)).find(t => names.has(strip(t))); if (hit) return { site, title: hit }; }
    catch { /* offline or blocked: unverified */ }
    await new Promise(r => setTimeout(r, 120));
  }
  return null;
}

const INSTR = `You are building the complete answer pool for a trivia game about anime and video games.
List CORRECT answers to the prompt that are NOT in "already_listed". Aim for completeness: well-known and obscure answers alike, as long as you are sure they are correct.
For each answer give: "name" (official English name), "aliases" (nicknames, short forms, other spellings players type), "fame" (1 = only hardcore fans would name it, 5 = almost everyone names it first), "c" (your confidence it is correct, 0..1), "wiki" (the Fandom wiki subdomain for its series, e.g. "onepiece", "minecraft", "finalfantasy"; empty if none),
"kind" (character, game, series, film, console, studio, item, place, other), "series" (the franchise it belongs to; for a game or series answer, itself), "role" (characters only: main, major, supporting or minor; otherwise empty) and "appears" (characters only: roughly how many episodes or games they appear in; 0 if unsure).
Never invent names. If there are no more correct answers, return an empty list.
Reply with JSON only: {"answers":[{"name":"...","aliases":["..."],"fame":3,"c":0.95,"wiki":"...","kind":"character","series":"...","role":"supporting","appears":40}]}`;

async function build(p, cfg, { per, rounds, minC, dry, until }) {
  const file = path.join(POOL_DIR, p.id + '.json');
  const old = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  const dropped = old.dropped || [];   // keys removed by hand review: never offered again
  const pool = cleanPool(p, old.answers || []).filter(e => !dropped.includes(e.key)), rejected = new Set(dropped);
  // saved after every round, so a run cut short keeps what it verified; "partial" puts the prompt back in the --auto queue
  const save = partial => { if (dry || !pool.length) return; fs.mkdirSync(POOL_DIR, { recursive: true }); fs.writeFileSync(file, JSON.stringify({ id: p.id, built: new Date().toISOString().slice(0, 10), ...(partial ? { partial: true } : {}), answers: pool, ...(dropped.length ? { dropped } : {}) }, null, 1) + '\n'); };
  let done = false;
  for (let r = 0; r < rounds; r++) {
    if (Date.now() > until) { console.log(`  ${p.id}: out of time, kept for the next run`); break; }
    const listed = [...p.answers.map(a => a.name), ...pool.map(e => e.name)];
    let reply; try { reply = await askModel(cfg, INSTR, { prompt: p.q, topic: `${p.cat} · ${p.src}`, already_listed: listed, how_many: per }, { maxTokens: 16000 }); }
    catch (e) { console.warn(`  ${p.id}: model failed (${e.message})`); break; }
    const cands = (reply && reply.answers || []).filter(c => c && c.name && !rejected.has(core.norm(c.name)));
    let added = 0;
    for (const c of cands) {
      if ((Number(c.c) || 0) < minC) { rejected.add(core.norm(c.name)); continue; }
      const have = new Set(pool.flatMap(x => [x.key, ...x.aliases.map(core.norm)]));
      if ([c.name, ...(c.aliases || [])].some(x => have.has(core.norm(String(x))) || rejected.has(core.norm(String(x))))) continue;
      // ranking signals for later (docs/ANSWER_ALGORITHM.md step 4): series popularity, the character's role, how much they appear
      const meta = { fame: Math.max(1, Math.min(5, Math.round(Number(c.fame) || 3))), kind: String(c.kind || '').slice(0, 12), series: String(c.series || '').slice(0, 60), role: String(c.role || '').slice(0, 12), appears: Math.max(0, Math.round(Number(c.appears) || 0)) };
      const [e] = cleanPool(p, [{ ...c, tier: fameTier(c.fame), meta }]);
      if (!e) continue;
      const src = await verify(p, c); if (!src) { rejected.add(e.key); continue; }
      pool.push(e); added++;
    }
    console.log(`  ${p.id} round ${r + 1}: ${cands.length} offered, ${added} kept (pool ${pool.length})`);
    done = r === rounds - 1 || added < Math.max(3, per * 0.1);   // all rounds run, or the model has run dry
    save(!done);
    if (done) break;
  }
  if (!done) save(true);   // stopped early (out of time or the model failed): back in the --auto queue
  return pool.length;
}

async function main() {
  if (opt('check')) {   // every pool file belongs to a prompt and holds nothing the bank already accepts
    let bad = 0;
    for (const f of fs.existsSync(POOL_DIR) ? fs.readdirSync(POOL_DIR).filter(f => f.endsWith('.json') && f !== 'index.json') : []) {
      const j = JSON.parse(fs.readFileSync(path.join(POOL_DIR, f), 'utf8')), p = prompts.find(x => x.id === j.id);
      if (!p || f !== j.id + '.json') { console.error('orphan pool ' + f); bad++; continue; }
      const kept = cleanPool(p, j.answers); if (kept.length !== j.answers.length) { console.error(`${f}: ${j.answers.length - kept.length} entries the bank already accepts — rerun build-pools for ${j.id}`); bad++; }
    }
    if (bad) process.exit(1); console.log('pools ok'); return;
  }
  const cfg = modelConfig('EXPAND');
  if (!cfg.key && cfg.provider !== 'openai') { console.error('set EXPAND_API_KEY'); process.exit(2); }
  const builtOn = p => { const f = path.join(POOL_DIR, p.id + '.json'); return fs.existsSync(f) ? Date.parse(JSON.parse(fs.readFileSync(f, 'utf8')).built) || 0 : null; };
  const staleMs = Number(opt('stale') || 30) * 864e5, open = prompts.filter(p => p.open);
  const partial = p => { const f = path.join(POOL_DIR, p.id + '.json'); return fs.existsSync(f) && !!JSON.parse(fs.readFileSync(f, 'utf8')).partial; };
  const J = joinTags(prompts, JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/prompt-tags.json'), 'utf8'))), slotN = new Map();
  for (const t of J.filter(t => t.dealable)) slotN.set(t.d + t.dom, (slotN.get(t.d + t.dom) || 0) + 1);
  const short = J.filter(t => t.dealable && !t.broad && t.answers < THIN && builtOn(t) === null)
    .sort((a, b) => slotN.get(a.d + a.dom) - slotN.get(b.d + b.dom) || a.answers - b.answers).map(t => prompts.find(p => p.id === t.id));
  const auto = () => [...open.filter(p => builtOn(p) === null), ...open.filter(p => builtOn(p) !== null && partial(p)), ...short, ...open.filter(p => builtOn(p) !== null && !partial(p) && Date.now() - builtOn(p) > staleMs).sort((a, b) => builtOn(a) - builtOn(b))];
  let todo = opt('auto') ? auto() : opt('all') ? prompts : opt('open') ? prompts.filter(p => p.open) : String(opt('ids') || '').split(',').filter(Boolean).map(id => prompts.find(p => p.id === id) || (() => { throw new Error('unknown prompt ' + id); })());
  if (opt('limit')) todo = todo.slice(0, Number(opt('limit')));
  if (!todo.length) { if (opt('auto')) { console.log('every open prompt has a fresh pool'); return; } console.error('choose prompts: --ids a,b  or  --open  or  --all  or  --auto'); process.exit(2); }
  const o = { per: Number(opt('per') || 120), rounds: Number(opt('rounds') || 3), minC: Number(opt('min-c') || env('POOL_MIN_C', '0.9')), dry: !!opt('dry'), until: opt('minutes') ? Date.now() + Number(opt('minutes')) * 6e4 : Infinity };
  let total = 0;
  for (const p of todo) { if (Date.now() > o.until) { console.log('out of time'); break; } console.log(`${p.id}: ${p.q}`); total += await build(p, cfg, o); }
  console.log(`done: ${total} pool answers across ${todo.length} prompts`);
}
if (import.meta.url === `file://${process.argv[1]}`) main();
