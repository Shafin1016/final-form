// Shared helpers for the offline tools and tests: load the prompt bank and the matching core exactly as the browser does.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

export const ROOT = process.env.FF_ROOT ? path.resolve(process.env.FF_ROOT) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PROMPT_FILES = ['prompts.js', 'prompts2.js', 'prompts3.js'];
// AI-written prompts, each scheduled for one day (tools/nightly.mjs). Loaded after the hand-written files when present.
export const AUTO_FILE = 'prompts-auto.js';

export function loadBrowserScripts(files) {
  const ctx = { window: {}, console };
  ctx.globalThis = ctx; vm.createContext(ctx);
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  return ctx.window;
}
export function loadBank() {
  const w = loadBrowserScripts(['ff-core.js', ...PROMPT_FILES, ...(fs.existsSync(path.join(ROOT, AUTO_FILE)) ? [AUTO_FILE] : [])]);
  const core = w.FFCore;
  const prompts = w.FF_PROMPTS.map(p => Object.assign({}, p, core.parseAnswers(p.a)));
  core.setKnown(prompts);   // the same known-name guard the game and server use
  return { core, prompts, raw: w.FF_PROMPTS };
}
// which prompts file defines a prompt id
export function fileOf(id) {
  for (const f of PROMPT_FILES) if (fs.readFileSync(path.join(ROOT, f), 'utf8').includes(`id: '${id}'`)) return f;
  return null;
}
export function env(k, d = '') { return process.env[k] ?? d; }

// ---- model + source checks shared by the offline tools ----
// provider: gemini (Google AI Studio, Gemma is free there) | openrouter | openai (any compatible server).
export function modelConfig(prefix = 'EXPAND') {
  const provider = env(prefix + '_PROVIDER', 'gemini');
  return {
    provider,
    model: env(prefix + '_MODEL', provider === 'gemini' ? 'gemma-4-31b-it' : 'google/gemma-4-31b-it'),
    // backup model, tried when the main one stays busy or keeps sending unreadable replies; set to "off" to disable
    fallback: env(prefix + '_FALLBACK_MODEL', provider === 'gemini' ? 'gemini-flash-latest' : ''),
    base: (env(prefix + '_BASE_URL') || { gemini: 'https://generativelanguage.googleapis.com/v1beta', openrouter: 'https://openrouter.ai/api/v1', openai: 'http://localhost:8000/v1' }[provider]).replace(/\/$/, ''),
    key: env(prefix + '_API_KEY', env('AI_API_KEY')),
    gapMs: Number(env(prefix + '_GAP_MS', '2500')),   // pause between calls: stays under the free tier's per-minute limit
  };
}

// Pull the JSON out of a model reply: tolerates <think> blocks, ```json fences, chatter around it and trailing commas.
export function parseReply(text) {
  let body = String(text || '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/<think>[\s\S]*$/, '');
  const fence = body.match(/```(?:json)?\s*([\s\S]*?)```/i); if (fence && /[[{]/.test(fence[1])) body = fence[1];
  const starts = ['{', '['].map(c => body.indexOf(c)).filter(i => i >= 0);
  if (!starts.length) return undefined;
  const a = Math.min(...starts), close = body[a] === '{' ? '}' : ']';
  const tryParse = t => { try { return JSON.parse(t); } catch { try { return JSON.parse(t.replace(/,\s*([}\]])/g, '$1')); } catch { return undefined; } } };
  // the outermost block of the same kind first, then any other closing bracket (in case the reply holds several blocks)
  for (const b of [body.lastIndexOf(close), Math.max(body.lastIndexOf('}'), body.lastIndexOf(']'))]) if (b > a) { const v = tryParse(body.slice(a, b + 1)); if (v !== undefined) return v; }
  return undefined;
}

// a model that fails this many calls in a row is skipped (backup first) for the rest of the run
const STRIKES = 3;
const health = new Map();
let lastCall = 0;
export function resetModelHealth() { health.clear(); lastCall = 0; }

async function callOnce(cfg, model, instr, input, { temperature, maxTokens, fetchFn, sleep, busyTries, badTries }) {
  let url, init;
  if (cfg.provider === 'gemini') {
    url = `${cfg.base}/models/${encodeURIComponent(model)}:generateContent`;
    init = { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.key }, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: instr + '\n\nINPUT:\n' + input }] }], generationConfig: { temperature, maxOutputTokens: maxTokens } }) };
  } else {
    url = `${cfg.base}/chat/completions`;
    init = { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cfg.key ? { Authorization: 'Bearer ' + cfg.key } : {}) }, body: JSON.stringify({ model, temperature, max_tokens: maxTokens, messages: [{ role: 'system', content: instr }, { role: 'user', content: input }] }) };
  }
  const redact = t => String(t).slice(0, 200).split(cfg.key || '\u0000').join('***');
  let busy = 0, bad = 0;
  for (;;) {
    const wait = lastCall + cfg.gapMs - Date.now(); if (wait > 0) await sleep(wait); lastCall = Date.now();
    let r;
    try { r = await fetchFn(url, init); }
    catch { if (++busy >= busyTries) throw new Error('model unreachable'); await sleep(Math.min(3000 * 2 ** busy, 60000) * (0.75 + Math.random() / 2)); continue; }
    if (r.status === 429 || r.status >= 500) { if (++busy >= busyTries) throw new Error('model http ' + r.status); await sleep(Math.min(5000 * 2 ** busy, 60000) * (0.75 + Math.random() / 2)); continue; }
    if (!r.ok) throw new Error('model http ' + r.status + ': ' + redact(await r.text()));
    let j, why = '';
    try { j = await r.json(); } catch { j = null; why = 'unreadable response'; }
    const c = cfg.provider === 'gemini' ? j?.candidates?.[0] : j?.choices?.[0];
    const text = cfg.provider === 'gemini' ? (c?.content?.parts || []).filter(x => !x.thought).map(x => x.text || '').join('') : String(c?.message?.content || '');
    const out = parseReply(text);
    if (out !== undefined) return out;
    // empty or cut-off replies are usually one-offs: ask again, then give up on this model
    const finish = c?.finishReason || c?.finish_reason || j?.promptFeedback?.blockReason || '';
    why = why || 'no JSON in reply' + (finish && finish !== 'STOP' && finish !== 'stop' ? ` (${finish})` : '') + (text ? `: ${redact(text.replace(/\s+/g, ' '))}` : ' (empty)');
    if (++bad >= badTries) throw new Error(why);
  }
}

// One JSON-returning model call, with retries for busy servers and unreadable replies, then the backup model.
export async function askModel(cfg, instr, data, { temperature = 0.2, maxTokens = 8000, fetchFn = fetch, sleep = ms => new Promise(r => setTimeout(r, ms)), busyTries = 5, badTries = 3 } = {}) {
  const input = typeof data === 'string' ? data : JSON.stringify(data);
  const models = [cfg.model, cfg.fallback].filter((m, i, a) => m && m !== 'off' && a.indexOf(m) === i);
  // a model that keeps failing this run goes to the back of the line
  models.sort((x, y) => ((health.get(x) || 0) >= STRIKES) - ((health.get(y) || 0) >= STRIKES));
  const errs = [];
  for (const model of models) {
    try { const out = await callOnce(cfg, model, instr, input, { temperature, maxTokens, fetchFn, sleep, busyTries, badTries }); health.set(model, 0); return out; }
    catch (e) { errs.push(e.message); health.set(model, (health.get(model) || 0) + 1); }
  }
  throw new Error(models.length > 1 ? errs.map((m, i) => `${models[i]}: ${m}`).join(' | ') : errs[0]);
}
// light source check: a Wikipedia (or the series' Fandom wiki) page whose title matches the name
export const fandomSlug = src => src && !/^any\b/i.test(src) ? src.toLowerCase().replace(/pok[eé]mon/, 'pokemon').replace(/[^a-z0-9]/g, '') : null;
export async function wikiCheck(core, p, name, fetchFn = fetch) {
  const tries = [], slug = fandomSlug(p.src);
  if (slug) tries.push({ site: `${slug}.fandom.com`, url: `https://${slug}.fandom.com/api.php?action=query&list=search&srlimit=3&format=json&srsearch=${encodeURIComponent(name)}` });
  tries.push({ site: 'en.wikipedia.org', url: `https://en.wikipedia.org/w/api.php?action=query&list=search&srlimit=5&format=json&srsearch=${encodeURIComponent(name + ' ' + (slug ? p.src : p.cat))}` });
  const n = core.norm(name);
  for (const t of tries) {
    try {
      const r = await fetchFn(t.url, { headers: { 'User-Agent': 'FinalForm-nightly/1.0 (github.com/Shafin1016/final-form)' } }); if (!r.ok) continue;
      const hits = ((await r.json()).query?.search || []).map(h => h.title);
      const hit = hits.find(h => { const k = core.norm(h.replace(/\s*\(.*\)$/, '')); return k === n || (k.length >= 4 && n.length >= 4 && (k.includes(n) || n.includes(k))); });
      if (hit) return { site: t.site, title: hit };
    } catch { /* blocked or offline: unverified */ }
  }
  return null;
}
