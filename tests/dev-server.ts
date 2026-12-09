// Local stand-in for production: serves the game and runs the real backend handler with an in-memory DB
// and a fake model (or a real provider if AI_API_KEY is set). For browser tests and trying things out.
//   bun tests/dev-server.ts            -> http://localhost:8790/?fast   (game uses /functions/v1/ff on the same host)
//   DB_MS=40 AI_MS=600 bun tests/dev-server.ts   simulate network/model latency
import { makeApp } from '../supabase/functions/ff/handler.ts';
import { memoryStore } from './memory-store.ts';
import { mockAi } from './mock-ai.ts';
import path from 'node:path';
import { VS } from '../supabase/functions/ff/versus.ts';

const ROOT = path.resolve(import.meta.dir, '..'), PORT = Number(process.env.PORT || 8790);
const store = memoryStore({ latencyMs: Number(process.env.DB_MS || 0) });
const fake = mockAi({
  bandaiplaydia: { v: 'yes', name: 'Bandai Playdia', c: 0.95 }, playdia: { v: 'yes', name: 'Bandai Playdia', c: 0.9 },
  nuon: { v: 'unsure', c: 0.3 }, crashme: 'http500', slowpoke: 'hang', sfc: { v: 'yes', name: 'Super Famicom', c: 0.9 },
  // a few for other prompts
  kinemon: { v: 'yes', name: 'Kin\'emon', c: 0.6 }, pedro: { v: 'no', c: 0.9 },
}, { delayMs: Number(process.env.AI_MS || 300) });
const real = process.env.AI_API_KEY;
// Versus stand-ins: Supabase anonymous auth (tokens 'dev.<uid>.<n>') and a Realtime websocket that relays the
// function's broadcasts. VS_NO_RT=1 drops broadcasts (clients must fall back to polling); VS_GRACE_MS shortens the
// disconnect grace for tests.
if (process.env.VS_GRACE_MS) VS.readyGraceMs = Number(process.env.VS_GRACE_MS);
const subs = new Map<string, Set<any>>(); let tokN = 0;
const issue = (uid: string) => ({ access_token: `dev.${uid}.${++tokN}`, refresh_token: `r.${uid}`, expires_in: 3600, token_type: 'bearer', user: { id: uid, is_anonymous: true } });
const versus = {
  verify: async (t: string) => (/^dev\.([0-9a-f-]{36})\.\d+$/.exec(t) || [])[1] || null,
  broadcast: async (topic: string, event: string, payload: unknown) => { if (process.env.VS_NO_RT) return;
    const T = 'realtime:' + topic, msg = JSON.stringify({ topic: T, event: 'broadcast', payload: { type: 'broadcast', event, payload }, ref: null });
    for (const ws of subs.get(T) || []) ws.send(msg); },
};
const app = makeApp(store, {
  provider: (process.env.AI_PROVIDER as any) || 'gemini', model: process.env.AI_MODEL || 'gemma-4-26b-a4b-it', baseUrl: process.env.AI_BASE_URL || '',
  apiKey: real || 'fake', timeoutMs: Number(process.env.AI_TIMEOUT_MS || 2500), maxTokens: 60, extraBody: null,
}, { allowedOrigins: ['*'], adminToken: process.env.ADMIN_TOKEN || 'dev-admin', cacheTtlMs: 5000 }, real ? { versus } : { fetchFn: fake.fetchFn, pools: {}, versus });   // the fake model's test answers (Nuon, …) must reach it, so no answer pools

Bun.serve({
  port: PORT,
  websocket: {
    message(ws: any, data) { let m: any; try { m = JSON.parse(String(data)); } catch { return; }
      if (m.event === 'phx_join') { const set = subs.get(m.topic) || new Set(); set.add(ws); subs.set(m.topic, set); (ws.data.topics ||= []).push(m.topic); }
      if (m.event === 'phx_join' || m.event === 'heartbeat') ws.send(JSON.stringify({ topic: m.topic, event: 'phx_reply', payload: { status: 'ok', response: {} }, ref: m.ref })); },
    close(ws: any) { for (const t of ws.data.topics || []) subs.get(t)?.delete(ws); },
  },
  async fetch(req, server) {
    const u = new URL(req.url);
    if (u.pathname === '/realtime/v1/websocket') return server.upgrade(req, { data: {} }) ? undefined as any : new Response('upgrade failed', { status: 400 });
    if (u.pathname === '/auth/v1/signup' && req.method === 'POST') return Response.json(issue(crypto.randomUUID()));
    if (u.pathname === '/auth/v1/token' && req.method === 'POST') { const b: any = await req.json().catch(() => ({})), m = /^r\.([0-9a-f-]{36})$/.exec(b.refresh_token || ''); return m ? Response.json(issue(m[1])) : Response.json({ msg: 'Invalid Refresh Token' }, { status: 400 }); }
    if (process.env.VS_LOG && u.pathname.includes('/vs/')) console.log(new Date().toISOString().slice(17, 23), u.pathname.split('/').pop(), (req.headers.get('authorization') || '').slice(-12), req.method === 'POST' ? await req.clone().text() : '');
    if (u.pathname.startsWith('/functions/v1/ff')) return app(req);
    if (!real && u.pathname.startsWith('/pools/')) return new Response('not found', { status: 404 });
    if (u.pathname === '/__stats') return Response.json({ aiCalls: fake.st.calls, logs: store._.logs, runs: store._.runs.size, answers: [...store._.A.values()], verdicts: [...store._.V.values()] });
    if (u.pathname === '/ff-config.js') return new Response(`window.FF_CONFIG = { api: location.origin + '/functions/v1/ff', sb: { url: location.origin, key: 'dev' }, aiCheck: true, aiPerRound: 5, validateTimeoutMs: ${Number(process.env.CLIENT_TIMEOUT_MS || 4500)} };`, { headers: { 'Content-Type': 'text/javascript' } });
    const f = Bun.file(path.join(ROOT, path.normalize(u.pathname === '/' ? '/index.html' : u.pathname)));
    return (await f.exists()) ? new Response(f) : new Response('not found', { status: 404 });
  },
});
console.log(`dev server on http://localhost:${PORT}  (${real ? 'REAL model' : 'fake model'})`);
